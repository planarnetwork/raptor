import { isTimetableLeg, type Journey } from "../Journey.js";
import type { JourneyFilter } from "./JourneyFilter.js";

/**
 * Keeps the journeys that no other beats on both arrival time and number of legs, whatever time they depart.
 */
export class BestJourneyFilter implements JourneyFilter {

  /**
   * Return the best journeys, fewest legs first
   */
  public apply(journeys: Journey[]): Journey[] {
    const results: Journey[] = [];

    // each journey has more legs than the last, so it has to arrive earlier to be worth keeping
    for (const journey of this.removeAlternatives(journeys).sort(this.sortByLegs)) {
      if (results.length === 0 || journey.arrivalTime < results[results.length - 1].arrivalTime) {
        results.push(journey);
      }
    }

    return results;
  }

  /**
   * Where journeys arrive at the same time on the same number of trains, keep the one that departs last
   */
  private removeAlternatives(journeys: Journey[]): Journey[] {
    return [...journeys]
      .sort((a, b) => this.sortByArrival(a, b))
      .filter((a, i, js) => i === 0
        || a.arrivalTime !== js[i - 1].arrivalTime
        || this.countTrains(a) !== this.countTrains(js[i - 1])
      );
  }

  /**
   * Sort by arrival time, using the fewest trains, latest departure and then fewest legs as tie breakers
   */
  private sortByArrival(a: Journey, b: Journey): number {
    return a.arrivalTime - b.arrivalTime
      || this.countTrains(a) - this.countTrains(b)
      || b.departureTime - a.departureTime
      || a.legs.length - b.legs.length;
  }

  private sortByLegs(a: Journey, b: Journey): number {
    return a.legs.length - b.legs.length || a.arrivalTime - b.arrivalTime;
  }

  private countTrains(journey: Journey): number {
    return journey.legs.filter(isTimetableLeg).length;
  }

}
