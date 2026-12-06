// C18 Navigation link builder (PRD §15.1). Pure, keyless Google Maps URLs.
// Viewer links never include a hotel: no origin (Google uses the viewer's location), destination = last stop.
import type { Pt } from "../geo/polyline";

const BASE = "https://www.google.com/maps/dir/?api=1";
const ll = (p: Pt) => `${p.lat},${p.lng}`;

export function stopLink(p: Pt): string {
  return `${BASE}&destination=${encodeURIComponent(ll(p))}&travelmode=driving`;
}

/**
 * Viewer day links. Google limits waypoints (about 3 on mobile browsers), so long days are split into legs;
 * each later leg starts where the previous one ended.
 */
export function viewerDayLinks(stops: Pt[], maxWaypoints = 3): { label: string; url: string }[] {
  if (!stops.length) return [];
  const per = maxWaypoints + 1; // waypoints + destination
  const out: { label: string; url: string }[] = [];
  for (let i = 0; i < stops.length; i += per) {
    const chunk = stops.slice(i, i + per);
    const dest = chunk.at(-1)!;
    const wps = chunk.slice(0, -1);
    let url = BASE;
    if (i > 0) url += `&origin=${encodeURIComponent(ll(stops[i - 1]))}`;
    url += `&destination=${encodeURIComponent(ll(dest))}`;
    if (wps.length) url += `&waypoints=${encodeURIComponent(wps.map(ll).join("|"))}`;
    url += "&travelmode=driving";
    out.push({ label: stops.length > per ? `Leg ${out.length + 1}` : "Navigate the day", url });
  }
  return out;
}
