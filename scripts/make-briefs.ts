// Usage: npm run briefs [-- path/to/trip-input.json]
// Writes the Planning Instructions (one per assistant) and briefs for a trip into ./briefs/ (git-ignored:
// real trips contain hotel details). Defaults to the sample trip in tests/fixtures/sample-trip-input.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildBrief, buildInstructions, wordCount } from "../lib/brief/build";
import { TripInputSchema } from "../lib/schemas/trip-input";

const file = process.argv[2] ?? "tests/fixtures/sample-trip-input.json";
const raw = JSON.parse(readFileSync(file, "utf8"));
const input = TripInputSchema.parse(raw.input ?? raw);

mkdirSync("briefs", { recursive: true });
const out: [string, string][] = [];
for (const assistant of ["claude", "chatgpt"] as const) {
  out.push([`briefs/planning-instructions-${assistant}.md`, buildInstructions({ assistant }).markdown]);
}
out.push([`briefs/${input.tripId}-brief-data-only.md`, buildBrief(input, { mode: "data", assistant: "claude" })]);
out.push([`briefs/${input.tripId}-brief-full-claude.md`, buildBrief(input, { mode: "full", assistant: "claude" })]);
out.push([`briefs/${input.tripId}-brief-full-chatgpt.md`, buildBrief(input, { mode: "full", assistant: "chatgpt" })]);
for (const [path, text] of out) {
  writeFileSync(path, text);
  console.log(`${path}  (${wordCount(text)} words)`);
}
