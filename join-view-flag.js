/* #1693 A CARD VIEW IS NOT A PERSON, AND THE FLAG HAS TO BE DECIDED AT THE VIEW.

   join_views marks a row as a rig when the client says so with a header or a marker, and that catches our own rigs and nothing else.
   Measured on 1 Jan: 259 rows with rig = false, of which 185 came from seven Linux X11 addresses - one address alone produced 167
   views in six hours. A browser driven in a loop is a machine whatever header it does or does not send, and every count of "people
   who saw the join card" was inflated by it.

   The flag is decided on BEHAVIOUR, not on the user agent, because the next loop will use a different string. The signal available
   at write time is the address's own recent rate: a person opens the card once, or a few times while deciding; an address producing
   view after view in an hour is a machine. Rows are flagged, never deleted or refused, so the filter can be re-read later and a
   threshold that turns out to be wrong can be changed against the same rows. */

/* how many views from one address in an hour is more than a person deciding */
const ADDRESS_VIEWS_PER_HOUR = 6;

function flagForView(opts) {
  const marked = !!(opts && opts.marked);
  const recent = Number(opts && opts.recentFromAddress);
  if (marked) return { rig: true, reason: 'marked' };
  if (Number.isFinite(recent) && recent >= ADDRESS_VIEWS_PER_HOUR) return { rig: true, reason: 'address-rate' };
  return { rig: false, reason: null };
}

module.exports = { flagForView, ADDRESS_VIEWS_PER_HOUR };
