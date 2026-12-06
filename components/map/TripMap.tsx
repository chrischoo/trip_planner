"use client";
// C10 map renderer (viewer mode): MapLibre GL + OpenFreeMap tiles (keyless). Renders only ViewerSnapshot data.
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import type { Map as MlMap, Marker } from "maplibre-gl";
import { decodePolyline } from "@/lib/geo/polyline";
import type { ViewerSnapshot } from "@/lib/schemas/viewer-snapshot";

export const DAY_COLORS = [
  "#2563eb",
  "#dc2626",
  "#16a34a",
  "#9333ea",
  "#ea580c",
  "#0891b2",
  "#be185d",
];
const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
// Served from our own origin (copied by scripts/copy-map-worker.mjs); the bundler can't resolve MapLibre's default.
const workerUrl = (version: string) => `/vendor/maplibre-gl-worker-${version}.mjs`;

function markerEl(
  text: string,
  color: string,
  kind: "stop" | "base",
): HTMLElement {
  const el = document.createElement("div");
  el.textContent = text;
  el.setAttribute("aria-hidden", "true");
  el.style.cssText =
    kind === "stop"
      ? `background:${color};color:#fff;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:600 13px system-ui;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4)`
      : `background:#111827;color:#fff;padding:2px 6px;border-radius:6px;font:600 11px system-ui;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4);opacity:.85`;
  return el;
}

export function TripMap({
  snapshot,
  selected,
}: {
  snapshot: ViewerSnapshot;
  selected: number | "all";
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  /** Resolves once the map style and the day route layers are loaded. */
  const ready = useRef<Promise<typeof import("maplibre-gl") | null> | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    ready.current = import("maplibre-gl").then(
      (ml) =>
        new Promise<typeof ml | null>((resolve) => {
          if (cancelled || !container.current) return resolve(null);
          ml.setWorkerUrl(workerUrl(ml.getVersion()));
          const m = new ml.Map({
            container: container.current,
            style: STYLE_URL,
            center: [121.0, 14.5],
            zoom: 9,
            attributionControl: { compact: true },
          });
          m.addControl(
            new ml.NavigationControl({ showCompass: false }),
            "top-right",
          );
          map.current = m;
          m.on("load", () => {
            // Start the credits collapsed (an ⓘ button); expanded, they cover the bottom of the map on phones.
            const attrib = container.current?.querySelector(".maplibregl-ctrl-attrib");
            attrib?.classList.remove("maplibregl-compact-show");
            attrib?.removeAttribute("open");
            snapshot.days.forEach((d, i) => {
              const coords = decodePolyline(d.polyline).map((p) => [
                p.lng,
                p.lat,
              ]);
              m.addSource(`day-${i}`, {
                type: "geojson",
                data: {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "LineString", coordinates: coords },
                },
              });
              m.addLayer({
                id: `day-${i}`,
                type: "line",
                source: `day-${i}`,
                paint: {
                  "line-color": DAY_COLORS[i % DAY_COLORS.length],
                  "line-width": 4,
                  "line-opacity": 0.85,
                },
                layout: { "line-cap": "round", "line-join": "round" },
              });
            });
            resolve(ml);
          });
        }),
    );
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [snapshot]);

  useEffect(() => {
    let off = false;
    ready.current?.then((ml) => {
      const m = map.current;
      if (off || !m || !ml) return;
      {
        markers.current.forEach((mk) => mk.remove());
        markers.current = [];
        const bounds = new ml.LngLatBounds();
        const days = snapshot.days
          .map((d, i) => ({ d, i }))
          .filter(({ i }) => selected === "all" || selected === i);
        snapshot.days.forEach((_, i) => {
          if (m.getLayer(`day-${i}`))
            m.setLayoutProperty(
              `day-${i}`,
              "visibility",
              selected === "all" || selected === i ? "visible" : "none",
            );
        });
        const baseIdx = new Set<number>();
        for (const { d, i } of days) {
          baseIdx.add(d.startBase).add(d.endBase);
          d.stops.forEach((s) => {
            const color = DAY_COLORS[i % DAY_COLORS.length];
            const mk = new ml.Marker({
              element: markerEl(String(s.n), color, "stop"),
            })
              .setLngLat([s.lng, s.lat])
              .setPopup(
                new ml.Popup({ offset: 16 }).setText(`${s.n}. ${s.name}`),
              )
              .addTo(m);
            markers.current.push(mk);
            bounds.extend([s.lng, s.lat]);
          });
          decodePolyline(d.polyline).forEach((p) =>
            bounds.extend([p.lng, p.lat]),
          );
        }
        for (const b of baseIdx) {
          const base = snapshot.bases[b];
          // Label by role: hotels say "Hotel"; other points (e.g. the airport) say where the day starts or ends.
          const endsHere = days.some(({ d }) => d.endBase === b && d.startBase !== b);
          const tag = base.kind === "hotel" ? "Hotel" : endsHere ? "End" : "Start";
          const mk = new ml.Marker({ element: markerEl(tag, "#111827", "base") })
            .setLngLat([base.lng, base.lat])
            .setPopup(new ml.Popup({ offset: 14 }).setText(`${tag}: ${base.name}`))
            .addTo(m);
          markers.current.push(mk);
          bounds.extend([base.lng, base.lat]);
        }
        if (!bounds.isEmpty())
          m.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 600 });
      }
    });
    return () => {
      off = true;
    };
  }, [snapshot, selected]);

  return (
    <div
      ref={container}
      className="h-full w-full"
      role="img"
      aria-label="Map of the itinerary"
    />
  );
}
