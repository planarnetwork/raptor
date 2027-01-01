import { getTransferHours, isTransferOpen, type DateNumber } from "@gb-transit/gtfs-loader";
import type { DatedTransfers, Transfers } from "./Timetable.js";

/**
 * Finds the footpaths that are open on a date. Each date is only worked out once.
 */
export class TransferCalendar {

  private readonly transfersByDate = new Map<DateNumber, DatedTransfers>();

  constructor(
    private readonly transfers: Transfers
  ) { }

  /**
   * Return the footpaths open on the given date, with the hours of each
   */
  public getTransfers(date: DateNumber): DatedTransfers {
    let transfers = this.transfersByDate.get(date);

    if (transfers === undefined) {
      transfers = this.filterByDate(date);
      this.transfersByDate.set(date, transfers);
    }

    return transfers;
  }

  private filterByDate(date: DateNumber): DatedTransfers {
    const { index, source } = this.transfers;
    const open = Array.from(index.keys()).filter(i => isTransferOpen(source[index[i]], date));
    const hours = open.map(i => getTransferHours(source[index[i]], date));

    // most dates have every footpath, so there is no need to copy the arrays
    if (open.length === index.length) {
      return { ...this.transfers, hours };
    }

    return {
      offsets: this.getOffsets(open),
      index: Int32Array.from(open, i => index[i]),
      destination: Int32Array.from(open, i => this.transfers.destination[i]),
      duration: Int32Array.from(open, i => this.transfers.duration[i]),
      source,
      hours
    };
  }

  /**
   * Work out the bounds of each stop's slice once only the open footpaths are left
   */
  private getOffsets(open: number[]): Int32Array {
    const { offsets } = this.transfers;
    const openOffsets = new Int32Array(offsets.length);

    for (let stop = 0, i = 0; stop < offsets.length - 1; stop++) {
      while (i < open.length && open[i] < offsets[stop + 1]) {
        i++;
      }

      openOffsets[stop + 1] = i;
    }

    return openOffsets;
  }

}
