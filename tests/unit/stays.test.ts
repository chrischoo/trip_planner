// lib/stays: PRD §7, D11, Appendix C F6/F34.
import { describe, expect, it } from "vitest";
import { addDays, checkStays, deriveDays } from "../../lib/stays/derive";

const A = { locationId: "h1", checkIn: "2026-12-20", checkOut: "2026-12-23" };
const B = { locationId: "h2", checkIn: "2026-12-23", checkOut: "2026-12-25" };
const base = { startDate: "2026-12-20", endDate: "2026-12-25", startTime: "09:00", endTime: "20:00" };

describe("deriveDays", () => {
  it("loops at each hotel and makes the hotel change a transfer day", () => {
    const days = deriveDays({ ...base, stays: [A, B] });
    expect(days.map((d) => `${d.date.slice(8)} ${d.startId}→${d.endId}${d.transfer ? " T" : ""}`)).toEqual([
      "20 h1→h1", "21 h1→h1", "22 h1→h1", "23 h1→h2 T", "24 h2→h2", "25 h2→h2",
    ]);
  });

  it("ends the last day at a departure point with its own end time", () => {
    const days = deriveDays({ ...base, stays: [A, B], lastEndId: "h3", lastEndTime: "13:30" });
    expect(days.at(-1)).toMatchObject({ startId: "h2", endId: "h3", endTime: "13:30", transfer: true });
  });

  it("starts day 1 at an arrival point", () => {
    expect(deriveDays({ ...base, stays: [A, B], firstStartId: "h0" })[0]).toMatchObject({ startId: "h0", endId: "h1", transfer: true });
  });

  it("handles month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    const days = deriveDays({ stays: [{ locationId: "h1", checkIn: "2026-12-30", checkOut: "2027-01-02" }], startDate: "2026-12-30", endDate: "2027-01-02", startTime: "09:00", endTime: "20:00" });
    expect(days.map((d) => d.date)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
});

describe("checkStays", () => {
  it("accepts back-to-back stays covering every night", () => expect(checkStays([A, B], base.startDate, base.endDate)).toEqual([]));
  it("names a missing night", () => {
    expect(checkStays([A, { ...B, checkIn: "2026-12-24" }], base.startDate, base.endDate)).toEqual(["No hotel for the night of 2026-12-23"]);
  });
  it("names an overlapping night", () => {
    expect(checkStays([A, { ...B, checkIn: "2026-12-22" }], base.startDate, base.endDate)).toEqual(["More than one hotel for the night of 2026-12-22"]);
  });
});
