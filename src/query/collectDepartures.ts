import type { Time } from "@gb-transit/gtfs-loader";
import type { Timetable } from "../network/Timetable.js";

/**
 * Add the times a journey could leave the origin to catch a trip departing the given stop, which
 * is the trip's departure less the time it takes to walk there. The offset is that of the date in
 * the trip calendar, and only times from `from` up to `until` are added.
 */
export function collectDepartures(
  times: Set<Time>,
  { routes, routesByStop }: Timetable,
  stop: number,
  walk: Time,
  offset: number,
  from: Time,
  until: Time
): void {
  const { stopOffsets, stopTimesBase, tripOffsets, departures, calendar } = routes;

  for (let i = routesByStop.offsets[stop]; i < routesByStop.offsets[stop + 1]; i++) {
    const route = routesByStop.route[i];
    const position = routesByStop.position[i];
    const stopsInRoute = stopOffsets[route + 1] - stopOffsets[route];
    const numTrips = tripOffsets[route + 1] - tripOffsets[route];

    for (let t = 0; t < numTrips; t++) {
      const trip = tripOffsets[route] + t;

      if ((calendar.runs[offset + (trip >> 3)] & (1 << (trip & 7))) === 0) {
        continue;
      }

      const departure = departures[stopTimesBase[route] + t * stopsInRoute + position] - walk;

      if (departure >= from && departure < until) {
        times.add(departure);
      }
    }
  }
}
