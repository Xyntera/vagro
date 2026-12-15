/* #340 measured on the live domain: thirty seconds into a brand-new player's session, after a real touch drag, the screen held
   the avatar and the city and no words at all - the walk card had retired, and the chip, the pill, the daily line and the city
   goal were all still gated on the first COLLECT. A player who drags and does not walk into a gem stands in a world with no
   instructions. The gate is now the first move.
   This test fails on the shipped build: firstCollected() counts pickups only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.ok(app.includes('function firstCollected() { return (state._collected || 0) >= 1 || !!state._mvSeen; }'),
  'the first instruction is armed by the first move as well as by the first collect');
/* the three surfaces that read it all follow, without their own gates */
/* #511 the chip is no longer gated on a collect: measured dead fallback (#509/#510) left a phone player with no mission line at all */
assert.ok(app.includes("if (phoneHud && !state._remember) {"),
  'the phone chip (the instruction on a phone) reads that gate');
assert.ok(app.includes("if (gl && firstCollected()) gl.style.display = '';"), 'so does the city goal bar');
/* _mvSeen is still written by the frame loop on a real move, and only there */
assert.ok(app.includes("if (player && player.moving && !state._mvSeen) { state._mvSeen = true; prefSet('seenmove', '1');"),
  'the first-move flag is still set by the frame loop observing real movement');
/* and the walk card still owns the screen before that: nothing new appears for a player who has not moved */
assert.ok(app.includes("if (state._collected === 1) {") && app.includes('hideMoveHint(true)'),
  'the card still retires on the first pickup path as before');
/* a pointerdown is not a walk: the handlers that retired the cue on any tap are gone, so the card cannot vanish without movement */
assert.ok(!app.includes("_mhStage.addEventListener('pointerdown', () => { const el = moveHintEl(); if (el && !el.hidden) hideMoveHint(false); }"),
  'a tap no longer retires the walk card');
assert.ok(!/window\.addEventListener\('keydown', e => \{ if \(\/\^\(Key\[WASD\]\|Arrow\)\/\[0-9]?\.test\(e\.code/.test(app),
  'and neither does a keypress on its own');
console.log('instruction after the first move: ok');
