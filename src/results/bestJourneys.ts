import type { Time } from "@gb-transit/gtfs-loader";
import { isTimetableLeg, type Journey } from "./Journey.js";

/**
 * The journeys of one depart after query that no other beats on arrival and number of legs, the
 * fewest legs first. A walk is a leg, as it is a round of the scan.
 *
 * Of journeys arriving together on as many trains only one is kept: the one departing latest, then
 * the one walking least.
 */
export function bestJourneys(journeys: Journey[], departAfter: Time): Journey[] {
  const ranked = journeys
    .map(journey => rank(journey, departAfter))
    .sort((a, b) =>
      a.arrival - b.arrival
      || a.trains - b.trains
      || b.journey.departureTime - a.journey.departureTime
      || a.legs - b.legs
    )
    .filter((a, i, all) => i === 0 || a.arrival !== all[i - 1].arrival || a.trains !== all[i - 1].trains)
    .sort((a, b) => a.legs - b.legs || a.arrival - b.arrival);

  const best: Journey[] = [];
  let soonest = Number.POSITIVE_INFINITY;

  // in order of legs, so a journey is only worth keeping if it arrives before all those kept
  for (const { journey, arrival } of ranked) {
    if (arrival < soonest) {
      soonest = arrival;
      best.push(journey);
    }
  }

  return best;
}

/**
 * What a journey is ranked on, read off its legs: it arrives when its last train does, plus the
 * walks after it. A journey made only of walks has no times of its own, so it sets off when the
 * query does.
 */
function rank(journey: Journey, departAfter: Time) {
  let arrival = departAfter;
  let trains = 0;

  for (const leg of journey.legs) {
    if (isTimetableLeg(leg)) {
      arrival = leg.stopTimes[leg.stopTimes.length - 1].arrivalTime;
      trains++;
    }
    else {
      arrival += leg.duration;
    }
  }

  return { journey, arrival, trains, legs: journey.legs.length };
}
