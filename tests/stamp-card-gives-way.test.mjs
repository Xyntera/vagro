/* #592 a pickup must not close the stamp card.

   #339 made the stamp card give way to the first pickup, on the reading that a player stamps, the gems are two metres away and
   glowing, and the first thing they do is walk into one. Measured on the live build at 360x640 that is what happens when a gem
   sits INSIDE the stamp ring: the card opens and is gone again in 110 ms in one run and 242 ms in another, so the one moment the
   loop tells a player they did something - the landmark name and fact, "Goal done: Stamp a landmark", the points line and the
   passport line - was never on screen long enough to read.

   The rule is now the player's own decision to move on: walking 2.5 m away from where the card opened, after a 1.5 s beat,
   closes it, and so do the card's Close control and its eight-second timer. Nothing else does.

   Fails on the pre-change file: onCollect opened with stampCardGivesWay() and that helper existed. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the pickup handler, comments stripped: the fix's own comment names the call it removed, and a pin that matches prose fails
   for the wrong reason */
/* the whole handler, to its closing brace: a 400-character window is a search bound, not a length, and the day the handler
   grows a call past character 400 the pin stops covering it while still passing (#596 review) */
const collect = (() => {
  const i = app.indexOf('async function onCollect(p) {');
  assert.ok(i > 0, 'the pickup handler exists');
  const end = app.indexOf('\n}', i);
  assert.ok(end > i, 'the handler has a closing brace at the top level');
  const body = app.slice(i, end).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(body.length > 400, 'the window really is the whole handler: ' + body.length + ' characters');
  assert.ok(/collectSeq/.test(body), 'and it is the pickup handler, not an earlier brace');
  return body;
})();

assert.ok(!/stampCardGivesWay/.test(collect), 'a pickup does not close the stamp card');
assert.ok(!/hideArrival/.test(collect), 'a pickup does not hide the card by any other name either');

/* and the helper the pickup used is gone rather than left as dead code */
assert.ok(!/stampCardGivesWay/.test(app), 'the pickup-only dismissal helper is gone from the build');

/* what still closes it: the walk-away rule, unchanged */
assert.ok(app.includes('Date.now() - ca.t > 1500 && Math.hypot(player.x - ca.x, player.z - ca.z) > 2.5) hideArrival();'),
  'walking off closes it, after a beat and a couple of metres, so a glance is not a dismissal');
/* both places that open the card record where the player stood */
assert.ok(app.includes('state._cardAt = player ? { x: player.x, z: player.z, t: Date.now() } : null;'),
  'the card remembers where it opened');
assert.ok((app.match(/state\._cardAt = player \?/g) || []).length === 2, 'both the stamp and the re-open record it');
/* the eight seconds are untouched: a reader is not punished, and the timer is now the main way it goes */
assert.ok(app.includes('arrivalTimer = setTimeout(hideArrival, 8000);'), 'the eight seconds a reader gets are unchanged');
/* the card's own way out */
assert.ok(app.includes("cb.addEventListener('click', () => { hideArrival(); });"), 'the Close control still closes it');

console.log('stamp card gives way to the player, not to a pickup: ok');
