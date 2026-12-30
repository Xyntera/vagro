/* #1481 WHICH DAY THE DAY'S GOALS BELONG TO IS THE SERVER'S ANSWER, NOT THE BROWSER'S.

   The streak rule now reads the server's own record (#1480), and the pill compares two server values (#1477e). One level down, the
   day's goal counts in localStorage were still keyed by `new Date()` from the device: a phone a day out would write its counts under
   a day the server does not call today, and the pill and the count would then describe two different days - the same wrong answer as
   the device split, arriving by a third route.

   The server sends its own day for this player (`today`, built from the stored offset) on the join and on every ping that changes
   the streak. This returns that when it is known, and falls back to the device's date only until the first answer arrives - a page
   that has not heard from the server yet has nothing better to go on, and the window is the first frames of a load.

   PURE, so a test can drive it with a device clock that disagrees instead of grepping for an identifier. */
const DAY_RE = /^\d{4}-\d{1,2}-\d{1,2}$/;
/* #1487 ONE REPRESENTATION, PADDED, BECAUSE THE STRINGS ARE COMPARED. The device branch used to return `2026-1-5` while the server sends
   ISO `2026-01-05`: the same date, never equal as strings. So on any day before the 10th of a month, counts made before the first
   server answer were filed under `2026-1-5` and discarded the moment `2026-01-05` arrived - the first goal of the day, lost, and
   invisible until 1 January, which is the worst possible date for it. Both sides now produce the same zero-padded shape, and the
   comparison is between two dates written one way. */
const pad = (n) => (n < 10 ? '0' + n : String(n));

export function goalDayFrom(serverDay, now) {
  if (typeof serverDay === 'string' && DAY_RE.test(serverDay)) {
    const m = serverDay.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return m[1] + '-' + pad(Number(m[2])) + '-' + pad(Number(m[3]));   /* the server already sends ISO; this makes any other spelling match it */
  }
  const d = now instanceof Date ? now : new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/* #1533 WHICH GOAL THE DAY IS ABOUT IS THE SAME DAY THE COUNTS BELONG TO. The rotation index - the goal the HUD picks and the row
   the panel marks - was still built from `new Date()` in both places that compute it, so on a device whose date disagrees with the
   server's the marker pointed at one goal while the counts, the streak and the panel's own day label described another. That is
   #1481's lesson one level down: a day computed twice is two days, and the two surfaces that show the day must not compute it.
   PURE, so a test can drive it with a clock that disagrees. */
export function dayIndexFrom(serverDay, now, cycle) {
  /* #1538 THE CYCLE IS REQUIRED, BECAUSE A DEFAULT HERE IS A NUMBER NOBODY READS. It used to default to 5, the set size before #1024
     removed the city goal; the real callers both pass GOALS.length, which is 4. That default was harmless only because it was never
     taken - and a default that disagrees with the set is the kind of value the next caller believes. So: no default, and a caller that
     forgets is told so at the call rather than given a rotation that repeats a day. */
  if (!(Number.isFinite(Number(cycle)) && Number(cycle) >= 1)) throw new TypeError('dayIndexFrom needs the cycle length, e.g. GOALS.length');
  const n = Math.floor(Number(cycle));
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(goalDayFrom(serverDay, now));
  if (!m) return 0;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) % n;
}
