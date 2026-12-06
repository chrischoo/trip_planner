// C12 Share tokens (PRD §14.1, INV-9): ≥128-bit random, URL-safe; stored and looked up only by SHA-256 hash.
import "server-only";
import { createHash, randomBytes } from "node:crypto";

export const TOKEN_RE = /^[A-Za-z0-9_-]{22,64}$/;

export function newShareToken(): string {
  return randomBytes(16).toString("base64url"); // 128 bits → 22 chars
}

export function shareKey(token: string): string {
  return `shares/${createHash("sha256").update(token).digest("hex")}.json`;
}

export function isTokenShaped(token: string): boolean {
  return TOKEN_RE.test(token);
}
