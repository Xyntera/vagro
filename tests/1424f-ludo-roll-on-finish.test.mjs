/* #1424f The win screen kept a live Roll button.

   Seen on the deployed build while reading the win sentence: the panel says "You won! +10 points" and the Roll dice button is
   still there, still wired to ludoCall('/roll'). It is dimmed (style.css:1505 sets opacity .55 for aria-disabled="true"), so it
   does not look tappable, but a player who taps it on the win screen sends a roll to a finished game and the server answers
   "game not in progress", which the client shows as a toast. A refusal is the wrong last word on a win.

   The fix is the button's own render line: it is hidden when the game is finished and stays in place for every other state,
   which keeps #200's rule (it does not vanish between turns and take keyboard focus with it) and leaves "Back to menu" as the
   one action on a finished game - the label the leave button already takes in that state.

   WHAT THIS TEST CANNOT SEE: it reads the source. It cannot prove the button is gone from the screen, which is a frame, and it
   cannot see the toast a tap produces on the old build - that is the measurement, not this assertion. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const render = app.slice(app.indexOf('function ludoRender()'), app.indexOf("$('ludo-dice').textContent"));

test('the roll control is hidden on a finished game and present otherwise', () => {
  assert.ok(render.length > 0, 'the render function is bounded by its next line');
  assert.match(render, /ludo-roll'\)\.hidden\s*=\s*g\.status\s*===\s*'finished'/, 'the button leaves with the game');
  assert.ok(!/ludo-roll'\)\.hidden\s*=\s*false/.test(render), 'and is not unconditionally shown');
});

test('a keyboard player who finishes the game on Roll is handed to the way out', () => {
  /* focus is lost to the body when the focused button is hidden, and the panel only gets it back on the next render; the
     handoff happens at the moment the button goes, to the one action the finished panel still offers. */
  assert.match(render, /const rollHadFocus = document\.activeElement === \$\('ludo-roll'\)/, 'the render notices who had focus');
  assert.match(render, /if \(rollHadFocus && \$\('ludo-roll'\)\.hidden\)[^\n]*ludo-leave'\)\.focus/, 'and hands it to the leave button');
});

test('the finished state still offers one action, and it is the way out', () => {
  assert.match(render, /ludo-leave'\)\.textContent\s*=\s*g\.status\s*===\s*'finished'\s*\?\s*'Back to menu'/, 'the leave button names the way out');
});
