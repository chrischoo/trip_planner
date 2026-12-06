// C17: shared field formats for the app ↔ chatbot contract (PRD §9.2, §10).
import { z } from "zod";

/** 24-hour local time "HH:MM" (display is 12-hour, PRD §17). */
export const TimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour "HH:MM"');
/** ISO calendar date "YYYY-MM-DD". */
export const DateSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Use "YYYY-MM-DD"');
export const LatSchema = z.number().min(-90).max(90);
export const LngSchema = z.number().min(-180).max(180);

export const LocationIdSchema = z.string().regex(/^h\d+$/, 'Start/end location ids look like "h1"');
export const PlaceIdSchema = z.string().regex(/^[pc]\d+$/, 'Place ids look like "p7" (yours) or "c1" (added by the assistant)');
export const AnyIdSchema = z.union([LocationIdSchema, PlaceIdSchema]);

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
/** Per weekday: "09:00-17:00", several ranges "09:00-12:00,13:00-17:00", or "closed". Missing day = unknown. */
export const HoursRangeSchema = z
  .string()
  .regex(/^(closed|([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d(,([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d)*)$/);
export const WeeklyHoursSchema = z.partialRecord(z.enum(WEEKDAYS), HoursRangeSchema);

/** Where a visit starts by road for "area" places (D18). */
export const ArrivalPointSchema = z.object({
  name: z.string().min(1),
  lat: LatSchema,
  lng: LngSchema,
  googleMapsUrl: z.string().url().optional(),
  note: z.string().optional(),
});
