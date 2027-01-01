---
"raptor-journey-planner": minor
---

Use a footpath only on the dates and within the hours it is open.

A walk or link in `transfers.txt` may be limited to some dates, days of the week and hours, which were
ignored or checked against the arrival. A footpath is now set off on between its `start_time` and
`end_time` on a date it is open, and where it is shut the passenger waits for it to open, that day or
the next, after midnight only on a footpath open the next date too. A journey over two days no longer
adds the next day's train to one which arrives after it has left. This needs `@gb-transit/gtfs-loader`
1.9.0.

A range query no longer lists, once for every second, a journey walked all the way on a later day.

The timetable's footpaths replace `from` and `until` with `source`, the feed's rows of them.
`ResultsFactory.getResults` takes the date scanned.
