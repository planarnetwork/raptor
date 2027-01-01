import { describe, expect, it } from "vitest";
import type { Transfer } from "@gb-transit/gtfs-loader";
import { createNetwork } from "../../../src/network/Network.js";
import { transfersOn } from "../../../src/network/transfersOn.js";
import { DepartAfterQuery } from "../../../src/query/DepartAfterQuery.js";
import { GroupStationDepartAfterQuery } from "../../../src/query/GroupStationDepartAfterQuery.js";
import { ParallelDepartAfterQuery } from "../../../src/query/ParallelDepartAfterQuery.js";
import { ParallelRangeQuery } from "../../../src/query/ParallelRangeQuery.js";
import { RangeQuery } from "../../../src/query/RangeQuery.js";
import { JourneyFactory } from "../../../src/results/JourneyFactory.js";
import type { Journey } from "../../../src/results/Journey.js";
import { feed, st, t, tf } from "../util.js";

const factory = new JourneyFactory();
const weekend = { 0: true, 1: false, 2: false, 3: false, 4: false, 5: false, 6: true };

// 16 October 2018 is a Tuesday and the 20th a Saturday
const tuesday = "2018-10-16";
const saturday = "2018-10-20";

/** A train from B to C, reached from A on foot by whichever of the transfers is open */
function walkThenTrain(...transfers: Transfer[]) {
  return createNetwork(feed([t(st("B", null, 1000), st("C", 1100, null))], { A: transfers }));
}

function walks(journeys: Journey[]): number[] {
  return journeys.map(journey => (journey.legs[0] as Transfer).duration);
}

const planner = (network: ReturnType<typeof createNetwork>) => {
  const query = new GroupStationDepartAfterQuery(network, factory);

  return { plan: async (...args: Parameters<typeof query.plan>) => query.plan(...args) };
};

const queries = {
  DepartAfterQuery: async (network: ReturnType<typeof createNetwork>, date: string) =>
    new DepartAfterQuery(network, factory).plan("A", "C", new Date(date), 500),
  GroupStationDepartAfterQuery: async (network: ReturnType<typeof createNetwork>, date: string) =>
    new GroupStationDepartAfterQuery(network, factory).plan(["A"], ["C"], new Date(date), 500),
  RangeQuery: async (network: ReturnType<typeof createNetwork>, date: string) =>
    new RangeQuery(network, factory, 1).plan("A", "C", new Date(date)),
  ParallelDepartAfterQuery: (network: ReturnType<typeof createNetwork>, date: string) =>
    new ParallelDepartAfterQuery([planner(network)]).plan("A", "C", new Date(date), 500),
  ParallelRangeQuery: (network: ReturnType<typeof createNetwork>, date: string) =>
    new ParallelRangeQuery(network, [planner(network)]).plan("A", "C", new Date(date))
};

describe.each(Object.entries(queries))("%s with transfers limited to some dates", (_, plan) => {

  it("uses a weekend transfer on a Saturday and not on a Tuesday", async () => {
    const network = walkThenTrain({ ...tf("A", "B", 100), days: weekend });

    expect(await plan(network, tuesday)).toEqual([]);
    expect(walks(await plan(network, saturday))).toEqual([100]);
    expect(await plan(network, tuesday)).toEqual([]);
  });

  it("uses a transfer from its first date to its last", async () => {
    const network = walkThenTrain({ ...tf("A", "B", 100), startDate: 20181016, endDate: 20181018 });

    expect(await plan(network, "2018-10-15")).toEqual([]);
    expect(walks(await plan(network, "2018-10-16"))).toEqual([100]);
    expect(walks(await plan(network, "2018-10-18"))).toEqual([100]);
    expect(await plan(network, "2018-10-19")).toEqual([]);
  });

  it("takes the row open on the date where a pair has several", async () => {
    const network = walkThenTrain(
      { ...tf("A", "B", 100), endDate: 20181017 },
      { ...tf("A", "B", 200), startDate: 20181018 }
    );

    expect(walks(await plan(network, tuesday))).toEqual([100]);
    expect(walks(await plan(network, saturday))).toEqual([200]);
  });

  it("uses an unlimited transfer on any date", async () => {
    const network = walkThenTrain(tf("A", "B", 100));

    expect(walks(await plan(network, tuesday))).toEqual([100]);
    expect(walks(await plan(network, saturday))).toEqual([100]);
  });

});

describe("RangeQuery between stations joined by a weekend footpath", () => {

  it("lists the train the walk beats only on a day the walk is shut", () => {
    const network = createNetwork(feed(
      [t(st("A", null, 1000), st("B", 1500, null))],
      { A: [{ ...tf("A", "B", 100), days: weekend }] }
    ));
    const query = new RangeQuery(network, factory);

    expect(query.plan("A", "B", new Date(tuesday)).map(j => j.arrivalTime)).toEqual([1500]);
    expect(query.plan("A", "B", new Date(saturday))).toEqual([]);
  });

});

describe("transfersOn", () => {

  it("keeps the timetable's own footpaths where all are open", () => {
    const { transfers } = walkThenTrain(tf("A", "B", 100)).timetable;

    expect(transfersOn(transfers, 20181016).index).toBe(transfers.index);
  });

  it("filters once for a date", () => {
    const { transfers } = walkThenTrain({ ...tf("A", "B", 100), days: weekend }).timetable;

    expect(transfersOn(transfers, 20181016)).toBe(transfersOn(transfers, 20181016));
  });

});
