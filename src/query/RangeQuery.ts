import type { Network } from "../network/Network.js";
import type { ResultsFactory } from "../results/ResultsFactory.js";
import {
  getDateNumber, isOpenAllDay, lastSetOffTime, type DateNumber, type StopID, type Time
} from "@gb-transit/gtfs-loader";
import { isTimetableLeg, type Journey } from "../results/Journey.js";
import type { JourneyFilter } from "../results/filter/JourneyFilter.js";
import { GroupStationDepartAfterQuery } from "./GroupStationDepartAfterQuery.js";
import { collectDepartures } from "./collectDepartures.js";
import { checkCovered, dayOffset } from "../network/TripCalendar.js";
import type { StopIdx } from "../network/Timetable.js";
import { transfersOn } from "../network/transfersOn.js";

/**
 * Use the Raptor algorithm to generate a full day of results.
 */
export class RangeQuery {

  private readonly ONE_DAY = 24 * 60 * 60;
  private readonly groupQuery: GroupStationDepartAfterQuery;

  constructor(readonly network: Network,readonly resultsFactory: ResultsFactory,readonly maxSearchDays: number = 3,
    private readonly filters: JourneyFilter[] = []
  ) {
    this.groupQuery = new GroupStationDepartAfterQuery(network, resultsFactory, maxSearchDays);
  }

  /**
   * Perform a query at midnight, and then continue to search one minute after the earliest departure of each set of
   * results.
   *
   * A journey walked all the way can set off at any time, so it is not listed. Between stations
   * joined by footpaths a search is made from every time a train can be set off for, and the trains
   * listed are those no walk beats on both arrival and number of legs.
   */
  public plan(
    origin: StopID,
    destination: StopID,
    date: Date,
    time: number = 1,
    endTime: number = this.ONE_DAY
  ): Journey[] {

    const onFoot = this.onFoot(origin, getDateNumber(date));
    const to = this.network.stopIndex.get(destination);
    const walking = to === undefined || origin === destination ? undefined : onFoot.get(to);
    const results = walking === undefined
      ? this.planByDepartures(origin, destination, date, time, endTime)
      : this.planBesideWalk(origin, destination, date, time, endTime, onFoot, walking);

    return this.filters.reduce((rs, filter) => filter.apply(rs), results);
  }

  private planByDepartures(origin: StopID, destination: StopID, date: Date, time: Time, endTime: Time): Journey[] {
    const results: Journey[] = [];

    while (time < endTime) {
      // one only walked, where a footpath opens on a later day, sets off whenever it is searched from
      const newResults = this.groupQuery.plan([origin], [destination], date, time)
        .filter(journey => journey.legs.some(isTimetableLeg));

      results.push(...newResults);

      if (newResults.length === 0) {
        break;
      }

      time = Math.min(...newResults.map(j => j.departureTime)) + 1;
    }

    return results;
  }

  /**
   * A walk hides the trains arriving after it until a search starts near enough their time, so the
   * departures of one search do not say where the next should start.
   */
  private planBesideWalk(
    origin: StopID,
    destination: StopID,
    date: Date,
    time: Time,
    endTime: Time,
    onFoot: Map<StopIdx, Walk>,
    walking: Walk
  ): Journey[] {
    checkCovered(this.network, getDateNumber(date));

    const { timetable } = this.network;
    const offset = dayOffset(timetable.routes.calendar, getDateNumber(date));
    const setOffTimes = new Set<Time>(time < endTime ? [time] : []);

    // a train boarded after walking longer than the whole way takes cannot beat the walk, if that is
    // never shut. The walk is charged the interchange time of each station passed through, but not the last
    const longest = walking.time - this.interchangeAt(this.network.stopIndex.get(destination) as StopIdx);

    for (const [stop, walk] of onFoot) {
      if (walk.time < longest || !walking.open) {
        collectDepartures(setOffTimes, timetable, stop, walk.setOff, offset, time, endTime);
      }
    }

    // the same train is found from each time until it is the next to be caught
    const results = new Map<string, Journey>();

    for (const setOff of [...setOffTimes].sort((a, b) => a - b)) {
      for (const journey of this.groupQuery.plan([origin], [destination], date, setOff)) {
        const key = `${journey.departureTime} ${journey.arrivalTime} ${journey.legs.length}`;

        if (journey.legs.some(isTimetableLeg) && !results.has(key)) {
          results.set(key, journey);
        }
      }
    }

    return [...results.values()].sort((a, b) => a.departureTime - b.departureTime);
  }

  /**
   * The stations that can be walked to from the origin, each with how long after setting off a
   * train can be boarded there
   */
  private onFoot(origin: StopID, date: DateNumber): Map<StopIdx, Walk> {
    const start = this.network.stopIndex.get(origin);

    if (start === undefined) {
      return new Map();
    }

    const transfers = transfersOn(this.network.timetable.transfers, date);
    const reached = new Map<StopIdx, Walk>([[start, { time: 0, open: true, setOff: departure => departure }]]);
    const queue = [start];

    for (const stop of queue) {
      for (let i = transfers.offsets[stop]; i < transfers.offsets[stop + 1]; i++) {
        const to = transfers.destination[i];
        const so = reached.get(stop) as Walk;
        const taken = transfers.duration[i] + this.interchangeAt(to);
        const time = so.time + taken;
        const hours = transfers.hours[i];

        if (time < (reached.get(to)?.time ?? Number.POSITIVE_INFINITY)) {
          reached.set(to, {
            time,
            open: so.open && isOpenAllDay(hours),
            setOff: departure => so.setOff(lastSetOffTime(hours, departure - taken))
          });
          queue.push(to);
        }
      }
    }

    return reached;
  }

  private interchangeAt(stop: StopIdx): Time {
    return this.network.timetable.interchange[stop];
  }

}

/** A way to a station on foot */
interface Walk {
  time: Time;
  /** whether no footpath of it is ever shut */
  open: boolean;
  /** the latest time to set off on it for a train leaving the station */
  setOff: (departure: Time) => Time;
}
