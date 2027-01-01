import { getTransferHours, isTransferOpen, type DateNumber } from "@gb-transit/gtfs-loader";
import type { DatedTransfers, Transfers } from "./Timetable.js";

const filtered = new WeakMap<Transfers, Map<DateNumber, DatedTransfers>>();

/**
 * The footpaths open on a date, with the hours of each on it. They are picked out the first time a
 * date is asked for, and where all of them are open they share the timetable's own arrays.
 */
export function transfersOn(transfers: Transfers, date: DateNumber): DatedTransfers {
  let dates = filtered.get(transfers);

  if (dates === undefined) {
    dates = new Map();
    filtered.set(transfers, dates);
  }

  let open = dates.get(date);

  if (open === undefined) {
    open = openTransfers(transfers, date);
    dates.set(date, open);
  }

  return open;
}

function openTransfers(transfers: Transfers, date: DateNumber): DatedTransfers {
  const { offsets, index, source } = transfers;

  const kept: number[] = [];
  const keptOffsets = new Int32Array(offsets.length);

  for (let stop = 0; stop < offsets.length - 1; stop++) {
    for (let i = offsets[stop]; i < offsets[stop + 1]; i++) {
      if (isTransferOpen(source[index[i]], date)) {
        kept.push(i);
      }
    }

    keptOffsets[stop + 1] = kept.length;
  }

  const hours = kept.map(i => getTransferHours(source[index[i]], date));

  if (kept.length === index.length) {
    return { ...transfers, hours };
  }

  const pick = (array: Int32Array) => Int32Array.from(kept, i => array[i]);

  return {
    offsets: keptOffsets,
    index: pick(index),
    destination: pick(transfers.destination),
    duration: pick(transfers.duration),
    source,
    hours
  };
}
