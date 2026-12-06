// C14 viewer page: a static shell with no trip data. The client loads the snapshot from /api/view/<token> (§14.4).
import type { Metadata } from "next";
import { Suspense } from "react";
import { Viewer } from "@/components/viewer/Viewer";

export const metadata: Metadata = {
  title: "Trip itinerary",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SharedTripPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm opacity-70">Loading itinerary…</p>}>
      <Viewer />
    </Suspense>
  );
}
