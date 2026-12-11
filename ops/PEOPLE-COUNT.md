# The people number (from 12 Dec 2026)

An account created before 12 Dec 2026 that has no `test_marker` is **unknown**, not a person. Before that date test
accounts were not marked at creation, so the absence of a marker proves nothing: 401 unmarked accounts existed on the
night of 11 Dec and only 49 of them could be defended as people by any signal in the data (a real phone user agent, a
district chosen at join, or a join time more than an hour from any other account). The other 352 could not be classified
at all, and never will be.

From 12 Dec 2026 the marker is trustworthy: a rig is marked at creation and the share endpoint refuses a marked account
(#419, #420). So:

- **people since 12 Dec 2026** - unmarked accounts created at or after `2026-12-12T00:00:00+05:30`. This is the only
  population number that means what it says.
- **people before the cutoff, on evidence** - unmarked accounts created earlier that carry at least one signal a rig batch
  does not produce: a real (non-headless) user agent, a district chosen at join, or a join time more than an hour from any
  other account. This is a FLOOR, not a headcount: at least these, possibly more. The evidence is computed in the same
  query and returned with the number, so the claim can be inspected rather than taken on trust.
- **unknown before that date** - everything else older than the cutoff. It is reported in its own bucket, it can never
  move into either people number, and the only thing that can move an account into the evidence bucket is evidence
  recorded when it was classified.

So the dashboard reads as four numbers that each mean one thing: people since the cutoff, at least N people before it on
evidence, the unknown remainder, and the marked rigs.

`GET /api/people` returns both, plus the marked rig count, and a note saying what the split means. `tests/people-count.test.mjs`
fails if the cutoff disappears, if the two buckets stop being filtered differently, or if anything adds the unknown
bucket into the people number.

If the date ever has to move, it moves forward only, and the accounts between the old date and the new one join the
unknown bucket. A bucket that can be re-labelled later is not a bucket.
