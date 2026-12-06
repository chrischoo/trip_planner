// C13 snapshot builder + C18 nav links: PRD §14.3, §15.1, D20, INV-2, Appendix C F22/F23.
import { describe, expect, it } from "vitest";
import sample from "../fixtures/sample-trip-input.json";
import { encodePolyline } from "../../lib/geo/polyline";
import { dayLinks } from "../../lib/nav/google";
import { TripInputSchema, type TripInput } from "../../lib/schemas/trip-input";
import { TripPlanSchema, type TripPlan } from "../../lib/schemas/trip-plan";
import { ViewerSnapshotSchema } from "../../lib/schemas/viewer-snapshot";
import { buildSnapshot, displayName } from "../../lib/snapshot/build";

// Sample trip with a non-hotel end point on the last day (like an airport).
const base = TripInputSchema.parse(sample.input);
const input: TripInput = {
  ...base,
  locations: [...base.locations, { id: "h3", name: "Example Airport Terminal 1 (confirm terminal)", lat: 14.51, lng: 121.01 }],
  days: base.days.map((d) => (d.date === "2026-12-25" ? { ...d, endId: "h3", endTime: "13:30" } : d)),
};
const P = (id: string) => input.places.find((p) => p.id === id)!;
const [h1, h2, h3] = input.locations;

const plan: TripPlan = TripPlanSchema.parse({
  format: "trip-plan", version: 1, tripId: input.tripId,
  summary: "City first, then the lake on the transfer day.",
  placeInfo: [
    { placeId: "p3", hours: { mon: "closed", sun: "06:00-22:00" }, hoursSource: "test" },
    { placeId: "p7", arrival: { name: "Lakeshore jump-off", lat: 14.0913, lng: 121.0114 } },
  ],
  days: [
    { date: "2026-12-20", startPlaceId: "h1", endPlaceId: "h1", depart: "09:00", returnArrive: "15:00",
      stops: [{ placeId: "p3", arrive: "10:00", depart: "11:30", travelFromPrevMin: 60, mode: "drive" }] },
    { date: "2026-12-23", startPlaceId: "h1", endPlaceId: "h2", depart: "09:00", returnArrive: "17:00",
      stops: [{ placeId: "p7", arrive: "11:00", depart: "14:00", travelFromPrevMin: 120, mode: "drive" }] },
    { date: "2026-12-25", startPlaceId: "h2", endPlaceId: "h3", depart: "09:00", returnArrive: "13:30",
      stops: [{ placeId: "p5", arrive: "10:00", depart: "12:00", travelFromPrevMin: 60, mode: "drive" }] },
  ],
});
const line = (...pts: { lat: number; lng: number }[]) => encodePolyline(pts);
const routes = {
  "2026-12-20": { polyline: line(h1, P("p3"), h1) },
  "2026-12-23": { polyline: line(h1, P("p7"), h2) },
  "2026-12-25": { polyline: line(h2, P("p5"), h3) },
};
const snap = () => buildSnapshot({ input, plan, routes, publishedAt: "2026-12-07T10:00:00.000Z" });

describe("start and end points are shown (D20)", () => {
  it("hotels and other points appear by name and exact location", () => {
    expect(snap().bases).toEqual([
      { name: "Hotel A", kind: "hotel", lat: h1.lat, lng: h1.lng },
      { name: "Hotel B", kind: "hotel", lat: h2.lat, lng: h2.lng },
      { name: "Example Airport Terminal 1", kind: "point", lat: 14.51, lng: 121.01 },
    ]);
  });

  it("days reference their start and end points; the last day ends at the airport", () => {
    const s = snap();
    const last = s.days.at(-1)!;
    expect(s.bases[last.startBase].name).toBe("Hotel B");
    expect(s.bases[last.endBase].name).toBe("Example Airport Terminal 1");
    expect(last.transfer).toBe(true);
    expect(s.days[0].startBase).toBe(s.days[0].endBase);
  });

  it("keeps the full route line, start to end", () => {
    expect(snap().days[0].polyline).toBe(routes["2026-12-20"].polyline);
  });

  it("drops the planner's parenthetical notes from point names", () => {
    expect(displayName("Example Airport Terminal 1 (confirm terminal)")).toBe("Example Airport Terminal 1");
    expect(displayName("Hotel A")).toBe("Hotel A");
  });
});

describe("viewer snapshot allow-list (INV-2)", () => {
  it("never contains planner-only data", () => {
    const json = JSON.stringify(snap());
    for (const k of ["unscheduled", "questions", "placeInfo", "newPlaces", "roadDistanceM", "mustDo", "stays"]) expect(json).not.toContain(`"${k}"`);
  });
  it("the strict schema rejects any extra field", () => {
    const s = snap() as unknown as Record<string, unknown>;
    expect(ViewerSnapshotSchema.safeParse({ ...s, questions: ["x"] }).success).toBe(false);
  });
});

describe("stops", () => {
  it("use the arrival point when one is set, and that day's hours", () => {
    const s = snap();
    expect(s.days[1].stops[0]).toMatchObject({ name: "Taal Lake", lat: 14.0913, lng: 121.0114, arrivalName: "Lakeshore jump-off" });
    expect(s.days[0].stops[0]).toMatchObject({ name: "Rizal Park", hours: "06:00-22:00" }); // Dec 20, 2026 is a Sunday
  });
});

describe("Navigate the day (C18, D20)", () => {
  const H = { lat: 14.6, lng: 121.05 }, A = { lat: 14.51, lng: 121.01 };
  const stops = [1, 2, 3, 4, 5].map((i) => ({ lat: 14 + i / 10, lng: 121 }));
  it("starts at the start point, visits the stops in order, and ends at the end point", () => {
    const [l] = dayLinks(H, stops.slice(0, 2), A);
    expect(l.label).toBe("Navigate the day");
    expect(l.url).toContain("origin=14.6%2C121.05");
    expect(l.url).toContain("waypoints=14.1%2C121%7C14.2%2C121");
    expect(l.url).toContain("destination=14.51%2C121.01");
  });
  it("splits into joined-up legs beyond 3 waypoints", () => {
    const links = dayLinks(H, stops, H);
    expect(links.map((l) => l.label)).toEqual(["Leg 1 of 2", "Leg 2 of 2"]);
    expect(links[0].url).toContain("destination=14.4%2C121"); // H → s1,s2,s3 → s4
    expect(links[1].url).toContain("origin=14.4%2C121");
    expect(links[1].url).toContain("destination=14.6%2C121.05"); // s4 → s5 → H
  });
});
