// Usage: npm run new-trip
// Asks questions in the console and creates a new trip: briefs/<tripId>.trip.json (git-ignored), plus the Planning
// Instructions and briefs to paste into Claude or ChatGPT. Interim tool until the planner screens exist (PRD §7, D22).
import { mkdirSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { buildBrief, buildInstructions } from "../lib/brief/build";
import { fmtDate, fmtTime, parseTimeInput } from "../lib/format";
import { parseLink, parseMany } from "../lib/links/parse";
import { nearest } from "../lib/providers/routing/osrm";
import { TripInputSchema, type TripInput } from "../lib/schemas/trip-input";
import type { ParsedPlace } from "../lib/schemas/place-link";
import { addDays, checkStays, datesBetween, deriveDays } from "../lib/stays/derive";
import { ask, askLines, askYesNo, closeAsk } from "./lib/ask";
import { expandShortLink } from "./lib/expand-link";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Strict: "2026-02-30" must be rejected (JavaScript would silently roll it over to March 2).
const isRealDate = (v: string) => DATE_RE.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const validDate = (v: string) => (isRealDate(v) ? null : "Use a real date as YYYY-MM-DD, e.g. 2026-12-22");
const MAX_TRIP_DAYS = 21; // PRD §7
const validTime = (v: string) => (parseTimeInput(v) ? null : "Use a time like 9:00 AM or 14:30");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A point from a Google Maps link (full or short) or "lat, lng". */
async function readPoint(label: string): Promise<{ name: string; lat: number; lng: number; googleMapsUrl?: string }> {
  for (;;) {
    const input = await ask(`${label}: paste its Google Maps link (or "lat, lng")`);
    const ll = input.match(/^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/);
    if (ll) {
      const name = await ask("  Name");
      return { name, lat: Number(ll[1]), lng: Number(ll[2]) };
    }
    let r = parseLink(input);
    if (r.kind === "short_link") {
      try {
        r = parseLink(await expandShortLink(r.url));
      } catch (e) {
        console.log(`  ✗ Couldn't open the short link (${(e as Error).message}). Paste the full link instead.`);
        continue;
      }
    }
    if (r.kind !== "place") {
      console.log(`  ✗ ${r.kind === "rejected" ? r.message : "That isn't a Google Maps place link. In Google Maps, open the place and use Share → Copy link."}`);
      continue;
    }
    if (r.status === "needs_pin") console.log("  ⚠ This link only has the map's centre, not the place's exact location. Check it on the trip map later.");
    const name = await ask("  Name", { def: r.name });
    return { name, lat: r.lat, lng: r.lng, googleMapsUrl: r.sourceUrl };
  }
}

async function main() {
  console.log("\n=== New trip ===\nPress Enter to accept a [default].\n");
  const name = await ask("Trip name", { validate: (v) => (v ? null : "Give the trip a name") });
  const startDate = await ask("First day (YYYY-MM-DD)", { validate: validDate });
  const endDate = await ask("Last day (YYYY-MM-DD)", {
    validate: (v) =>
      validDate(v) ??
      (v < startDate ? "The last day can't be before the first day" : null) ??
      (datesBetween(startDate, v).length > MAX_TRIP_DAYS ? `Trips can be at most ${MAX_TRIP_DAYS} days` : null),
  });
  const timeZone = await ask("Time zone of the destination", { def: "Asia/Manila" });
  const startTime = parseTimeInput(await ask("Usual time to leave the hotel", { def: "9:00 AM", validate: validTime }))!;
  const endTime = parseTimeInput(await ask("Usual time to be back", { def: "8:00 PM", validate: validTime }))!;

  // Hotels
  console.log("\n--- Hotels ---");
  const locations: TripInput["locations"] = [];
  let stays: TripInput["stays"] = [];
  for (;;) {
    const n = locations.length + 1;
    const p = await readPoint(`Hotel ${n}`);
    const id = `h${n}`;
    locations.push({ id, ...p });
    const prevOut = stays.at(-1)?.checkOut ?? startDate;
    const checkIn = await ask("  Check-in date", { def: prevOut, validate: validDate });
    const checkOut = await ask("  Check-out date", { def: endDate > checkIn ? endDate : addDays(checkIn, 1), validate: (v) => validDate(v) ?? (v <= checkIn ? "Check-out must be after check-in" : null) });
    const checkInTime = parseTimeInput(await ask("  Check-in time", { def: "2:00 PM", validate: validTime }))!;
    const checkOutTime = parseTimeInput(await ask("  Check-out time", { def: "12:00 PM", validate: validTime }))!;
    stays.push({ locationId: id, checkIn, checkOut, checkInTime, checkOutTime });
    const problems = checkStays(stays, startDate, endDate);
    if (!problems.length) {
      if (!(await askYesNo("Add another hotel?", false))) break;
      continue;
    }
    console.log(`  Not every night is covered yet: ${problems.join("; ")}`);
    if (problems.some((p) => p.startsWith("More than one"))) {
      console.log("  Let's re-enter the hotels.");
      locations.length = 0;
      stays = [];
    }
  }

  // Arrival / departure points
  console.log("\n--- Start and end points ---");
  let firstStartId: string | undefined, lastEndId: string | undefined, lastEndTime: string | undefined;
  if (await askYesNo(`Does ${fmtDate(startDate)} start somewhere other than the hotel (e.g. the arrival airport)?`, false)) {
    const p = await readPoint("Arrival point");
    firstStartId = `h${locations.length + 1}`;
    locations.push({ id: firstStartId, ...p });
  }
  if (await askYesNo(`Does ${fmtDate(endDate)} end somewhere other than the hotel (e.g. the departure airport)?`, false)) {
    const p = await readPoint("Departure point");
    lastEndId = `h${locations.length + 1}`;
    locations.push({ id: lastEndId, ...p });
    lastEndTime = parseTimeInput(await ask(`  Arrive there by`, { def: fmtTime(endTime), validate: validTime }))!;
  }
  const days = deriveDays({ stays, startDate, endDate, startTime, endTime, firstStartId, lastEndId, lastEndTime });

  // Places
  console.log("\n--- Places to visit ---");
  const places: TripInput["places"] = [];
  const seen: ParsedPlace[] = [];
  for (;;) {
    const lines = await askLines("Paste the Google Maps links of the places (one or many), then press Enter on an empty line:");
    for (const item of parseMany(lines.join("\n"))) {
      let r = item.result;
      if (r.kind === "short_link") {
        try {
          r = parseLink(await expandShortLink(r.url));
        } catch {
          console.log(`  ✗ Couldn't open ${item.input}; paste the full link instead.`);
          continue;
        }
      }
      if (r.kind === "text") { console.log(`  ✗ "${r.query}" isn't a link; paste the place's Google Maps link instead.`); continue; }
      if (r.kind === "rejected") { console.log(`  ✗ ${r.message}`); continue; }
      if (r.kind !== "place") continue;
      const place = r;
      if (seen.some((s) => (s.featureId && s.featureId === place.featureId) || (s.name === place.name && Math.abs(s.lat - place.lat) < 0.0003))) {
        console.log(`  – ${place.name}: already added`);
        continue;
      }
      seen.push(place);
      places.push({ id: `p${places.length + 1}`, name: place.name, lat: place.lat, lng: place.lng, googleMapsUrl: place.sourceUrl });
      console.log(`  ✓ p${places.length} ${place.name}${place.status === "needs_pin" ? "  ⚠ map centre only; check its location" : ""}`);
    }
    if (places.length && !(await askYesNo("Add more places?", false))) break;
    if (!places.length) console.log("  Add at least one place.");
  }
  const must = await ask("Must-do places: their numbers, e.g. 1,4 (or Enter for none)", {
    def: "",
    validate: (v) => (!v || v.split(",").every((x) => Number(x) >= 1 && Number(x) <= places.length) ? null : `Use numbers 1–${places.length}`),
  });
  for (const x of must.split(",").filter(Boolean)) places[Number(x) - 1].mustDo = true;

  console.log("\nChecking how far each place is from a road (for lakes, islands and parks)…");
  for (const p of places) {
    try {
      const { roadDistanceM } = await nearest(p);
      if (roadDistanceM > 500) {
        p.roadDistanceM = roadDistanceM;
        console.log(`  ⚠ ${p.name}: pin is ${(roadDistanceM / 1000).toFixed(1)} km from a road; the chatbot will suggest where to arrive`);
      }
    } catch {
      console.log(`  (couldn't check ${p.name}; skipped)`);
    }
    await sleep(1100); // public server fair use: ≤ 1 request per second
  }

  // Preferences
  console.log("\n--- Preferences ---");
  const pace = (await ask("Pace: relaxed, balanced or packed", { def: "balanced", validate: (v) => (/^(relaxed|balanced|packed)$/.test(v) ? null : "Type relaxed, balanced or packed") })) as "relaxed" | "balanced" | "packed";
  const meals = (await ask("Meals to plan: lunch_dinner, lunch or none", { def: "lunch", validate: (v) => (/^(lunch_dinner|lunch|none)$/.test(v) ? null : "Type lunch_dinner, lunch or none") })) as "lunch_dinner" | "lunch" | "none";
  const extra = await ask("Anything else the planner should know (optional)", { def: "" });
  const assistant = (await ask("Which chatbot will you plan with: claude or chatgpt", { def: "claude", validate: (v) => (/^(claude|chatgpt)$/.test(v) ? null : "Type claude or chatgpt") })) as "claude" | "chatgpt";
  closeAsk();

  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "trip";
  const tripId = `t_${slug}_${randomBytes(2).toString("hex")}`;
  const input: TripInput = TripInputSchema.parse({
    format: "trip-input",
    version: 1,
    instructionsVersion: buildInstructions({ assistant }).version,
    tripId,
    name,
    timeZone,
    startDate,
    endDate,
    locations,
    stays,
    days,
    places,
    prefs: { travel: "drive", transitMinSavingMin: 20, transitMinSavingPct: 25, pace, bufferMin: { relaxed: 20, balanced: 10, packed: 5 }[pace], meals, ...(extra ? { extra } : {}) },
  });

  mkdirSync("briefs", { recursive: true });
  const tripFile = `briefs/${tripId}.trip.json`;
  writeFileSync(tripFile, JSON.stringify({ input }, null, 2) + "\n");
  writeFileSync(`briefs/planning-instructions-${assistant}.md`, buildInstructions({ assistant }).markdown);
  writeFileSync(`briefs/${tripId}-brief-data-only.md`, buildBrief(input, { mode: "data", assistant }));
  writeFileSync(`briefs/${tripId}-brief-full-${assistant}.md`, buildBrief(input, { mode: "full", assistant }));

  console.log(`\n=== Trip created: ${name} (${days.length} days, ${places.length} places) ===`);
  for (const d of days) {
    const s = locations.find((l) => l.id === d.startId)!.name, e = locations.find((l) => l.id === d.endId)!.name;
    console.log(`  ${fmtDate(d.date)}: ${s}${s === e ? " (loop)" : ` → ${e}`}`);
  }
  console.log(`\nFiles (private, never committed):
  ${tripFile}                       ← your trip data
  briefs/planning-instructions-${assistant}.md   ← save once in your ${assistant === "claude" ? "Claude" : "ChatGPT"} Project
  briefs/${tripId}-brief-data-only.md     ← paste into a new chat in that Project
  briefs/${tripId}-brief-full-${assistant}.md   ← or paste this into any chat (no Project needed)

Next: plan in the chat, save the final reply as briefs/${tripId}.plan.md, then:
  npm run check-reply -- briefs/${tripId}.plan.md ${tripFile}
  npm run publish-trip -- briefs/${tripId}.plan.md ${tripFile} --target https://trip-planner-seven-wine.vercel.app`);
}

main().catch((e: unknown) => {
  console.error(`\n✗ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
