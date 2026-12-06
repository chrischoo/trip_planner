// C15 Routing provider: keyless OSRM-compatible public servers (PRD §18.2). Fallback chain; polite usage.
import type { Pt } from "../../geo/polyline";

export const OSRM_SERVERS = [
  { id: "osrm-fossgis", base: "https://routing.openstreetmap.de/routed-car" },
  { id: "osrm-demo", base: "https://router.project-osrm.org" },
] as const;

const USER_AGENT = "trip-planner/0.1 (personal low-volume itinerary app; https://github.com/chrischoo/trip_planner)";

export type RouteResult = {
  provider: string;
  polyline: string; // encoded, full detail
  legs: { min: number; km: number }[]; // free-flow
  snapMetres: number[]; // distance from each input point to the road
};

type Fetch = typeof fetch;

export async function route(points: Pt[], opts: { fetchImpl?: Fetch } = {}): Promise<RouteResult> {
  const f = opts.fetchImpl ?? fetch;
  const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  const errors: string[] = [];
  for (const s of OSRM_SERVERS) {
    try {
      const res = await f(`${s.base}/route/v1/driving/${coords}?overview=full&geometries=polyline&steps=false`, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as {
        code: string;
        routes?: { geometry: string; legs: { duration: number; distance: number }[] }[];
        waypoints?: { distance: number }[];
      };
      if (j.code !== "Ok" || !j.routes?.[0]) throw new Error(j.code);
      return {
        provider: s.id,
        polyline: j.routes[0].geometry,
        legs: j.routes[0].legs.map((l) => ({ min: Math.round(l.duration / 60), km: Math.round(l.distance / 100) / 10 })),
        snapMetres: (j.waypoints ?? []).map((w) => Math.round(w.distance)),
      };
    } catch (e) {
      errors.push(`${s.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(`All routing servers failed (${errors.join("; ")})`);
}

/** Distance from a point to the nearest drivable road (far-from-road check, D18). */
export async function nearest(point: Pt, opts: { fetchImpl?: Fetch } = {}): Promise<{ roadDistanceM: number }> {
  const f = opts.fetchImpl ?? fetch;
  const errors: string[] = [];
  for (const s of OSRM_SERVERS) {
    try {
      const res = await f(`${s.base}/nearest/v1/driving/${point.lng.toFixed(6)},${point.lat.toFixed(6)}?number=1`, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { code: string; waypoints?: { distance: number }[] };
      if (j.code !== "Ok" || !j.waypoints?.[0]) throw new Error(j.code);
      return { roadDistanceM: Math.round(j.waypoints[0].distance) };
    } catch (e) {
      errors.push(`${s.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(`All routing servers failed (${errors.join("; ")})`);
}
