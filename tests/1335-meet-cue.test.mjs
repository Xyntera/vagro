/* #1335 meeting the last traveler at a meeting point is the only social moment in the build that pays points, and it arrived in
   a toast with no sound.

   The property: it has to read as another person, so it sits between the low news cues and the high confirmations, and every
   note clears the 40-cent palette bar the suite already enforces. Fails on 1334: no sfxMeet. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxMeet(');
assert.ok(at > 0, 'sfxMeet exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

const calls = [];
new Function('chime', body + '\nreturn sfxMeet;')((...args) => calls.push(args))();
assert.equal(calls.length, 1, 'one call to the synth');
const [freqs, dur, type, opts] = calls[0];
assert.equal(freqs.length, 2, 'two notes');
assert.ok(freqs[1] > freqs[0], 'rising: ' + JSON.stringify(freqs));
assert.ok(freqs[0] >= 400, 'not down in the news register: ' + freqs[0]);
assert.ok(freqs[1] <= 900, 'and not up in the confirmation register: ' + freqs[1]);
assert.ok(dur <= .13, 'short: ' + dur);
assert.ok(opts && opts.gain <= .1, 'quiet');
assert.equal(type, 'triangle', 'the same family as the other small cues');
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator/.test(body), 'and no context of its own');

/* palette: every note of this cue at least 40 cents from every note any other cue plays */
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const others = new Set();
for (const m of app.matchAll(/^function (sfx[A-Za-z]+)\(/gm)) {
  if (m[1] === 'sfxMeet') continue;
  const open = app.indexOf('{', m.index);
  let depth = 0, i = open;
  for (; i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}') { depth--; if (!depth) break; }
  }
  for (const x of app.slice(open, i + 1).matchAll(/[^\w.]((?:[2-9][0-9]{2}|[1-3][0-9]{3}))\b/g)) others.add(Number(x[1]));
}
for (const f of freqs) for (const o of others) {
  assert.ok(cents(f, o) >= 40, f + ' is ' + cents(f, o).toFixed(1) + ' cents from ' + o);
}

/* both meeting lines speak */
assert.equal((app.match(/sfxMeet\(\)/g) || []).length, 2, 'the definition plus one call site');
/* the call sits after both meeting lines, so whichever one fires the cue plays once */
const block = app.slice(app.indexOf("if (!carried) { if (Number(r.awarded)"), app.indexOf("if (!carried) { if (Number(r.awarded)") + 420);
assert.ok(/met today[\s\S]*sfxMeet\(\)/.test(block), 'and it is reached on both branches');
assert.equal((app.match(/'travmeet'/g) || []).length, 3, 'three travmeet lines, two of them a meeting');
