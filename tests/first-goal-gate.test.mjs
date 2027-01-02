/* #302 incident 1: after the first collect a new player must always have one instruction on screen. The old gate hid the
   whole pill unless the spire was in frame, and the walk card had just been retired by the same collect, so a player who
   collected away from the spire had nothing to read. The instruction stands from the first collect; only its distance
   waits for the spire to be in view. This test fails on the build that shipped, where both hide conditions carried
   !landmarkOnScreen(). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the hide conditions: nothing collected yet, and nothing else */
const hides = [...app.matchAll(/if \(!state\._fgStamp && \(state\._collected \|\| 0\) < 1\) \{ if \(!el\.hidden\) el\.hidden = true; return; \}/g)].map(m => m[0]);
assert.equal(hides.length, 2, 'both branches that can write the stamp pill carry the gate, and the gate is only the first collect');
assert.ok(!/if \(!state\._fgStamp && \(\(state\._collected \|\| 0\) < 1 \|\| !landmarkOnScreen/.test(app), 'the instruction never waits for the spire to be in frame');
/* the distance is the part that waits, in both branches */
assert.ok(/\(d == null \|\| !landmarkOnScreen\(\)\) \? '' :/.test(app), 'the stamp branch drops the distance when the spire is off frame');
assert.ok(/\(dist == null \|\| !landmarkOnScreen\(\)\) \? '' :/.test(app), 'the default branch does the same');
/* and the handover still retires the walk card on the first collect */
/* #1666 the first-collect branch now also measures the distance from the spawn, so the assertion allows statements between the
   timestamp and the handover instead of pinning them adjacent - the property is that the card still retires here */
assert.ok(/if \(state\._collected === 1\) \{[\s\S]{0,1200}?hideMoveHint\(true\)/.test(app), 'the walk card still retires at the first collect');
/* and on the narrow screens where CSS hides the pill (#187), the landmark chip carries the instruction once the first
   collect has happened, instead of being hidden in an unstamped city */
assert.ok(app.includes("const phoneHud = window.matchMedia('(max-width: 520px)').matches;"), 'the chip follows the same breakpoint the CSS uses to hide the pill');
/* #511 the gate no longer requires a collect: the fallback that was meant to speak to a brand-new player was measured
   dead in the hub (#509/#510), so the chip is the only line on a phone that names the mission at spawn, and #302's reason
   for holding it back - not competing with the return line - does not apply to a player who has no return line yet. */
assert.ok(app.includes("if (phoneHud && !state._remember) {"), 'on a phone the chip is the instruction from the first frame, for a new player and a returning one');
assert.ok(app.includes("lh.hidden = false; lh.classList.remove('is-share'); if (mb) mb.hidden = true;"), 'and it is actually shown');
/* and the pill stands down properly on a phone, so the chip's CSS rule (which keys off the pill's [hidden]) can match */
/* #304 the phone stand-down must sit BELOW the gem-nudge block and the _fgStamp init: at the top of the function it
   returned before the nudge could arm, which killed the only text fallback a phone player had. */
const standDown = app.indexOf("if (phoneNow && stampInstruction)");
const nudgeBlock = app.indexOf("try { showGemNudge(); } catch (e) {}");
const flagInit = app.indexOf("state._fgStamp = (Number(state._stampsEver) || 0) >= 1");
assert.ok(standDown > 0 && nudgeBlock > 0 && flagInit > 0, 'all three pieces exist');
assert.ok(standDown > nudgeBlock, 'the phone stand-down comes after the gem nudge can arm');
/* #307 the stand-down is keyed on the instruction, not on lifetime stamps: with lifetime stamps the pill came back after
   the first stamp and two CSS rules cancelled both instructions at once on a phone */
assert.ok(app.includes("const stampInstruction = missionStep() === 'stamp' && !(state._passport && state._passport[state.city]);"), 'the stand-down follows the instruction, not the player history');
assert.ok(app.includes("if (phoneHud && !state._remember) {"), 'and the same one rule carries the words for a returning player (#511 removed the collect requirement)');
assert.ok(standDown > flagInit, 'and after the flag it reads is initialised');
/* the chip carries the words, not a bare distance: the CSS prefix only exists while the pill is visible */
/* #601 the chip named the landmark by its own name (nmPlace) rather than its full description (nmShort). #1424k took the
   name out of the chip and gave it to the card, so what this pins now is the property it always had - the phone chip carries
   words, not a bare distance - with the unit riding with the number (#604). */
/* #1510 the chip no longer prints on a phone: the mission line (#first-goal) is the instruction there, and it names what to do */
assert.ok(!app.includes("'Stamp · ' + metres(dist)"), 'the phone chip no longer prints the stamp instruction');
assert.ok(app.includes("if (phoneInstr) { const lh0 = $('landmark-hint'); if (lh0) lh0.hidden = true; }"), 'it is hidden instead');
assert.ok(app.includes('state._lmName = nmPlace;'), 'and the name it used to print is still computed, for the card');
/* the phone chip renders attr(data-d), so the instruction has to survive that path too */
assert.ok(app.includes("(lht.dataset.instr === '1' ? txt : v)"), 'the compact phone chip renders the words when the text is the instruction');
/* #310 t0 is the tap, not the world: the funnel's first-touch numbers include the wait the player actually had */
assert.ok(app.includes("state._sessionT0 = performance.now(); /* #310 t0 is the tap"), 'the join tap starts the funnel clock');
/* #485 the same clock is the monotonic one: a wall-clock t0 lets a device clock adjustment move every first-touch
   duration in the row, and nothing in the row says which ruler a number came from. The invariant above is unchanged. */
assert.ok(!/state\._sessionT0 = Date\.now\(\)/.test(app), 'the funnel clock is the monotonic clock, not the wall clock');
/* #383 one card: the returning player's t0 is now the same join tap. The intro handler that carried #310's resume-tap
   line is gone and its body runs inside the ob-join handler, so pin the invariant where it now lives: one clock start in
   that handler, after the tap is noted, before the returning branch, and the returning branch returns after it. */
const joinHandler = app.slice(app.indexOf("$('ob-join').onclick = async (ev) => {"), app.indexOf("if (joining || !$('ob-adult').checked"));
assert.ok(joinHandler.length > 200, 'the join handler slice is the handler, not the whole file');
assert.equal((joinHandler.match(/_sessionT0 = performance\.now\(\)/g) || []).length, 1, 'one clock start per tap, not two');
assert.ok(joinHandler.includes('state._sessionT0 = performance.now(); /* #310 t0 is the tap'), 'the join tap starts the funnel clock');
assert.ok(joinHandler.indexOf('noteTap(ev)') < joinHandler.indexOf('state._sessionT0 = performance.now()'), 'the tap is noted before the clock starts');
assert.ok(joinHandler.indexOf('state._sessionT0 = performance.now()') < joinHandler.indexOf('if (acc && acc.playerId)'), 'the clock starts before the returning branch, so both cohorts are measured from the same tap');
assert.ok(joinHandler.indexOf('return;') > joinHandler.indexOf('state._sessionT0 = performance.now()'), 'and the returning branch returns after it, never before');
console.log('first goal gate: ok');
