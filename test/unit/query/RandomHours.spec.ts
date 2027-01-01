import { describe, expect, it } from "vitest";
import type { Interchange, Transfer, Trip } from "@gb-transit/gtfs-loader";
import { createNetwork } from "../../../src/network/Network.js";
import { GroupStationDepartAfterQuery } from "../../../src/query/GroupStationDepartAfterQuery.js";
import { RaptorAlgorithm } from "../../../src/raptor/RaptorAlgorithm.js";
import { JourneyFactory } from "../../../src/results/JourneyFactory.js";
import { isTimetableLeg, type Journey, type TimetableLeg } from "../../../src/results/Journey.js";
import { feed, st, t } from "../util.js";

const DAY = 24 * 60 * 60;
const STATIONS = ["A", "B", "C", "D", "E"];
/** The Tuesday searched and the Wednesday after it */
const DAYS = [2, 3] as const;

let seed = 1;
const random = (n: number) => {
  seed = (seed * 48271) % 2147483647;

  return seed % n;
};
const station = () => STATIONS[random(STATIONS.length)];
const otherThan = (s: string) => STATIONS[(STATIONS.indexOf(s) + 1 + random(STATIONS.length - 1)) % STATIONS.length];

/** Times are multiples of five minutes, so that a passenger often arrives as a footpath opens or shuts */
const minutes = (from: number, to: number) => (from + random(to - from)) * 300;

interface Feed {
  trips: Trip[];
  transfers: Transfer[];
  interchange: Interchange;
}

/** Trains run from four in the afternoon into the next morning, footpaths open at any time of day */
function randomFeed(): Feed {
  const trips = Array.from({ length: 12 }, () => {
    let time = minutes(192, 408);
    // a trip calls at a station once, as a route is boarded at one position in it
    const unvisited = [...STATIONS];

    return t(...Array.from({ length: 2 + random(3) }, () => {
      const call = st(unvisited.splice(random(unvisited.length), 1)[0], time, time);
      time += minutes(2, 12);

      return call;
    }));
  });

  const transfers = Array.from({ length: 7 }, () => {
    const origin = station();
    const limited = random(3) !== 0;
    const startTime = limited ? minutes(0, 276) : 0;
    const endTime = limited ? Math.min(startTime + minutes(0, 96), DAY - 1) : Number.MAX_SAFE_INTEGER;
    const transfer: Transfer = { origin, destination: otherThan(origin), duration: minutes(1, 6), startTime, endTime };

    if (random(3) === 0) {
      const open = DAYS[random(2)];
      const both = random(3) === 0;

      transfer.days = { 0: false, 1: false, 2: both || open === 2, 3: both || open === 3, 4: false, 5: false, 6: false };
    }

    return transfer;
  });

  return { trips, transfers, interchange: Object.fromEntries(STATIONS.map(s => [s, minutes(0, 3)])) };
}

/** When a passenger ready at a footpath sets off on it, if they can, trying each moment in turn */
function setOff({ days, startTime, endTime }: Transfer, ready: number): number | undefined {
  for (let time = ready; time <= 2 * DAY; time += 300) {
    const open = days === undefined || (days[2] && (time < DAY || days[3]));
    const clock = time % DAY;
    const allDay = startTime === 0 && endTime >= DAY - 1;

    if (open && (allDay || (clock >= startTime && clock <= endTime))) {
      return time;
    }
  }

  return undefined;
}

/** The soonest arrival at the destination, trying everything from everywhere the passenger can be */
function bruteForce({ trips, transfers, interchange }: Feed, origin: string, destination: string, time: number): number {
  const queue = [{ at: origin, ready: time }];
  const seen = new Set<string>();
  let soonest = Infinity;

  const reach = (at: string, arrival: number) => {
    if (at === destination) {
      soonest = Math.min(soonest, arrival);
    }

    queue.push({ at, ready: arrival + interchange[at] });
  };

  for (const { at, ready } of queue) {
    if (seen.has(`${at} ${ready}`)) {
      continue;
    }

    seen.add(`${at} ${ready}`);

    for (const { stopTimes } of trips) {
      stopTimes.forEach((call, i) => {
        if (call.stop === at && call.departureTime >= ready) {
          for (const later of stopTimes.slice(i + 1)) {
            reach(later.stop, later.arrivalTime);
          }
        }
      });
    }

    for (const transfer of transfers) {
      const leaves = setOff(transfer, ready);

      if (transfer.origin === at && transfer.destination !== origin && leaves !== undefined) {
        reach(transfer.destination, leaves + transfer.duration);
      }
    }
  }

  return soonest;
}

/** Follow the legs step by step, as the scan charges them, and fail where one cannot be made */
function follow({ interchange }: Feed, journey: Journey, time: number): number {
  let ready = time;
  const last = journey.legs[journey.legs.length - 1];

  for (const leg of journey.legs) {
    if (isTimetableLeg(leg)) {
      expect(leg.stopTimes[0].departureTime).toBeGreaterThanOrEqual(ready);
      ready = leg.stopTimes[leg.stopTimes.length - 1].arrivalTime + interchange[leg.destination];
    }
    else {
      const leaves = setOff(leg, ready);

      expect(leaves).toBeDefined();
      ready = (leaves as number) + leg.duration + interchange[leg.destination];
    }
  }

  // the times the journey gives, which leave out the interchange time, can be kept to as well
  const train = journey.legs.find(isTimetableLeg) as TimetableLeg | undefined;

  expect(journey.departureTime).toBeGreaterThanOrEqual(time);

  if (train !== undefined) {
    let clock = journey.departureTime;

    for (const leg of journey.legs.slice(0, journey.legs.indexOf(train)) as Transfer[]) {
      expect(setOff(leg, clock)).toBeDefined();
      clock = (setOff(leg, clock) as number) + leg.duration;
    }

    expect(train.stopTimes[0].departureTime).toBeGreaterThanOrEqual(clock);
  }

  if (!isTimetableLeg(last)) {
    expect(setOff(last, journey.arrivalTime - last.duration)).toBe(journey.arrivalTime - last.duration);
  }

  return ready - interchange[last.destination];
}

describe("RAPTOR against a brute force search", () => {

  it("arrives as soon over random feeds with opening hours, by journeys that can be made", () => {
    const date = new Date("2018-10-16");
    let found = 0;
    let overnight = 0;

    for (let i = 0; i < 20000; i++) {
      const timetable = randomFeed();
      const byOrigin: Record<string, Transfer[]> = {};

      for (const transfer of timetable.transfers) {
        byOrigin[transfer.origin] = [...byOrigin[transfer.origin] ?? [], transfer];
      }

      const network = createNetwork(feed(timetable.trips, byOrigin, timetable.interchange));
      const [origin, destination] = [STATIONS[0], STATIONS[1 + random(STATIONS.length - 1)]];
      const time = minutes(192, 312);
      const query = new GroupStationDepartAfterQuery(network, new JourneyFactory(), 1);
      const journeys = query.plan([origin], [destination], date, time);
      const soonest = bruteForce(timetable, origin, destination, time);

      expect(journeys.length > 0).toBe(soonest < Infinity);

      if (journeys.length === 0) {
        continue;
      }

      found++;
      overnight += soonest > DAY ? 1 : 0;
      // a journey's times leave out the interchange time before a walk, so it arrives no later
      for (const journey of journeys) {
        expect(follow(timetable, journey, time)).toBeGreaterThanOrEqual(soonest);
      }

      expect(Math.min(...journeys.map(j => j.arrivalTime))).toBeLessThanOrEqual(soonest);

      const [, arrivals] = new RaptorAlgorithm(network.timetable)
        .scan(new Map([[network.stopIndex.get(origin)!, time]]), 20181016);
      const to = network.stopIndex.get(destination)!;

      expect(arrivals[to] - network.timetable.interchange[to]).toBe(soonest);
    }

    expect(found).toBeGreaterThan(5000);
    expect(overnight).toBeGreaterThan(1000);
  }, 60_000);

});
