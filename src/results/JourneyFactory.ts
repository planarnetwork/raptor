import { isTransfer, type ConnectionIndex } from "../raptor/Connection.js";
import type { Time } from "@gb-transit/gtfs-loader";
import type { StopIdx } from "../network/Timetable.js";
import type { Network } from "../network/Network.js";
import type { Origins } from "../raptor/RaptorAlgorithm.js";
import { originIndexOf, stopTimesOf, tripOf } from "../raptor/Connection.js";
import type { ResultsFactory } from "./ResultsFactory.js";
import { isTimetableLeg } from "./Journey.js";
import type { AnyLeg, Journey } from "./Journey.js";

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
    origins: Origins = new Map()
  ): Journey[] {
    const results: Journey[] = [];

    for (const k of Object.keys(kConnections[destination])) {
      const legs = this.getJourneyLegs(kConnections, k, destination, network);
      const startTime = origins.get(network.stopIndex.get(legs[0].origin) as StopIdx) ?? 0;
      const departureTime = this.getDepartureTime(legs, startTime);
      const arrivalTime = this.getArrivalTime(legs, startTime);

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

  private getDepartureTime(legs: AnyLeg[], startTime: Time): Time {
    let transferDuration = 0;

    for (const leg of legs) {
      if (!isTimetableLeg(leg)) {
        transferDuration += leg.duration;
      }
      else {
        return leg.stopTimes[0].departureTime - transferDuration;
      }
    }

    // a journey made only of walks sets off as soon as the scan does
    return startTime;
  }

  private getArrivalTime(legs: AnyLeg[], startTime: Time): Time {
    let transferDuration = 0;

    for (let i = legs.length - 1; i >= 0; i--) {
      const leg = legs[i];

      if (!isTimetableLeg(leg)) {
        transferDuration += leg.duration;
      }
      else {
        return leg.stopTimes[leg.stopTimes.length - 1].arrivalTime + transferDuration;
      }
    }

    return startTime + transferDuration;
  }
}
