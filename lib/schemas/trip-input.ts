// C17: trip data sent to the planning chatbot (PRD §9.2). Version 1.
import { z } from "zod";
import {
  ArrivalPointSchema,
  DateSchema,
  LatSchema,
  LngSchema,
  LocationIdSchema,
  PlaceIdSchema,
  TimeSchema,
} from "./common";

export const TRIP_INPUT_VERSION = 1;

export const TripInputSchema = z.object({
  format: z.literal("trip-input"),
  version: z.literal(TRIP_INPUT_VERSION),
  instructionsVersion: z.number().int().positive(),
  tripId: z.string().min(1),
  name: z.string().min(1),
  timeZone: z.string().min(1),
  startDate: DateSchema,
  endDate: DateSchema,
  locations: z.array(
    z.object({
      id: LocationIdSchema,
      name: z.string().min(1),
      lat: LatSchema,
      lng: LngSchema,
      googleMapsUrl: z.string().url().optional(),
    }),
  ),
  stays: z.array(
    z.object({
      locationId: LocationIdSchema,
      checkIn: DateSchema,
      checkOut: DateSchema,
      checkInTime: TimeSchema.optional(),
      checkOutTime: TimeSchema.optional(),
    }),
  ),
  days: z.array(
    z.object({
      date: DateSchema,
      startId: LocationIdSchema,
      endId: LocationIdSchema,
      startTime: TimeSchema,
      endTime: TimeSchema,
      transfer: z.boolean().optional(),
    }),
  ),
  places: z.array(
    z.object({
      id: PlaceIdSchema,
      name: z.string().min(1),
      lat: LatSchema,
      lng: LngSchema,
      googleMapsUrl: z.string().url().optional(),
      origin: z.literal("assistant").optional(),
      mustDo: z.boolean().optional(),
      pinnedDate: DateSchema.optional(),
      fixedTime: TimeSchema.optional(),
      visitMin: z.number().int().positive().optional(),
      notes: z.string().optional(),
      roadDistanceM: z.number().int().nonnegative().optional(),
      arrival: ArrivalPointSchema.extend({ source: z.enum(["planner", "assistant"]) }).optional(),
    }),
  ),
  prefs: z.object({
    travel: z.literal("drive"),
    transitMinSavingMin: z.number().int().nonnegative(),
    transitMinSavingPct: z.number().int().min(0).max(100),
    pace: z.enum(["relaxed", "balanced", "packed"]),
    bufferMin: z.number().int().nonnegative(),
    meals: z.enum(["lunch_dinner", "lunch", "none"]),
    extra: z.string().optional(),
  }),
});

export type TripInput = z.infer<typeof TripInputSchema>;
