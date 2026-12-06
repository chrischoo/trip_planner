// C13 Snapshot builder (PRD §14.3, D7, INV-2). Pure.
// Turns a validated plan + trip data + routed lines into the ViewerSnapshot — the only data viewers ever receive.
// Fails closed: throws if a hotel/location name appears in shared text, or if the result isn't a valid snapshot.
import { fmtDate, weekdayOf } from "../format";
import { decodePolyline, encodePolyline, metresBetween, trimEnds, type Pt } from "../geo/polyline";
import { mentionedLocationNames } from "../import/check";
import type { TripInput } from "../schemas/trip-input";
import type { TripPlan } from "../schemas/trip-plan";
import { VIEWER_SNAPSHOT_VERSION, ViewerSnapshotSchema, type ViewerSnapshot } from "../schemas/viewer-snapshot";

const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const TRIM_METRES = 1000;
const MIN_BASE_OFFSET_METRES = 400;

/** Deterministic per-trip, per-location offset in degrees (±0.004 ≈ ±450 m), so approximate points don't sit on a grid. */
function offset(seed: string): { dLat: number; dLng: number } {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const a = (h & 0xffff) / 0xffff, b = (h >>> 16) / 0xffff;
  return { dLat: (a - 0.5) * 0.008, dLng: (b - 0.5) * 0.008 };
}

/** Approximate position: ~1 km grid + per-trip offset, never closer than 400 m to the real point. */
export function approximate(p: Pt, seed: string): Pt {
  const round4 = (q: Pt): Pt => ({ lat: Number(q.lat.toFixed(4)), lng: Number(q.lng.toFixed(4)) });
  const o = offset(seed);
  let q = round4({ lat: Math.round(p.lat * 100) / 100 + o.dLat, lng: Math.round(p.lng * 100) / 100 + o.dLng });
  // Checked after rounding. Too close to the real point: push directly away from it to a fixed 450 m.
  if (metresBetween(p, q) < MIN_BASE_OFFSET_METRES) {
    const mPerDegLat = 111_320, mPerDegLng = 111_320 * Math.cos((p.lat * Math.PI) / 180);
    let dx = (q.lng - p.lng) * mPerDegLng, dy = (q.lat - p.lat) * mPerDegLat;
    if (Math.hypot(dx, dy) === 0) { dx = 1; dy = 0; }
    const len = Math.hypot(dx, dy), target = MIN_BASE_OFFSET_METRES + 50;
    q = round4({ lat: p.lat + ((dy / len) * target) / mPerDegLat, lng: p.lng + ((dx / len) * target) / mPerDegLng });
  }
  return q;
}

export type DayRoutes = Record<string, { polyline: string } | undefined>;

export function buildSnapshot(args: {
  input: TripInput;
  plan: TripPlan;
  routes: DayRoutes; // full (untrimmed) encoded polylines per date
  title?: string;
  publishedAt: string;
}): ViewerSnapshot {
  const { input, plan, routes } = args;
  const leaked = mentionedLocationNames(plan, input);
  if (leaked.length) throw new Error(`Shared text mentions ${leaked.map((n) => `"${n}"`).join(", ")}; remove hotel names before publishing.`);

  const loc = new Map(input.locations.map((l) => [l.id, l]));
  const stayNights = (id: string) => input.stays.filter((s) => s.locationId === id);

  // Bases: one per start/end location actually used, labelled without names.
  const baseIds = [...new Set(plan.days.flatMap((d) => [d.startPlaceId, d.endPlaceId]))];
  const hotels = baseIds.filter((id) => stayNights(id).length);
  const bases = baseIds.map((id) => {
    const l = loc.get(id)!;
    const stays = stayNights(id);
    let label: string;
    if (stays.length) {
      const from = stays[0].checkIn, to = stays.at(-1)!.checkOut;
      label = hotels.length > 1 ? `Base (${fmtDate(from)} – ${fmtDate(to)})` : "Base";
    } else {
      const ends = plan.days.filter((d) => d.endPlaceId === id).map((d) => d.date);
      const starts = plan.days.filter((d) => d.startPlaceId === id).map((d) => d.date);
      label = ends.length ? `End point (${fmtDate(ends[0])})` : `Start point (${fmtDate(starts[0])})`;
    }
    const a = approximate(l, `${input.tripId}:${id}`);
    return { label, approxLat: a.lat, approxLng: a.lng };
  });

  const placeById = new Map<string, { name: string; lat: number; lng: number; googleMapsUrl?: string; arrival?: { name: string; lat: number; lng: number } }>();
  for (const p of input.places) placeById.set(p.id, p);
  for (const p of plan.newPlaces) placeById.set(p.id, p);
  const info = new Map(plan.placeInfo.map((i) => [i.placeId, i]));

  const days = plan.days.map((d) => {
    const start = loc.get(d.startPlaceId)!, end = loc.get(d.endPlaceId)!;
    const full = routes[d.date]?.polyline;
    const trimmed = full ? encodePolyline(trimEnds(decodePolyline(full), start, end, TRIM_METRES)) : "";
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
      polyline: trimmed,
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
