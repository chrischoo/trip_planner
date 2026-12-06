// Interim publish API (PRD §14.2) used by `npm run publish-trip` until the planner screens exist.
// Planner-only: every request checks the admin passcode itself (INV-13). Snapshots are validated against the strict
// ViewerSnapshot allow-list before storage (INV-2). Publishing is always a manual planner action (INV-7).
import { z } from "zod";
import { checkAdminBearer } from "@/lib/server/auth/admin-bearer";
import { isTokenShaped, newShareToken, shareKey } from "@/lib/server/share/token";
import { ViewerSnapshotSchema } from "@/lib/schemas/viewer-snapshot";
import { storage } from "@/lib/storage";

const NO_STORE = { "Cache-Control": "private, no-store" };
const deny = (status: number) => Response.json({ error: status === 429 ? "Too many attempts; try later." : "Unauthorized" }, { status, headers: NO_STORE });

const PublishBody = z.strictObject({
  tripId: z.string().min(1).max(100),
  token: z.string().optional(), // present = update the existing link; absent = create a new link
  snapshot: ViewerSnapshotSchema,
});

export async function POST(request: Request): Promise<Response> {
  const auth = await checkAdminBearer(request);
  if (!auth.ok) return deny(auth.status);
  const parsed = PublishBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid snapshot", issues: parsed.error.issues.slice(0, 20) }, { status: 400, headers: NO_STORE });
  }
  const { tripId, snapshot } = parsed.data;
  const store = storage();
  let token = parsed.data.token;
  if (token) {
    if (!isTokenShaped(token) || !(await store.getJSON(shareKey(token)))) {
      return Response.json({ error: "Unknown share link; publish without a token to create a new one." }, { status: 404, headers: NO_STORE });
    }
  } else {
    token = newShareToken();
  }
  await store.putJSON(shareKey(token), { tripId, publishedAt: snapshot.publishedAt, snapshot });
  const base = process.env.APP_BASE_URL ?? (process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : "");
  return Response.json({ token, url: `${base}/s/${token}`, storage: store.mode }, { headers: NO_STORE });
}

/** Revoke: deletes the share immediately (PRD §14.2). */
export async function DELETE(request: Request): Promise<Response> {
  const auth = await checkAdminBearer(request);
  if (!auth.ok) return deny(auth.status);
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!isTokenShaped(token)) return Response.json({ error: "Invalid token" }, { status: 400, headers: NO_STORE });
  await storage().delete(shareKey(token));
  return Response.json({ revoked: true }, { headers: NO_STORE });
}
