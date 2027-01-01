import { Service } from "@gb-transit/gtfs-loader";
import type { GTFSFeed, Interchange, StopID, StopIndex, StopTime, Time, Transfer, TransfersByOrigin, Trip, TripLink } from "@gb-transit/gtfs-loader";
import type { Journey, TimetableLeg } from "../../src/results/Journey.js";

export const allDays = { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true, 6: true };

export const services = {
  "1": new Service(
    20180101,
    20991231,
    allDays,
    {}
  ),
  "2": new Service(
    20190101,
    20991231,
    allDays,
    {}
  )
};

export function feed(
  trips: Trip[],
  transfers: TransfersByOrigin = {},
  interchange: Interchange = {},
  stops: StopIndex = {},
  links: TripLink[] = []
): GTFSFeed {
  // wide enough for every date the specs plan for
  return {
    trips,
    transfers,
    links,
    interchange,
    stops,
    routes: {},
    agencies: {},
    areas: {},
    shapes: {},
    feedInfo: { startDate: 20180101, endDate: 20201231 }
  };
}

let tripId = 0;

export function t(...stopTimes: StopTime[]): Trip {
  return {
    tripId: `trip${tripId++}`,
    stopTimes: stopTimes,
    serviceId: "1",
    service: services["1"]
  };
}

export function st(stop: StopID, arrivalTime: Time | null, departureTime: Time | null): StopTime {
  return {
    stop: stop,
    arrivalTime: arrivalTime || departureTime!,
    departureTime: departureTime || arrivalTime!,
    dropOff: arrivalTime !== null,
    pickUp: departureTime !== null
  };
}

const defaultTrip = { tripId: "1", serviceId: "1", stopTimes: [], service: services["1"] };

export function j(...legStopTimes: (StopTime[] | Transfer)[]): Journey {
  return {
    departureTime: getDepartureTime(legStopTimes),
    arrivalTime: getArrivalTime(legStopTimes),
    legs: legStopTimes.map(stopTimes => isTransfer(stopTimes) ? stopTimes : ({
      stopTimes,
      origin: stopTimes[0].stop,
      destination: stopTimes[stopTimes.length - 1].stop,
      trip: defaultTrip
    }))
  };
}

function getDepartureTime(legs: (StopTime[] | Transfer)[]): Time {
  let transferDuration = 0;

  for (const leg of legs) {
    if (isTransfer(leg)) {
      transferDuration += leg.duration;
    }
    else {
      return leg[0].departureTime - transferDuration;
    }
  }

  return 0;
}

function getArrivalTime(legs: (StopTime[] | Transfer)[]): Time {
  let transferDuration = 0;

  for (let i = legs.length - 1; i >= 0; i--) {
    const leg = legs[i];

    if (isTransfer(leg)) {
      transferDuration += leg.duration;
    }
    else {
      return leg[leg.length - 1].arrivalTime + transferDuration;
    }
  }

  return 0;
}

export function isTransfer(connection: StopTime[] | Transfer): connection is Transfer {
  return (connection as Transfer).origin !== undefined;
}

export function tf(origin: StopID, destination: StopID, duration: Time): Transfer {
  return { origin, destination, duration, startTime: 0, endTime: Number.MAX_SAFE_INTEGER };
}

export function setDefaultTrip(results: Journey[]) {
  for (const trip of results) {
    for (const leg of trip.legs as TimetableLeg[]) {
      if (leg.trip) {
        leg.trip = defaultTrip;
      }
    }
  }
}
