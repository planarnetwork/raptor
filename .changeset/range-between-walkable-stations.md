---
"raptor-journey-planner": patch
---

Finish a range query between stations joined by footpaths.

`RangeQuery` started each search a second after the earliest departure found, and a journey walked
all the way departed at 0, so it never finished. A journey walked all the way can set off at any
time, so neither `RangeQuery` nor `ParallelRangeQuery` lists it now. A depart after query still
returns it.

Between such stations `RangeQuery` now searches from every time in the range that a train can be set
off for, as the walk hides the trains arriving later than it. Where an earlier version finished for
such a pair, it may now list more trains.
