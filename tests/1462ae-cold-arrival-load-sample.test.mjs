/* #1462ae A FIRST ARRIVAL HAS NEVER HAD A LOAD SAMPLE, and this is why.

   Measured on production on 27 Dec with a marked CDP rig that joined, moved at 9.2s, collected and stamped: the row came back
   `load_ms NULL, load_tap_ms NULL, load_tap_source NULL, card_tap_ms 53, first_move_ms 9276`. The tap was measured; the load was
   not. Across all 309 sessions, `load_tap_source` is null on 261, `synthetic` on 40, `input` on 8, and never once `input-late`.

   THE CHAIN, in the order it happens: on a cold arrival the city load starts before anyone has tapped, so `_cityLoadMark` is built
   with no tap source; at the reveal the sample is stored anyway (because none was stored yet) with `tapSource: null`; the next ping
   sends it; `loadMark` rejects a source outside input/input-late/synthetic/boot-replay and returns `'rejected'`; the server treats
   that string as truthy and acks the sample, so the client stops sending and the session is permanently without a load - with both
   sides believing it was dealt with. `card_tap_ms` has its own write, which is why that column has a number.

   WHAT THIS PINS: the cold-arrival tap labels the sample `input-late` with a null tap (the load is known; tap-to-playable is not,
   because the world was ready first), and a sample with no usable source is never sent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const noteTapAt = app.indexOf('function noteTap(');
const loadCityAt = app.indexOf('function loadCity(');
assert.ok(noteTapAt > 0 && loadCityAt > noteTapAt, 'both functions are there, in that order');
const noteTap = app.slice(noteTapAt, loadCityAt);

/* the cold-arrival branch exists, inside noteTap, and it is the tap that labels it */
assert.match(noteTap, /if \(state\._tapSource === 'input-late'\) \{/,
  'the tap that lands after the reveal is the one that labels the cold-arrival sample');

/* the mark is given the source and the tap figure is cleared: tPlay is before tTap on this path, so a tap-to-playable here would
   be negative and clamped to 0 - a number that reads as "instant" for a player who waited */
assert.match(noteTap, /m\.tapSource = 'input-late'; m\.tTap = null;/,
  'the mark carries the source and no tap figure');
assert.match(noteTap, /state\._loadSample = \{ city: state\._loadSample\.city, ms: state\._loadSample\.ms, tapMs: null, tapSource: 'input-late'(, split: state\._loadSample\.split \|\| loadSplit\(\))? \};/,
  'the sample already stored at the reveal is upgraded in place, keeping its measured load');
/* #1668 the upgrade rebuilds the object, so it is the one place the split can be silently lost: the cold arrival whose tap lands
   after the reveal is exactly the session the split exists for */
assert.match(noteTap, /split: state\._loadSample\.split \|\| loadSplit\(\)/,
  'and the upgrade carries the split through instead of dropping the one measurement the rebuild could lose');
assert.match(noteTap, /state\._loadSampleUsable = true;/,
  'and it is marked usable, which is what lets it be sent');
assert.match(noteTap, /if \(state\._firstGot\) state\._firstGot\.load = 0;/,
  'and the handled flag a rejected sample set is cleared, or the upgraded one would never be sent');

/* THE CASE THAT ACTUALLY HAPPENS ON A FIRST VISIT: the load starts at page start, the Play tap lands seconds later, and the reveal
   comes after that - so the mark was built before the tap and carries no source. Measured on the rig: mark 2.6 s, tap 9.0 s,
   reveal 10.8 s, sample built with tapSource null and the column never written. The tap in flight is adopted by the mark. */
assert.match(noteTap, /if \(m0 && m0\.gen === cityLoadGen && !m0\.tPlay && !m0\.tapSource && state\._tapSource\) \{ m0\.tapSource = state\._tapSource; m0\.tTap = state\._tapT; \}/,
  'a tap that lands while the city is still loading is the tap the load was waiting for');

/* THE SECOND HALF: a sample with no usable source must not be sent at all. Sending it is what turns a missing sample into a
   permanent one, because the server answers 'rejected' and the client treats that as handled. */
assert.match(app, /if \(state\._loadSample && !got\.load && state\._loadSampleUsable !== false\) out\.load = state\._loadSample;/,
  'an unusable sample is not sent');
assert.ok(!/if \(state\._loadSample && !got\.load\) out\.load = state\._loadSample;/.test(app),
  'and the old unconditional send is gone');

/* the reveal path still builds the sample; this change labels one, it does not replace the measurement */
assert.match(app, /const usable = next\.tapSource === 'input' \|\| next\.tapSource === 'input-late' \|\| next\.tapSource === 'synthetic' \|\| next\.tapSource === 'boot-replay';/,
  'the reveal still builds the sample and still knows which sources are usable');

console.log('1462ae cold arrival: the tap labels the load sample, the tap figure stays null, an unusable sample is not sent');
