/* The top of the screen carries at most one thing the player can act on.

   Measured on a fresh hub first frame at 393 px, after the first stamp: brand, points, Menu, "1 day streak", "City goal 80/500"
   with a progress bar, and "Collect 5 items 2/5". Five pieces of chrome before the player has moved, and the largest of them
   was the city goal - the one line nobody can act on. The streak is a fact about the player, not a task.

   So: the city goal moves to the passport (a place the player chose to look), the streak becomes a small mark beside the
   points, and the mission line keeps the top of the screen. The city goal is display-only - server.js CITY_GOAL feeds the
   round number and nothing else: no reward, no gate, no social feature - which is why moving it is safe.
   */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');
const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');

/* 1. the city goal lives in the passport, not in the HUD stack */
const passport = html.slice(html.indexOf('id="panel-passport"'));
assert.ok(passport.slice(0, 3000).includes('class="lk-goal"'), 'the city goal is inside the passport panel');
const hud = html.slice(0, html.indexOf('id="panel-passport"'));
assert.ok(!hud.includes('class="lk-goal"'), 'and it is no longer in the HUD');

/* 2. in the panel it lays out as a row, not as a floating HUD chip */
assert.match(css, /#panel-passport \.lk-goal \{ position: static; display: flex;/, 'the city goal lays out inside the panel');

/* 3. the streak is a small mark beside the points, not a pill of its own */
assert.match(css, /#streak-pill\.lk-pill \{ background: none; border: 0; padding: 0 0 0 8px; font-size: 10\.5px;/, 'the streak is a small mark');

/* 4. the mission line is still the HUD's own actionable chip, and the goal bar elements the code updates still exist */
assert.match(html, /id="daily-line"/, 'the mission line is still in the HUD');
assert.match(html, /id="goal-bar"/, 'the bar element the poll writes to still exists');
assert.match(html, /id="goal-num"/, 'and the number');
console.log('549 one mission chip: city goal in the passport, streak demoted, mission line keeps the top');
