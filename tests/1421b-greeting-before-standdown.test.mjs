/* #1421 (second half) The greeting sat below the rules that hide the pill it lives on.

   The marker fix in the first half of #1421 made state._returning true on the resume path, and the greeting still did not
   appear. Reading syncFirstGoal explains why: the fgWelcome block sat AFTER two early returns - "if (missionStep() ===
   'collect') { el.hidden = true; return; }" and the stage/transit return. A returning player's mission step is usually
   collect, so the function returned before reaching the greeting every time. The sentence was written, gated correctly,
   and unreachable on the one path it exists for.

   The fix moves the greeting above those returns. It is an acknowledgement rather than an instruction, so it does not
   compete with the daily line's collect step (#337's rule is about two instructions, and this is not one); it says its
   sentence once, marks itself read, and retires (#217, #1361).

   WHAT THIS TEST CANNOT SEE: it reads the order inside one function. It cannot prove the pill is on screen, which is the
   frame, and it cannot prove the count in the sentence is right - that is goalsLeft()'s own property. It also cannot see
   whether the greeting and the daily line read well together on a real screen; that is the frame too, and it is a design
   question if they fight. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

const body = (() => {
  const at = app.indexOf('function syncFirstGoal(');
  assert.ok(at > 0, 'syncFirstGoal exists');
  const end = app.indexOf('\n}', at);
  assert.ok(end > at, 'and has a closing brace');
  return app.slice(at, end);
})();

test('the greeting is reached before the pill stands down', () => {
  const greet = body.indexOf('fgWelcome()');
  const collect = body.indexOf("if (missionStep() === 'collect') { el.hidden = true; return; }");
  const stage = body.indexOf("if (state.stage !== 'play' || state.transit) { el.hidden = true; return; }");
  assert.ok(greet > 0, 'the greeting is called in this function');
  assert.ok(collect > 0 && stage > 0, 'both stand-down returns are still there');
  assert.ok(greet < collect, 'the greeting runs before the collect stand-down, so a collect step cannot swallow it');
  assert.ok(greet < stage, 'and before the stage/transit return');
});

test('the greeting still unhides the pill and marks itself read', () => {
  const greet = body.slice(body.indexOf('fgWelcome()'), body.indexOf('fgWelcome()') + 900);
  assert.match(greet, /if \(el\.hidden\) el\.hidden = false/, 'it makes the pill visible');
  assert.match(greet, /dataset\.welcome = '1'/, 'and marks the line as the welcome line');
  assert.match(greet, /return;/, 'and takes the slot for this pass');
});

test('the greeting is still gated on the marker and the session mark', () => {
  const fg = app.indexOf('function fgWelcome()');
  const fgBody = app.slice(fg, app.indexOf('\n}', fg));
  assert.match(fgBody, /if \(!state\._returning\) return null/, 'a first visit still never sees it');
  assert.match(fgBody, /if \(state\._fgWelcomeDone\) return null/, 'and it retires for the session once done');
});
