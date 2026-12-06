// C16 Storage provider (PRD §18.4, D8, D15, INV-10). The only module that imports @vercel/blob.
// Reads always bypass the Blob cache (useCache: false); every blob is private.
import "server-only";
import { del, get, put } from "@vercel/blob";

export interface StorageProvider {
  readonly mode: "blob" | "memory";
  getJSON<T>(key: string): Promise<T | null>;
  putJSON(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}

class BlobStorage implements StorageProvider {
  readonly mode = "blob" as const;
  async getJSON<T>(key: string): Promise<T | null> {
    const r = await get(key, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text()) as T;
  }
  async putJSON(key: string, value: unknown): Promise<void> {
    await put(key, JSON.stringify(value), {
      access: "private",
      allowOverwrite: true,
      addRandomSuffix: false,
      cacheControlMaxAge: 60,
      contentType: "application/json",
    });
  }
  async delete(key: string): Promise<void> {
    await del(key);
  }
}

class MemoryStorage implements StorageProvider {
  readonly mode = "memory" as const;
  private m = ((globalThis as { __tripMem?: Map<string, string> }).__tripMem ??= new Map());
  async getJSON<T>(key: string) { const v = this.m.get(key); return v ? (JSON.parse(v) as T) : null; }
  async putJSON(key: string, value: unknown) { this.m.set(key, JSON.stringify(value)); }
  async delete(key: string) { this.m.delete(key); }
}

/** Store id encoded in a read-write token: vercel_blob_rw_<storeId>_<secret>. */
function storeIdFromToken(token: string): string {
  return (token.split("_")[3] ?? "").toLowerCase();
}

let cached: StorageProvider | undefined;

/**
 * Deployed environments always use Blob, and must hold credentials for EXPECTED_BLOB_STORE_ID
 * (trips-prod in Production, trips-preview elsewhere). A mismatch throws instead of touching the wrong store (INV-10).
 * Locally the default is in-memory; STORAGE_MODE=blob opts into the preview store.
 */
export function storage(): StorageProvider {
  if (cached) return cached;
  const deployed = Boolean(process.env.VERCEL_ENV);
  const wantBlob = deployed || process.env.STORAGE_MODE === "blob";
  if (!wantBlob) return (cached = new MemoryStorage());
  const token = process.env.BLOB_READ_WRITE_TOKEN ?? "";
  const expected = (process.env.EXPECTED_BLOB_STORE_ID ?? "").replace(/^store_/, "").toLowerCase();
  if (!token || !expected || storeIdFromToken(token) !== expected) {
    throw new Error("Storage misconfigured: Blob credentials don't match EXPECTED_BLOB_STORE_ID for this environment.");
  }
  return (cached = new BlobStorage());
}
