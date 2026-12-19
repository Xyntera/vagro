/* #1352 the cue followed a vocabulary. A word list could not see a message that arrived as a variable (cancelTaxi's eight),
   and it swept a true empty state into the refusals (#1350). A class needs the intent at the call site.

   The property: a toast carries its kind, and a refusal plays the refusal note from one place, so a new refusal is silent only
   if someone labels it as something else on purpose. Fails on 1351, where pushToast has no kind and the twenty refusal lines
   outside the word list are silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the kind exists, and the cue follows it */
const at = app.indexOf('function pushToast(');
assert.ok(at > 0, 'pushToast exists');
assert.ok(/function pushToast\(text, key, deco, kind\)/.test(app), 'the toast takes a kind');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
assert.ok(/kind === 'refusal'/.test(body), 'and refusal is the kind that speaks');
assert.ok(/sfxNo\(\)/.test(body), 'through the refusal note');
assert.equal((app.match(/sfxNo\(\)/g) || []).length, 2, 'still exactly one call site: the definition and this branch');

/* the helper is the same thing, written once */
assert.ok(/function refuse\(text, key, deco\) \{ pushToast\(text, key, deco, 'refusal'\); \}/.test(app), 'refuse delegates to the kind');

/* the refusal lines that were outside the word list now carry the kind */
const lines = [
  'Join first to call a driver', 'No driver came. Try again', 'Come ashore first, taxis do not sail',
  'No clear roadside pickup here', 'No clear road for a taxi to ', 'No vehicle within reach',
  'No clear way to this vehicle', 'No clear place to get out here', 'Someone got there first',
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
  let callSites = 0;
  for (const m of found) {
    const before = app.slice(Math.max(0, m.index - 40), m.index);
    /* only a call site is a call site: a comment or a label that merely quotes the sentence is not one, and failing the build
       for it is a false positive waiting for the next person who explains themselves in a comment (#1358) */
    if (!/(pushToast|refuse)\(/.test(before)) continue;
    callSites++;
    assert.ok(/refuse\(|, 'refusal'\)/.test(before), 'every copy carries the refusal kind: ' + text);
  }
  assert.ok(callSites > 0, 'the sentence is still used at a call site, not only quoted: ' + text);
}

/* the empty state did not get swept back in */
const nobody = app.slice(app.indexOf('Nobody has walked in here yet') - 30, app.indexOf('Nobody has walked in here yet'));
assert.ok(!/refuse\(/.test(nobody), 'a true empty state is still a plain toast');
