// C18 Navigation link builder (PRD §15.1, D20). Pure, keyless Google Maps URLs.
import type { Pt } from "../geo/polyline";

const BASE = "https://www.google.com/maps/dir/?api=1";
const ll = (p: Pt) => `${p.lat},${p.lng}`;

/** Directions from the viewer's current location to one point. */
export function stopLink(p: Pt): string {
  return `${BASE}&destination=${encodeURIComponent(ll(p))}&travelmode=driving`;
}

/**
 * The whole day: start point → every stop in order → end point (D20).
 * Google limits waypoints (about 3 on mobile browsers), so long days are split into joined-up legs:
 * each leg starts where the previous one ended.
 */
export function dayLinks(start: Pt, stops: Pt[], end: Pt, maxWaypoints = 3): { label: string; url: string }[] {
  const pts = [start, ...stops, end];
  const out: { label: string; url: string }[] = [];
  let i = 0;
  while (i < pts.length - 1) {
    const last = Math.min(i + maxWaypoints + 1, pts.length - 1);
    const wps = pts.slice(i + 1, last);
    let url = `${BASE}&origin=${encodeURIComponent(ll(pts[i]))}&destination=${encodeURIComponent(ll(pts[last]))}`;
    if (wps.length) url += `&waypoints=${encodeURIComponent(wps.map(ll).join("|"))}`;
    out.push({ label: "", url: `${url}&travelmode=driving` });
    i = last;
  }
  return out.map((l, k) => ({ ...l, label: out.length > 1 ? `Leg ${k + 1} of ${out.length}` : "Navigate the day" }));
}
