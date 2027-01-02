/* #1701 WHAT CAN MAKE AN IPHONE VIBRATE WHEN THE CODE DOES NOT ASK IT TO.

   He reported the game "vibrating" on 29 Dec. The client has exactly one vibration call - navigator.vibrate(8) on a trusted
   pointerdown on a HUD or ride button - and iOS Safari does not implement navigator.vibrate, so on his phone that line returns
   immediately. What is left is the system's own haptic, and its most common trigger during play is a long press: a thumb that
   rests or drags on the canvas for about half a second raises the selection callout, and raising and dismissing it each tick the
   Taptic Engine.

   touch-action: none stops the page scrolling there, which is why this looked handled; it does not stop selection or the
   callout. Nothing in this stylesheet said user-select or -webkit-touch-callout at all before this rule.

   This pins the coverage and its limit: the surfaces a player presses are covered, and the rule is not global - text in panels,
   inputs and a wallet address must stay selectable. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('the surfaces a thumb presses cannot raise a selection callout', () => {
  const rule = css.split('\n').find(l => l.includes('-webkit-touch-callout: none'));
  assert.ok(rule, 'a rule exists: without one, a held thumb is a long press and iOS answers it with a haptic');
  for (const sel of ['#root canvas', '.lk-stage canvas', '.lk-canvas', '.lk-hud']) {
    assert.ok(rule.includes(sel), 'the rule covers ' + sel);
  }
  assert.ok(/-webkit-user-select: none/.test(rule) && /(?<!-webkit-)user-select: none/.test(rule),
    'both the prefixed and the standard property, because Safari honours the prefixed one');
});

test('and it is not a blanket rule: text a person may want to copy stays selectable', () => {
  assert.ok(!/(^|\})\s*\*\s*\{[^}]*-webkit-user-select:\s*none/.test(css), 'no universal selector disables selection everywhere');
  assert.ok(!/\.lk-input[^{]*\{[^}]*-webkit-user-select:\s*none/.test(css), 'inputs are not covered');
  assert.ok(!/textarea[^{]*\{[^}]*-webkit-user-select:\s*none/.test(css), 'and neither are text areas');
});
