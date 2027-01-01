import { isTransferOpen, type DateNumber } from "@gb-transit/gtfs-loader";
import type { Transfers } from "./Timetable.js";

const filtered = new WeakMap<Transfers, Map<DateNumber, Transfers>>();

/**
 * The footpaths open on a date. They are picked out the first time a date is asked for, and where
 * all of them are open they are the timetable's own arrays.
 */
export function transfersOn(transfers: Transfers, date: DateNumber): Transfers {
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

function openTransfers(transfers: Transfers, date: DateNumber): Transfers {
  const { offsets, index, source } = transfers;

  if (source === undefined) {
    return transfers;
  }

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

  if (kept.length === index.length) {
    return transfers;
  }

  const pick = (array: Int32Array) => Int32Array.from(kept, i => array[i]);

  return {
    offsets: keptOffsets,
    index: pick(index),
    destination: pick(transfers.destination),
    duration: pick(transfers.duration),
    from: pick(transfers.from),
    until: pick(transfers.until),
    source
  };
}
