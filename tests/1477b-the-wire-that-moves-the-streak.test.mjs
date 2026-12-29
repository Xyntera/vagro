/* #1477b THE WIRE, NOT THE ARITHMETIC. `tests/1477` pins `keptDay`; this pins the three places that have to agree for the rule to
   exist at all, because the arithmetic being right is worth nothing if the join still writes the number or the ping never says a
   goal was finished.

   What changed and why: `streak.js` counted days OPENED, and the join handler advanced the number on any authenticated session, so
   the only number in the game that can go down was free to keep. The advance moved to the ping, which is the only request that can
   carry "a goal was finished in my own day" - the day's goal counts live in localStorage and reach the server nowhere else.

   The three facts, one test each: the join no longer writes the streak; the ping advances through `keptDay` and reports the number
   in the same reply; the client sends the field and states the new rule where the number is shown. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('a join does not advance the streak, and says so where the old write was', () => {
  const at = server.indexOf('const today = dayOf(Date.now() + (Number(player.tzOffset) || 0) * 60000), v = visitStreak(');
  assert.ok(at > 0, 'the join still builds the player\'s own day and still asks visitStreak for `returned`');
  /* bounded by the next statement, not by a guessed length: #1400 exists because three tests tonight read a window and two of them
     false-passed on a block that had been cut before its target. */
  const end = server.indexOf('store.funnelInsert', at);
  assert.ok(end > at, 'the next statement in the join handler is found, so the slice below is the block and not a window');
  const block = server.slice(at, end);
  canary(block.length, 600, 'the join block around the streak');
  assert.ok(!/setStreak\(player\.id, v\.streak/.test(block), 'the visit no longer writes the number');
  assert.match(block, /void v\.changed;/, 'and the removal is visible rather than silent, so a re-added write shows up in a diff');
});

test('exactly one place writes the streak, and it is the ping', () => {
  /* THE PROPERTY, NOT A SPELLING. Re-adding the old join write verbatim turned the test above red, but the same write in different
     words (`const s = v.streak; player.streak = s; ...`) left every test green - a string match only ever notices the line it was
     written against. A count of the pattern states the property the design rests on: there is ONE writer, and the block above is it.
     Same shape as the two guards that worked tonight: no comment may describe `highest` as remaining, and the offline sentence may
     occur exactly once inside the guard that never sends. */
  const writes = server.match(/player\.streak\s*=/g) || [];
  assert.equal(writes.length, 1, 'one assignment to the streak in the whole server, found ' + writes.length);
  const at = server.indexOf('player.streak =');
  assert.ok(at > 0, 'and it is found by the same pattern the count uses');
  const around = server.slice(Math.max(0, at - 400), at + 200);
  assert.match(around, /if \(body && Number\(body\.kept\) === 1\)/, 'and it sits inside the ping\'s kept-day block, which is the only path that may move the number');
});

test('the ping is the one path that moves it, and the reply carries the number', () => {
  assert.match(server, /const k = keptDay\(player\.streak, player\.lastDay, keptToday, true\);/, 'the ping advances through the rule, not through a visit');
  assert.match(server, /if \(body && Number\(body\.kept\) === 1\) \{/, 'and only when the client says a goal was finished');
  assert.match(server, /const keptToday = dayOf\(Date\.now\(\) \+ \(Number\(player\.tzOffset\) \|\| 0\) \* 60000\);/, 'on the player\'s own day, the same clock the join uses');
  assert.match(server, /streak: streakNow,/, 'and the reply says so, so the pill hears about it without a reload');
  assert.match(server, /const \{ visitStreak, keptDay, dayOf \} = require\('\.\/streak'\);/, 'the rule is the imported one, not a second copy in server.js');
});

test('the client sends the fact, and the pill states the rule it now follows', () => {
  const sends = app.split('kept: goalKeptToday() ? 1 : 0').length - 1;
  assert.equal(sends, 2, 'both ping bodies carry it: the still one and the moving one, or a player standing still never keeps a day');
  const helper = bodyOf(app, 'function goalKeptToday() {');
  canary(helper.length, 60, 'goalKeptToday');
  assert.match(helper, /goalState\(\)/, 'the answer comes from the day\'s own counts, which is where a finished goal is recorded');
  assert.match(helper, /Object\.keys\(n\)\.some\(/, 'any goal with a count above zero, not one named goal');
  assert.match(html, /id="streak-pill" hidden title="Days in a row you finished a goal"/, 'the markup states the rule the pill now follows');
  assert.ok(!/Come back tomorrow to keep it/.test(app), 'and the old sentence, which described a cost that did not exist, is gone');
});

test('the open state can actually apply, because the pill fill is set with !important', () => {
  /* The first capture showed two identical frames: `.lk-pill-open` had no `!important`, and the pill's fill is set with `!important`
     further down the sheet, so the rule never applied and the state existed only in the source. A visual state that cannot apply is
     the same class of defect as a comment that names the wrong element, and only pixels caught it. */
  const open = css.slice(css.indexOf('.lk-pill-open {'), css.indexOf('}', css.indexOf('.lk-pill-open {')));
  canary(open.length, 60, 'the .lk-pill-open rule');
  assert.match(open, /background:[^;]*!important/, 'the fill overrides the pill rule that would otherwise win');
  assert.match(open, /border-color:[^;]*!important/, 'and so does the border');
  const late = css.lastIndexOf('.lk-pill,');
  assert.ok(late > css.indexOf('.lk-pill-open {') || /!important/.test(open), 'either it wins by !important or it sits after the rule that sets the fill');
});
