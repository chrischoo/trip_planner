// C17: result of parsing one pasted Google Maps link or text line (PRD §8).
import { z } from "zod";

export const LatLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Where the coordinates came from. Only "place" (!3d/!4d) is exact; the others need the planner to confirm the pin. */
export const CoordSourceSchema = z.enum(["place", "query", "viewport"]);

export const ParsedPlaceSchema = LatLngSchema.extend({
  kind: z.literal("place"),
  name: z.string().min(1),
  /** True when the name was not in the link (e.g. "?q=lat,lng") and the planner should rename it. */
  nameIsPlaceholder: z.boolean(),
  coordSource: CoordSourceSchema,
  /** "needs_pin" when the coordinates are only the map viewport (@lat,lng): the card shows ⚠️ until the pin is confirmed. */
  status: z.enum(["ok", "needs_pin"]),
  featureId: z.string().optional(),
  kgId: z.string().optional(),
  /** The link with tracking parameters (entry, g_ep) removed; used for "Open place in Google Maps". */
  sourceUrl: z.string().url(),
});

export const ParsedShortLinkSchema = z.object({
  kind: z.literal("short_link"),
  /** Must be expanded by the planner-only server route (C19) and then parsed again. */
  url: z.string().url(),
});

export const ParsedTextSchema = z.object({
  kind: z.literal("text"),
  /** Plain text such as "Quezon Memorial Circle": searched with Nominatim, then the planner confirms the pin. */
  query: z.string().min(1),
});

export const RejectReasonSchema = z.enum([
  "not_google", // a URL, but not a Google Maps link
  "list", // a saved list (not supported, D14)
  "directions", // a directions link
  "no_location", // a Google Maps link with no place or coordinates in it
]);

export const ParsedRejectedSchema = z.object({
  kind: z.literal("rejected"),
  reason: RejectReasonSchema,
  input: z.string(),
  message: z.string(),
});

export const ParsedLinkSchema = z.discriminatedUnion("kind", [
  ParsedPlaceSchema,
  ParsedShortLinkSchema,
  ParsedTextSchema,
  ParsedRejectedSchema,
]);

export type LatLng = z.infer<typeof LatLngSchema>;
export type ParsedPlace = z.infer<typeof ParsedPlaceSchema>;
export type ParsedLink = z.infer<typeof ParsedLinkSchema>;
export type RejectReason = z.infer<typeof RejectReasonSchema>;
