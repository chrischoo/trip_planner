// C03: interim planner authentication for the publish API (until the sign-in pages exist).
// The planner sends their admin passcode as "Authorization: Bearer <passcode>" over HTTPS; it is verified against
// ADMIN_PASSCODE_HASH and never logged. Failed attempts are rate-limited per IP (5 per 15 min).
import "server-only";
import { verifyPasscode } from "./passcode";

const WINDOW_MS = 15 * 60_000;
const MAX_FAILS = 5;
const fails = new Map<string, { n: number; since: number }>();

export type AdminCheck = { ok: true } | { ok: false; status: 401 | 429 | 500 };

export async function checkAdminBearer(request: Request): Promise<AdminCheck> {
  const hash = process.env.ADMIN_PASSCODE_HASH;
  if (!hash) return { ok: false, status: 500 };
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const f = fails.get(ip);
  if (f && Date.now() - f.since < WINDOW_MS && f.n >= MAX_FAILS) return { ok: false, status: 429 };
  const auth = request.headers.get("authorization") ?? "";
  const passcode = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (passcode && (await verifyPasscode(passcode, hash))) {
    fails.delete(ip);
    return { ok: true };
  }
  const cur = f && Date.now() - f.since < WINDOW_MS ? f : { n: 0, since: Date.now() };
  fails.set(ip, { n: cur.n + 1, since: cur.since });
  return { ok: false, status: 401 };
}
