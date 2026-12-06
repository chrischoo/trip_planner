// C17: the ONLY data a share-link viewer receives (PRD §14.3, D7, INV-2). Strict allow-list: unknown keys are rejected,
// so planner-only fields (hotel names/coords, issues, questions, history) can never slip through.
import { z } from "zod";
import { DateSchema, LatSchema, LngSchema, TimeSchema } from "./common";

export const VIEWER_SNAPSHOT_VERSION = 1;

const StopSchema = z.strictObject({
  n: z.number().int().positive(),
  name: z.string().min(1),
  lat: LatSchema, // arrival point if set, otherwise the pin (never a hotel)
  lng: LngSchema,
  arrivalName: z.string().optional(),
  arrive: TimeSchema,
  depart: TimeSchema,
  note: z.string().optional(),
  hours: z.string().optional(), // that day's hours, raw "08:00-16:00" / "closed"; formatted for display
  hoursSource: z.string().optional(),
  googleMapsUrl: z.string().url().optional(),
  legFromPrev: z.strictObject({ min: z.number().int().nonnegative(), mode: z.enum(["drive", "transit"]) }),
});

export const ViewerSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(VIEWER_SNAPSHOT_VERSION),
  title: z.string().min(1),
  startDate: DateSchema,
  endDate: DateSchema,
  timeZone: z.string().min(1),
  summary: z.string().optional(),
  publishedAt: z.string().datetime(),
  bases: z.array(z.strictObject({ label: z.string().min(1), approxLat: LatSchema, approxLng: LngSchema })),
  days: z.array(
    z.strictObject({
      date: DateSchema,
      title: z.string().optional(),
      notes: z.string().optional(),
      depart: TimeSchema,
      arriveEnd: TimeSchema,
      startBase: z.number().int().nonnegative(),
      endBase: z.number().int().nonnegative(),
      transfer: z.boolean(),
      polyline: z.string(), // trimmed ~1 km from both ends
      stops: z.array(StopSchema),
    }),
  ),
});

export type ViewerSnapshot = z.infer<typeof ViewerSnapshotSchema>;
export type ViewerStop = ViewerSnapshot["days"][number]["stops"][number];
