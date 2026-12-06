# M0 spike report: storage (Vercel Blob) and keyless routing

**Date:** 2026-12-07 · **PRD:** §18.2, §18.4, §20 (M0) · **Scripts:** `scripts/spikes/blob-check.ts`, `scripts/spikes/routing-check.ts`

Both checks were run twice from the owner's machine (Philippines) and once from inside Vercel (function region `iad1`), using a temporary preview-only route that has since been removed. All storage checks used the **trips-preview** store only; the script refuses to run against any other store.

## 1. Storage (private Vercel Blob)

| Check | Local (×2) | Inside Vercel |
|---|---|---|
| Read with cache bypassed (`useCache: false`) right after an overwrite returns the new content | PASS | PASS |
| Conditional write (`ifMatch`) with the current ETag is accepted | PASS | PASS |
| Conditional write with a **stale** ETag is rejected (`BlobPreconditionFailedError`), and content is unchanged | PASS | PASS |
| Read with cache bypassed right after **delete** returns nothing (immediate revocation) | PASS | PASS |
| Cached read after overwrite or delete (informational) | Fresh at once | Fresh at once |

**Conclusions**
- The PRD's storage rules (§18.4) work as designed: revocation is immediate, and two devices cannot silently overwrite each other.
- Cached reads happened to be fresh in these runs, but Vercel's documentation says deleted blobs **may stay in the CDN cache for up to one minute**. Keep `useCache: false` on every read of `trips/*`, `shares/*` and `settings.json`, as the PRD already requires.

**Latency (median):**

| Operation | From the Philippines | Inside Vercel (`iad1`, same region as the stores) |
|---|---|---|
| Read (no cache) | ~280 ms | **~45 ms** |
| Conditional write | ~290–380 ms | ~76 ms |
| Write | ~400–770 ms | ~177 ms |
| Delete | ~340 ms | ~52 ms |

The app reads storage only from server code in `iad1`, so storage adds about 50 ms per request. Keeping the stores in `iad1` is confirmed as the right choice.

### Hobby plan allowances (from `vercel pricing blob`, team plan: hobby)

| Allowance | Included per month |
|---|---|
| Simple operations (reads) | 10,000 |
| **Advanced operations (writes, overwrites, listing)** | **2,000** |
| Storage | 1 GB |
| Data transfer | 10 GB |

`vercel billing usage` reports `"overage": "blocked"` for every Hobby allowance, so **running out blocks the service until the period resets**; it is not charged. Blob usage was not yet visible through the CLI (metering appears to lag), so watch it in the Vercel dashboard: Usage → Blob.

**Estimated use per trip** (with the rules recommended below):

| Activity | Writes (advanced) | Reads (simple) |
|---|---|---|
| Create the trip, plus the wizard | ~20–60 | ~20 |
| 10 rounds with the chatbot (imports, light edits) | ~40–100 | ~40 |
| Publish, plus 5 publish updates | ~15 | ~10 |
| 10 viewers × 3 opens a day × 7 days | 0 | ~210 |
| **Total** | **~75–175** | **~280** |

That allows roughly **10 trips a month** before the 2,000-write allowance is at risk. Reads are not a constraint. The danger is autosave: at most one write every 5 seconds during a long editing session could use hundreds of writes on its own.

## 2. Keyless routing (OSRM)

| Server | From the Philippines | From Vercel (`iad1`) | Result |
|---|---|---|---|
| FOSSGIS `routing.openstreetmap.de/routed-car` | OK, 320–700 ms | OK, 230–490 ms | — |
| OSRM demo `router.project-osrm.org` | OK, 320–620 ms | OK, 230–390 ms | **Identical routes** to FOSSGIS (same data), so it is a drop-in fallback |

Neither server blocked requests from Vercel's data centre. Each request sent an identifying `User-Agent`, and requests were spaced ≥ 1.1 s apart.

**Example: Metro Manila loop** (starting from Quezon Memorial Circle, used as a stand-in for a hotel): 130 min free-flow, 100.6 km. With the ×1.5 traffic factor that is about 3 h 15 min of driving.

| Leg | Free-flow |
|---|---|
| Quezon Memorial Circle → La Mesa Watershed | 21 min, 18.3 km |
| La Mesa Watershed → Rizal Park | 30 min, 25.4 km |
| Rizal Park → Venice Grand Canal Mall | 18 min, 14.1 km |
| Venice Grand Canal Mall → Las Piñas-Parañaque Wetland Park | 18 min, 13.9 km |
| Las Piñas-Parañaque Wetland Park → Quezon Memorial Circle | 42 min, 28.8 km |

### Finding A: "area" places are far from any road

For large features, Google puts the pin in the **middle** of the area. Routing then snaps to the nearest road, which can be kilometres away and on the wrong side:

| Place | Distance from pin to nearest road |
|---|---|
| Talim Island | **8.1 km** (snapped to the mainland; the island needs a boat) |
| Taal Lake | **5.5 km** (pin is mid-lake) |
| Makiling Forest Reserve | 2.5 km |
| La Mesa Watershed | 1.6 km |

That is 4 of the 8 first-trip places. Without handling this, drive times and routes to these places would be misleading. A recommendation is in the PRD (decision pending).

### Finding B: full route lines are large

A full-detail route line for one long day is **~24,000 characters** (~24 KB); the simplified version is ~600 characters, too coarse to follow roads when zoomed in. Keeping full lines in each of up to 50 plan versions could make one trip document several MB, and every save would rewrite it.

## 3. Recommendations (recorded in the PRD)

1. **Autosave throttle (applied, D17):** save after 5 s without edits, but **at most once every 30 s**, and always when leaving the page. Normal flows never call `list()` (an advanced operation). The dashboard reads `trips/index.json`.
2. **Route lines (applied, D17):** keep full-detail lines only for the **active** and **published** plan versions. Older versions drop them, and they are recomputed if those versions are reopened.
3. **Usage watch (applied, D17):** note in the runbook to check Usage → Blob monthly. If writes approach 2,000, raise the throttle or move `trips/*` to a free-tier key–value store behind `StorageProvider`.
4. **Area places (decision needed, see PRD §21):** flag any place whose pin is more than 500 m from a road, and route to an **arrival point** (an entrance, car park or port) instead of the pin.
