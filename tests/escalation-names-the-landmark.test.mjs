/* #1424u the escalation names the landmark the player is looking at.

   The sentence was "Walk to the spire." for every city, which is true in the hub and a lie everywhere else. It now prints the
   landmark's own derived name. This is the test that can fail a hardcoded name and a constant template, in that order:

   CONTAINMENT FIRST, per city, inside the loop: the rendered sentence contains the name the app derives for that city. Asserted
   for every city with no aggregate - a loop that collects hits and then asserts the collection is non-empty passes on one
   accidental match for all thirty-seven.

   INVARIANCE SECOND, computed from two rendered outputs rather than from the template: with the name removed, what is left is
   identical across cities. If this file built the expected sentence from the same expression the code uses, it would compare the
   code to itself and pass on any template, right or wrong.

   Normalisation is the display's own and nothing else: a non-breaking space reads as a space, because metres() writes one. No
   case folding - folding would let "spire" match a landmark named "Spire" and pass for exactly the city that should catch it.

   WHAT THIS CANNOT SEE, said plainly: it calls the same landmarkPlaceName helper the app calls, so it proves the escalation names
   the name that helper derives, not that the helper derives the right name (that is #601's problem, pinned in
   603-landmark-chip-narrow). And it reads source; whether the card fits on screen is the rig's sweep, not this. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const citiesSrc = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');

/* the two functions, evaluated as the code has them */
const bodyOf = (src, sig) => { const at = src.indexOf(sig); assert.ok(at > 0, sig + ' exists'); return src.slice(at, src.indexOf('\n}', at) + 2); };
const landmarkPlaceName = new Function(bodyOf(app, 'function landmarkPlaceName(') + '\nreturn landmarkPlaceName;')();
const moveHintEscalation = new Function(bodyOf(app, 'function moveHintEscalation(') + '\nreturn moveHintEscalation;')();

/* the city list comes from the dataset, not a fixture, so a new city cannot be added without this re-reading it */
const start = citiesSrc.indexOf('LANDMARK_NAMES');
const block = citiesSrc.slice(start, citiesSrc.indexOf('};', start));
const landmarks = [...block.matchAll(/([a-z]+):\s*'([^']+)'/g)].map(m => ({ city: m[1], raw: m[2] }));
assert.ok(landmarks.length >= 8, 'the landmark names were found in the dataset, got ' + landmarks.length);

const nbsp = (s) => String(s).replace(/\u00a0/g, ' ');

/* CONTAINMENT, per city, no aggregate anywhere */
let firstRemainder = null, firstCity = null;
for (const { city, raw } of landmarks) {
  const name = landmarkPlaceName(raw);
  const rendered = moveHintEscalation(name);
  assert.ok(rendered, city + ': the escalation renders');
  assert.ok(nbsp(rendered).includes(nbsp(name)), city + ': the escalation names the landmark it sends the player to - "' + rendered + '" does not contain "' + name + '"');

  /* INVARIANCE, from this rendered output against the first one, never from the template */
  const remainder = nbsp(rendered).split(nbsp(name)).join('<NAME>');
  if (firstRemainder === null) { firstRemainder = remainder; firstCity = city; }
  else assert.equal(remainder, firstRemainder, city + ': the sentence around the name is the same as ' + firstCity + '\'s - "' + remainder + '" vs "' + firstRemainder + '"');
}

/* the guard, asserted rather than skipped: no landmark known, no claim */
assert.equal(moveHintEscalation(''), null, 'an empty name makes no claim');
assert.equal(moveHintEscalation(null), null, 'and neither does a null one');

console.log('escalation names the landmark: ' + landmarks.length + ' cities, containment per city and invariance across them');
