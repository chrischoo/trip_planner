// M0 spike (PRD §18.4, §20): Vercel Blob behaviour the design depends on.
// Runs ONLY against the trips-preview store (refuses otherwise, INV-10). Cleans up after itself.
//
//   node --env-file=.env.local --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/spikes/blob-check.ts
//
// Checks: cache-bypassing reads after overwrite and delete (revocation), conditional writes (ETag),
// how long cached reads stay stale, and latency of each operation from this machine.
import { BlobPreconditionFailedError, del, get, put } from "@vercel/blob";

let PREFIX = "";
let ops = { simple: 0, advanced: 0 };
let timings: Record<string, number[]> = {};

function assertPreviewStore() {
  const token = process.env.BLOB_READ_WRITE_TOKEN ?? "";
  const expected = (process.env.EXPECTED_BLOB_STORE_ID ?? "").replace(/^store_/, "");
  // RW tokens look like vercel_blob_rw_<storeId>_<secret>; only the store id is inspected, never printed in full.
  const storeId = token.split("_")[3] ?? "";
  if (!token || !expected || storeId.toLowerCase() !== expected.toLowerCase()) {
    throw new Error("Refusing to run: credentials are not for the expected (preview) store.");
  }
  if (expected !== "CAb1CfAm7j2qIOQ9") throw new Error("Refusing to run: not the trips-preview store.");
  console.log(`Store check OK: trips-preview (store_${storeId})`);
}

async function timed<T>(label: string, kind: keyof typeof ops | null, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    (timings[label] ??= []).push(performance.now() - t0);
    if (kind) ops[kind]++;
  }
}

async function readText(pathname: string, useCache: boolean): Promise<string | null> {
  const r = await timed(useCache ? "get (cached)" : "get (no cache)", "simple", () =>
    get(pathname, { access: "private", useCache }),
  );
  if (!r || r.statusCode !== 200) return null;
  return await new Response(r.stream).text();
}

async function write(pathname: string, body: string, ifMatch?: string) {
  return timed(ifMatch ? "put (ifMatch)" : "put", "advanced", () =>
    put(pathname, body, {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType: "application/json",
      ...(ifMatch ? { ifMatch } : {}),
    }),
  );
}

let results: { check: string; pass: boolean; detail: string }[] = [];
const record = (check: string, pass: boolean, detail: string) => {
  results.push({ check, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${check}: ${detail}`);
};

async function staleSeconds(pathname: string, isFresh: (v: string | null) => boolean): Promise<number | null> {
  const start = Date.now();
  while (Date.now() - start < 75_000) {
    if (isFresh(await readText(pathname, true))) return Math.round((Date.now() - start) / 1000);
    await new Promise((r) => setTimeout(r, 5_000));
  }
  return null;
}

export type BlobCheckReport = {
  results: typeof results;
  latencyMsMedian: Record<string, number>;
  ops: typeof ops;
  allPassed: boolean;
};

/** Runs all checks against the preview store and returns a report (used by the CLI and the preview-only spike route). */
export async function runBlobChecks(): Promise<BlobCheckReport> {
  PREFIX = `spike/m0-${Date.now()}`;
  ops = { simple: 0, advanced: 0 };
  timings = {};
  results = [];
  assertPreviewStore();
  const trip = `${PREFIX}/trips/t1.json`;
  const share = `${PREFIX}/shares/abc.json`;

  // 1. Write, then read both ways.
  const v1 = await write(trip, JSON.stringify({ v: 1 }));
  record("read after first write (no cache)", (await readText(trip, false)) === '{"v":1}', "returns v1");
  await readText(trip, true); // warm the CDN cache with v1

  // 2. Conditional overwrite with the current ETag.
  const v2 = await write(trip, JSON.stringify({ v: 2 }), v1.etag);
  record("conditional write with current ETag", v2.etag !== v1.etag, "accepted, new ETag issued");

  // 3. Read immediately after overwrite.
  record("read right after overwrite (no cache)", (await readText(trip, false)) === '{"v":2}', "returns v2 immediately");
  const cachedNow = await readText(trip, true);
  record(
    "read right after overwrite (cached) [informational]",
    true,
    cachedNow === '{"v":2}' ? "already fresh" : `stale (${cachedNow}); measuring...`,
  );
  if (cachedNow !== '{"v":2}') {
    const s = await staleSeconds(trip, (v) => v === '{"v":2}');
    record("cached read staleness after overwrite [informational]", true, s === null ? "> 75 s" : `${s} s`);
  }

  // 4. Conditional write with a stale ETag must be rejected (two devices racing).
  try {
    await write(trip, JSON.stringify({ v: 3 }), v1.etag);
    record("conditional write with stale ETag is rejected", false, "write was ACCEPTED (lost update possible)");
  } catch (e) {
    record(
      "conditional write with stale ETag is rejected",
      e instanceof BlobPreconditionFailedError,
      e instanceof BlobPreconditionFailedError ? "BlobPreconditionFailedError" : `unexpected ${String(e)}`,
    );
  }
  record("content unchanged after rejected write", (await readText(trip, false)) === '{"v":2}', "still v2");

  // 5. Revocation: delete a share, then read immediately.
  await write(share, JSON.stringify({ snapshot: true }));
  await readText(share, true); // warm cache, as a viewer would
  await timed("del", null, () => del(share));
  record("read right after delete (no cache) = revoked", (await readText(share, false)) === null, "null immediately");
  const cachedAfterDel = await readText(share, true);
  record(
    "read right after delete (cached) [informational]",
    true,
    cachedAfterDel === null ? "already gone" : "still served from cache; measuring...",
  );
  if (cachedAfterDel !== null) {
    const s = await staleSeconds(share, (v) => v === null);
    record("cached read staleness after delete [informational]", true, s === null ? "> 75 s" : `${s} s`);
  }

  // Cleanup.
  await timed("del", null, () => del([trip]));

  const latencyMsMedian = Object.fromEntries(
    Object.entries(timings).map(([k, v]) => {
      const sorted = [...v].sort((a, b) => a - b);
      return [k, Math.round(sorted[Math.floor(sorted.length / 2)])];
    }),
  );
  return { results, latencyMsMedian, ops, allPassed: results.every((r) => r.pass) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runBlobChecks()
    .then((r) => {
      console.log("\nLatency from this machine (ms, median):");
      for (const [k, v] of Object.entries(r.latencyMsMedian)) console.log(`  ${k.padEnd(18)} ${v}`);
      console.log(`\nOperations used by this run: ${r.ops.simple} simple, ${r.ops.advanced} advanced (+ deletes)`);
      console.log(r.allPassed ? "\nAll required checks passed" : "\nSome checks FAILED");
      process.exit(r.allPassed ? 0 : 1);
    })
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
