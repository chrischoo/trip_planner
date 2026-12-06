// C12: PRD §14.1, INV-9, Appendix C F19.
import { describe, expect, it } from "vitest";
import { isTokenShaped, newShareToken, shareKey } from "../../lib/server/share/token";

describe("share tokens", () => {
  it("are 22+ URL-safe characters (128 bits) with no collisions in 10,000", () => {
    const set = new Set(Array.from({ length: 10_000 }, newShareToken));
    expect(set.size).toBe(10_000);
    for (const t of [...set].slice(0, 50)) expect(isTokenShaped(t)).toBe(true);
  });
  it("are stored by SHA-256 hash, never as the plain token", () => {
    const t = newShareToken();
    expect(shareKey(t)).toMatch(/^shares\/[0-9a-f]{64}\.json$/);
    expect(shareKey(t)).not.toContain(t);
  });
  it("reject odd shapes (path tricks, too short)", () => {
    for (const bad of ["", "abc", "../../trips/x", "a".repeat(100), "has space in it 1234567"]) expect(isTokenShaped(bad)).toBe(false);
  });
});
