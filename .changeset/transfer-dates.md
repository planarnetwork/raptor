---
"raptor-journey-planner": minor
---

Use a footpath only on the dates it is open.

A walk or link in `transfers.txt` may be limited to some dates and days of the week, which every
query ignored. Each now plans with the footpaths open on the date it searches. This needs
`@gb-transit/gtfs-loader` 1.8.0, which keeps those columns.
