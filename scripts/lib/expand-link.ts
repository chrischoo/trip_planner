// Expands Google Maps short links (maps.app.goo.gl) by following redirects. Allow-listed hosts only (SSRF guard).
const ALLOWED = /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.[a-z.]{2,6})$/i;

export async function expandShortLink(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const host = new URL(current).hostname;
    if (!ALLOWED.test(host)) throw new Error(`Refusing to follow a link to ${host}`);
    const res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).href;
      continue;
    }
    return current;
  }
  throw new Error("Too many redirects");
}
