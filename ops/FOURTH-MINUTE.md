# The fourth minute: what the game does when a player has finished

Scope written 23 December 2026, from the one real first session (13 December 2026, kept privately with the owner). **This is a plan with insertion points, not a
design from taste.** It is deliberately small: one player and one exit can tell you the game offered nothing at 3:01, and cannot tell
you what he would have wanted.

## What happens today at the moment the goal completes

| surface | what it does | where |
| --- | --- | --- |
| a toast | `Goal done: <name>` plus a sound | `public/app.js:1165`, `sfxGoal` at `:447` |
| the first-goal pill | repainted, then reads `Done` once the daily set is finished | `syncFirstGoal`, `public/app.js:1402` |
| anything else | nothing | - |

Dinkan's session ended with `last_screen = none`, which the client sends when no panel is open (`screen: state.panel || 'none'`). So
at 3:01 he had a toast that faded, a pill that said done, and a world. Seventy-four seconds later he closed the tab.

## The smallest change that answers it

**When the last unfinished daily goal completes, the game should name the next thing - in the pill and in one card - and the card
must be dismissible with one tap.**

- **The next thing is already in the data**: `GOALS` (`public/app.js:1132`) has five daily goals, and the streak is on the player
  row. So the card's line is the next unfinished goal if there is one, and the streak if there is not: *"Tomorrow: keep the streak"*
  is a reason to come back, and it is the only one the game can honestly make today.
- **Reuse the existing primitives.** The pill (`#first-goal`) and the toast/panel machinery already exist and are phone-first. No new
  modal, no new persisted state, no new screen.
- **Dark, orange, minimal text, 44 px targets** - the standing UI rules.
- **Nothing is forced.** The card can be dismissed and never returns in that session.

## What would count as working, and what would not

**Measured, not felt:** a new progress mark for "saw the next-thing card" and one for "the next goal moved", both riding the existing
ping like every other funnel step.

**The measure is whether the next goal gets STARTED, not how long the player stays.** Time is a proxy and a bad one: a player can
stay longer because the card is interesting, because the game is slow, or because they walked away. **If the card works, a goal begins
that would not have. That is the thing itself.**

**What would not count:** more time on the page with nothing started. That is a card in the way, not a next thing.

**Two conditions, not niceties:**

- **Dismissible, and it does not come back in that session.** A card that reappears after being dismissed is a nag, and a nag is worse
  than nothing because it is the last thing the player remembers.
- **The line has to be true.** The card names the goal closest to done, because that is the one most likely to be reachable in the
  minutes the player still has. **Naming something unreachable is worse than saying nothing** - the same failure as a message that
  describes something other than what is there.

**And it will not be claimed:** that a next-thing would have kept Dinkan. One session, one exit. The claim is only that the game
offered nothing at 3:01, and that is checkable.

## Order of work when CI or the no-CI path allows a merge

1. the pure function that decides the line (next goal, else the streak) and its test - no UI;
2. the card and the pill wired to it, with a screenshot checked before it is called done;
3. the two progress marks, so the next real session answers the question.
