"use client";
// C14 viewer (PRD §14.3–14.4): read-only itinerary from the published snapshot. 12-hour times (C21).
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { fmtDate, fmtDateRange, fmtDuration, fmtHours, fmtTime } from "@/lib/format";
import { stopLink, viewerDayLinks } from "@/lib/nav/google";
import type { ViewerSnapshot } from "@/lib/schemas/viewer-snapshot";
import { DAY_COLORS } from "@/components/map/TripMap";

const TripMap = dynamic(() => import("@/components/map/TripMap").then((m) => m.TripMap), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm opacity-60">Loading map…</div>,
});

type State = { kind: "loading" } | { kind: "missing" } | { kind: "error" } | { kind: "ok"; snap: ViewerSnapshot };

function fmtPublished(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso));
}

export function Viewer() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [selected, setSelected] = useState<number | "all">(0);

  useEffect(() => {
    let off = false;
    fetch(`/api/view/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        if (off) return;
        if (r.status === 404) return setState({ kind: "missing" });
        if (!r.ok) return setState({ kind: "error" });
        setState({ kind: "ok", snap: (await r.json()) as ViewerSnapshot });
      })
      .catch(() => !off && setState({ kind: "error" }));
    return () => {
      off = true;
    };
  }, [token]);

  if (state.kind === "loading") return <p className="p-6 text-sm opacity-70">Loading itinerary…</p>;
  if (state.kind === "missing")
    return (
      <main className="flex flex-1 items-center justify-center p-8 text-center">
        <p>This link isn&apos;t available.</p>
      </main>
    );
  if (state.kind === "error")
    return (
      <main className="flex flex-1 items-center justify-center p-8 text-center">
        <p>The itinerary couldn&apos;t be loaded right now. Please try again shortly.</p>
      </main>
    );
  return <Itinerary snap={state.snap} selected={selected} onSelect={setSelected} />;
}

function Itinerary({ snap, selected, onSelect }: { snap: ViewerSnapshot; selected: number | "all"; onSelect: (s: number | "all") => void }) {
  const day = selected === "all" ? null : snap.days[selected];
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b px-4 py-3 print:border-0">
        <h1 className="text-lg font-semibold">{snap.title}</h1>
        <p className="text-sm opacity-70">
          {fmtDateRange(snap.startDate, snap.endDate)} · Updated {fmtPublished(snap.publishedAt, snap.timeZone)}
        </p>
      </header>
      <nav className="flex gap-2 overflow-x-auto border-b px-4 py-2 print:hidden" aria-label="Days">
        <Tab active={selected === "all"} onClick={() => onSelect("all")} color="#374151">All days</Tab>
        {snap.days.map((d, i) => (
          <Tab key={d.date} active={selected === i} onClick={() => onSelect(i)} color={DAY_COLORS[i % DAY_COLORS.length]}>
            Day {i + 1} · {fmtDate(d.date)}
          </Tab>
        ))}
      </nav>
      <div className="flex flex-1 flex-col lg:flex-row">
        <section className="h-[45vh] lg:h-auto lg:flex-[3] print:h-[40vh]">
          <TripMap snapshot={snap} selected={selected} />
        </section>
        <section className="flex-[2] overflow-y-auto p-4 lg:max-h-[calc(100vh-110px)]">
          {day ? <DayTimeline snap={snap} index={selected as number} /> : <AllDays snap={snap} onSelect={onSelect} />}
          <div className="mt-6 flex gap-3 print:hidden">
            <button className="rounded border px-3 py-1.5 text-sm" onClick={() => window.print()}>Print / Save as PDF</button>
          </div>
          <p className="mt-6 text-xs opacity-50">Hotel locations are hidden; &quot;Base&quot; markers are approximate.</p>
        </section>
      </div>
    </div>
  );
}

function Tab({ active, onClick, color, children }: { active: boolean; onClick: () => void; color: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full border px-3 py-1 text-sm ${active ? "font-semibold" : "opacity-70"}`}
      style={active ? { borderColor: color, color } : undefined}
    >
      {children}
    </button>
  );
}

function AllDays({ snap, onSelect }: { snap: ViewerSnapshot; onSelect: (i: number) => void }) {
  return (
    <div className="space-y-3">
      {snap.summary && <p className="text-sm leading-relaxed">{snap.summary}</p>}
      {snap.days.map((d, i) => (
        <button key={d.date} onClick={() => onSelect(i)} className="block w-full rounded border p-3 text-left hover:bg-black/5">
          <p className="text-sm font-semibold" style={{ color: DAY_COLORS[i % DAY_COLORS.length] }}>
            Day {i + 1} · {fmtDate(d.date)}
          </p>
          {d.title && <p className="text-sm">{d.title}</p>}
          <p className="mt-1 text-xs opacity-70">{d.stops.map((s) => s.name).join(" → ")}</p>
        </button>
      ))}
    </div>
  );
}

function DayTimeline({ snap, index }: { snap: ViewerSnapshot; index: number }) {
  const d = snap.days[index];
  const color = DAY_COLORS[index % DAY_COLORS.length];
  const dayLinks = useMemo(() => viewerDayLinks(d.stops), [d]);
  const endLabel = snap.bases[d.endBase]?.label ?? "End";
  return (
    <article className="space-y-4">
      <div>
        <h2 className="text-base font-semibold" style={{ color }}>
          Day {index + 1} · {fmtDate(d.date, { withYear: true })}
        </h2>
        {d.title && <p className="text-sm font-medium">{d.title}</p>}
        {d.notes && <p className="mt-1 text-sm opacity-80">{d.notes}</p>}
      </div>
      <p className="text-sm"><span className="font-medium">{fmtTime(d.depart)}</span> · Depart from base</p>
      <ol className="space-y-4">
        {d.stops.map((s) => (
          <li key={s.n} className="flex gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: color }}>
              {s.n}
            </span>
            <div className="min-w-0 space-y-1 text-sm">
              <p className="text-xs opacity-60">{fmtDuration(s.legFromPrev.min)} {s.legFromPrev.mode === "transit" ? "by transit" : "drive"}</p>
              <p className="font-semibold">{s.name}</p>
              {s.arrivalName && <p className="text-xs opacity-70">Arrive at: {s.arrivalName}</p>}
              <p>{fmtTime(s.arrive)} – {fmtTime(s.depart)}</p>
              {s.hours && <p className="text-xs opacity-70" title={s.hoursSource}>Hours that day: {fmtHours(s.hours)}</p>}
              {s.note && <p className="opacity-80">{s.note}</p>}
              <p className="flex gap-3 text-xs print:hidden">
                <a className="underline" href={stopLink(s)} target="_blank" rel="noopener noreferrer">Navigate here</a>
                {s.googleMapsUrl && <a className="underline" href={s.googleMapsUrl} target="_blank" rel="noopener noreferrer">Open place</a>}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm">
        <span className="font-medium">~{fmtTime(d.arriveEnd)}</span> · {d.transfer ? `Arrive at ${endLabel.replace(/ \(.*\)$/, "").toLowerCase()}` : "Back at base"}
      </p>
      <div className="flex flex-wrap gap-2 print:hidden">
        {dayLinks.map((l) => (
          <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="rounded px-3 py-1.5 text-sm text-white" style={{ background: color }}>
            {l.label} in Google Maps
          </a>
        ))}
      </div>
    </article>
  );
}
