// C13 snapshot builder + C18 nav links: PRD §14.3, §15.1, INV-2, Appendix C F22/F23.
import { describe, expect, it } from "vitest";
import sample from "../fixtures/sample-trip-input.json";
import { decodePolyline, encodePolyline, metresBetween } from "../../lib/geo/polyline";
import { viewerDayLinks } from "../../lib/nav/google";
import { TripInputSchema } from "../../lib/schemas/trip-input";
import { TripPlanSchema, type TripPlan } from "../../lib/schemas/trip-plan";
import { ViewerSnapshotSchema } from "../../lib/schemas/viewer-snapshot";
import { approximate, buildSnapshot, TRIM_METRES } from "../../lib/snapshot/build";

const input = TripInputSchema.parse(sample.input);
const h1 = input.locations[0], h2 = input.locations[1];
const P = (id: string) => input.places.find((p) => p.id === id)!;

const plan: TripPlan = TripPlanSchema.parse({
  format: "trip-plan", version: 1, tripId: input.tripId,
  summary: "City first, then the lake on the transfer day.",
  placeInfo: [
    { placeId: "p3", hours: { mon: "closed", sun: "06:00-22:00" }, hoursSource: "test" },
    { placeId: "p7", arrival: { name: "Lakeshore jump-off", lat: 14.0913, lng: 121.0114 } },
  ],
  days: [
    { date: "2026-12-20", startPlaceId: "h1", endPlaceId: "h1", depart: "09:00", returnArrive: "15:00",
      stops: [{ placeId: "p3", arrive: "10:00", depart: "11:30", travelFromPrevMin: 60, mode: "drive", note: "Back to the hotel after." }] },
    { date: "2026-12-23", startPlaceId: "h1", endPlaceId: "h2", depart: "09:00", returnArrive: "17:00",
      stops: [{ placeId: "p7", arrive: "11:00", depart: "14:00", travelFromPrevMin: 120, mode: "drive" }] },
  ],
});

// A route line that starts and ends exactly at the hotels (what OSRM returns).
const line = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  encodePolyline(Array.from({ length: 41 }, (_, i) => ({ lat: a.lat + ((b.lat - a.lat) * i) / 40, lng: a.lng + ((b.lng - a.lng) * i) / 40 })));
const routes = {
  "2026-12-20": { polyline: line(h1, P("p3")) + "" },
  "2026-12-23": { polyline: line(h1, h2) },
};
const snap = () => buildSnapshot({ input, plan, routes, publishedAt: "2026-12-07T10:00:00.000Z" });

describe("viewer snapshot hides hotels (INV-2)", () => {
  it("contains no hotel names or exact hotel coordinates", () => {
    const json = JSON.stringify(snap());
    for (const l of input.locations) {
      expect(json).not.toContain(l.name.split(" (")[0]);
      expect(json).not.toContain(String(l.lat));
      expect(json).not.toContain(String(l.lng));
    }
  });

  it("approximate bases are at least 400 m from the real hotel and labelled without names", () => {
    const s = snap();
    expect(s.bases.map((b) => b.label)).toEqual(["Base (Sun, Dec 20 – Wed, Dec 23)", "Base (Wed, Dec 23 – Fri, Dec 25)"]);
    for (const [i, l] of [h1, h2].entries()) {
      expect(metresBetween(l, { lat: s.bases[i].approxLat, lng: s.bases[i].approxLng })).toBeGreaterThanOrEqual(400);
    }
    expect(approximate(h1, "x")).toEqual(approximate(h1, "x")); // deterministic
    // Property check across many seeds and locations: always ≥ 400 m (rounding to 4 dp costs < 10 m).
    for (let i = 0; i < 2000; i++) {
      const p = { lat: 14 + (i % 97) / 1000, lng: 121 + (i % 89) / 1000 };
      expect(metresBetween(p, approximate(p, `seed-${i}`))).toBeGreaterThanOrEqual(400);
    }
  });

  it("route lines are trimmed ~1 km from both hotels, including transfer days", () => {
    for (const d of snap().days) {
      const pts = decodePolyline(d.polyline);
      expect(pts.length).toBeGreaterThan(0);
      for (const p of pts) {
        expect(metresBetween(p, h1)).toBeGreaterThanOrEqual(TRIM_METRES - 5);
        if (d.transfer) expect(metresBetween(p, h2)).toBeGreaterThanOrEqual(TRIM_METRES - 5);
      }
    }
  });

  it("fails closed when shared text names a hotel", () => {
    const leaky = structuredClone(plan);
    leaky.days[0].notes = "Meet in the lobby of Hotel A at 9.";
    expect(() => buildSnapshot({ input, plan: leaky, routes, publishedAt: "2026-12-07T10:00:00.000Z" })).toThrow(/Hotel A/);
  });

  it("the strict schema rejects any extra (planner-only) field", () => {
    const s = snap() as unknown as Record<string, unknown>;
    expect(ViewerSnapshotSchema.safeParse({ ...s, hotelName: "x" }).success).toBe(false);
  });
});

describe("stops", () => {
  it("use the arrival point when one is set, and that day's hours", () => {
    const s = snap();
    const taal = s.days[1].stops[0];
    expect(taal).toMatchObject({ name: "Taal Lake", lat: 14.0913, lng: 121.0114, arrivalName: "Lakeshore jump-off" });
    expect(s.days[0].stops[0]).toMatchObject({ name: "Rizal Park", hours: "06:00-22:00" }); // Dec 20, 2026 is a Sunday
    expect(s.days[1].transfer).toBe(true);
  });
});

describe("viewer navigation links (C18)", () => {
  const stops = [1, 2, 3, 4, 5].map((i) => ({ lat: 14 + i / 10, lng: 121 }));
  it("have no origin on the first leg and never include a hotel", () => {
    const [first] = viewerDayLinks(stops.slice(0, 2));
    expect(first.url).not.toContain("origin=");
    expect(first.url).toContain("destination=14.2%2C121");
    expect(first.url).toContain("waypoints=14.1%2C121");
  });
  it("split into joined-up legs beyond the waypoint limit", () => {
    const links = viewerDayLinks(stops, 3);
    expect(links.map((l) => l.label)).toEqual(["Leg 1", "Leg 2"]);
    expect(links[1].url).toContain("origin=14.4%2C121");
    expect(links[1].url).toContain("destination=14.5%2C121");
  });
});
