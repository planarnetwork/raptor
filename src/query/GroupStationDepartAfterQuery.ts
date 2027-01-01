import type { ConnectionIndex } from "../raptor/Connection.js";
import { type Origins, RaptorAlgorithm } from "../raptor/RaptorAlgorithm.js";
import {
  walkArrival, walkDeparture, type DateNumber, type StopID, type Time, type Transfer
} from "@gb-transit/gtfs-loader";
import type { Network } from "../network/Network.js";
import type { ResultsFactory } from "../results/ResultsFactory.js";
import { checkCovered } from "../network/TripCalendar.js";
import { getDateNumber } from "@gb-transit/gtfs-loader";
import { isTimetableLeg } from "../results/Journey.js";
import type { AnyLeg, Journey } from "../results/Journey.js";
import type { JourneyFilter } from "../results/filter/JourneyFilter.js";
import { NOT_REACHED, type StopIdx } from "../network/Timetable.js";
import type { Arrivals } from "../raptor/ScanResults.js";
import { bestJourneys } from "../results/bestJourneys.js";

/**
 * Seconds in a day
 */
const DAY = 86400;

/**
 * Implementation of Raptor that searches for journeys between a set of origin and destinations.
 *
 * The journeys returned are the best from any origin to any destination, not the best to each
 * destination: none arrives no later than another in no more legs. A journey does not walk from
 * one origin to start at another, a train calling at several origins is boarded at the last of them,
 * and a journey ends at the first destination it reaches. A station in both sets is not a
 * destination.
 *
 * Only returns results from a single pass of the Raptor algorithm.
 */
export class GroupStationDepartAfterQuery {

  private readonly raptor: RaptorAlgorithm;

  constructor(
    private readonly network: Network,
    private readonly resultsFactory: ResultsFactory,
    private readonly maxSearchDays: number = 3,
    private readonly filters: JourneyFilter[] = []
  ) {
    this.raptor = new RaptorAlgorithm(network.timetable);
  }

  /**
   * Plan a journey from any of the origins to any of the destinations on the given date and time,
   * the journey of fewest legs first. The order the stations are given in makes no difference.
   */
  public plan(origins: StopID[], destinations: StopID[], date: Date, time: Time): Journey[] {
    checkCovered(this.network, getDateNumber(date));

    // the algorithm works in stop indexes, the query in the ids the caller knows
    const originStops = this.toStopIndexes(origins);
    const destinationStops = this.toStopIndexes(destinations).filter(stop => !originStops.includes(stop));

    if (originStops.length === 0 || destinationStops.length === 0) {
      return [];
    }

    const originTimes: Origins = new Map(originStops.map(stop => [stop, time]));
    const results = bestJourneys(this.getJourneys(originTimes, destinationStops, date));

    // apply each filter to the results
    return this.filters.reduce((rs, filter) => filter.apply(rs), results);
  }

  /**
   * Find journeys using the raptor object, if no results are found then increment the day and keep
   * searching until results have been found or the maximum number of days has been reached
   */
  private getJourneys(origins: Origins, destinations: StopIdx[], startDate: Date): Journey[] {
    const previousDays: Scan[] = [];
    // the caller's date is theirs, and a range query plans every scan with it
    const date = new Date(startDate);

    for (let i = 0; i < this.maxSearchDays; i++) {
      // a later day's rounds count only that day's legs, so an arrival in one says nothing about the
      // journeys of fewer legs altogether, and that day is scanned one to all
      const scanDate = getDateNumber(date);
      const [kConnections, bestArrivals] = this.raptor.scan(origins, scanDate, i === 0 ? destinations : []);
      const results = this.getJourneysFromConnections(
        { kConnections, origins, date: scanDate }, previousDays, destinations
      );

      if (results.length > 0) {
        return results;
      }

      // reset the origin departure times, and increment the day by one
      previousDays.push({ kConnections, origins, date: scanDate });
      origins = this.getFoundStations(kConnections, bestArrivals);
      date.setDate(date.getDate() + 1);
    }

    return [];
  }

  /**
   * Take all the stops we've visited and set the departure time for the next day as the best arrival time at that
   * stop minus 1 day. This prevents invalid departures where the arrival time at a stop is greater than 24 hours
   * e.g. arriving at 28:30 but departing at 04:00 the next day.
   */
  private getFoundStations(kConnections: ConnectionIndex, bestArrivals: Arrivals): Origins {
    const origins: Origins = new Map();

    // create the origin departure times by subtracting 1 day from the best arrival time
    for (let stop = 0; stop < kConnections.length; stop++) {
      if (kConnections[stop].length > 0 && bestArrivals[stop] !== NOT_REACHED) {
        origins.set(stop, Math.max(1, bestArrivals[stop] - DAY));
      }
    }

    return origins;
  }

  /**
   * The stops the feed has, once each and in an order of their own, so that which of two equal
   * journeys is found does not depend on the order the caller listed the stations in
   */
  private toStopIndexes(stops: StopID[]): StopIdx[] {
    const indexes = stops
      .map(stop => this.network.stopIndex.get(stop))
      .filter(stop => stop !== undefined);

    return [...new Set(indexes)].sort((a, b) => a - b);
  }

  /**
   * Create journeys that may span multiple days by stitching together multiple kConnection results
   * into individual journeys.
   */
  private getJourneysFromConnections(
    scan: Scan,
    previousDays: Scan[],
    destinations: StopIdx[]
  ): Journey[] {

    const destinationsWithResults = destinations.filter(d => scan.kConnections[d].length > 0);
    const initialResults = destinationsWithResults
      .flatMap(d => this.resultsFactory.getResults(scan.kConnections, d, this.network, scan.origins, scan.date));

    // reverse the previous days and then work back through each one pre-pending journeys
    const days = [...previousDays, scan];
    let journeys = initialResults;

    for (let i = days.length - 2; i >= 0; i--) {
      journeys = this.completeJourneys(journeys, days[i], days[i + 1].date);
    }

    return journeys;
  }

  /**
   * Reducer that takes the current list of journeys and prepends results based on the given scan
   */
  private completeJourneys(results: Journey[], { kConnections, origins, date }: Scan, nextDate: DateNumber): Journey[] {
    // for every results we have so far
    return results.flatMap(journeyB => {
      // find some results to the origin of that result and merge them together
      const origin = this.network.stopIndex.get(journeyB.legs[0].origin) as StopIdx;

      return this.resultsFactory
        .getResults(kConnections, origin, this.network, origins, date)
        // it may have fewer legs than the arrival journey B was searched from, and arrive too late for it
        .filter(journeyA => !journeyB.legs.some(isTimetableLeg)
          || journeyA.arrivalTime - DAY + this.interchange(journeyB.legs[0].origin) <= journeyB.departureTime)
        .map(journeyA => this.mergeJourneys(journeyA, journeyB, date, nextDate));
    });
  }

  /**
   * Add journey B, found by the scan of the next date, to the end of journey A and correct the arrival
   * and departure times
   */
  private mergeJourneys(journeyA: Journey, journeyB: Journey, dateA: DateNumber, dateB: DateNumber): Journey {
    let { departureTime } = journeyA;
    let arrivalTime = journeyB.arrivalTime + DAY;

    // walks with no train before them are left until there is just time to catch the next day's
    if (!journeyA.legs.some(isTimetableLeg) && journeyB.legs.some(isTimetableLeg)) {
      departureTime = walkDeparture(journeyA.legs as Transfer[], dateA, journeyB.departureTime + DAY);
    }

    // walks with no train after them follow straight on, on the next date as soon as they are open
    if (!journeyB.legs.some(isTimetableLeg)) {
      arrivalTime = walkArrival(journeyB.legs as Transfer[], dateB, Math.max(0, journeyA.arrivalTime - DAY)) + DAY;
    }

    return {
      legs: journeyA.legs.concat(journeyB.legs.map(leg => this.nextDay(leg))),
      departureTime,
      arrivalTime
    };
  }

  private interchange(stop: StopID): Time {
    return this.network.timetable.interchange[this.network.stopIndex.get(stop) as StopIdx];
  }

  /**
   * A leg from the following day's scan, moved onto the clock the journey departed on.
   *
   * Every time in a journey counts from the midnight it started at and runs past a day rather than
   * wrapping, but each day is scanned on its own and hands back the times the feed writes for it,
   * which count from that day's midnight. Left alone, the second day's legs sit a day behind the
   * first day's and every duration taken from them - the journey's, a change's, a leg's - comes out
   * short by a day, or negative.
   *
   * The stop times are copied rather than adjusted in place: they are the feed's own, shared with
   * every other journey over the same trip. A transfer is left alone, since the times it carries
   * are the window it is available in rather than when it was made.
   */
  private nextDay(leg: AnyLeg): AnyLeg {
    if (!isTimetableLeg(leg)) {
      return leg;
    }

    return {
      ...leg,
      stopTimes: leg.stopTimes.map(stopTime => ({
        ...stopTime,
        arrivalTime: stopTime.arrivalTime + DAY,
        departureTime: stopTime.departureTime + DAY
      }))
    };
  }

}

/**
 * One day's scan: what it found, and the times it started from
 */
interface Scan {
  kConnections: ConnectionIndex;
  origins: Origins;
  date: DateNumber;
}
