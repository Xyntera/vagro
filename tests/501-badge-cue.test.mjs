/* #501 the badge claim cue, and the thing that matters more than the cue: a sound must never be able to fail a mint.

   Badges are a mainnet transaction the player pays gas for, and the mint handler's catch treats any throw as a failed
   claim - it writes the raw error, re-arms the button and drops the receipt line. A cue inside that try could therefore
   tell a player their gas was wasted after the chain had accepted the claim, and a cue inside the catch could throw again
   and leave the button stuck on "Minting...". So every cue on this path goes through safeSfx, the success cue fires after
   the error path has closed, and a deliberate wallet rejection is silent rather than accused.

   What this cannot see: no DOM harness drives the mint, so the wiring is a text pin (the reviewer's own framing). The guard
   itself is exercised for real, and the note clearance is computed from the file rather than typed. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const bodyOf = (name) => {
  const from = app.indexOf('function ' + name + '(');
  assert.ok(from > 0, name + ' exists');
  const next = app.slice(from + 10).search(/^(?:function|const|let|var|addEventListener)\b/m);
  return app.slice(from, next < 0 ? app.length : from + 10 + next);
};

/* 1. the guard exists and is exercised: a cue that throws must not escape, must leave a trace, and must not stop the caller */
const guard = app.match(/^function safeSfx\(fn\) \{[\s\S]*?\n\}/m);
assert.ok(guard, 'safeSfx is in the script');
const safeSfx = new Function('window', 'return (' + guard[0].replace('function safeSfx(fn)', 'function (fn)') + ');')(globalThis);
let ran = 0;
safeSfx(() => { ran++; });
assert.equal(ran, 1, 'a healthy cue runs once');
assert.equal(globalThis.__cueFailed, undefined, 'and records nothing');
assert.doesNotThrow(() => safeSfx(() => { throw new Error('audio exploded'); }), 'a throwing cue does not escape the guard');
assert.match(globalThis.__cueFailed || '', /audio exploded/, 'and the throw is recorded rather than lost');
let carried = false;
safeSfx(() => { throw new Error('again'); }); carried = true;
assert.equal(carried, true, 'so the caller carries on: the line after the cue still runs');

/* 2. both call sites go through it, and the success cue is outside the mint's error path */
assert.equal((app.match(/safeSfx\(sfxBadge\);/g) || []).length, 1, 'one success call site');
assert.equal((app.match(/safeSfx\(sfxBadgeFail\);/g) || []).length, 1, 'one failure call site');
assert.equal((app.match(/[^e]sfxBadge\(\);/g) || []).length, 0, 'and no bare call of the success cue anywhere');
const catchAt = app.indexOf('} catch (e) { if (!isUserReject(e)) safeSfx(sfxBadgeFail);');
assert.ok(catchAt > 0, 'the mint catch guards the failure cue');
const successAt = app.indexOf('safeSfx(sfxBadge);');
assert.ok(successAt > catchAt, 'and the success cue fires after that catch has closed, so a throw from it cannot be caught as a failed claim');
assert.match(app.slice(successAt - 200, successAt), /if \(minted\) /, 'guarded on the resolved hash, not the tap');
assert.ok(app.indexOf("claimedMap[b.id] = hash;") < successAt, 'and after the claim record is written');

/* 3. a deliberate rejection is not a failure */
const rej = app.match(/^function isUserReject\(e\) \{[\s\S]*?\n\}/m);
assert.ok(rej, 'isUserReject exists');
const isUserReject = new Function('return (' + rej[0].replace('function isUserReject(e)', 'function (e)') + ');')();
assert.equal(isUserReject({ code: 4001 }), true, 'a bare 4001 is a cancellation');
assert.equal(isUserReject({ code: 'ACTION_REJECTED' }), true, 'ethers wraps it as ACTION_REJECTED');
assert.equal(isUserReject({ error: { code: 4001 } }), true, 'and some wallets nest it under error');
assert.equal(isUserReject({ info: { error: { code: 4001 } } }), true, 'or under info.error');
assert.equal(isUserReject({ code: -32000 }), false, 'an ordinary failure is not a cancellation');
assert.equal(isUserReject(null), false, 'and nothing at all is not one either');

/* 4. a suspended context is a silent return, not a clump on resume: this cue can fire tens of seconds after the gesture */
const chime = bodyOf('chime');
assert.match(chime, /if \(ac\.state !== 'running'\) return;/, 'chime returns silently when the context is not running');
assert.ok(!/resume\(\)/.test(chime), 'and does not resume: a success sound arriving a minute late is worse than none');
assert.match(bodyOf('sfxGate'), /ac\.state !== 'running'\) return null;/, 'the self-built cues get the same rule through sfxGate');
assert.match(bodyOf('sfxTick'), /ac\.state !== 'running'\) return;/, 'including the tick, which opens its own context path');

/* 5. the cue itself: shortest of the four reward cues, and its voice is clear of every note in the file */
assert.match(app, /chime\(\[1247, 1483\], \.09, 'sine', \{ gain: gain \}\);/, 'two short notes through chime, at the burst gain');
assert.match(app, /^function sfxBadgeFail\(\) \{ chime\(\[464, 368\], \.1, 'sine', \{ gain: \.14 \}\); \}$/m, 'and a descending failure cue');
const durOf = (name) => {
  const m = bodyOf(name).replace(/\/\*[\s\S]*?\*\//g, '').match(/chime\(\[[^\]]*\], (\.\d+),/);
  assert.ok(m, name + ' has a chime duration');
  return parseFloat(m[1]);
};
assert.ok(durOf('sfxBadge') < durOf('sfxDrop') && durOf('sfxBadge') < durOf('sfxFounder'), 'the badge note is shorter than the drop and the founder');
assert.equal(durOf('sfxBadge'), .09, 'at .09 s per note, two notes and a .07 stagger, about .16 s end to end');

/* the comparison set is every NUMBER between 40 and 8000 in the CODE of every sfx body, with comments stripped first. It is
   not a set of notes: it also holds filter frequencies (2400, 1400), offsets and the like, so it is a superset of what is
   actually played, which is the safe direction - a bar that is too hard to pass only rejects a note early. Comments are
   stripped because the cues here carry long explanations full of frequencies, and a number in prose is not a sound: the
   first version of this test read them, and it started failing when the near-miss note 466.16 was written into the failure
   cue's comment. Read the count as coverage of the file, not as a count of distinct sounds.
   The set exists because the first draft's 1397 sat 3.7 cents from the clap's 1400: a unison to the ear that a chime-only
   set would have passed. */
const taken = new Set();
for (const m of app.matchAll(/^function (sfx[A-Za-z]+)\(/gm)) {
  const code = bodyOf(m[1]).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  for (const n of code.matchAll(/\b(\d+(?:\.\d+)?)\b/g)) {
    const v = parseFloat(n[1]);
    if (v >= 40 && v <= 8000) taken.add(v);
  }
}
const pick = app.match(/chime\(\(p\.type\.points >= 100 \? \[([\d, ]+)\] : p\.type\.points >= 25 \? \[([\d, ]+)\] : \[([\d, ]+)\]\)/);
assert.ok(pick, 'the pickup chord was found');
const sparkle = app.match(/chime\(\[([\d, ]+) \* k, ([\d, ]+) \* k\], \.12/);
assert.ok(sparkle, 'the pickup sparkle was found');
const ladder = [...[pick[1], pick[2], pick[3]].flatMap(x => x.split(',').map(Number)), ...sparkle[1].split(',').map(Number), ...sparkle[2].split(',').map(Number)];
for (const f of ladder) for (const st of [0, 2, 4, 7, 9]) taken.add(f * Math.pow(2, st / 12));
const badgeNotes = [1247, 1483, 464, 368];
for (const f of badgeNotes) taken.delete(f);
assert.ok(taken.size > 25, 'the comparison set was built from the code of every cue: ' + taken.size + ' numbers');
for (const f of badgeNotes) {
  const near = [...taken].map(t => [t, cents(f, t)]).sort((a, b) => a[1] - b[1])[0];
  assert.ok(near[1] >= 40, 'badge note ' + f + ' is ' + near[1].toFixed(1) + ' cents from ' + near[0].toFixed(1) + ', too close');
}

/* 6. the burst rule is a pure function, called rather than read, and labelled rig-only because a real claim cannot stack */
const gainFn = app.match(/^function badgeCueGain\(n\) \{ return [^\n]*\n/m);
assert.ok(gainFn, 'badgeCueGain is one line and pure');
const badgeCueGain = new Function('return ' + gainFn[0].replace('function badgeCueGain(n) {', 'function f(n) {').replace(/\n$/, '') + '; return f;')();
assert.ok(badgeCueGain(1) > 0, 'the first claim in a burst plays');
assert.equal(badgeCueGain(2), badgeCueGain(1) / 2, 'the second plays at half');
assert.equal(badgeCueGain(3), 0, 'the third is skipped');
assert.match(app, /if \(now - _badgeBurst\.t > 10000\) _badgeBurst\.n = 0;/, 'the burst window is ten seconds and it resets');
assert.match(app, /burst rule is rig-only behaviour/, 'and the code says it is not validated by a real session');
