import { describe, expect, it } from "vitest";
import type { Transfer, Trip } from "@gb-transit/gtfs-loader";
import { createNetwork } from "../../../src/network/Network.js";
import { DepartAfterQuery } from "../../../src/query/DepartAfterQuery.js";
import { GroupStationDepartAfterQuery } from "../../../src/query/GroupStationDepartAfterQuery.js";
import { ParallelDepartAfterQuery } from "../../../src/query/ParallelDepartAfterQuery.js";
import { ParallelRangeQuery } from "../../../src/query/ParallelRangeQuery.js";
import { RangeQuery } from "../../../src/query/RangeQuery.js";
import { JourneyFactory } from "../../../src/results/JourneyFactory.js";
import type { Journey } from "../../../src/results/Journey.js";
import { feed, st, t, tf } from "../util.js";

const factory = new JourneyFactory();
const at = (hours: number, minutes = 0) => hours * 3600 + minutes * 60;

/** A footpath of ten minutes open between two times */
const open = (origin: string, destination: string, from: number, until: number): Transfer =>
  ({ ...tf(origin, destination, at(0, 10)), startTime: from, endTime: until });

const morning = open("A", "B", at(6), at(7));

/** Trains from B to C every half hour until 32:00 */
const onward = Array.from({ length: 64 }, (_, i) => t(st("B", null, i * 1800 + 1), st("C", i * 1800 + 601, null)));

// 16 October 2018 is a Tuesday and the 20th a Saturday
const TUESDAY = new Date("2018-10-16");
const SATURDAY = new Date("2018-10-20");

const saturdays = (transfer: Transfer): Transfer =>
  ({ ...transfer, days: { 0: false, 1: false, 2: false, 3: false, 4: false, 5: false, 6: true } });

function network(transfers: Transfer[], trips: Trip[] = onward) {
  const byOrigin: Record<string, Transfer[]> = {};

  for (const transfer of transfers) {
    byOrigin[transfer.origin] = [...byOrigin[transfer.origin] ?? [], transfer];
  }

  return createNetwork(feed(trips, byOrigin));
}

const times = (journeys: Journey[]) => journeys.map(j => [j.departureTime, j.arrivalTime]);

const planner = (n: ReturnType<typeof network>) => {
  const query = new GroupStationDepartAfterQuery(n, factory, 1);

  return { plan: async (...args: Parameters<typeof query.plan>) => query.plan(...args) };
};

const departAfter = {
  DepartAfterQuery: async (n: ReturnType<typeof network>, time: number, to: string, date = TUESDAY) =>
    new DepartAfterQuery(n, factory, 1).plan("A", to, date, time),
  GroupStationDepartAfterQuery: async (n: ReturnType<typeof network>, time: number, to: string, date = TUESDAY) =>
    new GroupStationDepartAfterQuery(n, factory, 1).plan(["A"], [to], date, time),
  ParallelDepartAfterQuery: (n: ReturnType<typeof network>, time: number, to: string, date = TUESDAY) =>
    new ParallelDepartAfterQuery([planner(n)]).plan("A", to, date, time)
};

describe.each(Object.entries(departAfter))("%s with opening hours", (_, plan) => {

  const onTheHalfHour = network([morning]);

  it.each([
    ["waits for it to open", at(5), at(6, 20) + 1, at(6, 40) + 1],
    ["sets off as it opens", at(6), at(6, 20) + 1, at(6, 40) + 1],
    ["sets off while it is open", at(6, 30), at(6, 50) + 1, at(7, 10) + 1],
    ["sets off as it closes", at(7), at(7), at(7, 40) + 1],
    ["waits for the next morning when it has closed", at(7, 1), at(30, 20) + 1, at(30, 40) + 1],
    ["waits for the next morning's opening", at(29), at(30, 20) + 1, at(30, 40) + 1],
    ["sets off on it the next morning", at(30, 10), at(30, 20) + 1, at(30, 40) + 1]
  ])("%s", async (_, time, departureTime, arrivalTime) => {
    expect(times(await plan(onTheHalfHour, time, "C"))).toEqual([[departureTime, arrivalTime]]);
  });

  it("does not walk it for a train leaving before it opens", async () => {
    expect(await plan(network([morning], [t(st("B", null, at(5, 30)), st("C", at(6), null))]), at(5), "C")).toEqual([]);
  });

  it("includes the waiting in a journey that only walks", async () => {
    expect(times(await plan(onTheHalfHour, at(5), "B"))).toEqual([[at(5), at(6, 10)]]);
  });

  it("waits along a chain of footpaths, leaving as late as it can for a train", async () => {
    const chain = network([tf("A", "D", at(0, 10)), open("D", "B", at(6), at(7))]);

    expect(times(await plan(chain, at(5), "B"))).toEqual([[at(5), at(6, 10)]]);
    expect(times(await plan(chain, at(5), "C"))).toEqual([[at(6, 10) + 1, at(6, 40) + 1]]);
  });

  it("takes whichever row of a pair is open", async () => {
    const rows = network([morning, { ...open("A", "B", at(8), at(9)), duration: at(0, 20) }]);

    expect(times(await plan(rows, at(6, 30), "B"))).toEqual([[at(6, 30), at(6, 40)]]);
    expect(times(await plan(rows, at(7, 30), "B"))).toEqual([[at(7, 30), at(8, 20)]]);
  });

  it("does not lose the next morning's arrival to an earlier train", async () => {
    const trips = [
      t(st("A", null, at(22)), st("B", at(23, 30), null)),
      t(st("A", null, at(22)), st("P", at(23), null)),
      t(st("P", null, at(23, 30)), st("B", at(24, 10), null))
    ];

    expect((await plan(network([open("B", "C", at(6), at(7))], trips), at(21), "C")).map(j => j.arrivalTime))
      .toEqual([at(30, 10)]);
  });

  it("does not use a footpath after midnight, or wait into a day, it is not open on", async () => {
    const arrivals = async (transfer: Transfer, arrival: number) => {
      const n = network([transfer], [t(st("A", null, at(5)), st("B", arrival, null))]);

      return (await plan(n, at(4), "C", SATURDAY)).map(j => j.arrivalTime);
    };
    const hourly = saturdays(open("B", "C", at(6), at(23)));
    const allDay = saturdays(tf("B", "C", at(0, 10)));

    expect(await arrivals(hourly, at(22))).toEqual([at(22, 10)]);
    expect(await arrivals(allDay, at(22))).toEqual([at(22, 10)]);
    expect(await arrivals(hourly, at(23, 30))).toEqual([]);
    expect(await arrivals(hourly, at(24, 10))).toEqual([]);
    expect(await arrivals(allDay, at(24, 10))).toEqual([]);
  });

});

describe("GroupStationDepartAfterQuery with opening hours", () => {

  it("is waited for from any of a group of origins to any of a group of destinations", () => {
    const query = new GroupStationDepartAfterQuery(network([morning, open("Z", "B", at(5, 30), at(7))]), factory);

    expect(times(query.plan(["A", "Z"], ["C", "Y"], TUESDAY, at(5)))).toEqual([[at(5, 50) + 1, at(6, 10) + 1]]);
  });

});

describe("range queries with opening hours", () => {

  const departures = [[at(6, 20) + 1, at(6, 40) + 1], [at(6, 50) + 1, at(7, 10) + 1], [at(7), at(7, 40) + 1]];

  it("departs when the trains can be walked to, and last as the footpath closes", () => {
    const found = new RangeQuery(network([morning]), factory, 1).plan("A", "C", TUESDAY, 1, at(7));

    expect(times(found)).toEqual(departures);
  });

  it("does the same from several planners", async () => {
    const n = network([morning]);

    expect(times(await new ParallelRangeQuery(n, [planner(n), planner(n)]).plan("A", "C", TUESDAY))).toEqual(departures);
  });

  it("lists the trains which beat a footpath that has to be waited for", () => {
    const direct = t(st("A", null, at(5)), st("C", at(5, 30), null));
    const late = t(st("B", null, at(9)), st("C", at(9, 30), null));
    const n = network([open("A", "C", at(6), at(7)), tf("A", "B", at(0, 30))], [direct, late]);

    expect(times(new RangeQuery(n, factory, 1).plan("A", "C", TUESDAY))).toEqual([
      [at(5), at(5, 30)],
      [at(8, 30), at(9, 30)]
    ]);
  });

});
