import { describe, expect, it } from "vitest";
import { hashPasscode, verifyPasscode } from "../../lib/server/auth/passcode";

describe("admin passcode hashing (C03, PRD §6.1)", () => {
  it("verifies the right passcode and rejects a wrong one", async () => {
    const hash = await hashPasscode("correct horse battery");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(hash).not.toContain("correct horse battery");
    expect(await verifyPasscode("correct horse battery", hash)).toBe(true);
    expect(await verifyPasscode("correct horse batterY", hash)).toBe(false);
  });

  it("salts each hash differently", async () => {
    expect(await hashPasscode("same passcode 123")).not.toBe(await hashPasscode("same passcode 123"));
  });

  it("rejects short passcodes", async () => {
    await expect(hashPasscode("short")).rejects.toThrow(/at least/);
  });

  it("returns false for malformed stored hashes instead of throwing", async () => {
    for (const bad of ["", "plain", "scrypt$1$2$3", "bcrypt$a$b$c$d$e", "scrypt$x$8$1$abc$def"]) {
      expect(await verifyPasscode("anything at all", bad)).toBe(false);
    }
  });
});
