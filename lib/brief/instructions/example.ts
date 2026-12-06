// C07: the worked example shown in the Planning Instructions. Validated against TripPlanSchema in tests,
// so the example can never drift from the real reply format. Illustrative only (not a real trip).
import type { TripPlanInput } from "../../schemas/trip-plan";

export const EXAMPLE_TRIP_PLAN: TripPlanInput = {
  format: "trip-plan",
  version: 1,
  tripId: "t_example",
  summary: "Day 1 stays in the city; day 2 moves to the second hotel via the lake.",
  newPlaces: [
    {
      id: "c1",
      name: "Example Lakeview Restaurant",
      lat: 14.1016,
      lng: 120.953,
      googleMapsUrl: "https://maps.google.com/?q=14.1016,120.953",
      category: "restaurant",
      reason: "Lunch on the way, with a lake view",
    },
  ],
  placeInfo: [
    {
      placeId: "p3",
      hours: { mon: "08:00-17:00", tue: "08:00-17:00", sat: "07:00-18:00", sun: "07:00-18:00" },
      hoursSource: "official website, checked 2026-12",
      arrival: {
        name: "Example boat jump-off",
        lat: 14.0952,
        lng: 121.0186,
        note: "Boats to the island leave here; about 30 min each way",
      },
    },
  ],
  days: [
    {
      date: "2026-12-20",
      title: "City parks",
      startPlaceId: "h1",
      endPlaceId: "h1",
      depart: "09:00",
      stops: [
        { placeId: "p1", arrive: "09:25", depart: "11:00", travelFromPrevMin: 25, mode: "drive" },
        { placeId: "p2", arrive: "11:40", depart: "13:30", travelFromPrevMin: 30, mode: "drive", note: "Lunch inside the park" },
      ],
      returnArrive: "14:15",
      notes: "Short first day after arrival.",
    },
    {
      date: "2026-12-21",
      title: "Transfer day via the lake",
      startPlaceId: "h1",
      endPlaceId: "h2",
      depart: "10:00",
      stops: [
        {
          placeId: "p3",
          arrive: "11:30",
          depart: "14:00",
          travelFromPrevMin: 80,
          mode: "drive",
          note: "Includes the boat crossing (about 1 h return)",
        },
        { placeId: "c1", arrive: "14:30", depart: "15:30", travelFromPrevMin: 25, mode: "drive" },
      ],
      returnArrive: "16:00",
      notes: "Check out at 10:00 with luggage; arrive after the 14:00 check-in.",
    },
  ],
  unscheduled: [{ placeId: "p4", reason: "Closed on Mondays, and your only nearby day is a Monday." }],
  questions: ["Would you like an earlier start on day 2 to beat traffic?"],
};
