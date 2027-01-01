import type { ConnectionIndex } from "./Connection.js";
import { setOffTime, type DateNumber, type Time } from "@gb-transit/gtfs-loader";
import { RouteQueue } from "./Queue.js";
import { RouteCursor } from "./RouteCursor.js";
import { NO_TRIP, TripScanner } from "./TripScanner.js";
import { type Arrivals, ScanResults } from "./ScanResults.js";
import { NOT_REACHED, type StopIdx, type Timetable, type DatedTransfers } from "../network/Timetable.js";
import { TransferCalendar } from "../network/TransferCalendar.js";

/**
 * Implementation of the Raptor journey planning algorithm
 */
export class RaptorAlgorithm {
  /**
   * Reused by every scan. A scan is synchronous, so there is never more than one route in flight.
   */
  private readonly routes: RouteCursor;
  private readonly queue: RouteQueue;
  private readonly transferCalendar: TransferCalendar;

  constructor(
    private readonly timetable: Timetable
  ) {
    this.routes = new RouteCursor(timetable.routes);
    this.queue = new RouteQueue(timetable.routes.stopOffsets.length - 1);
    this.transferCalendar = new TransferCalendar(timetable.transfers);
  }

  /**
   * Perform a plan of the routes at a given time and return the resulting kConnections index
   *
   * If there are any destinations the scan only looks for the best journeys to one of them, so the
   * results for every other stop are incomplete. Otherwise it finds the best arrival at every stop.
   */
  public scan(origins: Origins, date: DateNumber, destinations: StopIdx[] = []): [ConnectionIndex, Arrivals] {
    const { interchange } = this.timetable;
    const tripScanner = new TripScanner(this.timetable.routes, date);
    const results = new ScanResults(interchange.length, origins, destinations, interchange);
    const transfers = this.transferCalendar.getTransfers(date);

    let markedStops = [...origins.keys()];

    while (markedStops.length > 0) {
      results.addRound();

      this.scanRoutes(results, tripScanner, markedStops);
      this.scanTransfers(results, transfers, markedStops);

      markedStops = results.getMarkedStops();
    }

    return results.finalize();
  }

  private scanRoutes(results: ScanResults, tripScanner: TripScanner, markedStops: StopIdx[]): void {
    const { interchange } = this.timetable;

    this.queue.build(this.timetable.routesByStop, markedStops);

    for (let q = 0; q < this.queue.length; q++) {
      const route = this.queue.routeAt(q);

      this.routes.moveTo(route);
      tripScanner.startRoute(this.routes);

      let boardingPoint = -1;
      let trip = NO_TRIP;

      for (let pi = this.queue.startPositionOf(route); pi < this.routes.numStops; pi++) {
        const stop = this.routes.stopAt(pi);
        const previousArrival = results.previousArrival(stop);
        const arrival = trip === NO_TRIP ? NOT_REACHED : this.routes.arrival(trip, pi) + interchange[stop];

        if (this.routes.canDropOff(pi) && results.isImprovement(stop, arrival)) {
          results.setTrip(route, this.routes.globalTrip(trip), boardingPoint, pi, stop, arrival);
        }
        // reaching the stop earlier by other means may make an earlier trip on this route
        // catchable, but only where the route picks passengers up
        else if (this.routes.canPickUp(pi) && previousArrival !== NOT_REACHED && previousArrival < arrival) {
          const newTrip = tripScanner.earliestTrip(this.routes, pi, previousArrival);

          if (newTrip !== NO_TRIP) {
            trip = newTrip;
            boardingPoint = pi;
          }
        }
      }
    }
  }

  private scanTransfers(results: ScanResults, transfers: DatedTransfers, markedStops: StopIdx[]): void {
    const { interchange } = this.timetable;
    const { offsets, index, destination, duration, hours } = transfers;

    for (const stop of markedStops) {
      const previousArrival = results.previousArrival(stop);
      const end = offsets[stop + 1];

      for (let i = offsets[stop]; i < end; i++) {
        const to = destination[i];
        const arrival = setOffTime(hours[i], previousArrival) + duration[i] + interchange[to];

        if (results.isImprovement(to, arrival)) {
          results.setTransfer(index[i], to, arrival);
        }
      }
    }
  }
}

/**
 * The stops a search starts from, each with the time it is reached at
 */
export type Origins = Map<StopIdx, Time>;
