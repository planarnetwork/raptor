---
"raptor-journey-planner": patch
---

Leave the date a query was given alone.

A query that searches on into the next day moved the caller's `Date` forward with it. A range query
plans every scan with the same one, so the scans after such a search ran on the wrong day, and its
results could hold the following day's trains.
