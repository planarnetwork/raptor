import { describe, it, expect } from "vitest";
import { feed, j, setDefaultTrip, st, t, tf } from "../util.js";
import { createNetwork, type Network } from "../../../src/network/Network.js";
import { JourneyFactory } from "../../../src/results/JourneyFactory.js";
import { MultipleCriteriaFilter } from "../../../src/results/filter/MultipleCriteriaFilter.js";
import { GroupStationDepartAfterQuery } from "../../../src/query/GroupStationDepartAfterQuery.js";

describe("GroupStationDepartAfterQuery", () => {
  const journeyFactory = new JourneyFactory();
  const filters = [new MultipleCriteriaFilter()];

  it("rejects a date the timetable has no calendar for", () => {
    const trips = [t(st("A", null, 1000), st("B", 1030, null))];
    const network = createNetwork(feed(trips));
    const query = new GroupStationDepartAfterQuery(network, journeyFactory, 1, filters);

    expect(() => query.plan(["A"], ["B"], new Date("2031-04-18"), 900))
      .toThrow(/covers 20180101 to 20201231, so it cannot plan for 20310418/);
  });

  it("returns no results for a destination the feed has no stop for", () => {
    const trips = [
      t(
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new GroupStationDepartAfterQuery(network, journeyFactory, 1, filters);

    expect(query.plan(["A"], ["Z"], new Date("2019-04-18"), 900)).toEqual([]);
  });

  it("still plans to the destinations the feed does have", () => {
    const trips = [
      t(
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new GroupStationDepartAfterQuery(network, journeyFactory, 1, filters);
    const result = query.plan(["A"], ["Z", "C"], new Date("2019-04-18"), 900);

    setDefaultTrip(result);

    expect(result).toEqual([
      j([
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      ])
    ]);
  });

  it("returns no results for an origin the feed has no stop for", () => {
    const trips = [
      t(
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new GroupStationDepartAfterQuery(network, journeyFactory, 1, filters);

    expect(query.plan(["Z"], ["C"], new Date("2019-04-18"), 900)).toEqual([]);
  });

  it("returns the best journey to any destination rather than one to each", () => {
    const trips = [
      t(
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      ),
      t(
        st("A", null, 1200),
        st("B", 1230, 1235),
        st("D", 1300, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new GroupStationDepartAfterQuery(network, journeyFactory, 1, filters);
    const result = query.plan(["A"], ["C", "D"], new Date("2019-04-18"), 900);

    setDefaultTrip(result);

    expect(result).toEqual([
      j([
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      ])
    ]);
  });

  it("puts a journey found over two days onto one clock", () => {
    const trips = [
      t(
        st("A", null, 1000),
        st("B", 1030, null)
      ),
      // the only way on to C leaves before the train from A gets in, so it is tomorrow's
      t(
        st("B", null, 500),
        st("C", 600, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new GroupStationDepartAfterQuery(network, journeyFactory, 2, filters);
    const result = query.plan(["A"], ["C"], new Date("2019-04-18"), 900);

    setDefaultTrip(result);

    // the second day's legs are a day on from the first day's, rather than back at its midnight
    expect(result).toEqual([
      j(
        [
          st("A", null, 1000),
          st("B", 1030, null)
        ],
        [
          st("B", null, 86900),
          st("C", 87000, null)
        ]
      )
    ]);
  });

  it("plans from multiple origins", () => {
    const trips = [
      t(
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      ),
      t(
        st("A", null, 1200),
        st("_", 1230, 1235),
        st("D", 1300, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new GroupStationDepartAfterQuery(network, journeyFactory, 1, filters);
    const result = query.plan(["A", "B"], ["C", "D"], new Date("2019-04-18"), 900);

    setDefaultTrip(result);

    expect(result).toEqual([
      j([
        st("B", 1030, 1035),
        st("C", 1100, null)
      ])
    ]);
  });

  it("keeps a journey of fewer legs that arrives later at another destination", () => {
    const network = createNetwork(feed([
      t(st("A", null, 1000), st("C", 1200, null)),
      t(st("A", null, 1000), st("B", 1010, null)),
      t(st("B", null, 1020), st("D", 1050, null))
    ]));

    expect(legsOf(network, ["A"], ["C", "D"])).toEqual([["A-C"], ["A-B", "B-D"]]);
  });

  it("counts a walk as a leg when keeping journeys of fewer legs", () => {
    const network = createNetwork(feed([
      t(st("A", null, 1000), st("C", 1200, null)),
      t(st("B", null, 1000), st("C", 1100, null))
    ], { "A": [tf("A", "B", 10)] }));

    expect(legsOf(network, ["A"], ["C"])).toEqual([["A-C"], ["A-B", "B-C"]]);
  });

  it("does not walk from one destination to another", () => {
    const network = createNetwork(feed(
      [t(st("A", null, 1000), st("B", 1010, null))],
      { "B": [tf("B", "C", 1)] }
    ));

    expect(legsOf(network, ["A"], ["C", "B"])).toEqual([["A-B"]]);
  });

  it("does not walk from one origin to another", () => {
    const network = createNetwork(feed(
      [t(st("B", null, 1000), st("C", 1100, null))],
      { "A": [tf("A", "B", 10)] }
    ));

    expect(legsOf(network, ["A", "B"], ["C"])).toEqual([["B-C"]]);
  });

  it("boards at the last origin a train calls at and alights at the first destination", () => {
    const network = createNetwork(feed([
      t(st("A", null, 1000), st("B", 1010, 1015), st("C", 1030, 1035), st("D", 1040, null))
    ]));

    expect(legsOf(network, ["A", "B"], ["D", "C"])).toEqual([["B-C"]]);
  });

  it("does not take a station that is also an origin as a destination", () => {
    const network = createNetwork(feed([t(st("A", null, 1000), st("B", 1010, null))]));

    expect(legsOf(network, ["A"], ["A", "B"])).toEqual([["A-B"]]);
    expect(legsOf(network, ["A"], ["A"])).toEqual([]);
    expect(legsOf(network, [], ["B"])).toEqual([]);
  });

  it("returns the same journey whatever order the stations are listed in", () => {
    const network = createNetwork(feed([
      t(st("A", null, 1000), st("C", 1100, null)),
      t(st("B", null, 1000), st("D", 1100, null))
    ]));

    expect(legsOf(network, ["B", "A"], ["D", "C"])).toEqual(legsOf(network, ["A", "B"], ["C", "D"]));
    expect(legsOf(network, ["A", "B"], ["C", "D"]).length).toEqual(1);
  });

  it("sets off on a walk at the time asked and arrives when it is walked", () => {
    const network = createNetwork(feed([], { "A": [tf("A", "B", 10)], "B": [tf("B", "C", 20)] }));

    expect(timesOf(network, "A", "B", 900)).toEqual([[900, 910]]);
    expect(timesOf(network, "A", "C", 900)).toEqual([[900, 930]]);
  });

  it("times a walk that has to wait for the next day from when it is walked", () => {
    const network = createNetwork(feed(
      [t(st("A", null, 1000), st("B", 3000, null))],
      // only open early in the day, and the train gets in after it has shut
      { "B": [{ ...tf("B", "C", 60), endTime: 2000 }] }
    ));

    expect(timesOf(network, "A", "C", 900)).toEqual([[1000, 86460]]);
  });

  it("arrives when the walk after the last train ends, where it ends after midnight", () => {
    const network = createNetwork(feed(
      [t(st("A", null, 1000), st("B", 85900, null))],
      { "B": [{ ...tf("B", "C", 600), endTime: 86399 }] },
      { "B": 300 }
    ));

    expect(timesOf(network, "A", "C", 900)).toEqual([[1000, 86500]]);
  });

  it("sets off in time for tomorrow's train where today is only a walk", () => {
    const network = createNetwork(feed(
      [t(st("B", null, 500), st("C", 600, null))],
      { "A": [tf("A", "B", 10)] }
    ));

    expect(timesOf(network, "A", "C", 900)).toEqual([[86890, 87000]]);
  });

  function timesOf(network: Network, origin: string, destination: string, time: number): number[][] {
    return new GroupStationDepartAfterQuery(network, journeyFactory, 2)
      .plan([origin], [destination], new Date("2019-04-18"), time)
      .map(journey => [journey.departureTime, journey.arrivalTime]);
  }

  function legsOf(network: Network, origins: string[], destinations: string[]): string[][] {
    return new GroupStationDepartAfterQuery(network, journeyFactory, 1)
      .plan(origins, destinations, new Date("2019-04-18"), 900)
      .map(journey => journey.legs.map(leg => `${leg.origin}-${leg.destination}`));
  }

});

describe("GroupStationDepartAfterQuery over two days", () => {

  it("does not add a next day's train to a journey that arrives after it has left", () => {
    const network = createNetwork(feed([
      t(st("A", null, 79200), st("C", 93600, null)),
      t(st("A", null, 79200), st("B", 80000, null)),
      t(st("B", null, 81000), st("C", 82800, null)),
      t(st("C", null, 3600), st("D", 4600, null))
    ]));
    const journeys = new GroupStationDepartAfterQuery(network, new JourneyFactory())
      .plan(["A"], ["D"], new Date("2018-10-16"), 79200);

    expect(journeys.map(j => j.legs.length)).toEqual([3]);
  });

});
