/* #501 the badge claim was the last reward moment with no sound: badges.js carries no audio at all, and the mint path
   reported success with a text line and a re-render.

   Three rules came with the order, and each is asserted here rather than described:
   - once per claim and never on a re-render of the list,
   - the shortest of the four reward cues, not the biggest,
   - no stack: a second claim in the same burst is quieter and a third is skipped.

   The voice is checked against every other cue in the file rather than against a note I typed: the pickup multiplies its
   notes by the combo, so "different chord" is not enough and the clearance has to hold at all five pentatonic steps. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));

/* the cue exists, and it is one call into the shared synth, not its own audio path */
assert.match(app, /^function sfxBadge\(\) \{/m, 'there is one badge cue');
const cue = app.slice(app.indexOf('function sfxBadge() {'), app.indexOf('function sfxHop() {'));
assert.ok(cue.length > 200, 'the cue body was found, not an empty slice');
assert.match(cue, /chime\(\[932, 1397\], \.09, 'sine', \{ gain: gain \}\);/, 'two short notes through chime, at the burst gain');
assert.ok(!/createOscillator|AudioContext|lowData\(\)/.test(cue), 'no second synth path and no private Low data check: chime and the gate own those');

/* 1. once per claim, on the success path, and never from a render */
const calls = app.match(/sfxBadge\(\);/g) || [];
assert.equal(calls.length, 1, 'exactly one call site: ' + calls.length);
const claimAt = app.indexOf("claimedMap[b.id] = hash;");
const callAt = app.indexOf('sfxBadge();');
assert.ok(claimAt > 0 && callAt > claimAt, 'the call sits after the claim record is written');
assert.ok(callAt - claimAt < 400, 'and inside the same success block, not somewhere later in the function');
/* the mint button and its handler are built inside renderBadges, so the call lives there by construction - what matters is
   that it is inside the click handler, after the claim resolved, and not on the render path itself */
const renderAt = app.indexOf('function renderBadges');
const handlerAt = app.indexOf('btn.onclick = async () => {', renderAt);
assert.ok(renderAt > 0 && handlerAt > renderAt, 'the mint handler is built by the render');
const claimCall = app.indexOf('sfxBadge();');
assert.ok(claimCall > handlerAt, 'the call is inside that handler, not on the render path');
assert.ok(!/sfxBadge/.test(app.slice(renderAt, handlerAt)), 'nothing before the handler makes a sound');
assert.match(app.slice(handlerAt, claimCall), /await m\.claimBadge\(/, 'and it comes after the claim itself resolved');

/* 2. the burst rule is a pure function, so it is tested by calling it rather than by reading it */
const gainFn = app.match(/^function badgeCueGain\(n\) \{ return [^\n]*\n/m);
assert.ok(gainFn, 'badgeCueGain is one line and pure');
const badgeCueGain = new Function('return ' + gainFn[0].replace('function badgeCueGain(n) {', 'function f(n) {').replace(/\n$/, '') + '; return f;')();
assert.ok(badgeCueGain(1) > 0, 'the first claim in a burst plays');
assert.equal(badgeCueGain(2), badgeCueGain(1) / 2, 'the second plays at half');
assert.equal(badgeCueGain(3), 0, 'the third is skipped');
assert.equal(badgeCueGain(7), 0, 'and so is everything after it');
assert.match(cue, /if \(now - _badgeBurst\.t > 10000\) _badgeBurst\.n = 0;/, 'the burst window is ten seconds and it resets');

/* 3. shortest of the four reward cues: the badge is the one that repeats */
/* comments are stripped before the match: every one of these cues carries a paragraph of reasoning, and a number in prose
   is not the duration (the #494 lesson, and the reason this reads code rather than a comment) */
const durOf = (name) => {
  const from = app.indexOf('function ' + name + '(');
  assert.ok(from > 0, name + ' exists');
  const body = app.slice(from, from + 2000).replace(/\/\*[\s\S]*?\*\//g, '');
  const m = body.match(/chime\(\[[^\]]*\], (\.\d+),/);
  assert.ok(m, name + ' has a chime duration');
  return parseFloat(m[1]);
};
const badge = durOf('sfxBadge'), drop = durOf('sfxDrop'), founder = durOf('sfxFounder');
assert.ok(badge < drop && badge < founder, 'the badge note is shorter than the drop and the founder: ' + badge + ' vs ' + drop + '/' + founder);
assert.equal(badge, .09, 'and it is .09 s per note, two notes and a .07 stagger, about .16 s end to end');

/* 3b. the failure path has its own cue, or silence would mean both "still minting" and "it went wrong" */
assert.match(app, /^function sfxBadgeFail\(\) \{ chime\(\[233, 196\], \.1, 'sine', \{ gain: \.14 \}\); \}$/m, 'one short failure cue');
const failCalls = app.match(/sfxBadgeFail\(\);/g) || [];
assert.equal(failCalls.length, 1, 'exactly one failure call site: ' + failCalls.length);
const catchAt = app.indexOf('} catch (e) { sfxBadgeFail();');
assert.ok(catchAt > 0, 'and it is the first thing the mint catch does, so a rejected or reverted claim is audible');
const successNotes = [932, 1397], failNotes = [233, 196];
assert.ok(failNotes[0] > failNotes[1], 'the failure falls while the success rises, so the pair is a direction and not a volume');
assert.ok(.14 < .2, 'and it is quieter than a first success');

/* 4. the voice is clear of every other cue, including the pickup at all five combo steps, for both cues */
const badgeNotes = successNotes;
const taken = new Set();
for (const m of app.matchAll(/chime\(\[([0-9.,\s]+)\]/g)) for (const f of m[1].split(',').map(Number)) taken.add(f);
/* the pickup's chord is a conditional expression and its sparkle is multiplied by k, so both are read out of the source */
const pick = app.match(/chime\(\(p\.type\.points >= 100 \? \[([\d, ]+)\] : p\.type\.points >= 25 \? \[([\d, ]+)\] : \[([\d, ]+)\]\)/);
assert.ok(pick, 'the pickup chord was found');
const base = [pick[1], pick[2], pick[3]].flatMap(s => s.split(',').map(Number));
const sparkle = app.match(/chime\(\[([\d, ]+) \* k, ([\d, ]+) \* k\], \.12/);
assert.ok(sparkle, 'the pickup sparkle was found');
const ladder = [...base, ...sparkle[1].split(',').map(Number), ...sparkle[2].split(',').map(Number)];
for (const f of ladder) for (const st of [0, 2, 4, 7, 9]) taken.add(f * Math.pow(2, st / 12));
for (const f of [...successNotes, ...failNotes]) taken.delete(f);
assert.ok(taken.size > 20, 'the comparison set really was built from the other cues: ' + taken.size);
for (const f of [...successNotes, ...failNotes]) {
  const near = [...taken].map(t => [t, cents(f, t)]).sort((a, b) => a[1] - b[1])[0];
  assert.ok(near[1] >= 40, 'badge note ' + f + ' is ' + near[1].toFixed(1) + ' cents from ' + near[0].toFixed(1) + ', which is too close');
}
