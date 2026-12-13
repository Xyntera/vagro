/* #339 the stamp card covered the bottom half of the screen while a new player collected their first gems: measured in the live
   collect-step frame, "Goal done: Stamp a landmark" sat over the plaza while the pickup toast fired behind it. The gems are two
   metres from the spire, so the first thing a player does after stamping is collect, and the reward stood in front of the next
   reward. The card now gives way: the first pickup closes it, and so does walking 2.5 m from where it opened after a 1.5 s beat.
   A player who stands still and reads keeps the full eight seconds.
   This test fails on the shipped build: nothing closes the card except its timer and the close control. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes('function stampCardGivesWay() { const el = $(\'landmark-arrival\'); if (el && !el.hidden) { hideArrival(); return true; } return false; }'),
  'one place decides that the card gives way');
assert.ok(app.includes('async function onCollect(p) {\n  try { stampCardGivesWay(); } catch (e) { /* a card must never block a pickup */ }'),
  'the first pickup closes it, before anything else in the handler');
assert.ok(app.includes('Date.now() - ca.t > 1500 && Math.hypot(player.x - ca.x, player.z - ca.z) > 2.5) hideArrival();'),
  'walking off closes it, after a beat and a couple of metres, so a glance is not a dismissal');
/* both places that open the card record where the player stood */
assert.ok(app.includes('state._cardAt = player ? { x: player.x, z: player.z, t: Date.now() } : null;'),
  'the card remembers where it opened');
assert.ok((app.match(/state\._cardAt = player \?/g) || []).length === 2, 'both the stamp and the re-open record it');
/* the eight seconds are untouched: a reader is not punished */
assert.ok(app.includes('arrivalTimer = setTimeout(hideArrival, 8000);'), 'the eight seconds a reader gets are unchanged');
console.log('stamp card gives way: ok');
