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
/* #1702 THE OTHER HALF OF THE RULE, and the one the address rate cannot see: a loop that reloads slowly. A view that stays on the
   card this long without one pointer down and without one scroll is not somebody reading - a person touches the screen, or the
   card scrolls under them, within a few seconds of arriving. Measured on 1 Jan: the Linux loop produced 167 views in six hours,
   which is under the address rate's six an hour only if it were spread out, and the same rows had no input of any kind.
   Fifteen seconds is longer than a person needs to decide and shorter than the shortest useful reload loop. */
const NO_INTERACTION_MS = 20000;
/* #1703 ONE QUIET VIEW IS A READER. The reviewer's finding, and the direction of the error is what made it urgent: flagging a
   single view with no input writes a person who read the card before touching it as a rig, so the funnel UNDERCOUNTS arrivals
   and the card looks like it converts better than it does. A slow loop repeats, so the rule now needs repetition: a view is
   idle if it stayed the window with no input of any kind, and it is flagged only when the same address has already produced
   IDLE_VIEWS_BEFORE_FLAG idle views in the hour. One reader is never flagged; the third quiet view from one address is a loop. */
const IDLE_VIEWS_BEFORE_FLAG = 2;

function flagForView(opts) {
  const marked = !!(opts && opts.marked);
  const recent = Number(opts && opts.recentFromAddress);
  if (marked) return { rig: true, reason: 'marked' };
  if (Number.isFinite(recent) && recent >= ADDRESS_VIEWS_PER_HOUR) return { rig: true, reason: 'address-rate' };
  return { rig: false, reason: null };
}

/* the dwell rule, kept separate from the rate rule so each reason stays its own answer */
function flagForDwell(opts) {
  const o = opts || {};
  if (o.marked) return { rig: false, reason: null }; /* a marked row is already rig, for its own reason */
  const dwell = Number(o.dwellMs), hands = Number(o.hands), scrolled = !!o.scrolled;
  const prior = Number(o.priorIdleFromAddress);
  if (!Number.isFinite(dwell) || dwell < NO_INTERACTION_MS) return { rig: false, reason: null }; /* not reported, or not long enough to say anything */
  if (hands > 0 || scrolled) return { rig: false, reason: null }; /* a hand of any kind was on it */
  if (!Number.isFinite(prior) || prior < IDLE_VIEWS_BEFORE_FLAG) return { rig: false, reason: null }; /* one quiet view is a reader */
  return { rig: true, reason: 'no-interaction' };
}

module.exports = { flagForView, flagForDwell, ADDRESS_VIEWS_PER_HOUR, NO_INTERACTION_MS, IDLE_VIEWS_BEFORE_FLAG };
