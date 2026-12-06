// Usage: npm run check-reply -- path/to/reply.md [path/to/trip-input.json]
// M0 helper until the import screen (C08) exists: checks a pasted chatbot reply against the trip-plan format
// and the trip data. Paste the whole reply into a text file first (briefs/ is git-ignored and a good place for it).
import { readFileSync } from "node:fs";
import { TripInputSchema } from "../lib/schemas/trip-input";
import { TripPlanSchema } from "../lib/schemas/trip-plan";

const [replyFile, inputFile = "tests/fixtures/sample-trip-input.json"] = process.argv.slice(2);
if (!replyFile) {
  console.error("Usage: npm run check-reply -- reply.md [trip-input.json]");
  process.exit(2);
}
const reply = readFileSync(replyFile, "utf8");
const rawInput = JSON.parse(readFileSync(inputFile, "utf8"));
const input = TripInputSchema.parse(rawInput.input ?? rawInput);

// Last ```json block (or bare JSON object) mentioning "trip-plan"; tolerate smart quotes and trailing commas.
const blocks = [...reply.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/g)].map((m) => m[1]);
const candidates = (blocks.length ? blocks : [reply]).filter((b) => b.includes("trip-plan"));
if (!candidates.length) {
  console.log('✗ No trip-plan JSON found. Ask the chatbot: "Please output the full trip-plan JSON."');
  process.exit(1);
}
const text = candidates.at(-1)!.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, "$1");
let json: unknown;
try {
  json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
} catch (e) {
  console.log(`✗ The JSON block isn't valid JSON (${(e as Error).message}). It may be cut off.`);
  process.exit(1);
}

const parsed = TripPlanSchema.safeParse(json);
if (!parsed.success) {
  console.log("✗ Format problems:");
  for (const i of parsed.error.issues) console.log(`  - ${i.path.join(".") || "(top)"}: ${i.message}`);
  process.exit(1);
}
const plan = parsed.data;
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
// Whole-name, whole-word match only (a plain substring search flagged "the hotel before" as "Hotel B").
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hotelNames = input.locations.map((l) => l.name.split(" (")[0].trim()).filter((n) => n.length >= 3);
const texts = [plan.summary ?? "", ...plan.days.flatMap((d) => [d.title ?? "", d.notes ?? "", ...d.stops.map((s) => s.note ?? "")])].join(" \n ");
for (const h of hotelNames) {
  if (new RegExp(`(?<![\\p{L}\\p{N}])${escape(h)}(?![\\p{L}\\p{N}])`, "iu").test(texts)) {
    warnings.push(`a note mentions "${h}" (hotel names are hidden from viewers)`);
  }
}

console.log(problems.length ? "✗ Valid format, but reference problems:" : "✓ Valid trip-plan that matches the trip data");
for (const p of problems) console.log(`  - ${p}`);
for (const w of warnings) console.log(`  ⚠ ${w}`);
console.log(`  ${plan.days.length} days, ${scheduled.size} places scheduled, ${plan.newPlaces.length} added by the assistant, ${plan.placeInfo.filter((i) => i.arrival).length} arrival points suggested, ${plan.unscheduled.length} unscheduled`);
process.exit(problems.length ? 1 : 0);
