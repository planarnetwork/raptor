# raptor-journey-planner

## 6.0.0

### Major Changes

- ba7048e: Plan a group of stations as one place.
  
  `GroupStationDepartAfterQuery` returned the journeys to every destination. It now returns the best
  journeys from any origin to any destination: those no other beats on arrival and number of legs.
  To have the journeys to each destination, plan once per destination and join the results.
  
  - A station that is both an origin and a destination is not a destination.
  - A journey does not walk between two origins or two destinations, or pass one destination to reach
    another.
  - The journey of fewest legs comes first, and the order the stations are listed in makes no
    difference.
  
  `RaptorAlgorithm.scan` takes the destinations as an optional third argument and then stops following
  anything that arrives no sooner than the best arrival at one of them, which makes queries faster.
  Without it the scan is one to all, as before.
  
  Depart after queries between single stations return the same journeys, except that a journey is left
  out where another in the same results arrives no later in no more legs, and of two arriving together on
  as many trains the later departure is kept. This happened with journeys that end on foot and with those
  found over more than one day. `RangeQuery` is built from these queries, so it returns fewer of the same
  journeys.

### Minor Changes

- b9df5cb: Use a footpath only on the dates and within the hours it is open.
  
  A walk or link in `transfers.txt` may be limited to some dates, days of the week and hours, which were
  ignored or checked against the arrival. A footpath is now set off on between its `start_time` and
  `end_time` on a date it is open, and where it is shut the passenger waits for it to open, that day or
  the next, after midnight only on a footpath open the next date too. A journey over two days no longer
  adds the next day's train to one which arrives after it has left. This needs `@gb-transit/gtfs-loader`
  1.9.0.
  
  A range query no longer lists, once for every second, a journey walked all the way on a later day.
  
  The timetable's footpaths replace `from` and `until` with `source`, the feed's rows of them.
  `ResultsFactory.getResults` takes the date scanned.

### Patch Changes

- 15b2420: Put a journey found over more than one day onto one clock.
  
  A query that finds nothing on the day it is asked for searches the next one, and
  stitches the two days together. The stitched journey's `arrivalTime` already
  carried the day it gained, but its legs did not: each day is scanned on its own
  and hands back the times the feed writes for it, which count from that day's
  midnight. So the second day's legs sat a day behind the first day's.
  
  Anything reading the legs rather than the journey's own two times saw a journey
  that arrived before it departed — a leg arriving at B at 1035 and the next one
  leaving B at 1030 — and every duration taken from them came out short by a day,
  or negative.
  
  The legs of the following day are now moved forward a day as they are merged, so
  that every time in a journey counts in seconds from the midnight it departed and
  runs past a day rather than wrapping. That is how a feed writes an overnight trip
  already: a train leaving at 23:50 and arriving twenty minutes into the next day
  arrives at 24:10. A duration is a subtraction either way.
  
  The stop times are copied rather than adjusted in place, since they are the
  feed's own and shared with every other journey over the same trip. A transfer is
  left alone, the times it carries being the window it is available in rather than
  when it was made.
  
  `isTimetableLeg` is now exported, for callers that walk a journey's legs.
- 9d518b7: Finish a range query between stations joined by footpaths.
  
  `RangeQuery` started each search a second after the earliest departure found, and a journey walked
  all the way departed at 0, so it never finished. A journey walked all the way can set off at any
  time, so neither `RangeQuery` nor `ParallelRangeQuery` lists it now. A depart after query still
  returns it.
  
  Between such stations `RangeQuery` now searches from every time in the range that a train can be set
  off for, as the walk hides the trains arriving later than it. Where an earlier version finished for
  such a pair, it may now list more trains.
- 3f8dee4: Give journeys made of walks their times.
  
  - A journey walked all the way had a `departureTime` and `arrivalTime` of 0. It now leaves at the
    time asked and arrives when it has been walked.
  - A journey whose part on a following day is only a walk arrived at 24:00. It now arrives the length of
    that walk after the train, or after the footpath next opens where it has shut for the day.
  - A journey that only walks on the first day and takes a train on the next departed at 0. It now
    departs in time to walk to that train.
  
  `ResultsFactory.getResults` is passed the origins of the scan and their times as an optional fourth
  argument. A factory of your own needs no change.
- 4be3a16: Leave the date a query was given alone.
  
  A query that searches on into the next day moved the caller's `Date` forward with it. A range query
  plans every scan with the same one, so the scans after such a search ran on the wrong day, and its
  results could hold the following day's trains.

## 5.2.0

### Minor Changes

- 47d4cf8: Carry the feed's areas across the worker boundary.
  
  `load` now hands back an `areas` index alongside `routes` and `agencies` —
  `areas.txt` and `stop_areas.txt` read as one thing, which is where a group station
  lives. GTFS has no station of stations, so "London Terminals" is an area holding
  eighteen stops rather than a parent of them.
  
  The loader has parsed areas since `@gb-transit/gtfs-loader` 1.2.0, but the worker
  kept them: the feed stays inside it and only the journeys asked for come back, so
  the only way to a group station was to read the zip a second time. An area names
  stop ids and a query is asked in stations, so `stops()` still resolves one to the
  other; both now come from the same load.
  
  Additive — nothing that reads the existing fields changes. `Area`, `AreaID` and
  `AreaIndex` are re-exported for callers that want to name the type.
- 03e67f7: Remove transfer pattern generation, which now lives in transfer-pattern-planner.
  
  This drops `TransferPatternQuery`, `StringResults`, `GraphResults`,
  `TransferPatternResults`, `PatternFormat` and its `readPatterns`, `patternLines`,
  `frontCode` and `checkCodeWidths`, `TransferPatternFile`, `TransferPatternMerge`,
  and the `patterns` script that wrote a file for a whole feed.
  
  The format was always the journey planner's data structure rather than the
  algorithm's, and keeping the reading half in one repository and the writing half in
  another meant two copies of one encoding that were free to drift. Both halves are
  in transfer-pattern-planner now, where `npm run patterns` writes a file and a query
  reads it back. It depends on this package to do the scanning.
  
  Nothing the algorithm does has changed.

## 5.1.0

### Minor Changes

- 9b974d7: Carry route and operator information across the worker boundary.
  
  A trip now crosses as everything the loader holds less its `Service`, so a leg arrives with the
  route it runs on, its `shortName` and its `headsign` — a headcode and a destination, for a UK rail
  feed. `PlannerClient.load` returns the feed's `routes` and `agencies` alongside the counts, sent
  once rather than denormalised onto every leg, so a leg's `routeId` resolves to a route and on to
  the operator that runs it.
  
  Requires `@gb-transit/gtfs-loader` 1.2.0, which reads `routes.txt` and `agency.txt`.
