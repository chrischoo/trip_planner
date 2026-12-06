// C09 (lib/stays): derive each day's start and end from hotel stays (PRD §7, D11). Pure.
// A day starts where you slept the night before and ends where you sleep that night; when the hotel changes it's a
// transfer day. Day 1's start and the last day's end can be overridden (e.g. arrival/departure airport).
import type { TripInput } from "../schemas/trip-input";

type Stay = TripInput["stays"][number];
type Day = TripInput["days"][number];

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Every night from the start date to the night before the end date needs exactly one stay. */
export function checkStays(stays: Stay[], startDate: string, endDate: string): string[] {
  const problems: string[] = [];
  if (!stays.length) return ["Add at least one hotel stay."];
  for (const s of stays) if (s.checkOut <= s.checkIn) problems.push(`${s.locationId}: check-out must be after check-in`);
  const nights = startDate < endDate ? datesBetween(startDate, addDays(endDate, -1)) : [];
  for (const n of nights) {
    const c = stays.filter((s) => s.checkIn <= n && n < s.checkOut).length;
    if (c === 0) problems.push(`No hotel for the night of ${n}`);
    if (c > 1) problems.push(`More than one hotel for the night of ${n}`);
  }
  return problems;
}

export function deriveDays(args: {
  stays: Stay[];
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  firstStartId?: string; // e.g. arrival airport on day 1
  lastEndId?: string; // e.g. departure airport on the last day
  lastEndTime?: string;
}): Day[] {
  const { stays, startDate, endDate } = args;
  const stayFor = (night: string) => stays.find((s) => s.checkIn <= night && night < s.checkOut)?.locationId;
  const first = stays.reduce((a, b) => (a.checkIn <= b.checkIn ? a : b)).locationId;
  const last = stays.reduce((a, b) => (a.checkOut >= b.checkOut ? a : b)).locationId;
  return datesBetween(startDate, endDate).map((date) => {
    const isFirst = date === startDate, isLast = date === endDate;
    const startId = isFirst ? (args.firstStartId ?? stayFor(date) ?? first) : (stayFor(addDays(date, -1)) ?? first);
    const endId = isLast ? (args.lastEndId ?? stayFor(addDays(date, -1)) ?? last) : (stayFor(date) ?? last);
    return {
      date,
      startId,
      endId,
      startTime: args.startTime,
      endTime: isLast && args.lastEndTime ? args.lastEndTime : args.endTime,
      ...(startId !== endId ? { transfer: true } : {}),
    };
  });
}
