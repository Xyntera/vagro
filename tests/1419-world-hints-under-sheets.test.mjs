/* #1419 The walk card drew on top of the ride sheet.

   Found in a frame, not in a reading: a rig at 390 px joined a marked account and opened the ride list, and the screenshot
   shows "Drag the pad to walk." in an orange-outlined box inside the panel, under the Boat row - the last thing in a vehicle
   list telling the player to walk. The landmark chip was visible at the sheet's left edge too, clipped by it.

   The cause is the rule that hides world hints while something owns the screen (style.css 536): it listed the panel and the
   gate, and it did not list the ride sheet (lk-ride-open), and it never listed #move-hint at all. So the card was drawn over
   every sheet, and the chip stayed visible beside it.

   The rule written here is not "hide the card when the ride sheet is open": it is that the world hints belong to the world,
   and a panel, a gate or a sheet that owns the screen hides all of them together, so the next sheet someone adds inherits it.
   The client side does the same for the card's one try: opening a panel hides the card and re-arms it, so a player who opened
   a panel before ever seeing the card still gets it once the world is back.

   WHAT THIS TEST CANNOT SEE: it reads the selector and the two client functions. It cannot prove what a player sees - that is
   the frame at 390 with the sheet open, attached to the PR - and it cannot prove no other element draws over a sheet: it knows
   only about the ids named in the selector, so a new hint added later is invisible to it until someone adds it there. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const rule = (() => {
  const i = css.indexOf('body:is(.lk-panel-open,.lk-gate-open,.lk-ride-open)');
  assert.ok(i > 0, 'the world-hint rule exists and names all three owners of the screen');
  return css.slice(i, css.indexOf('}', i) + 1);
})();

test('the ride sheet counts as an owner of the screen', () => {
  assert.match(rule, /\.lk-ride-open/, 'a sheet hides the world hints, not only a panel and a gate');
  assert.match(rule, /\.lk-panel-open/, 'and the panels still do');
  assert.match(rule, /\.lk-gate-open/, 'and the gate still does');
});

test('every world hint is in the list, the walk card included', () => {
  for (const id of ['#move-hint', '#landmark-hint', '.lk-goal', '.lk-hud', '#ride-bar']) {
    assert.ok(rule.includes(id), id + ' is hidden while something owns the screen');
  }
  assert.match(rule, /visibility:hidden/, 'and it is hidden rather than covered');
  assert.match(rule, /pointer-events:none/, 'and cannot be tapped through the sheet');
});

test('the card cannot be shown while a panel owns the screen, and its one try is re-armed after', () => {
  const show = app.indexOf('function maybeShowMoveHint()');
  assert.ok(show > 0, 'maybeShowMoveHint exists');
  const body = app.slice(show, app.indexOf('\n}', show));
  assert.match(body, /state\.panel && state\.panel !== 'none'\) return false/, 'the card refuses while a panel is open');
  assert.ok(body.indexOf("state.panel && state.panel !== 'none'") < body.indexOf('moveHintTried = true'),
    'and it refuses before it spends its one try, so the try survives the panel');

  const panel = app.indexOf('function setPanel(p, quiet)');
  /* the function's own closing brace: setPanel's body ends at the first line that is a single } at column 0 */
  const panelEnd = app.indexOf('\n}', panel);
  assert.ok(panel > 0 && panelEnd > panel, 'setPanel and its closing brace are both there');
  const panelBody = app.slice(panel, panelEnd);
  assert.match(panelBody, /hideMoveHint\(false\)/, 'opening a panel hides the card');
  assert.match(panelBody, /moveHintTried = false/, 'and re-arms it for when the world is back');
});
