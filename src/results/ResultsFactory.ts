import type { DateNumber } from "@gb-transit/gtfs-loader";
import type { Network } from "../network/Network.js";
import type { ConnectionIndex } from "../raptor/Connection.js";
import type { StopIdx } from "../network/Timetable.js";
import type { Origins } from "../raptor/RaptorAlgorithm.js";
import type { Journey } from "./Journey.js";

/**
 * Create results from the kConnections index
 */
export interface ResultsFactory {

  /**
   * The journeys to a destination. The origins are those the scan started from, with the time each
   * was started at, which is the only thing that says when a journey made of walks sets off. The date
   * is that of the scan, whose footpath hours the walks were made within.
   */
  getResults(
    kConnections: ConnectionIndex, destination: StopIdx, network: Network, origins?: Origins, date?: DateNumber
  ): Journey[];

}
