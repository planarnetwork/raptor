import { allDays, feed, j, setDefaultTrip, st, t } from "../util.js";
import { describe, it, expect } from "vitest";
import { JourneyFactory } from "../../../src/results/JourneyFactory.js";
import { createNetwork } from "../../../src/network/Network.js";
import { RangeQuery } from "../../../src/query/RangeQuery.js";
import { Service } from "@gb-transit/gtfs-loader";

describe("RangeQuery", () => {
  const journeyFactory = new JourneyFactory();

  it("performs profile queries", () => {
    const trips = [
      t(
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      ),
      t(
        st("A", null, 1100),
        st("B", 1130, 1135),
        st("C", 1200, null)
      ),
      t(
        st("A", null, 1200),
        st("B", 1230, 1235),
        st("C", 1300, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new RangeQuery(network, journeyFactory);
    const result = query.plan("A", "C", new Date("2018-10-16"));

    setDefaultTrip(result);

    expect(result).toEqual([
      j([
        st("A", null, 1000),
        st("B", 1030, 1035),
        st("C", 1100, null)
      ]),
      j([
        st("A", null, 1100),
        st("B", 1130, 1135),
        st("C", 1200, null)
      ]),
      j([
        st("A", null, 1200),
        st("B", 1230, 1235),
        st("C", 1300, null)
      ])
    ]);
  });

  /**
   * Unfortunately it is not possible to share the bestArrivals index or the state of the route scanner between
   * departure times in a range query.
   *
   * Consider a journey:
   *
   * A -> B -> C, departing at 1400, arriving at 1500
   *
   * There may be an earlier journey with no changes
   *
   * A -> C, departing at 1359 that arrives at 1501
   *
   * That is rejected because it does not improve the earliest arrival time at C
   */
  it("does not share bestArrivals or tripScanner", () => {
    const trips = [
      t(
        st("A", null, 1359),
        st("C", 1501, null)
      ),
      t(
        st("A", null, 1400),
        st("B", 1430, null)
      ),
      t(
        st("B", null, 1430),
        st("C", 1500, null)
      )
    ];

    const network = createNetwork(feed(trips));
    const query = new RangeQuery(network, journeyFactory);
    const result = query.plan("A", "C", new Date("2018-10-16"));

    setDefaultTrip(result);

    expect(result).toEqual([
      j([
        st("A", null, 1359),
        st("C", 1501, null)
      ]),
      j([
        st("A", null, 1400),
        st("B", 1430, null)
      ],
      [
        st("B", null, 1430),
        st("C", 1500, null)
      ]),
      j([
        st("A", null, 1400),
        st("B", 1430, null)
      ],
      [
        st("B", null, 1430),
        st("C", 1500, null)
      ]),
    ]);
  });

  it("plans every scan on the day asked for, after one of them has searched the next", () => {
    const tomorrow = new Service(20181017, 20181017, allDays, {});
    const trips = [
      t(st("A", null, 1000), st("B", 1030, null)),
      t(st("B", null, 500), st("C", 600, null)),
      { ...t(st("A", null, 2000), st("C", 2100, null)), service: tomorrow }
    ];

    const network = createNetwork(feed(trips));
    const query = new RangeQuery(network, journeyFactory);
    const date = new Date("2018-10-16");
    const result = query.plan("A", "C", date);

    expect(result.map(journey => journey.departureTime)).toEqual([1000]);
    expect(date).toEqual(new Date("2018-10-16"));
  });

});
