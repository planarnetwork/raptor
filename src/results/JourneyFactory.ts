import { isTransfer, type ConnectionIndex } from "../raptor/Connection.js";
import {
  walkArrival, walkDeparture, type DateNumber, type Time, type Transfer
} from "@gb-transit/gtfs-loader";
import type { StopIdx } from "../network/Timetable.js";
import type { Network } from "../network/Network.js";
import type { Origins } from "../raptor/RaptorAlgorithm.js";
import { originIndexOf, stopTimesOf, tripOf } from "../raptor/Connection.js";
import type { ResultsFactory } from "./ResultsFactory.js";
import { isTimetableLeg } from "./Journey.js";
import type { AnyLeg, Journey, TimetableLeg } from "./Journey.js";

/**
 * Extracts journeys from the kConnections index.
 */
export class JourneyFactory implements ResultsFactory {

  /**
   * Take the best result of each round for the given destination and turn it into a journey.
   */
  public getResults(
    kConnections: ConnectionIndex,
    destination: StopIdx,
    network: Network,
    origins: Origins = new Map(),
    date: DateNumber = 0
  ): Journey[] {
    const results: Journey[] = [];

    for (const k of Object.keys(kConnections[destination])) {
      const legs = this.getJourneyLegs(kConnections, k, destination, network);
      const startTime = origins.get(network.stopIndex.get(legs[0].origin) as StopIdx) ?? 0;
      const departureTime = this.getDepartureTime(legs, startTime, date);
      const arrivalTime = this.getArrivalTime(legs, startTime, date);

      results.push({ legs, departureTime, arrivalTime });
    }

    return results;
  }

  /**
   * Iterate back through each connection and build up a series of legs to plan the journey
   */
  private getJourneyLegs(
    kConnections: ConnectionIndex,
    k: string,
    finalDestination: StopIdx,
    network: Network
  ): AnyLeg[] {
    const legs: AnyLeg[] = [];

    for (let destination = finalDestination, i = parseInt(k, 10); i > 0; i--) {
      const connection = kConnections[destination][i];

      if (isTransfer(connection)) {
        const transfer = network.transfers[connection];

        legs.push(transfer);

        destination = network.stopIndex.get(transfer.origin) as StopIdx;
      } else {
        const origin = originIndexOf(network, connection);

        legs.push({
          stopTimes: stopTimesOf(network, connection),
          origin: network.stopIds[origin],
          destination: network.stopIds[destination],
          trip: tripOf(network, connection)
        });

        destination = origin;
      }
    }

    return legs.reverse();
  }

  private getDepartureTime(legs: AnyLeg[], startTime: Time, date: DateNumber): Time {
    const train = legs.findIndex(isTimetableLeg);

    // a journey made only of walks sets off as soon as the scan does
    return train === -1
      ? startTime
      : walkDeparture(legs.slice(0, train) as Transfer[], date, (legs[train] as TimetableLeg).stopTimes[0].departureTime);
  }

  private getArrivalTime(legs: AnyLeg[], startTime: Time, date: DateNumber): Time {
    const train = legs.findLastIndex(isTimetableLeg);
    const arrival = train === -1 ? startTime : (legs[train] as TimetableLeg).stopTimes.at(-1)!.arrivalTime;

    return walkArrival(legs.slice(train + 1) as Transfer[], date, arrival);
  }
}
