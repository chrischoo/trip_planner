// M0 spike (PRD §12.1, §18.2, §20): keyless OSRM routing for real day routes built from the first trip's places.
// Calls each public server politely (≥ 1.1 s apart, identifying User-Agent). Used locally and by the
// temporary preview-only route app/api/spike/routing (removed before merge).
//
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/spikes/routing-check.ts
import fixtures from "../../tests/fixtures/google-links.json" with { type: "json" };

type Pt = { name: string; lat: number; lng: number };
const P = Object.fromEntries(fixtures.links.map((l) => [l.name, { name: l.name, lat: l.lat, lng: l.lng }])) as Record<string, Pt>;

// Stand-in start point (no real hotel): Quezon Memorial Circle.
export const DAYS: { label: string; stops: Pt[] }[] = [
  {
    label: "Metro Manila loop",
    stops: [P["Quezon Memorial Circle"], P["La Mesa Watershed"], P["Rizal Park"], P["Venice Grand Canal Mall"], P["Las Piñas-Parañaque Wetland Park"], P["Quezon Memorial Circle"]],
  },
  {
    label: "Laguna / Batangas loop (incl. lake + island points)",
    stops: [P["Quezon Memorial Circle"], P["Makiling Forest Reserve Laguna"], P["Taal Lake"], P["Talim Island"], P["Quezon Memorial Circle"]],
  },
];

export const PROVIDERS = [
  { id: "osrm-fossgis", base: "https://routing.openstreetmap.de/routed-car/route/v1/driving/" },
  { id: "osrm-demo", base: "https://router.project-osrm.org/route/v1/driving/" },
];

const USER_AGENT = "trip-planner/0.1 (personal low-volume itinerary app; https://github.com/chrischoo/trip_planner)";
/** A stop whose nearest road is further than this is flagged "no road route / snapped far" (PRD §19). */
export const SNAP_WARN_METRES = 500;

export type LegResult = { from: string; to: string; minutes: number; km: number };
export type DayResult = {
  provider: string;
  day: string;
  ok: boolean;
  httpStatus?: number;
  ms: number;
  totalMinutes?: number;
  totalKm?: number;
  legs?: LegResult[];
  snapped?: { name: string; metres: number }[];
  polylineChars?: number;
  error?: string;
};

export async function routeDay(provider: (typeof PROVIDERS)[number], day: (typeof DAYS)[number]): Promise<DayResult> {
  const coords = day.stops.map((s) => `${s.lng},${s.lat}`).join(";");
  const url = `${provider.base}${coords}?overview=full&geometries=polyline&steps=false`;
  const t0 = performance.now();
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
    const ms = Math.round(performance.now() - t0);
    if (!res.ok) return { provider: provider.id, day: day.label, ok: false, httpStatus: res.status, ms, error: (await res.text()).slice(0, 200) };
    const j = (await res.json()) as {
      code: string;
      routes?: { duration: number; distance: number; geometry: string; legs: { duration: number; distance: number }[] }[];
      waypoints?: { distance: number }[];
      message?: string;
    };
    if (j.code !== "Ok" || !j.routes?.[0]) return { provider: provider.id, day: day.label, ok: false, httpStatus: res.status, ms, error: `${j.code}: ${j.message ?? ""}` };
    const r = j.routes[0];
    return {
      provider: provider.id,
      day: day.label,
      ok: true,
      httpStatus: res.status,
      ms,
      totalMinutes: Math.round(r.duration / 60),
      totalKm: Math.round(r.distance / 100) / 10,
      legs: r.legs.map((l, i) => ({ from: day.stops[i].name, to: day.stops[i + 1].name, minutes: Math.round(l.duration / 60), km: Math.round(l.distance / 100) / 10 })),
      snapped: (j.waypoints ?? []).map((w, i) => ({ name: day.stops[i].name, metres: Math.round(w.distance) })),
      polylineChars: r.geometry.length,
    };
  } catch (e) {
    return { provider: provider.id, day: day.label, ok: false, ms: Math.round(performance.now() - t0), error: e instanceof Error ? e.message : String(e) };
  }
}

export async function runAll(): Promise<DayResult[]> {
  const out: DayResult[] = [];
  for (const p of PROVIDERS) {
    for (const d of DAYS) {
      out.push(await routeDay(p, d));
      await new Promise((r) => setTimeout(r, 1_100)); // ≤ 1 request/second per public server policy
    }
  }
  return out;
}

export function printResults(results: DayResult[]) {
  for (const r of results) {
    console.log(`\n[${r.provider}] ${r.day}: ${r.ok ? "OK" : "FAILED"} (HTTP ${r.httpStatus ?? "-"}, ${r.ms} ms)`);
    if (!r.ok) { console.log(`  error: ${r.error}`); continue; }
    console.log(`  total ${r.totalMinutes} min free-flow, ${r.totalKm} km, polyline ${r.polylineChars} chars`);
    for (const l of r.legs ?? []) console.log(`  ${l.from} → ${l.to}: ${l.minutes} min, ${l.km} km`);
    for (const s of r.snapped ?? []) if (s.metres > SNAP_WARN_METRES) console.log(`  ⚠ ${s.name}: nearest road ${s.metres} m away`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runAll().then(printResults);
}
