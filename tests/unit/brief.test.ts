// C07 / C17 tests: PRD §9, §9.1, §9.2, §10, INV-11, Appendix C (F11, F30).
import { describe, expect, it } from "vitest";
import sample from "../fixtures/sample-trip-input.json";
import { buildBrief, buildInstructions, wordCount } from "../../lib/brief/build";
import { EXAMPLE_TRIP_PLAN } from "../../lib/brief/instructions/example";
import { TripInputSchema, type TripInput } from "../../lib/schemas/trip-input";
import { TripPlanSchema } from "../../lib/schemas/trip-plan";

const input = TripInputSchema.parse(sample.input);
const assistants = ["claude", "chatgpt", "other"] as const;

/** INV-11: things that must never appear in text given to the planning chatbot. */
const DENY = [
  /PRD/,
  /§/,
  /vercel/i,
  /APP_BASE_URL|SESSION_SECRET|ADMIN_PASSCODE|BLOB_|EXPECTED_BLOB/,
  /\/api\//,
  /\/trips\b/,
  /\/s\//,
  /localhost/,
  /AGENTS\.md|CLAUDE\.md|proxy\.ts/,
  /\bINV-\d/,
  /\bC\d{2}\b/,
  /github\.com/i,
];

function jsonBlocks(text: string): unknown[] {
  return [...text.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]));
}

describe("contract schemas", () => {
  it("the sample trip is a valid trip-input", () => {
    expect(TripInputSchema.safeParse(sample.input).success).toBe(true);
  });

  it("the instructions' worked example is a valid trip-plan", () => {
    const r = TripPlanSchema.safeParse(EXAMPLE_TRIP_PLAN);
    expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
  });

  it("rejects common chatbot mistakes with readable errors", () => {
    const bad = structuredClone(EXAMPLE_TRIP_PLAN) as Record<string, unknown> & { days: { depart: string; stops: { placeId: string }[] }[] };
    bad.days[0].depart = "9:00 AM";
    bad.days[0].stops[0].placeId = "Rizal Park";
    const r = TripPlanSchema.safeParse(bad);
    expect(r.success).toBe(false);
    const msgs = r.error!.issues.map((i) => i.message).join(" | ");
    expect(msgs).toMatch(/24-hour/);
    expect(msgs).toMatch(/Place ids look like/);
  });

  it("ignores unknown extra fields (forward compatible)", () => {
    const r = TripPlanSchema.parse({ ...EXAMPLE_TRIP_PLAN, mood: "excited" });
    expect(r).not.toHaveProperty("mood");
  });
});

describe("Planning Instructions (§9.1, F30)", () => {
  it.each(assistants)("%s: has the version header and core rules, and no forbidden content (INV-11)", (assistant) => {
    const { version, markdown } = buildInstructions({ assistant });
    expect(version).toBe(1);
    expect(markdown).toMatch(/^# Trip Planner: Planning Instructions v1/);
    for (const needle of ["source of truth", "don't encode them in the JSON yourself", "transfer", "roadDistanceM", "Don't guess", "Never put hotel names", "exactly one ```json", "trip-plan"]) {
      expect(markdown).toContain(needle);
    }
    for (const re of DENY) expect(markdown, String(re)).not.toMatch(re);
  });

  it("contains no trip data (no sample places or hotels)", () => {
    const { markdown } = buildInstructions({ assistant: "claude" });
    for (const p of [...input.places, ...input.locations]) expect(markdown).not.toContain(p.name);
  });

  it("names the right side panel per assistant and is otherwise identical", () => {
    const c = buildInstructions({ assistant: "claude" }).markdown;
    const g = buildInstructions({ assistant: "chatgpt" }).markdown;
    expect(c).toContain("not in an artifact");
    expect(g).toContain("not in canvas");
    expect(c.replace("an artifact", "X")).toBe(g.replace("canvas", "X"));
  });
});

describe("briefs (§9, §9.2, F11)", () => {
  it("data-only brief: version line, then the trip data exactly", () => {
    const b = buildBrief(input, { mode: "data", assistant: "claude" });
    expect(b).toContain("Expects Planning Instructions v1");
    const blocks = jsonBlocks(b);
    expect(blocks).toHaveLength(1);
    expect(TripInputSchema.parse(blocks[0])).toEqual(input);
  });

  it("full brief: instructions + trip data; the last JSON block is the trip data", () => {
    const b = buildBrief(input, { mode: "full", assistant: "chatgpt" });
    expect(b).toContain("Planning Instructions v1");
    const blocks = jsonBlocks(b);
    expect(blocks.at(-1)).toEqual(input);
  });

  it("refuses invalid trip data instead of producing a broken brief", () => {
    const broken = { ...input, startDate: "20/12/2026" } as unknown as TripInput;
    expect(() => buildBrief(broken, { mode: "data", assistant: "claude" })).toThrow();
  });

  it("stays under 4,000 words for 60 places (§9)", () => {
    const many: TripInput = {
      ...input,
      places: Array.from({ length: 60 }, (_, i) => ({
        id: `p${i + 1}`,
        name: `Example place number ${i + 1}`,
        lat: 14 + i / 100,
        lng: 121 + i / 100,
        googleMapsUrl: `https://www.google.com/maps/place/Example+${i + 1}/data=!3d14!4d121`,
        mustDo: i % 5 === 0,
        notes: "A short note about why this place matters to us.",
      })),
    };
    const words = wordCount(buildBrief(many, { mode: "full", assistant: "claude" }));
    expect(words).toBeLessThan(4000);
  });
});

describe("pre-publish hotel-name warnings (C08, §14.2)", async () => {
  const { checkPlan } = await import("../../lib/import/check");
  const { EXAMPLE_TRIP_PLAN } = await import("../../lib/brief/instructions/example");
  const base = TripPlanSchema.parse(EXAMPLE_TRIP_PLAN);
  const inp: TripInput = { ...input, tripId: "t_example", locations: [{ id: "h1", name: "Example Grand Bayview Plaza", lat: 14.62, lng: 121.05 }, { id: "h2", name: "Hotel B", lat: 14.1, lng: 120.9 }] };
  it("warns on a two-word piece of a hotel name, not on unrelated words", () => {
    const p = structuredClone(base);
    p.days[0].notes = "Bayview Plaza is a 15-min fallback. Manila Bay sunset later.";
    const { warnings } = checkPlan(p, inp);
    expect(warnings.some((w) => w.includes('"Bayview Plaza"'))).toBe(true);
    expect(warnings.some((w) => w.includes("Manila Bay"))).toBe(false);
  });
});
