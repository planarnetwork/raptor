import { isTimetableLeg, type Journey } from "./Journey.js";

/**
 * The journeys of one depart after query that no other beats on arrival and number of legs, the
 * fewest legs first. A walk is a leg, as it is a round of the scan.
 *
 * Of journeys arriving together on as many trains only one is kept: the one departing latest, then
 * the one walking least.
 */
export function bestJourneys(journeys: Journey[]): Journey[] {
  const ranked = journeys
    .map(rank)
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
 * What a journey is ranked on
 */
function rank(journey: Journey) {
  const trains = journey.legs.filter(isTimetableLeg).length;

  return { journey, arrival: journey.arrivalTime, trains, legs: journey.legs.length };
}
