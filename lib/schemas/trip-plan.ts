// C17: the plan the chatbot replies with (PRD §10). Version 1.
// Unknown fields are stripped (ignored), per §10 "Unknown fields are ignored".
import { z } from "zod";
import {
  ArrivalPointSchema,
  DateSchema,
  LatSchema,
  LngSchema,
  LocationIdSchema,
  PlaceIdSchema,
  TimeSchema,
  WeeklyHoursSchema,
} from "./common";

export const TRIP_PLAN_VERSION = 1;

export const NewPlaceSchema = z.object({
  id: z.string().regex(/^c\d+$/, 'Places you add need ids "c1", "c2", …'),
  name: z.string().min(1),
  lat: LatSchema,
  lng: LngSchema,
  googleMapsUrl: z.string().url().optional(),
  category: z.string().optional(),
  reason: z.string().optional(),
});

export const PlaceInfoSchema = z.object({
  placeId: PlaceIdSchema,
  hours: WeeklyHoursSchema.optional(),
  hoursSource: z.string().optional(),
  closedDates: z.array(DateSchema).optional(),
  arrival: ArrivalPointSchema.optional(),
});

export const StopSchema = z.object({
  placeId: PlaceIdSchema,
  arrive: TimeSchema,
  depart: TimeSchema,
  travelFromPrevMin: z.number().int().nonnegative(),
  mode: z.enum(["drive", "transit"]),
  transitNote: z.string().optional(),
  note: z.string().optional(),
});

export const PlanDaySchema = z.object({
  date: DateSchema,
  title: z.string().optional(),
  startPlaceId: LocationIdSchema,
  endPlaceId: LocationIdSchema,
  depart: TimeSchema,
  stops: z.array(StopSchema),
  returnArrive: TimeSchema,
  notes: z.string().optional(),
});

export const TripPlanSchema = z.object({
  format: z.literal("trip-plan"),
  version: z.literal(TRIP_PLAN_VERSION),
  tripId: z.string().min(1),
  summary: z.string().optional(),
  newPlaces: z.array(NewPlaceSchema).default([]),
  placeInfo: z.array(PlaceInfoSchema).default([]),
  days: z.array(PlanDaySchema).min(1),
  unscheduled: z.array(z.object({ placeId: PlaceIdSchema, reason: z.string().min(1) })).default([]),
  questions: z.array(z.string()).default([]),
});

export type TripPlan = z.infer<typeof TripPlanSchema>;
export type TripPlanInput = z.input<typeof TripPlanSchema>;
