// C21: PRD §17, Appendix C F37.
import { describe, expect, it } from "vitest";
import { fmtDate, fmtDateRange, fmtDuration, fmtHours, fmtTime, parseTimeInput } from "../../lib/format";

describe("12-hour English formatting (D13)", () => {
  it.each([
    ["14:30", "2:30 PM"], ["00:05", "12:05 AM"], ["12:00", "12:00 PM"], ["09:00", "9:00 AM"], ["23:59", "11:59 PM"],
  ])("%s → %s", (a, b) => expect(fmtTime(a)).toBe(b));

  it("dates ignore the device time zone", () => {
    expect(fmtDate("2026-12-22")).toBe("Tue, Dec 22");
    expect(fmtDate("2026-12-26", { withYear: true })).toBe("Sat, Dec 26, 2026");
    expect(fmtDateRange("2026-12-22", "2026-12-26")).toBe("Dec 22–26, 2026");
    expect(fmtDateRange("2026-12-30", "2027-01-02")).toBe("Dec 30, 2026 – Jan 2, 2027");
  });

  it("durations and hours", () => {
    expect(fmtDuration(85)).toBe("1 h 25 min");
    expect(fmtDuration(45)).toBe("45 min");
    expect(fmtDuration(120)).toBe("2 h");
    expect(fmtHours("08:00-16:00")).toBe("8:00 AM–4:00 PM");
    expect(fmtHours("09:00-12:00,13:00-17:00")).toBe("9:00 AM–12:00 PM, 1:00 PM–5:00 PM");
    expect(fmtHours("closed")).toBe("Closed");
  });

  it("time inputs accept AM/PM and store 24-hour", () => {
    expect(parseTimeInput("2:30 pm")).toBe("14:30");
    expect(parseTimeInput("12:15 AM")).toBe("00:15");
    expect(parseTimeInput("12:00 PM")).toBe("12:00");
    expect(parseTimeInput("9:05")).toBe("09:05");
    expect(parseTimeInput("13:00 PM")).toBeNull();
  });
});
