import { describe, expect, it } from "vitest";
import type { AnyLeg, Journey } from "../../../../src/results/Journey.js";
import { BestJourneyFilter } from "../../../../src/results/filter/BestJourneyFilter.js";
import { st, t, tf } from "../../util.js";

const walk = tf("A", "B", 100);
const trip = t(st("B", null, 1000), st("C", 1100, null));
const train: AnyLeg = { origin: "B", destination: "C", stopTimes: trip.stopTimes, trip };

function journey(departureTime: number, arrivalTime: number, ...legs: AnyLeg[]): Journey {
  return { departureTime, arrivalTime, legs };
}

describe("BestJourneyFilter", () => {
  const filter = new BestJourneyFilter();

  it("returns the journey with fewest legs first", () => {
    const direct = journey(100, 300, train);
    const change = journey(100, 200, train, train);

    expect(filter.apply([change, direct])).toEqual([direct, change]);
  });

  it("removes slower journeys with the same number of legs or more", () => {
    const fast = journey(100, 200, train);

    expect(filter.apply([journey(100, 300, train), journey(100, 250, train, train), fast])).toEqual([fast]);
  });

  it("keeps the last departure if journeys arrive at the same time on the same number of trains", () => {
    const later = journey(150, 200, walk, train);

    expect(filter.apply([journey(100, 200, train), later])).toEqual([later]);
  });

  it("does not modify the journeys it is given", () => {
    const journeys = [journey(100, 300, train, train), journey(100, 200, train)];
    const copy = [...journeys];

    filter.apply(journeys);

    expect(journeys).toEqual(copy);
  });

});
