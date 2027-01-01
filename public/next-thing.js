/* #1462 THE FOURTH MINUTE: WHAT THE GAME SAYS WHEN A PLAYER HAS FINISHED.

   The one real first session this game has had (13 December 2026) ended with the goal done at 3 min 1 s, a toast that faded, a pill that
   read "done", and seventy-four seconds of a world with no panel open before the tab closed. The game offered nothing at the moment he
   had finished.

   THIS DECIDES WHAT TO OFFER, and it offers only things the game already has: the next unfinished daily goal, or - when there is none -
   the streak. Nothing new is invented for one observation, and no surface is added: the caller puts this line in the pill and in one
   card that a tap dismisses.

   PURE, so the line can be tested without a browser and without a session. The goal list lives here rather than in app.js so the test
   drives the same ARRAY the game does: app.js imports GOALS and uses it in missionStep, so there is one list and not two that agree. */

/* #1526 THE SAME FOUR THE SERVER COUNTS. `city` left the server's set because nothing writes `kept_days.cities`, and a client list
   that still names it would put a goal on screen that can never advance - the divergence #1524 closed, reopened by one key. This
   array is read by the panel's fallback, missionStep and the next-thing card, so it has to be the server's set, not a longer one. */
export const GOALS = [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['chat', 'Say hello in chat', 1], ['route', 'Travel 400 m on a vehicle', 400]];

/* `n` is the shape goalState() stores: { collect: 3, stamp: 1, ... }. `opts.streak` is the player's current streak in days.
   Returns { key, line, sub, left } - always an object, never null, so a caller cannot end up with an empty card. */
export function nextThing(goals, n, opts = {}) {
  const raw = Array.isArray(goals) ? goals : GOALS;
  const counts = n && typeof n === 'object' ? n : {};
  /* #1464 ONLY A GOAL THE PLAYER CAN ACTUALLY FINISH TONIGHT. `goalOffered` already decides the day's set - "Say hello in chat" needs
     another player online, "Stamp a landmark" needs a city with a landmark in it - and a card that names one of those at 3:59 names
     something unreachable, which is worse than saying nothing. `opts.offered` is that predicate. WITHOUT IT THERE IS NO LINE ABOUT A
     GOAL: a caller with no notion of availability cannot know what is offered, and the streak is the only thing true without that
     knowledge. An earlier version fell back to the unfiltered list and called it "a line rather than an error" - the unsafe case
     wearing a reasonable sentence. */
  const offered = typeof opts.offered === 'function' ? opts.offered : null;
  /* #1465 NO PREDICATE MEANS THE STREAK, NOT THE UNFILTERED LIST. The first version fell back to every goal when the caller did not
     pass `offered`, which is exactly the behaviour the predicate exists to prevent - a guarantee that depends on the caller
     remembering is not a guarantee. The only thing that is true without knowing what is offered is the streak. */
  const list = offered ? raw.filter((g) => { try { return !!offered(g); } catch { return false; } }) : [];
  if (!list.length) {
    /* nothing is available: say the true thing rather than name a goal that cannot be done */
    const streak0 = Math.max(0, Number(opts.streak) || 0);
    return { key: 'streak', line: 'Tomorrow: keep the streak', sub: streak0 > 0 ? streak0 + (streak0 === 1 ? ' day' : ' days') + ' in a row' : 'Come back tomorrow to start one', left: 0 };
  }
  /* #1462 THE LINE HAS TO BE TRUE. Naming a goal the player cannot reach tonight is worse than saying nothing, so the card names
     the one CLOSEST TO DONE rather than the first in the list: that is the goal whose remaining work is smallest, and therefore the
     one most likely to be reachable in the minutes the player still has. No goal here needs another player or a purchase; the only
     thing that makes one unreachable tonight is the effort left in it, which is exactly what this orders by. */
  const left = list.filter((g) => (Number(counts[g[0]]) || 0) < g[2])
    .sort((a, b) => {
      const ra = 1 - (Number(counts[a[0]]) || 0) / a[2];
      const rb = 1 - (Number(counts[b[0]]) || 0) / b[2];
      return ra - rb;
    });
  /* #1462k THE CARD ADOPTS THE PILL. The pill is already on screen with a distance on it, so the player is oriented by that
     goal; a card naming a different one is two instructions at once, which is worse than either alone. `opts.prefer` is the
     pill's goal: when it still has work left it wins, and the closest-to-done rule only decides between the rest.
     #1472b MEASURED, 29 Dec, and this corrects an earlier version of this note that named the wrong element. The thing on screen
     beside the card is the landmark CHIP (#landmark-hint, its text in #landmark-hint-text), not the pill. The pill is #first-goal: it
     is off by default (#1465, public/app.js:1580 returns before anything is drawn) and it is hidden while the card is up (#1462m,
     public/app.js:1595, `if (state._nextThingUp) { el.hidden = true; return; }`). A fresh session sampled every 5 s for two minutes
     shows the chip reading "Stamp · 2 m" from the FIRST frame and the card arriving at 77 s with the chip still up underneath it. So
     the two surfaces up together are the card and the chip, and adopting the mission step's goal is what stops them contradicting each
     other. `prefer` is missionStep's goal - the same queue the pill draws from, not the pill element itself (see the caller). */
  if (left.length) {
    const pref = opts.prefer ? left.find((g) => g[0] === opts.prefer) : null;
    const g = pref || left[0];
    /* #1462n THE DISTANCE TRAVELS WITH THE INSTRUCTION - for a target far enough that the number is what orients the player.
       #1472b and the number does NOT disappear when the card appears: the chip (#landmark-hint-text) keeps showing "Stamp · 1 m" with
       the card up, measured on 29 Dec with a frame per sample. So this line is not recovering a vanished number, it is putting the same
       number on the line the player is reading. That makes the `dm > 1` guard below the right call rather than an accident: at 1 m or
       less the player is standing on the thing and the chip already says so, so repeating it in the card adds a digit and no
       information. From that run, t77: card "Next: Stamp a landmark / 4 left today", chip "Stamp · 1 m" - one instruction and one
       count, not two numbers in two places. */
    /* #1462w THE DISTANCE LEADS THE SUB LINE, IT DOES NOT ORPHAN THE TITLE. On a 390px phone "Next: Stamp a landmark ·" wrapped and
       left "2 m" alone on a second line - the number the change was for, reading as a layout accident. The title stays one clean
       instruction; the distance becomes the first thing in the supporting line, where it is read before the count. */
    const dm = Math.round(Number(opts.dist));
    const sub = left.length === 1 ? 'Last one today' : left.length + ' left today';
    return {
      key: g[0],
      line: 'Next: ' + g[1],
      sub: (Number.isFinite(dm) && dm > 1 ? dm + ' m · ' : '') + sub,
      left: left.length,
    };
  }
  const streak = Math.max(0, Number(opts.streak) || 0);
  return {
    key: 'streak',
    line: 'Tomorrow: keep the streak',
    sub: streak > 0 ? streak + (streak === 1 ? ' day' : ' days') + ' in a row' : 'Come back tomorrow to start one',
    left: 0,
  };
}
