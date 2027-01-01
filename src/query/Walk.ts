import { isOpenAllDay, lastSetOffTime, type Time, type TransferHours } from "@gb-transit/gtfs-loader";

/**
 * One or more footpaths walked one after another.
 */
export class Walk {

  constructor(
    private readonly footpaths: Footpath[] = []
  ) { }

  /**
   * Return this walk with another footpath on the end
   */
  public extend(footpath: Footpath): Walk {
    return new Walk([...this.footpaths, footpath]);
  }

  public get duration(): Time {
    return this.footpaths.reduce((total, footpath) => total + footpath.duration, 0);
  }

  public get isAlwaysOpen(): boolean {
    return this.footpaths.every(footpath => isOpenAllDay(footpath.hours));
  }

  /**
   * Return the latest time to set off in order to catch the given departure
   */
  public getSetOffTime(departureTime: Time): Time {
    return this.footpaths.reduceRight(
      (time, footpath) => lastSetOffTime(footpath.hours, time - footpath.duration),
      departureTime
    );
  }

}

export interface Footpath {
  duration: Time;
  hours: TransferHours;
}
