---
"raptor-journey-planner": major
---

Plan a group of stations as one place.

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
