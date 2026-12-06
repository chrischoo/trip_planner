// Usage: npm run check-reply -- path/to/reply.md [path/to/trip-input.json]
// Checks a pasted chatbot reply against the trip-plan format and the trip data (uses lib/import, C08).
import { readFileSync } from "node:fs";
import { importReply } from "../lib/import/check";
import { TripInputSchema } from "../lib/schemas/trip-input";

const [replyFile, inputFile = "tests/fixtures/sample-trip-input.json"] = process.argv.slice(2);
if (!replyFile) {
  console.error("Usage: npm run check-reply -- reply.md [trip-input.json]");
  process.exit(2);
}
const rawInput = JSON.parse(readFileSync(inputFile, "utf8"));
const input = TripInputSchema.parse(rawInput.input ?? rawInput);
const r = importReply(readFileSync(replyFile, "utf8"), input);

if (!r.ok) {
  console.log(r.stage === "format" ? "✗ Format problems:" : "✗ " + r.errors[0]);
  if (r.stage === "format") for (const e of r.errors) console.log(`  - ${e}`);
  process.exit(1);
}
const { plan, problems, warnings } = r;
const scheduled = new Set(plan.days.flatMap((d) => d.stops.map((s) => s.placeId)));
console.log(problems.length ? "✗ Valid format, but reference problems:" : "✓ Valid trip-plan that matches the trip data");
for (const p of problems) console.log(`  - ${p}`);
for (const w of warnings) console.log(`  ⚠ ${w}`);
console.log(`  ${plan.days.length} days, ${scheduled.size} places scheduled, ${plan.newPlaces.length} added by the assistant, ${plan.placeInfo.filter((i) => i.arrival).length} arrival points suggested, ${plan.unscheduled.length} unscheduled`);
process.exit(problems.length ? 1 : 0);
