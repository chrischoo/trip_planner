// C13 Snapshot builder (PRD §14.3, D20, INV-2). Pure.
// Turns a validated plan + trip data + routed lines into the ViewerSnapshot — the only data viewers ever receive.
// Since D20 the hotel and other start/end points (e.g. the airport) are shown by name and exact location, and route
// lines run the whole way from the start point to the end point.
import { weekdayOf } from "../format";
import type { TripInput } from "../schemas/trip-input";
import type { TripPlan } from "../schemas/trip-plan";
import { VIEWER_SNAPSHOT_VERSION, ViewerSnapshotSchema, type ViewerSnapshot } from "../schemas/viewer-snapshot";

const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Display name of a start/end point: planner's notes in a trailing "(…)" are dropped. */
export function displayName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
}

export type DayRoutes = Record<string, { polyline: string } | undefined>;

export function buildSnapshot(args: {
  input: TripInput;
  plan: TripPlan;
  routes: DayRoutes; // encoded polylines per date, start point → stops → end point
  title?: string;
  publishedAt: string;
}): ViewerSnapshot {
  const { input, plan, routes } = args;
  const loc = new Map(input.locations.map((l) => [l.id, l]));
  const isHotel = (id: string) => input.stays.some((s) => s.locationId === id);

  const baseIds = [...new Set(plan.days.flatMap((d) => [d.startPlaceId, d.endPlaceId]))];
  const bases = baseIds.map((id) => {
    const l = loc.get(id)!;
    return { name: displayName(l.name), kind: isHotel(id) ? ("hotel" as const) : ("point" as const), lat: l.lat, lng: l.lng };
  });

  const placeById = new Map<string, { name: string; lat: number; lng: number; googleMapsUrl?: string; arrival?: { name: string; lat: number; lng: number } }>();
  for (const p of input.places) placeById.set(p.id, p);
  for (const p of plan.newPlaces) placeById.set(p.id, p);
  const info = new Map(plan.placeInfo.map((i) => [i.placeId, i]));

  const days = plan.days.map((d) => {
    const wk = WEEKDAY_KEYS[weekdayOf(d.date)];
    const stops = d.stops.map((s, i) => {
      const p = placeById.get(s.placeId)!;
      const pi = info.get(s.placeId);
      const arrival = p.arrival ?? pi?.arrival;
      const hours = pi?.hours?.[wk];
      return {
        n: i + 1,
        name: p.name,
        lat: arrival?.lat ?? p.lat,
        lng: arrival?.lng ?? p.lng,
        ...(arrival ? { arrivalName: arrival.name } : {}),
        arrive: s.arrive,
        depart: s.depart,
        ...(s.note ? { note: s.note } : {}),
        ...(hours ? { hours, ...(pi?.hoursSource ? { hoursSource: pi.hoursSource } : {}) } : {}),
        ...(p.googleMapsUrl ? { googleMapsUrl: p.googleMapsUrl } : {}),
        legFromPrev: { min: s.travelFromPrevMin, mode: s.mode },
      };
    });
    return {
      date: d.date,
      ...(d.title ? { title: d.title } : {}),
      ...(d.notes ? { notes: d.notes } : {}),
      depart: d.depart,
      arriveEnd: d.returnArrive,
      startBase: baseIds.indexOf(d.startPlaceId),
      endBase: baseIds.indexOf(d.endPlaceId),
      transfer: d.startPlaceId !== d.endPlaceId,
      polyline: routes[d.date]?.polyline ?? "",
      stops,
    };
  });

  return ViewerSnapshotSchema.parse({
    schemaVersion: VIEWER_SNAPSHOT_VERSION,
    title: args.title ?? input.name,
    startDate: plan.days[0]?.date ?? input.startDate,
    endDate: plan.days.at(-1)?.date ?? input.endDate,
    timeZone: input.timeZone,
    ...(plan.summary ? { summary: plan.summary } : {}),
    publishedAt: args.publishedAt,
    bases,
    days,
  });
}
