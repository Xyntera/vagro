/* #313 incident 6: the 30-second gem nudge was not 30 s of walking, it fired for returning players, and its 1 s clock
   never stopped. Three separate defects in one block:
   1. _fgStamp was initialised BELOW the early returns for the collect and trail steps, so a returning player whose current
      step was collect reached the nudge with the flag still null, the nudge read that as "never stamped", and the beginner
      line fired at someone who had stamped days ago.
   2. _fgT0 was armed on the first pass of syncFirstGoal, which runs the moment the world loads, so the player's walk was
      already partly spent before they moved.
   3. _fgTick was created and never cleared, so syncFirstGoal ran every second for the life of the page.
   This test fails on the build that shipped: the flag init sits after the nudge, the clock has no movement guard, and
   there is no clearInterval at all. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const init = app.indexOf("state._fgStamp = (Number(state._stampsEver) || 0) >= 1");
const fires = app.indexOf("try { showGemNudge(); } catch (e) {}");
const arm = app.indexOf("state._fgTick = setInterval(");
const clear = app.indexOf("clearInterval(state._fgTick)");
assert.ok(init > 0 && fires > 0 && arm > 0 && clear > 0, 'all four pieces exist');

/* 1. the flag the nudge reads is initialised before the nudge reads it */
assert.ok(init < fires, 'the lifetime-stamp flag is initialised above the nudge that reads it');
assert.equal(app.split("state._fgStamp = (Number(state._stampsEver) || 0) >= 1").length - 1, 1, 'and it is initialised in exactly one place');

/* 2. the clock starts at the player's first step, not at play start */
assert.ok(app.includes("if (state._moved && state._fgT0 == null) state._fgT0 = Date.now();"), 'the 30 s clock is armed by movement');
assert.ok(!app.includes("if (state._fgT0 == null) { state._fgT0 = Date.now();"), 'nothing arms the clock before the player moves');

/* 3. the 1 s clock stops when it can no longer fire, and stops when it has fired */
assert.ok(app.includes("const fallbackDead = !!state._gemNudge || !!state._fgStamp || (state._collected || 0) >= 1;"), 'the dead condition covers all three ways the fallback ends');
/* #509 the diagnostic counter sits between the condition and the clear, so this asserts the clear rather than the exact
   line: the interval is cleared and its handle dropped whenever the fallback is dead. */
assert.ok(/if \(fallbackDead\) \{ (_fgCount\('dead'\); )?if \(state\._fgTick\) \{ clearInterval\(state\._fgTick\); state\._fgTick = 0; \} \}/.test(app), 'the clock is cleared once the fallback is dead');
assert.ok(/if \(onScreen\) \{ state\._gemNudge = true; if \(state\._fgTick\) \{ clearInterval\(state\._fgTick\); state\._fgTick = 0; \}/.test(app), 'the clock is cleared once the nudge has actually been shown');
/* #512 the arm moved into one starter (_fgTickStart), so the intent is pinned at the call instead of at the setInterval: syncFirstGoal
   starts the clock only once the clock exists, and the starter is the only thing that creates the interval. */
assert.ok(/else if \(state\._fgT0 != null\) _fgTickStart\(\);/.test(app), 'and it is only armed once the clock exists');
/* the returning player cannot arm it at all: the nudge condition reads the dead flag, not a raw null check */
assert.ok(app.includes("if (!fallbackDead && state._fgT0 != null && state.stage === 'play' && !state.transit"), 'the nudge fires only while the fallback is alive');
console.log('gem nudge: ok');
