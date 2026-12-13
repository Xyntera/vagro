/* #316 the walk card told a pilot in the air, a rider, a seated player and a swimmer to "Drag to walk to the gem." The card
   now stands down in those states, and the 30-second fallback is only marked spent once the card has actually been on
   screen (the #307 review found it could be spent while a panel had it hidden). This test fails on the build that shipped:
   there is no state rule, no sitting/swimming class, and the fallback is spent the moment it is decided. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* the four states that cannot walk are on the body, so one rule can cover them */
for (const cls of ['lk-riding', 'lk-flying', 'lk-sitting', 'lk-swimming']) {
  assert.ok(css.includes('body:is(.lk-riding,.lk-flying,.lk-sitting,.lk-swimming) #move-hint { visibility: hidden; }'), 'one rule stands the card down in every state that cannot walk');
}
assert.ok(app.includes("document.body.classList.toggle('lk-sitting', myEmote === 'sit');"), 'sitting is a body state');
assert.ok(app.includes("document.body.classList.toggle('lk-swimming', !player.vkind && !!worldData.inSwim && worldData.inSwim(player.x, player.z));"), 'so is swimming, and only on foot');
/* the fallback does not speak in a state where the player cannot walk */
assert.ok(app.includes("const canSpeak = () => { try { const b = document.body;"), 'the fallback asks whether the player can walk');
for (const cls of ['lk-card-up', 'lk-riding', 'lk-flying', 'lk-sitting', 'lk-swimming']) {
  assert.ok(app.includes(`!b.classList.contains('${cls}')`), 'and stands down for ' + cls);
}
assert.ok(app.includes("state.panel === 'none' && !state.journey && !b.classList.contains('lk-card-up')"), 'and for an open panel, and for the journey overlay that covers the screen without hiding the card');
/* and it is only spent once it is actually on screen */
const spend = app.indexOf("if (onScreen) { state._gemNudge = true;");
assert.ok(spend > 0, 'the fallback is spent only when it was on screen');
assert.ok(app.indexOf("let onScreen = false;") < spend, 'and that is measured after it is shown');
assert.ok(!app.includes("state._gemNudge = true; try { showGemNudge(); }"), 'nothing marks it spent before it is drawn');
/* the comment no longer claims 30 s of walking */
assert.ok(!app.includes('30 s of WALKING'), 'the clock is 30 s since the first step, and the comment says so');
console.log('walk card state: ok');
