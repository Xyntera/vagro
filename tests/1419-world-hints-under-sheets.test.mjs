/* #1419 The walk card drew on top of the ride sheet.

   Found in a frame, not in a reading: a rig at 390 px joined a marked account and opened the ride list, and the screenshot
   shows "Drag the pad to walk." in an orange-outlined box inside the panel, under the Boat row - the last thing in a vehicle
   list telling the player to walk. The landmark chip was visible at the sheet's left edge too, clipped by it.

   The cause is the rule that hides world hints while something owns the screen (style.css 536): it listed the panel and the
   gate, and it did not list the ride sheet (lk-ride-open), and it never listed #move-hint at all.

   The rule written here is not "hide the card when the ride sheet is open": it is that the world hints belong to the world,
   and whatever owns the screen hides all of them together, so the next sheet someone adds inherits it.

   Two rules, and the split is load-bearing: the ride sheet lives INSIDE #ride-bar. The first attempt at this fix put
   lk-ride-open in the same list as #ride-bar, so opening the sheet hid the bar and with it the sheet - the HUD vanished for
   four minutes on the live build until the next frame showed it. The second rule therefore names only the hints, and this
   test asserts that #ride-bar is NOT in it, which is the line that would have caught it.

   WHAT THIS TEST CANNOT SEE: it reads the two selectors and two client functions. It cannot prove what a player sees - that
   is the frame at 390 with the sheet open - and it knows only the ids named in the selectors, so a hint added later is
   invisible to it until someone adds it there. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../public/style.css', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const ruleFor = (selector) => {
  const i = css.indexOf(selector);
  assert.ok(i > 0, 'the rule for ' + selector + ' exists');
  return css.slice(i, css.indexOf('}', i) + 1);
};
const panels = ruleFor('body:is(.lk-panel-open,.lk-gate-open) :is(');
const sheet = ruleFor('body.lk-ride-open :is(');

test('a panel and the gate hide the whole HUD, the ride bar included', () => {
  assert.match(panels, /#ride-bar/, 'a panel closes the ride bar');
  assert.match(panels, /\.lk-hud/, 'and the rest of the HUD');
  assert.match(panels, /#move-hint/, 'and the walk card, which was the finding');
  assert.match(panels, /visibility:hidden/, 'hidden rather than covered');
  assert.match(panels, /pointer-events:none/, 'and not tappable through the panel');
});

test('a ride sheet hides the world hints and never itself', () => {
  for (const id of ['#move-hint', '#landmark-hint', '.lk-goal', '#labels']) {
    assert.ok(sheet.includes(id), id + ' is hidden while the sheet is open');
  }
  /* the sheet lives inside #ride-bar: hiding the bar hides the sheet, which is the regression this line exists for */
  assert.ok(!sheet.includes('#ride-bar'), 'the ride bar is NOT hidden by the sheet, because the sheet is inside it');
  assert.ok(!sheet.includes('.lk-hud'), 'and neither is the top bar the player uses to close things');
});

test('the card cannot be shown while a panel owns the screen, and its one try is re-armed after', () => {
  const show = app.indexOf('function maybeShowMoveHint()');
  assert.ok(show > 0, 'maybeShowMoveHint exists');
  const body = app.slice(show, app.indexOf('\n}', show));
  assert.match(body, /state\.panel && state\.panel !== 'none'\) return false/, 'the card refuses while a panel is open');
  assert.ok(body.indexOf("state.panel && state.panel !== 'none'") < body.indexOf('moveHintTried = true'),
    'and it refuses before it spends its one try, so the try survives the panel');

  const panel = app.indexOf('function setPanel(p, quiet)');
  const panelEnd = app.indexOf('\n}', panel);
  assert.ok(panel > 0 && panelEnd > panel, 'setPanel and its closing brace are both there');
  const panelBody = app.slice(panel, panelEnd);
  assert.match(panelBody, /hideMoveHint\(false\)/, 'opening a panel hides the card');
  assert.match(panelBody, /moveHintTried = false/, 'and re-arms it for when the world is back');
});
