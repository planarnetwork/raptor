import type { DateNumber } from "@gb-transit/gtfs-loader";
import type { StopIdx, Timetable } from "../network/Timetable.js";
import { TransferCalendar } from "../network/TransferCalendar.js";
import { Walk } from "./Walk.js";

/**
 * Finds the stops that can be reached on foot.
 */
export class WalkFinder {

  private readonly transferCalendar: TransferCalendar;

  constructor(
    private readonly timetable: Timetable
  ) {
    this.transferCalendar = new TransferCalendar(timetable.transfers);
  }

  /**
   * Return the shortest walk to every stop that can be reached on foot, including the origin itself. The interchange
   * time at each stop is part of the walk.
   */
  public getWalks(origin: StopIdx, date: DateNumber): Map<StopIdx, Walk> {
    const { offsets, destination, duration, hours } = this.transferCalendar.getTransfers(date);
    const walks = new Map([[origin, new Walk()]]);
    const queue = [origin];

    for (const stop of queue) {
      for (let i = offsets[stop]; i < offsets[stop + 1]; i++) {
        const walk = (walks.get(stop) as Walk).extend({
          duration: duration[i] + this.timetable.interchange[destination[i]],
          hours: hours[i]
        });

        const previousWalk = walks.get(destination[i]);

        if (previousWalk === undefined || walk.duration < previousWalk.duration) {
          walks.set(destination[i], walk);
          queue.push(destination[i]);
        }
      }
    }

    return walks;
  }

}
