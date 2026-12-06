// C21 Display formatting (PRD §17, D13). Pure. English only, 12-hour times, independent of device locale.
// Stored/exchanged data stays 24-hour "HH:MM" and ISO dates; only this module converts for display.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14:30" → "2:30 PM", "00:05" → "12:05 AM", "12:00" → "12:00 PM". */
export function fmtTime(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** Weekday index (0 = Sunday) of an ISO date, computed in UTC so the device time zone never matters. */
export function weekdayOf(iso: string): number {
  const [y, mo, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
}

/** "2026-12-22" → "Tue, Dec 22" (or "Tue, Dec 22, 2026" with the year). */
export function fmtDate(iso: string, opts: { withYear?: boolean } = {}): string {
  const [y, mo, d] = iso.split("-").map(Number);
  return `${DAYS[weekdayOf(iso)]}, ${MONTHS[mo - 1]} ${d}${opts.withYear ? `, ${y}` : ""}`;
}

/** "2026-12-22","2026-12-26" → "Dec 22–26, 2026" (or across months/years). */
export function fmtDateRange(start: string, end: string): string {
  const [y1, m1, d1] = start.split("-").map(Number);
  const [y2, m2, d2] = end.split("-").map(Number);
  if (y1 !== y2) return `${MONTHS[m1 - 1]} ${d1}, ${y1} – ${MONTHS[m2 - 1]} ${d2}, ${y2}`;
  if (m1 !== m2) return `${MONTHS[m1 - 1]} ${d1} – ${MONTHS[m2 - 1]} ${d2}, ${y1}`;
  return `${MONTHS[m1 - 1]} ${d1}–${d2}, ${y1}`;
}

/** 85 → "1 h 25 min", 45 → "45 min", 120 → "2 h". */
export function fmtDuration(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function fmtKm(km: number): string {
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** Hours for display: "08:00-16:00,17:00-20:00" → "8:00 AM–4:00 PM, 5:00 PM–8:00 PM"; "closed" → "Closed". */
export function fmtHours(range: string): string {
  if (range === "closed") return "Closed";
  return range
    .split(",")
    .map((r) => r.split("-").map((t) => (t === "24:00" ? "12:00 AM" : fmtTime(t))).join("–"))
    .join(", ");
}

/** "2:30 PM" or "14:30" → "14:30" (for time inputs). Returns null if not a valid time. */
export function parseTimeInput(text: string): string | null {
  const t = text.trim().toUpperCase();
  const m12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/.exec(t);
  if (m12) {
    let h = Number(m12[1]);
    if (h < 1 || h > 12 || Number(m12[2]) > 59) return null;
    if (m12[3] === "AM") h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
    return `${String(h).padStart(2, "0")}:${m12[2]}`;
  }
  const m24 = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (m24 && Number(m24[1]) < 24 && Number(m24[2]) < 60) return `${m24[1].padStart(2, "0")}:${m24[2]}`;
  return null;
}
