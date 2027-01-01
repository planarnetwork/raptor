import {
  walkArrival, walkDeparture, type DateNumber, type StopID, type Time, type Transfer
} from "@gb-transit/gtfs-loader";
import type { Network } from "../network/Network.js";
import type { StopIdx } from "../network/Timetable.js";
import type { ConnectionIndex } from "../raptor/Connection.js";
import type { Origins } from "../raptor/RaptorAlgorithm.js";
import { isTimetableLeg, type AnyLeg, type Journey } from "./Journey.js";
import type { ResultsFactory } from "./ResultsFactory.js";

/**
 * Creates journeys that may span multiple days by stitching together the results of each day's scan.
 */
export class OvernightJourneyFactory {

  private readonly ONE_DAY = 24 * 60 * 60;

  constructor(
    private readonly network: Network,
    private readonly resultsFactory: ResultsFactory
  ) { }

  /**
   * Get the journeys that arrive on the last day and then work back through each day pre-pending journeys
   */
  public getJourneys(days: DayResults[], destinations: StopIdx[]): Journey[] {
    const lastDay = days[days.length - 1];
    let journeys = destinations.flatMap(destination => this.getDayJourneys(lastDay, destination));

    for (let i = days.length - 2; i >= 0; i--) {
      journeys = journeys.flatMap(journey => this.completeJourney(journey, days[i], days[i + 1].date));
    }

    return journeys;
  }

  private getDayJourneys({ kConnections, origins, date }: DayResults, destination: StopIdx): Journey[] {
    return this.resultsFactory.getResults(kConnections, destination, this.network, origins, date);
  }

  /**
   * Find the journeys that reach the origin of journey B on the day before and add journey B to the end of them
   */
  private completeJourney(journeyB: Journey, previousDay: DayResults, dateB: DateNumber): Journey[] {
    const origin = this.getStop(journeyB.legs[0].origin);

    return this.getDayJourneys(previousDay, origin)
      .filter(journeyA => this.canConnect(journeyA, journeyB, origin))
      .map(journeyA => this.mergeJourneys(journeyA, journeyB, previousDay.date, dateB));
  }

  /**
   * The next day is searched from the earliest arrival at each stop, journeys with fewer legs may arrive too late
   */
  private canConnect(journeyA: Journey, journeyB: Journey, stop: StopIdx): boolean {
    const readyTime = journeyA.arrivalTime - this.ONE_DAY + this.network.timetable.interchange[stop];

    return !this.hasTrain(journeyB) || readyTime <= journeyB.departureTime;
  }

  /**
   * Add journey B to the end of journey A and correct the arrival / departure times
   */
  private mergeJourneys(journeyA: Journey, journeyB: Journey, dateA: DateNumber, dateB: DateNumber): Journey {
    return {
      legs: journeyA.legs.concat(journeyB.legs.map(leg => this.moveToNextDay(leg))),
      departureTime: this.getDepartureTime(journeyA, journeyB, dateA),
      arrivalTime: this.getArrivalTime(journeyA, journeyB, dateB)
    };
  }

  /**
   * If journey A is only a walk, leave as late as possible to catch the first train of journey B
   */
  private getDepartureTime(journeyA: Journey, journeyB: Journey, dateA: DateNumber): Time {
    return !this.hasTrain(journeyA) && this.hasTrain(journeyB)
      ? walkDeparture(journeyA.legs as Transfer[], dateA, journeyB.departureTime + this.ONE_DAY)
      : journeyA.departureTime;
  }

  /**
   * If journey B is only a walk, set off as soon as journey A arrives
   */
  private getArrivalTime(journeyA: Journey, journeyB: Journey, dateB: DateNumber): Time {
    const arrivalTime = this.hasTrain(journeyB)
      ? journeyB.arrivalTime
      : walkArrival(journeyB.legs as Transfer[], dateB, Math.max(0, journeyA.arrivalTime - this.ONE_DAY));

    return arrivalTime + this.ONE_DAY;
  }

  /**
   * Times are relative to midnight on the day of the scan, so add a day to make them relative to the start of the
   * journey. The stop times are shared with other journeys so they must be copied.
   */
  private moveToNextDay(leg: AnyLeg): AnyLeg {
    if (!isTimetableLeg(leg)) {
      return leg;
    }

    return {
      ...leg,
      stopTimes: leg.stopTimes.map(stopTime => ({
        ...stopTime,
        arrivalTime: stopTime.arrivalTime + this.ONE_DAY,
        departureTime: stopTime.departureTime + this.ONE_DAY
      }))
    };
  }

  private hasTrain(journey: Journey): boolean {
    return journey.legs.some(isTimetableLeg);
  }

  private getStop(stop: StopID): StopIdx {
    return this.network.stopIndex.get(stop) as StopIdx;
  }

}

/**
 * The results of scanning a single day and the times that it was scanned from
 */
export interface DayResults {
  kConnections: ConnectionIndex;
  origins: Origins;
  date: DateNumber;
}
