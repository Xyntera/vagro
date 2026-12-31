/* #1352 the cue followed a vocabulary. A word list could not see a message that arrived as a variable (cancelTaxi's eight),
   and it swept a true empty state into the refusals (#1350). A class needs the intent at the call site.

   The property: a toast carries its kind, and a refusal plays the refusal note from one place, so a new refusal is silent only
   if someone labels it as something else on purpose. Fails on 1351, where pushToast has no kind and the twenty refusal lines
   outside the word list are silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* #1360 scan the code, not the prose. A comment that quotes the old line verbatim - "was: refuse('Join first to play')" - is
   how a careful person documents a removal, and it satisfied both the "found a call site" and "it carries the kind" checks,
   so three real call sites could be deleted and replaced by one comment about them. Comments are stripped here instead, which
   makes the call-site heuristic unnecessary rather than cleverer. String literals are respected so a // inside a URL is not
   mistaken for a comment. */
const app = (() => {
  let out = '', i = 0, mode = 'code';
  while (i < raw.length) {
    const c = raw[i], n = raw[i + 1];
    if (mode === 'code') {
      if (c === '/' && n === '*') { mode = 'block'; i += 2; continue; }
      if (c === '/' && n === '/') { mode = 'line'; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') { mode = c; out += c; i++; continue; }
      out += c; i++; continue;
    }
    if (mode === 'block') { if (c === '*' && n === '/') { mode = 'code'; i += 2; } else { if (c === '\n') out += '\n'; i++; } continue; }
    if (mode === 'line') { if (c === '\n') { mode = 'code'; out += '\n'; } i++; continue; }
    if (c === '\\') { out += c + (n || ''); i += 2; continue; }
    if (c === mode) mode = 'code';
    out += c; i++;
  }
  return out;
})();

/* the kind exists, and the cue follows it */
const at = app.indexOf('function pushToast(');
assert.ok(at > 0, 'pushToast exists');
assert.ok(/function pushToast\(text, key, deco, kind\)/.test(app), 'the toast takes a kind');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
assert.ok(/kind === 'refusal'/.test(body), 'and refusal is the kind that speaks');
assert.ok(/sfxNo\(\)/.test(body), 'through the refusal note');
assert.equal((app.match(/sfxNo\(\)/g) || []).length, 2, 'still exactly one call site: the definition and this branch');

/* the helper is the same thing, written once */
/* #1540 a refusal answers a tap, so it is never decorative: the third argument is accepted and ignored. The delegation this line
   guards is intact - refuse still hands the kind through to the one place that draws a toast. */
/* #1550 the signature is two parameters now. The property this line guards is unchanged - refuse delegates to the kind and never
   as decoration - so the pin moves with the signature rather than keeping a dead parameter alive to satisfy a regex. */
/* #1585 the refusal is still made in one place; the sentence is now capitalised where it is known to be prose (see spoken()),
   which is why the argument reads spoken(text) instead of text. */
assert.ok(/function refuse\(text, key\) \{ pushToast\(spoken\(text\), key, false, 'refusal'\); \}/.test(app), 'refuse delegates to the kind, and never as decoration');

/* the refusal lines that were outside the word list now carry the kind */
const lines = [
  'Join first to call a driver', 'No driver came. Try again', 'Come ashore first, taxis do not sail',
  'No clear roadside pickup here', 'No clear road for a taxi to ', 'No vehicle within reach',
  'No clear way to this vehicle', 'No clear place to get out here',
  'Join first to host a show', 'Join the game first', 'Microphone is not available here',
  'Finishing voice exit. Try again in a moment', 'Join first to play',
  /* 'Copy failed' appears twice: an inline button label at 6877 that is not a toast at all, and the menu copy button, which
     is a toast and is already cued through refuse. The outcome is right; the earlier comment here claimed there was no toast
     anywhere, which was wrong (#1356). */
  'This browser could not play a test sound',
];
for (const text of lines) {
  /* every occurrence, not the first: indexOf found one copy per sentence, so a second silent copy of a listed sentence passed
     this test while silencing the first one failed it (#1355). The third "Join first to play" at the freeze call was exactly
     that - a copy the test could not see. */
  const found = [...app.matchAll(new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))];
  assert.ok(found.length > 0, 'line still exists: ' + text);
  for (const m of found) {
    const before = app.slice(Math.max(0, m.index - 40), m.index);
    assert.ok(/(pushToast|refuse)\(/.test(before), 'the sentence is only ever used as a toast: ' + text);
    assert.ok(/refuse\(|, 'refusal'\)/.test(before), 'and every copy carries the refusal kind: ' + text);
  }
}

/* #1424ze 'Someone got there first' is no longer a literal at the refuse call: the collect's 409 speaks the server's sentence when
   it carries one, and this is the fallback. It is still only ever a toast - asserted where the ternary is, in collect-race-words. */
assert.ok(/\? e\.data\.error : 'Someone got there first';/.test(app), 'the race sentence survives as the fallback only');

/* the empty state did not get swept back in */
const nobody = app.slice(app.indexOf('Nobody has walked in here yet') - 30, app.indexOf('Nobody has walked in here yet'));
assert.ok(!/refuse\(/.test(nobody), 'a true empty state is still a plain toast');
