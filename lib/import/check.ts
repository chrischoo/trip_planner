// C08 Plan importer, first part (PRD §10, §11). Pure.
// Extracts the last trip-plan JSON from a pasted chatbot reply, validates it, and checks it against the trip data.
import type { TripInput } from "../schemas/trip-input";
import { TripPlanSchema, type TripPlan } from "../schemas/trip-plan";

export type ImportResult =
  | { ok: true; plan: TripPlan; problems: string[]; warnings: string[] }
  | { ok: false; stage: "not_found" | "json" | "format"; errors: string[] };

/** Last ```json block (or a bare JSON reply) that mentions "trip-plan"; tolerates smart quotes and trailing commas. */
export function extractPlanJson(reply: string): { json: unknown } | { error: "not_found" | "json"; message: string } {
  const blocks = [...reply.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/g)].map((m) => m[1]);
  const candidates = (blocks.length ? blocks : [reply]).filter((b) => b.includes("trip-plan"));
  if (!candidates.length) return { error: "not_found", message: 'No trip-plan JSON found. Ask: "Please output the full trip-plan JSON."' };
  const text = candidates.at(-1)!.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, "$1");
  try {
    return { json: JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) };
  } catch (e) {
    return { error: "json", message: `The JSON isn't valid (${(e as Error).message}); it may be cut off.` };
  }
}

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whole-name match of any location name inside the plan's free text (hotel names must stay out of shared text). */
export function mentionedLocationNames(plan: TripPlan, input: TripInput): string[] {
  const names = input.locations.map((l) => l.name.split(" (")[0].trim()).filter((n) => n.length >= 3);
  const text = [plan.summary ?? "", ...plan.days.flatMap((d) => [d.title ?? "", d.notes ?? "", ...d.stops.map((s) => s.note ?? "")])].join(" \n ");
  return names.filter((n) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, "iu").test(text));
}

/**
 * Two-or-more-word pieces of location names found in shared text (e.g. "Bayview Plaza" from "Example Grand Bayview Plaza").
 * These hint at where the hotel is, so the pre-publish check warns (the planner decides; PRD §14.2).
 */
export function mentionedNameFragments(plan: TripPlan, input: TripInput): string[] {
  const text = [plan.summary ?? "", ...plan.days.flatMap((d) => [d.title ?? "", d.notes ?? "", ...d.stops.map((s) => s.note ?? "")])].join(" \n ");
  const found = new Set<string>();
  for (const l of input.locations) {
    const words = l.name.split(" (")[0].trim().split(/\s+/);
    for (let len = words.length - 1; len >= 2; len--) {
      for (let i = 0; i + len <= words.length; i++) {
        const frag = words.slice(i, i + len).join(" ");
        if ([...found].some((f) => f.includes(frag))) continue;
        if (new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(frag)}(?![\\p{L}\\p{N}])`, "iu").test(text)) found.add(frag);
      }
    }
  }
  return [...found];
}

export function checkPlan(plan: TripPlan, input: TripInput): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  const placeIds = new Set([...input.places.map((p) => p.id), ...plan.newPlaces.map((p) => p.id)]);
  const locIds = new Set(input.locations.map((l) => l.id));

  if (plan.tripId !== input.tripId) warnings.push(`tripId is "${plan.tripId}", expected "${input.tripId}"`);
  for (const d of input.days) {
    const pd = plan.days.find((x) => x.date === d.date);
    if (!pd) { problems.push(`${d.date}: missing from the plan`); continue; }
    if (pd.startPlaceId !== d.startId || pd.endPlaceId !== d.endId) {
      problems.push(`${d.date}: should run ${d.startId} → ${d.endId}${d.transfer ? " (transfer day)" : ""}, got ${pd.startPlaceId} → ${pd.endPlaceId}`);
    }
  }
  for (const pd of plan.days) {
    if (!input.days.some((d) => d.date === pd.date)) problems.push(`${pd.date}: not a trip date`);
    for (const id of [pd.startPlaceId, pd.endPlaceId]) if (!locIds.has(id)) problems.push(`${pd.date}: unknown hotel id ${id}`);
    for (const s of pd.stops) if (!placeIds.has(s.placeId)) problems.push(`${pd.date}: unknown place id ${s.placeId}`);
  }
  const scheduled = new Set(plan.days.flatMap((d) => d.stops.map((s) => s.placeId)));
  const unscheduled = new Set(plan.unscheduled.map((u) => u.placeId));
  for (const p of input.places) {
    if (p.mustDo && !scheduled.has(p.id) && !unscheduled.has(p.id)) problems.push(`${p.id} ${p.name}: must-do but neither scheduled nor explained`);
    if (!scheduled.has(p.id) && !unscheduled.has(p.id)) warnings.push(`${p.id} ${p.name}: not scheduled and not listed in unscheduled`);
    if (p.roadDistanceM && p.roadDistanceM > 500 && !p.arrival && scheduled.has(p.id) && !plan.placeInfo.some((i) => i.placeId === p.id && i.arrival)) {
      warnings.push(`${p.id} ${p.name}: far from road (${p.roadDistanceM} m) but no arrival point suggested`);
    }
  }
  for (const h of mentionedLocationNames(plan, input)) warnings.push(`a note mentions "${h}" (hotel names are hidden from viewers)`);
  for (const f of mentionedNameFragments(plan, input)) warnings.push(`shared text mentions "${f}", part of a hotel/location name; consider removing it`);
  return { problems, warnings };
}

export function importReply(reply: string, input: TripInput): ImportResult {
  const ex = extractPlanJson(reply);
  if ("error" in ex) return { ok: false, stage: ex.error, errors: [ex.message] };
  const parsed = TripPlanSchema.safeParse(ex.json);
  if (!parsed.success) {
    return { ok: false, stage: "format", errors: parsed.error.issues.map((i) => `${i.path.join(".") || "(top)"}: ${i.message}`) };
  }
  return { ok: true, plan: parsed.data, ...checkPlan(parsed.data, input) };
}
