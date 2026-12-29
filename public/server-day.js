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

export function goalDayFrom(serverDay, now) {
  if (typeof serverDay === 'string' && DAY_RE.test(serverDay)) return serverDay;
  const d = now instanceof Date ? now : new Date();
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}
