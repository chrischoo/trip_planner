// Encoded polyline (precision 5, Google/OSRM format) and distances. Pure.
export type Pt = { lat: number; lng: number };

export function decodePolyline(str: string, precision = 5): Pt[] {
  const factor = 10 ** precision;
  const out: Pt[] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lng += delta;
    }
    out.push({ lat: lat / factor, lng: lng / factor });
  }
  return out;
}

export function encodePolyline(points: Pt[], precision = 5): string {
  const factor = 10 ** precision;
  let out = "", pLat = 0, pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; }
    return s + String.fromCharCode(n + 63);
  };
  for (const p of points) {
    const lat = Math.round(p.lat * factor), lng = Math.round(p.lng * factor);
    out += enc(lat - pLat) + enc(lng - pLng);
    pLat = lat; pLng = lng;
  }
  return out;
}

export function metresBetween(a: Pt, b: Pt): number {
  const R = 6371000, toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Drop leading points within `metres` of `start` and trailing points within `metres` of `end` (hides hotels, §14.3). */
export function trimEnds(points: Pt[], start: Pt, end: Pt, metres: number): Pt[] {
  let a = 0, b = points.length - 1;
  while (a <= b && metresBetween(points[a], start) < metres) a++;
  while (b >= a && metresBetween(points[b], end) < metres) b--;
  return points.slice(a, b + 1);
}
