---
"raptor-journey-planner": patch
---

Give journeys made of walks their times.

- A journey walked all the way had a `departureTime` and `arrivalTime` of 0. It now leaves at the
  time asked and arrives when it has been walked.
- A journey whose part on a following day is only a walk arrived at 24:00. It now arrives the length of
  that walk after the train, or after the footpath next opens where it has shut for the day.
- A journey that only walks on the first day and takes a train on the next departed at 0. It now
  departs in time to walk to that train.

`ResultsFactory.getResults` is passed the origins of the scan and their times as an optional fourth
argument. A factory of your own needs no change.
