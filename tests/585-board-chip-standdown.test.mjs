/* At a token board the landmark chip covered the number the player walked there to read.

   Measured on the live build (release 1292) with a marked rig player standing at the $HYPE Tower board in Elysium Hub:
   at 320x568, 6.9 m from the board, the chip laid out 12..256 x 150..184 and sat across the board's price line, cutting
   "$61.841" through the digits - the largest number on the face, unreadable at reading distance. At 360x640 the same chip
   sits just above the price and the price reads fine, so the overlap is the tight viewport, not a bad camera.

   #376 already decided the board owns the screen there: the goal pill and the daily line stand down at a board because
   the board face carries the content. The chip is the third instruction on that screen and it was left out. It stands
   down with them, and it comes back the moment the player leaves the board radius, because the class is driven by the
   same 500 ms tick that measures the distance to the tower.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* the one rule that stands the HUD down at a board, as a selector list */
function boardStanddown() {
  const m = /body\.lk-at-board[^{]*\{[^}]*\}/.exec(css);
  assert.ok(m, 'a body.lk-at-board standdown rule exists');
  return m[0];
}

test('the landmark chip stands down at a token board, with the goal pill and the daily line', () => {
  const rule = boardStanddown();
  const selectors = rule.slice(0, rule.indexOf('{'));
  for (const id of ['#first-goal', '#daily-line', '#landmark-hint']) {
    assert.ok(selectors.includes('body.lk-at-board ' + id), id + ' stands down at a board');
  }
  assert.match(rule, /display:\s*none\s*!important/, 'the standdown beats the inline hidden flag the chip sets each tick');
});

test('the standdown is scoped to the instructions: the board itself and the controls stay up', () => {
  const selectors = boardStanddown().slice(0, boardStanddown().indexOf('{'));
  /* measured in the same frame: brand pill, points, streak, Menu, the icon rail, Run/Jump and the mic are all still on
     screen at a board, and they are the controls a player needs to leave it. Only the three instruction lines stand down. */
  assert.equal((selectors.match(/#/g) || []).length, 3, 'exactly three elements stand down at a board, got: ' + selectors.trim());
  for (const id of ['#hud-brand', '#ride-bar', '#btn-menu', '#points']) {
    assert.ok(!selectors.includes(id), id + ' does not stand down at a board');
  }
});

test('the chip the rule hides is the element the game writes and shows', () => {
  assert.match(html, /id="landmark-hint"/, '#landmark-hint is the chip in the page');
  assert.match(app, /\$\('landmark-hint'\)/, 'the game writes the chip by that id');
  assert.match(app, /lh\.hidden = (false|true)/, 'the chip is shown and hidden by its own updater, so the rule has to outrank it');
});

test('the class the rule keys on is still driven by the distance to a token tower', () => {
  assert.match(app, /document\.body\.classList\.toggle\('lk-at-board', atBoard\)/, 'the tick still toggles the class');
  assert.match(app, /p\.name\.charAt\(0\) === '\$' && p\.name\.indexOf\('Tower'\) > 0/, 'a board is still a $<SYM> Tower place');
  assert.match(app, /if \(d >= \(p\.r \|\| 6\) \+ 29\) return false;/, 'and the radius is still the one that brings the player back out of it'); /* #589 the radius became an early return when the facing test joined it */
});
