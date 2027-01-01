import { allDays, feed, j, setDefaultTrip, st, t, tf } from "../util.js";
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

  it("lists the trains that beat walking, and not the walk", () => {
    const network = createNetwork(feed([
      t(st("A", null, 1000), st("C", 1100, null)),
      // slower than walking
      t(st("A", null, 2000), st("C", 3000, null)),
      t(st("A", null, 5000), st("C", 5100, null))
    ], { "A": [tf("A", "C", 600)] }));
    const query = new RangeQuery(network, journeyFactory);

    expect(timesOf(query.plan("A", "C", new Date("2018-10-16")))).toEqual([[1000, 1100], [5000, 5100]]);
  });

  it("finds a train walked to from a station it could also walk all the way from", () => {
    const network = createNetwork(feed(
      [t(st("B", null, 5000), st("C", 5100, null))],
      { "A": [tf("A", "B", 10), tf("A", "C", 600)] },
      { "B": 30 }
    ));
    const query = new RangeQuery(network, journeyFactory);

    expect(timesOf(query.plan("A", "C", new Date("2018-10-16")))).toEqual([[4990, 5100]]);
  });

  it("finds a train hidden by the walk beside a later one of fewer legs", () => {
    const network = createNetwork(feed([
      t(st("B", null, 4000), st("C", 4500, null)),
      // fewer legs than walking, so found even while the walk is sooner
      t(st("A", null, 5000), st("C", 5100, null))
    ], { "A": [tf("A", "B", 2000)], "B": [tf("B", "C", 2000)] }));
    const query = new RangeQuery(network, journeyFactory);

    expect(timesOf(query.plan("A", "C", new Date("2018-10-16")))).toEqual([[2000, 4500], [5000, 5100]]);
  });

  it("finds a train after a walk to where walking all the way also changes", () => {
    const network = createNetwork(feed(
      [t(st("B", null, 5000), st("C", 5100, null))],
      { "A": [tf("A", "B", 500)], "B": [tf("B", "C", 500)] },
      { "B": 600 }
    ));
    const query = new RangeQuery(network, journeyFactory);

    expect(timesOf(query.plan("A", "C", new Date("2018-10-16")))).toEqual([[4500, 5100]]);
  });

  it("finishes with no journeys where walking is the only way", () => {
    const network = createNetwork(feed([], { "A": [tf("A", "C", 600)] }));
    const query = new RangeQuery(network, journeyFactory);

    expect(query.plan("A", "C", new Date("2018-10-16"))).toEqual([]);
  });

  it("does not list a walk all the way which a footpath opening on a later day makes possible", () => {
    const network = createNetwork(feed([], {
      "A": [tf("A", "B", 600)],
      "B": [{ ...tf("B", "C", 600), startDate: 20181017 }]
    }));
    const query = new RangeQuery(network, journeyFactory);

    expect(query.plan("A", "C", new Date("2018-10-16"), 1, 1000)).toEqual([]);
  });

  function timesOf(journeys: { departureTime: number, arrivalTime: number }[]): number[][] {
    return journeys.map(journey => [journey.departureTime, journey.arrivalTime]);
  }

});
