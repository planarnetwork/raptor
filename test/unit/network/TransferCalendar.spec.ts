import { describe, expect, it } from "vitest";
import { createNetwork } from "../../../src/network/Network.js";
import { TransferCalendar } from "../../../src/network/TransferCalendar.js";
import { feed, st, t, tf } from "../util.js";

const weekend = { 0: true, 1: false, 2: false, 3: false, 4: false, 5: false, 6: true };
const tuesday = 20181016;
const saturday = 20181020;

describe("TransferCalendar", () => {
  const trips = [t(st("B", null, 1000), st("C", 1100, null))];

  it("does not copy the footpaths if all of them are open", () => {
    const { transfers } = createNetwork(feed(trips, { A: [tf("A", "B", 100)] })).timetable;

    expect(new TransferCalendar(transfers).getTransfers(tuesday).index).toBe(transfers.index);
  });

  it("only filters each date once", () => {
    const { transfers } = createNetwork(feed(trips, { A: [{ ...tf("A", "B", 100), days: weekend }] })).timetable;
    const calendar = new TransferCalendar(transfers);

    expect(calendar.getTransfers(tuesday)).toBe(calendar.getTransfers(tuesday));
  });

  it("keeps the open footpaths of each stop", () => {
    const { timetable, stopIndex } = createNetwork(feed(trips, {
      A: [{ ...tf("A", "B", 100), days: weekend }, tf("A", "C", 200)],
      B: [{ ...tf("B", "C", 300), days: weekend }],
      C: [tf("C", "A", 400), { ...tf("C", "B", 500), days: weekend }]
    }));
    const calendar = new TransferCalendar(timetable.transfers);
    const durations = (date: number) => ["A", "B", "C"].map(stop => {
      const { offsets, duration } = calendar.getTransfers(date);
      const index = stopIndex.get(stop) as number;

      return [...duration.slice(offsets[index], offsets[index + 1])];
    });

    expect(durations(tuesday)).toEqual([[200], [], [400]]);
    expect(durations(saturday)).toEqual([[100, 200], [300], [400, 500]]);
  });

});
