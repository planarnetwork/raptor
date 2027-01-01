import type { DateNumber, Time } from "@gb-transit/gtfs-loader";
import type { RouteIdx, StopIdx, Timetable } from "../network/Timetable.js";
import { dayOffset, NOT_COVERED } from "../network/TripCalendar.js";

/**
 * Looks up the times that trips depart a stop.
 */
export class DepartureTimes {

  constructor(
    private readonly timetable: Timetable
  ) { }

  /**
   * Return the departure time of every trip that picks up at the stop on the given date
   */
  public getDepartures(stop: StopIdx, date: DateNumber): Time[] {
    const { offsets, route, position } = this.timetable.routesByStop;
    const calendarOffset = dayOffset(this.timetable.routes.calendar, date);
    const departures: Time[] = [];

    if (calendarOffset === NOT_COVERED) {
      return departures;
    }

    for (let i = offsets[stop]; i < offsets[stop + 1]; i++) {
      departures.push(...this.getRouteDepartures(route[i], position[i], calendarOffset));
    }

    return departures;
  }

  private getRouteDepartures(route: RouteIdx, position: number, calendarOffset: number): Time[] {
    const { stopOffsets, stopTimesBase, tripOffsets, departures, calendar } = this.timetable.routes;
    const numStops = stopOffsets[route + 1] - stopOffsets[route];
    const firstTrip = tripOffsets[route];
    const results: Time[] = [];

    for (let trip = firstTrip; trip < tripOffsets[route + 1]; trip++) {
      if ((calendar.runs[calendarOffset + (trip >> 3)] & (1 << (trip & 7))) !== 0) {
        results.push(departures[stopTimesBase[route] + (trip - firstTrip) * numStops + position]);
      }
    }

    return results;
  }

}
