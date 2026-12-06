// C14: snapshot JSON for share-link holders (PRD §14.4). Never cached; identical 404 for every failure.
import { isTokenShaped, shareKey } from "@/lib/server/share/token";
import { storage } from "@/lib/storage";

const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const notAvailable = () => Response.json({ error: "This link isn't available." }, { status: 404, headers: HEADERS });

export async function GET(_request: Request, ctx: RouteContext<"/api/view/[token]">): Promise<Response> {
  const { token } = await ctx.params;
  if (!isTokenShaped(token)) return notAvailable();
  try {
    const share = await storage().getJSON<{ snapshot: unknown }>(shareKey(token));
    if (!share) return notAvailable();
    return Response.json(share.snapshot, { headers: HEADERS });
  } catch {
    return Response.json({ error: "Temporarily unavailable. Please try again shortly." }, { status: 503, headers: HEADERS });
  }
}
