import { getDateNumber, lastSetOffTime } from "@gb-transit/gtfs-loader";
import type { DateNumber, StopID, Time } from "@gb-transit/gtfs-loader";
import type { Network } from "../network/Network.js";
import { isTimetableLeg, type Journey } from "../results/Journey.js";
import type { JourneyFilter } from "../results/filter/JourneyFilter.js";
import type { AsyncPlanner } from "./AsyncPlanner.js";
import { DepartureTimes } from "./DepartureTimes.js";
import { TransferCalendar } from "../network/TransferCalendar.js";

const ONE_DAY = 24 * 60 * 60;

/**
 * A range query that scans several departure times at once.
 *
 * RangeQuery has to be sequential: it scans, looks at what came back, and starts the next scan a
 * second after the earliest journey it found. Nothing can be started until the previous scan has
 * answered. The departure times it lands on are not a secret though, they are the times trips
 * leave the origin, and the timetable already holds those. Reading them up front turns the query
 * into a list of independent scans, which can be handed to as many planners as there are.
 *
 * The scans are run in batches the size of the pool, and the results are counted after each batch,
 * so a query that only wants a few journeys stops early. That is the reason for batching rather
 * than dispatching the whole day: the work wasted by stopping late is bounded by one batch instead
 * of by however much of the day is left.
 */
export class ParallelRangeQuery {

  private readonly departureTimes: DepartureTimes;
  private readonly transferCalendar: TransferCalendar;

  constructor(
    private readonly network: Network,
    private readonly planners: AsyncPlanner[],
    private readonly filters: JourneyFilter[] = []
  ) {
    if (planners.length === 0) {
      throw new Error("A ParallelRangeQuery needs at least one planner");
    }

    this.departureTimes = new DepartureTimes(network.timetable);
    this.transferCalendar = new TransferCalendar(network.timetable.transfers);
  }

  /**
   * Plan journeys departing within the given range, stopping once maxResults of them have been
   * found rather than covering the whole range.
   */
  public async plan(
    origin: StopID,
    destination: StopID,
    date: Date,
    time: Time = 1,
    endTime: Time = ONE_DAY,
    maxResults: number = Number.MAX_SAFE_INTEGER
  ): Promise<Journey[]> {
    const departures = this.getSetOffTimes(origin, getDateNumber(date), time, endTime);
    const results: Journey[] = [];

    for (let i = 0; i < departures.length; i += this.planners.length) {
      const batch = departures.slice(i, i + this.planners.length);
      const found = await Promise.all(
        batch.map((departure, planner) => this.planners[planner].plan([origin], [destination], date, departure))
      );

      for (const journeys of found) {
        // a walk all the way can set off at any time, so it is not one of the range's
        results.push(...journeys.filter(journey => journey.legs.some(isTimetableLeg)));
      }

      if (this.applyFilters(results).length >= maxResults) {
        break;
      }
    }

    return this.applyFilters(results);
  }

  /**
   * Return every time a journey could leave the origin, in order.
   *
   * A journey may start by walking to another stop, in which case it leaves the origin in time to catch a trip there.
   */
  private getSetOffTimes(origin: StopID, date: DateNumber, time: Time, endTime: Time): Time[] {
    const stop = this.network.stopIndex.get(origin);

    if (stop === undefined) {
      return [];
    }

    const { offsets, destination, duration, hours } = this.transferCalendar.getTransfers(date);
    const times = this.departureTimes.getDepartures(stop, date);

    for (let i = offsets[stop]; i < offsets[stop + 1]; i++) {
      for (const departureTime of this.departureTimes.getDepartures(destination[i], date)) {
        times.push(lastSetOffTime(hours[i], departureTime - duration[i]));
      }
    }

    return [...new Set(times)]
      .filter(t => t >= time && t < endTime)
      .sort((a, b) => a - b);
  }

  private applyFilters(journeys: Journey[]): Journey[] {
    return this.filters.reduce((rs, filter) => filter.apply(rs), journeys);
  }

}
