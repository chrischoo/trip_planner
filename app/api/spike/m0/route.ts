// TEMPORARY M0 spike endpoint (PRD §20). Runs the Blob and routing checks from inside Vercel.
// Preview-only: returns 404 in production. Preview deployments are behind Vercel Deployment Protection.
// Remove before this branch is merged.
import { runBlobChecks } from "@/scripts/spikes/blob-check";
import { runAll } from "@/scripts/spikes/routing-check";

export async function GET(): Promise<Response> {
  if (process.env.VERCEL_ENV === "production") return new Response("Not found", { status: 404 });
  const [blob, routing] = await Promise.all([
    runBlobChecks().catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) })),
    runAll(),
  ]);
  return Response.json(
    { region: process.env.VERCEL_REGION ?? "local", blob, routing: routing.map(({ legs, ...r }) => ({ ...r, legs: legs?.length })) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
