// Usage:
//   npm run publish-trip -- <reply-or-plan file> <trip-input.json> --target https://<site>   publish / update the link
//   npm run publish-trip -- --revoke <trip-input.json>                                       revoke the link
// Interim publishing path until the planner screens exist (PRD §14.2). Steps: check the plan (C08) → route each day
// with keyless OSRM (C15; arrival points used) → build the viewer snapshot with hotels hidden (C13) → POST it to the
// site's planner-only publish API with your admin passcode. The link token is kept in briefs/<tripId>.share.json
// (git-ignored) so later runs update the same link. Passcode: prompted (hidden), or ADMIN_PASSCODE env var.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { importReply } from "../lib/import/check";
import { route } from "../lib/providers/routing/osrm";
import { TripInputSchema, type TripInput } from "../lib/schemas/trip-input";
import { buildSnapshot, type DayRoutes } from "../lib/snapshot/build";
import { fmtDate } from "../lib/format";
import { readHidden } from "./lib/prompt";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const revoke = args.includes("--revoke") ? (args.splice(args.indexOf("--revoke"), 1), true) : false;
const fresh = args.includes("--new") ? (args.splice(args.indexOf("--new"), 1), true) : false;
let target = flag("--target");

function loadInput(file: string): TripInput {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  return TripInputSchema.parse(raw.input ?? raw);
}

async function passcode(): Promise<string> {
  return process.env.ADMIN_PASSCODE ?? (await readHidden("Admin passcode: "));
}

async function main() {
  if (revoke) {
    const input = loadInput(args[0]);
    const shareFile = `briefs/${input.tripId}.share.json`;
    if (!existsSync(shareFile)) throw new Error(`No share link recorded in ${shareFile}.`);
    const share = JSON.parse(readFileSync(shareFile, "utf8"));
    const res = await fetch(`${share.target}/api/admin/publish`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${await passcode()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ token: share.token }),
    });
    if (!res.ok) throw new Error(`Revoke failed: HTTP ${res.status} ${await res.text()}`);
    rmSync(shareFile);
    console.log(`Revoked. ${share.url} no longer works.`);
    return;
  }

  const [replyFile, inputFile] = args;
  if (!replyFile || !inputFile) throw new Error("Usage: npm run publish-trip -- <reply file> <trip-input.json> --target https://<site>");
  const input = loadInput(inputFile);
  const shareFile = `briefs/${input.tripId}.share.json`;
  const existing = !fresh && existsSync(shareFile) ? JSON.parse(readFileSync(shareFile, "utf8")) : null;
  target = (target ?? existing?.target)?.replace(/\/$/, "");
  if (!target) throw new Error("Give --target https://<your-site> (e.g. the production URL).");

  // 1. Check the plan.
  const r = importReply(readFileSync(replyFile, "utf8"), input);
  if (!r.ok) throw new Error(`Plan not valid:\n  ${r.errors.join("\n  ")}`);
  if (r.problems.length) throw new Error(`Plan doesn't match the trip data:\n  ${r.problems.join("\n  ")}`);
  for (const w of r.warnings) console.log(`⚠ ${w}`);
  const plan = r.plan;

  // 2. Route each day (start → stops at arrival point or pin → end), politely spaced.
  const loc = new Map(input.locations.map((l) => [l.id, l]));
  const place = new Map<string, { lat: number; lng: number; arrival?: { lat: number; lng: number } }>([
    ...input.places.map((p) => [p.id, p] as const),
    ...plan.newPlaces.map((p) => [p.id, p] as const),
  ]);
  const arrivals = new Map(plan.placeInfo.filter((i) => i.arrival).map((i) => [i.placeId, i.arrival!]));
  const routes: DayRoutes = {};
  for (const d of plan.days) {
    const pts = [
      loc.get(d.startPlaceId)!,
      ...d.stops.map((s) => {
        const p = place.get(s.placeId)!;
        return p.arrival ?? arrivals.get(s.placeId) ?? p;
      }),
      loc.get(d.endPlaceId)!,
    ];
    const res = await route(pts);
    routes[d.date] = { polyline: res.polyline };
    const freeFlow = res.legs.reduce((a, l) => a + l.min, 0);
    const far = res.snapMetres.slice(1, -1).map((m, i) => ({ m, s: d.stops[i] })).filter((x) => x.m > 500);
    console.log(`Routed ${fmtDate(d.date)}: ${freeFlow} min driving without traffic (${res.provider})${far.length ? `; ⚠ far from road: ${far.map((x) => `${x.s.placeId} ${x.m} m`).join(", ")}` : ""}`);
    await new Promise((ok) => setTimeout(ok, 1100));
  }

  // 3. Build the viewer snapshot (hotels hidden; fails if a hotel name appears in shared text).
  const snapshot = buildSnapshot({ input, plan, routes, publishedAt: new Date().toISOString() });

  // 4. Publish.
  const res = await fetch(`${target}/api/admin/publish`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await passcode()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ tripId: input.tripId, snapshot, ...(existing?.token ? { token: existing.token } : {}) }),
  });
  if (!res.ok) throw new Error(`Publish failed: HTTP ${res.status} ${await res.text()}`);
  const out = (await res.json()) as { token: string; url: string; storage: string };
  const url = out.url.startsWith("http") ? out.url : `${target}${out.url}`;
  writeFileSync(shareFile, JSON.stringify({ target, token: out.token, url, publishedAt: snapshot.publishedAt }, null, 2) + "\n");
  console.log(`\n${existing?.token ? "Updated" : "Published"} (${out.storage} storage): ${url}`);
  console.log(`Link details saved in ${shareFile} (git-ignored). Revoke with: npm run publish-trip -- --revoke ${inputFile}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
