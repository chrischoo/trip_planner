// C06 Link parser (PRD §8). Pure: no I/O, runs in the browser and on the server (INV-3).
// Turns pasted Google Maps links (or plain text) into places, short links to expand, text searches, or rejections.
import type { LatLng, ParsedLink, ParsedPlace } from "../schemas/place-link";

const TRACKING_PARAMS = ["entry", "g_ep", "g_st", "shorturl", "coh", "skid"];
const PLACEHOLDER_NAME = "Pinned location";

function isGoogleMapsUrl(u: URL): boolean {
  const host = u.hostname.toLowerCase();
  if (/^maps\.google\.[a-z.]{2,6}$/.test(host)) return true;
  return /^(www\.)?google\.[a-z.]{2,6}$/.test(host) && u.pathname.startsWith("/maps");
}

function isShortLink(u: URL): boolean {
  const host = u.hostname.toLowerCase();
  return host === "maps.app.goo.gl" || (host === "goo.gl" && u.pathname.startsWith("/maps"));
}

function validLatLng(lat: number, lng: number): LatLng | null {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : null;
}

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";

/** Exact place coordinates from the data blob: !3d<lat>!4d<lng>. */
function placeCoords(href: string): LatLng | null {
  const m = href.match(new RegExp(`!3d${NUM}!4d${NUM}`));
  return m ? validLatLng(Number(m[1]), Number(m[2])) : null;
}

/** Map viewport centre: /@<lat>,<lng>,<zoom>z. NOT the place's location. */
function viewportCoords(pathname: string): LatLng | null {
  const m = pathname.match(new RegExp(`/@${NUM},${NUM}`));
  return m ? validLatLng(Number(m[1]), Number(m[2])) : null;
}

function latLngText(s: string): LatLng | null {
  const m = s.trim().match(new RegExp(`^${NUM}\\s*,\\s*${NUM}$`));
  return m ? validLatLng(Number(m[1]), Number(m[2])) : null;
}

function decodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg.replace(/\+/g, " ")).trim();
  } catch {
    return seg.replace(/\+/g, " ").trim();
  }
}

function featureId(href: string): string | undefined {
  return href.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1]?.toLowerCase();
}

/** Knowledge-graph ID: !16s%2Fg%2F… (URL-encoded) or !16z<base64> (decodes to e.g. "/m/05mxtw"). */
function kgId(href: string): string | undefined {
  const s = href.match(/!16s([^!?&]+)/)?.[1];
  if (s) {
    const v = decodeSegment(s);
    return v.startsWith("/") ? v : undefined;
  }
  const z = href.match(/!16z([A-Za-z0-9_\-+/=]+)/)?.[1];
  if (z) {
    try {
      const v = atob(z.replace(/-/g, "+").replace(/_/g, "/"));
      return /^\/[a-z]\/[\w-]+$/.test(v) ? v : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function cleanUrl(u: URL): string {
  const c = new URL(u.href);
  for (const p of TRACKING_PARAMS) c.searchParams.delete(p);
  return c.href;
}

function reject(input: string, reason: "not_google" | "list" | "directions" | "no_location"): ParsedLink {
  const message = {
    not_google: "This isn't a Google Maps link.",
    list: "Saved lists aren't supported. Open the list in Google Maps and share each place's link instead.",
    directions: "This is a directions link. Paste the link of each place instead.",
    no_location: "This link has no place or location in it. In Google Maps, open the place and use Share → Copy link.",
  }[reason];
  return { kind: "rejected", reason, input, message };
}

function place(
  u: URL,
  name: string | null,
  coords: LatLng,
  coordSource: ParsedPlace["coordSource"],
): ParsedPlace {
  return {
    kind: "place",
    name: name || PLACEHOLDER_NAME,
    nameIsPlaceholder: !name,
    ...coords,
    coordSource,
    status: coordSource === "viewport" ? "needs_pin" : "ok",
    featureId: featureId(u.href),
    kgId: kgId(u.href),
    sourceUrl: cleanUrl(u),
  };
}

/** Parse a single pasted item: a URL or a line of plain text. */
export function parseLink(input: string): ParsedLink {
  const raw = input.trim();
  let u: URL;
  try {
    u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("not http");
  } catch {
    return { kind: "text", query: raw };
  }

  if (isShortLink(u)) return { kind: "short_link", url: u.href };
  if (!isGoogleMapsUrl(u)) return reject(raw, "not_google");

  const path = u.pathname;
  if (path.startsWith("/maps/dir")) return reject(raw, "directions");
  if (path.includes("/placelists/") || (!path.includes("/place/") && /!11m\d/.test(u.href))) {
    return reject(raw, "list");
  }

  // /maps/place/<name>/@viewport/data=…!3d<lat>!4d<lng>…
  const placeSeg = path.match(/\/maps\/place\/([^/]+)/)?.[1];
  const name = placeSeg ? decodeSegment(placeSeg) : null;
  const exact = placeCoords(u.href);
  if (exact) return place(u, name, exact, "place");

  // ?q=… or ?query=… (coordinates, or text to search)
  const q = u.searchParams.get("q") ?? u.searchParams.get("query");
  if (q) {
    const ll = latLngText(q);
    if (ll) return place(u, name, ll, "query");
    if (!name) return { kind: "text", query: q.trim() };
  }

  // /maps/search/<text>
  const searchSeg = path.match(/\/maps\/search\/([^/]+)/)?.[1];
  if (searchSeg && !name) {
    const s = decodeSegment(searchSeg);
    const ll = latLngText(s);
    return ll ? place(u, null, ll, "query") : { kind: "text", query: s };
  }

  // Only a viewport: usable, but the planner must confirm the pin.
  const vp = viewportCoords(path);
  if (vp) return place(u, name, vp, "viewport");

  // A named place with no coordinates at all: search for it by name.
  if (name) return { kind: "text", query: name };
  return reject(raw, "no_location");
}

const URL_RE = /https?:\/\/[^\s<>"'`]+/g;
// Leftover numbering or bullets around pasted links, e.g. "(1)", "2.", "-", "•".
const NOISE_RE = /^[\s()[\]0-9.,;:#*•\-–—]*$/;

export type ParsedItem = { index: number; input: string; result: ParsedLink; duplicateOf?: number };

/** Drop sentence punctuation stuck to the end of a pasted URL, and a ")" that closes text around it. */
function stripTrailingPunctuation(url: string): string {
  let u = url.replace(/[.,;:!?]+$/, "");
  while (u.endsWith(")") && (u.match(/\(/g)?.length ?? 0) < (u.match(/\)/g)?.length ?? 0)) {
    u = u.slice(0, -1).replace(/[.,;:!?]+$/, "");
  }
  return u;
}

/**
 * Parse a whole paste: links (any number per line, surrounding numbering ignored)
 * and plain-text place names (one per line, on lines without links).
 */
export function parseMany(text: string): ParsedItem[] {
  const inputs: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const urls = line.match(URL_RE);
    if (urls) inputs.push(...urls.map(stripTrailingPunctuation));
    else if (!NOISE_RE.test(line)) inputs.push(line.trim());
  }

  const items: ParsedItem[] = inputs.map((input, index) => ({ index, input, result: parseLink(input) }));
  markDuplicates(items);
  return items;
}

const SAME_PLACE_METRES = 30;

function metresBetween(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const norm = (s: string) => s.toLocaleLowerCase("en").normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "");

/** Same place = same Google feature ID, or same name within 30 m (PRD §8, §19). */
export function isSamePlace(a: ParsedPlace, b: ParsedPlace): boolean {
  if (a.featureId && b.featureId) return a.featureId === b.featureId;
  return norm(a.name) === norm(b.name) && metresBetween(a, b) <= SAME_PLACE_METRES;
}

function markDuplicates(items: ParsedItem[]): void {
  const seen: { index: number; place: ParsedPlace }[] = [];
  for (const item of items) {
    if (item.result.kind !== "place") continue;
    const match = seen.find((s) => isSamePlace(s.place, item.result as ParsedPlace));
    if (match) item.duplicateOf = match.index;
    else seen.push({ index: item.index, place: item.result });
  }
}
