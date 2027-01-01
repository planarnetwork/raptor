import type { Network } from "../network/Network.js";
import type { ResultsFactory } from "../results/ResultsFactory.js";
import { getDateNumber, type StopID, type Time } from "@gb-transit/gtfs-loader";
import { isTimetableLeg, type Journey } from "../results/Journey.js";
import type { JourneyFilter } from "../results/filter/JourneyFilter.js";
import { GroupStationDepartAfterQuery } from "./GroupStationDepartAfterQuery.js";
import { checkCovered } from "../network/TripCalendar.js";
import type { StopIdx } from "../network/Timetable.js";
import { DepartureTimes } from "./DepartureTimes.js";
import type { Walk } from "./Walk.js";
import { WalkFinder } from "./WalkFinder.js";

/**
 * Use the Raptor algorithm to generate a full day of results.
 */
export class RangeQuery {

  private readonly ONE_DAY = 24 * 60 * 60;
  private readonly groupQuery: GroupStationDepartAfterQuery;
  private readonly departureTimes: DepartureTimes;
  private readonly walkFinder: WalkFinder;

  constructor(readonly network: Network,readonly resultsFactory: ResultsFactory,readonly maxSearchDays: number = 3,
    private readonly filters: JourneyFilter[] = []
  ) {
    this.groupQuery = new GroupStationDepartAfterQuery(network, resultsFactory, maxSearchDays);
    this.departureTimes = new DepartureTimes(network.timetable);
    this.walkFinder = new WalkFinder(network.timetable);
  }

  /**
   * Plan every journey departing between the given times. Journeys without a train are not returned as they can set
   * off at any time.
   */
  public plan(
    origin: StopID,
    destination: StopID,
    date: Date,
    time: number = 1,
    endTime: number = this.ONE_DAY
  ): Journey[] {

    const setOffTimes = this.getSetOffTimes(origin, destination, date, time, endTime);
    const results = setOffTimes === undefined
      ? this.planByResults(origin, destination, date, time, endTime)
      : this.planByTimes(origin, destination, date, setOffTimes);

    return this.filters.reduce((rs, filter) => filter.apply(rs), results);
  }

  /**
   * Perform a query at the start time, and then continue to search one second after the earliest departure of each set
   * of results.
   */
  private planByResults(origin: StopID, destination: StopID, date: Date, time: Time, endTime: Time): Journey[] {
    const results: Journey[] = [];

    while (time < endTime) {
      const newResults = this.planTrains(origin, destination, date, time);

      results.push(...newResults);

      if (newResults.length === 0) {
        break;
      }

      time = Math.min(...newResults.map(j => j.departureTime)) + 1;
    }

    return results;
  }

  /**
   * Perform a query at each of the given times. Several of them may find the same journey, which is only kept once.
   */
  private planByTimes(origin: StopID, destination: StopID, date: Date, times: Time[]): Journey[] {
    const results = new Map<string, Journey>();

    for (const journey of times.flatMap(time => this.planTrains(origin, destination, date, time))) {
      const key = [journey.departureTime, journey.arrivalTime, journey.legs.length].join();

      if (!results.has(key)) {
        results.set(key, journey);
      }
    }

    return [...results.values()].sort((a, b) => a.departureTime - b.departureTime);
  }

  private planTrains(origin: StopID, destination: StopID, date: Date, time: Time): Journey[] {
    return this.groupQuery
      .plan([origin], [destination], date, time)
      .filter(journey => journey.legs.some(isTimetableLeg));
  }

  /**
   * If it is possible to walk to the destination the walk hides any train that arrives after it, so the results can't
   * be used to find the next time to search from. In that case return every time a train could be set off for.
   */
  private getSetOffTimes(
    origin: StopID,
    destination: StopID,
    date: Date,
    time: Time,
    endTime: Time
  ): Time[] | undefined {
    const originStop = this.network.stopIndex.get(origin);
    const destinationStop = this.network.stopIndex.get(destination);

    if (originStop === undefined || destinationStop === undefined || originStop === destinationStop) {
      return undefined;
    }

    const dateNumber = getDateNumber(date);
    const walks = this.walkFinder.getWalks(originStop, dateNumber);
    const walkToDestination = walks.get(destinationStop);

    if (walkToDestination === undefined) {
      return undefined;
    }

    checkCovered(this.network, dateNumber);

    const times = [...walks]
      .filter(([, walk]) => this.canBeatWalk(walk, walkToDestination, destinationStop))
      .flatMap(([stop, walk]) => this.departureTimes
        .getDepartures(stop, dateNumber)
        .map(departureTime => walk.getSetOffTime(departureTime))
      )
      .concat(time)
      .filter(t => t >= time && t < endTime);

    return [...new Set(times)].sort((a, b) => a - b);
  }

  /**
   * A train is only worth catching if walking to it is quicker than walking to the destination, unless the walk to the
   * destination might be closed. The interchange time at the destination is not part of the journey.
   */
  private canBeatWalk(walk: Walk, walkToDestination: Walk, destination: StopIdx): boolean {
    const interchange = this.network.timetable.interchange[destination];

    return !walkToDestination.isAlwaysOpen || walk.duration < walkToDestination.duration - interchange;
  }

}
