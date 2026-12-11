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
- **unknown before that date** - unmarked accounts created earlier. They are reported in their own bucket, and they are
  never added to the people number.

`GET /api/people` returns both, plus the marked rig count, and a note saying what the split means. `tests/people-count.test.mjs`
fails if the cutoff disappears, if the two buckets stop being filtered differently, or if anything adds the unknown
bucket into the people number.

If the date ever has to move, it moves forward only, and the accounts between the old date and the new one join the
unknown bucket. A bucket that can be re-labelled later is not a bucket.
