import type { ConnectionIndex } from "../raptor/Connection.js";
import { type Origins, RaptorAlgorithm } from "../raptor/RaptorAlgorithm.js";
import { getDateNumber, type StopID, type Time } from "@gb-transit/gtfs-loader";
import type { Network } from "../network/Network.js";
import type { ResultsFactory } from "../results/ResultsFactory.js";
import { checkCovered } from "../network/TripCalendar.js";
import type { Journey } from "../results/Journey.js";
import type { JourneyFilter } from "../results/filter/JourneyFilter.js";
import { BestJourneyFilter } from "../results/filter/BestJourneyFilter.js";
import { type DayResults, OvernightJourneyFactory } from "../results/OvernightJourneyFactory.js";
import { NOT_REACHED, type StopIdx } from "../network/Timetable.js";
import type { Arrivals } from "../raptor/ScanResults.js";

/**
 * Implementation of Raptor that searches for journeys between a set of origin and destinations.
 *
 * The results are the best journeys from any origin to any destination, rather than the best to each destination.
 *
 * Only returns results from a single pass of the Raptor algorithm.
 */
export class GroupStationDepartAfterQuery {

  private readonly ONE_DAY = 24 * 60 * 60;
  private readonly raptor: RaptorAlgorithm;
  private readonly journeyFactory: OvernightJourneyFactory;
  private readonly bestJourneyFilter = new BestJourneyFilter();

  constructor(
    private readonly network: Network,
    resultsFactory: ResultsFactory,
    private readonly maxSearchDays: number = 3,
    private readonly filters: JourneyFilter[] = []
  ) {
    this.raptor = new RaptorAlgorithm(network.timetable);
    this.journeyFactory = new OvernightJourneyFactory(network, resultsFactory);
  }

  /**
   * Plan a journey between the origin and destination set of stops on the given date and time. A station in both sets
   * is only used as an origin.
   */
  public plan(origins: StopID[], destinations: StopID[], date: Date, time: Time): Journey[] {
    checkCovered(this.network, getDateNumber(date));

    const originStops = this.getStops(origins);
    const destinationStops = this.getStops(destinations).filter(stop => !originStops.includes(stop));

    if (originStops.length === 0 || destinationStops.length === 0) {
      return [];
    }

    // set the departure time for each origin
    const originTimes: Origins = new Map(originStops.map(stop => [stop, time]));

    // get the best results to any destination
    const results = this.bestJourneyFilter.apply(this.getJourneys(originTimes, destinationStops, date));

    // apply each filter to the results
    return this.filters.reduce((rs, filter) => filter.apply(rs), results);
  }

  /**
   * Find journeys using the raptor object, if no results are found then increment the day and keep
   * searching until results have been found or the maximum number of days has been reached
   */
  private getJourneys(origins: Origins, destinations: StopIdx[], startDate: Date): Journey[] {
    const days: DayResults[] = [];
    const searchDate = new Date(startDate);

    for (let i = 0; i < this.maxSearchDays; i++) {
      const date = getDateNumber(searchDate);

      // the scan can only stop early on the first day, after that it doesn't know how many legs came before
      const [kConnections, bestArrivals] = this.raptor.scan(origins, date, i === 0 ? destinations : []);

      days.push({ kConnections, origins, date });

      const results = this.journeyFactory.getJourneys(days, destinations);

      if (results.length > 0) {
        return results;
      }

      // reset the origin departure times, and increment the day by one
      origins = this.getFoundStations(kConnections, bestArrivals);
      searchDate.setDate(searchDate.getDate() + 1);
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
        origins.set(stop, Math.max(1, bestArrivals[stop] - this.ONE_DAY));
      }
    }

    return origins;
  }

  /**
   * Look up each stop once. They are sorted so the order they are given in doesn't affect the results.
   */
  private getStops(stops: StopID[]): StopIdx[] {
    const indexes = stops
      .map(stop => this.network.stopIndex.get(stop))
      .filter(stop => stop !== undefined);

    return [...new Set(indexes)].sort((a, b) => a - b);
  }

}
