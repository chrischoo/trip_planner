// C06 link parser tests: PRD §8, §19, Appendix C (F7).
import { describe, expect, it } from "vitest";
import fixtures from "../fixtures/google-links.json";
import { isSamePlace, parseLink, parseMany } from "../../lib/links/parse";
import { ParsedLinkSchema, type ParsedPlace } from "../../lib/schemas/place-link";

function asPlace(r: ReturnType<typeof parseLink>): ParsedPlace {
  expect(r.kind).toBe("place");
  return r as ParsedPlace;
}

describe("real Google Maps place links (fixtures)", () => {
  it.each(fixtures.links)("$name", (f) => {
    const p = asPlace(parseLink(f.url));
    expect(ParsedLinkSchema.parse(p)).toEqual(p);
    expect(p.name).toBe(f.name);
    expect(p.lat).toBe(f.lat);
    expect(p.lng).toBe(f.lng);
    expect(p.coordSource).toBe("place");
    expect(p.status).toBe("ok");
    expect(p.nameIsPlaceholder).toBe(false);
    expect(p.featureId).toBe(f.featureId);
    expect(p.kgId).toBe(f.kgId);
    expect(p.sourceUrl).not.toMatch(/[?&](entry|g_ep)=/);
    expect(p.sourceUrl).toContain("/maps/place/");
  });

  it("uses !3d/!4d, not the @ viewport (Makiling viewport is ~23 km away)", () => {
    const p = asPlace(parseLink(fixtures.links[0].url));
    expect(p.lat).toBeCloseTo(14.1351217, 7);
    expect(p.lng).toBeCloseTo(121.2021469, 7);
  });

  it("parses ≥ 95% of fixture links with coordinates (M0 exit criterion)", () => {
    const ok = fixtures.links.filter((f) => parseLink(f.url).kind === "place").length;
    expect(ok / fixtures.links.length).toBeGreaterThanOrEqual(0.95);
  });
});

describe("paste handling", () => {
  it("splits the numbered single-line paste format, e.g. '(1) url (2) url'", () => {
    const paste = fixtures.links.map((f, i) => `(${i + 1}) ${f.url}`).join(" ");
    const items = parseMany(paste);
    expect(items).toHaveLength(fixtures.links.length);
    expect(items.map((i) => (i.result as ParsedPlace).name)).toEqual(fixtures.links.map((f) => f.name));
  });

  it("handles one link per line, blank lines, bullets and trailing punctuation", () => {
    const paste = `\n- ${fixtures.links[1].url},\n\n2. ${fixtures.links[2].url}.\n(see ${fixtures.links[3].url})\n`;
    const items = parseMany(paste);
    expect(items.map((i) => i.result.kind)).toEqual(["place", "place", "place"]);
  });

  it("treats a line of plain text as a place-name search", () => {
    const items = parseMany(`Quezon Memorial Circle\n${fixtures.links[6].url}`);
    expect(items[0].result).toEqual({ kind: "text", query: "Quezon Memorial Circle" });
    expect(items[1].result.kind).toBe("place");
  });

  it("marks the same place pasted twice as a duplicate (same feature ID)", () => {
    const url = fixtures.links[6].url;
    const items = parseMany(`${url}\n${url.replace("12z", "15z")}`);
    expect(items[0].duplicateOf).toBeUndefined();
    expect(items[1].duplicateOf).toBe(0);
  });

  it("matches same name within 30 m when there is no feature ID", () => {
    const a = asPlace(parseLink("https://www.google.com/maps/place/Rizal+Park/@14.5826446,120.9786887,17z?q=14.5826446,120.9786887"));
    const b = asPlace(parseLink("https://www.google.com/maps/place/rizal+park/@14.58266,120.97870,17z?q=14.58266,120.97870"));
    const far = asPlace(parseLink("https://www.google.com/maps/place/Rizal+Park/@14.59,120.99,17z?q=14.59,120.99"));
    expect(isSamePlace(a, b)).toBe(true);
    expect(isSamePlace(a, far)).toBe(false);
  });
});

describe("other link forms (PRD §8)", () => {
  it("short links are returned for server-side expansion", () => {
    expect(parseLink("https://maps.app.goo.gl/AbC123xyz")).toEqual({ kind: "short_link", url: "https://maps.app.goo.gl/AbC123xyz" });
    expect(parseLink("https://goo.gl/maps/AbC123").kind).toBe("short_link");
  });

  it("?q=lat,lng gives exact coordinates with a placeholder name", () => {
    const p = asPlace(parseLink("https://maps.google.com/?q=14.6514824,121.0493203"));
    expect(p).toMatchObject({ lat: 14.6514824, lng: 121.0493203, name: "Pinned location", nameIsPlaceholder: true, coordSource: "query", status: "ok" });
  });

  it("?q=text becomes a name search", () => {
    expect(parseLink("https://www.google.com/maps?q=Taal+Lake")).toEqual({ kind: "text", query: "Taal Lake" });
  });

  it("/maps/search/<text> becomes a name search", () => {
    expect(parseLink("https://www.google.com/maps/search/La+Mesa+Watershed/")).toEqual({ kind: "text", query: "La Mesa Watershed" });
  });

  it("viewport-only links are usable but flagged ⚠️ needs a pin", () => {
    const p = asPlace(parseLink("https://www.google.com/maps/@14.1474497,120.9889515,11z"));
    expect(p).toMatchObject({ coordSource: "viewport", status: "needs_pin", nameIsPlaceholder: true });
  });

  it("a named place link without any coordinates falls back to a name search", () => {
    expect(parseLink("https://www.google.com/maps/place/Talim+Island/")).toEqual({ kind: "text", query: "Talim Island" });
  });
});

describe("rejections", () => {
  it.each([
    ["https://www.google.com/maps/dir/Rizal+Park/Taal+Lake/", "directions"],
    ["https://www.google.com/maps/placelists/list/AbCdEf", "list"],
    ["https://www.google.com/maps/@14.5,121.0,12z/data=!4m3!11m2!2sAbCdEf!3e3", "list"],
    ["https://example.com/maps/place/Taal+Lake", "not_google"],
    ["https://www.google.com/search?q=Taal+Lake", "not_google"],
    ["https://maps.google.com/?cid=123456789", "no_location"],
  ])("%s → %s", (url, reason) => {
    const r = parseLink(url);
    expect(r.kind).toBe("rejected");
    expect(r).toMatchObject({ reason });
    expect((r as { message: string }).message.length).toBeGreaterThan(10);
  });

  it("ignores out-of-range coordinates", () => {
    expect(parseLink("https://maps.google.com/?q=191.0,121.0").kind).not.toBe("place");
  });
});
