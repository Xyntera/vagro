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

test('one column write, and no path that rewrites the streak wholesale', () => {
  /* THE PROPERTY IS ABOUT A COLUMN, NOT ABOUT AN ASSIGNMENT. Counting `player.streak =` catches a second dot-assignment and nothing
     else: `player["streak"] = 999`, `Object.assign(player, { streak: 999 })`, a destructured `setStreak`, and - the one that would
     reach production - adding `streak=$12` to `putPlayer`'s ON CONFLICT clause, which would make all seven putPlayer calls write the
     streak. No count of assignments can see a column. These three assertions can.
     SCOPE, stated so nobody reads it as covering both stores: this is the SQL store. The JSON store's putPlayer writes
     `data.players[p.id] = { ...p, ... }` and saves the whole record, so the streak has no dedicated writer there at all and persists
     on those same seven paths; that is a property of the fallback store, not something these assertions reach. */
  const columnWrites = server.match(/streak=\$\d/g) || [];
  assert.equal(columnWrites.length, 1, 'exactly one SQL statement writes the streak column, found ' + columnWrites.length);
  const at = server.indexOf('streak=$2');
  assert.ok(at > 0, 'and it is the one found by that pattern');
  assert.match(server.slice(Math.max(0, at - 60), at + 40), /UPDATE players SET streak=\$2, last_day=\$3 WHERE id=\$1/, 'it is setStreak, which is the single write path the streak is allowed');
  /* bounded to ONE string literal: `[^`]*` ran past the end of the ludo upsert and matched a `streak=` forty lines later, which
     reported a conflict clause that does not exist. Excluding both quote kinds keeps the match inside the statement it is about. */
  const conflict = server.match(/DO UPDATE SET[^`'"]*streak\s*=/g) || [];
  assert.equal(conflict.length, 0, 'no upsert may rewrite the streak: putPlayer runs on seven paths and every one of them would write it');
  const inserts = server.match(/INSERT INTO players \([^)]*streak[^)]*\)/g) || [];
  assert.equal(inserts.length, 1, 'the only other mention is the INSERT column list, which seeds a new row and cannot move an existing number');
  /* AND THE CALL-SITE COUNT, because a second caller of the single writer leaves every column assertion green:
     `await store.setStreak(player.id, 999, '2026-01-01')`. The column guard says "one statement"; this says "one caller"; together
     they say what the design means. */
  const calls = server.match(/store\.setStreak\(/g) || [];
  assert.equal(calls.length, 1, 'exactly one caller of the single writer, found ' + calls.length);
  const dotWrites = server.match(/player\.streak\s*=/g) || [];
  assert.equal(dotWrites.length, 1, 'and the in-memory assignment is still the single one in the ping block (a second spelling is not caught here, which is why the column count above is the guard)');
});

test('the ping is the one path that moves it, and the reply carries the number', () => {
  /* #1480 THESE TWO ASSERTIONS PINNED THE DEFECT. They required the ping to advance when the CLIENT said `kept: 1`, which is how a
     refused collect kept the day server-side. The ping now asks the server's own record of what it awarded (`kept_days`), and the
     client's claim is accepted and ignored so an old tab cannot buy a day it did not earn. */
  assert.match(server, /const k = keptDay\(player\.streak, player\.lastDay, keptToday, goalDayKept\(dayRow\)\);/, 'the ping advances through the rule, reading the day the server recorded');
  assert.match(server, /dayRow = await store\.dayRow\(player\.id, keptToday\)/, 'from the row the routes that paid wrote');
  assert.ok(!/Number\(body\.kept\) === 1/.test(server), 'and never from the client\'s claim');
  assert.match(server, /const keptToday = dayOf\(Date\.now\(\) \+ \(Number\(player\.tzOffset\) \|\| 0\) \* 60000\);/, 'on the player\'s own day, the same clock the join uses');
  assert.match(server, /streak: streakNow != null \? streakNow :/, 'and the reply says so - on every ping since #1486, so a tab that did not make the ping that moved it still hears the number');
  assert.match(server, /const \{ visitStreak, keptDay, dayOf, goalDayKept \} = require\('\.\/streak'\);/, 'the rule is the imported one, not a second copy in server.js');
});

test('the client sends the fact, and the pill states the rule it now follows', () => {
  /* #1480 THE CLIENT NO LONGER SENDS THE DAY AT ALL. It used to put `kept: goalKeptToday() ? 1 : 0` in both ping bodies, which is a
     client count asserted upward - the thing the server now refuses to trust. The count stays local, where it lights the pill. */
  const sends = app.split('kept: goalKeptToday() ? 1 : 0').length - 1;
  assert.equal(sends, 0, 'no ping body asserts a kept day any more');
  const helper = bodyOf(app, 'function goalKeptToday() {');
  canary(helper.length, 60, 'goalKeptToday');
  assert.match(helper, /goalState\(\)/, 'the answer comes from the day\'s own counts, which is where a finished goal is recorded');
  assert.match(helper, /Object\.keys\(n\)\.some\(/, 'any goal with a count above zero, not one named goal');
  assert.match(html, /id="streak-pill" hidden title="Days in a row you finished a goal"/, 'the markup states the rule the pill now follows');
  assert.ok(!/Come back tomorrow to keep it/.test(app), 'and the old sentence, which described a cost that did not exist, is gone');
});

test('the state rule out-specifies the pill rule that sets the fill', () => {
  /* THE FIRST CUT OF THIS SHIPPED AS A NO-OP. `.lk-hud .lk-pill` sets the fill with `!important` at specificity 0,2,0, and the pill
     lives inside `<header class="lk-hud">`, so a state written as `.lk-pill-open` (0,1,0) lost however important it was: the open
     state changed the border and the text colour and never the fill, and a frame judged the result as if it had. `!important` is not
     the lever here - specificity is - so this test computes specificity from the source, which is a thing a node test can do, and
     leaves computed style to the live page. */
  const spec = (sel) => {
    const ids = (sel.match(/#/g) || []).length;
    const cls = (sel.match(/\.[a-z0-9_-]+/gi) || []).length;
    const els = (sel.replace(/::?[a-z-]+/gi, '').match(/(^|[\s>+~])[a-z][a-z0-9-]*/gi) || []).length;
    return ids * 100 + cls * 10 + els;
  };
  const base = '.lk-hud .lk-pill';
  assert.match(css, /\.lk-hud \.lk-pill[^{]*\{[^}]*background:\s*#0e1016\s*!important/, 'the rule the state has to beat is still there and still important');
  /* THE SELECTORS ARE READ OUT OF THE SHEET, not written here. A test that names the two selectors itself is a description of
     intent: it passes on any CSS at all, because it compares two strings the test just wrote. Parsing them means the assertion moves
     when the sheet moves, which is the only way it can go red on a demotion. */
  const openSel = (css.match(/^([#.][^{]*?)\{[^}]*background: transparent; box-shadow: none; \}/m) || [])[1];
  assert.ok(openSel, 'the open state is a rule in the sheet, and it is the one that turns the accent off');
  const accentSel = openSel.replace(/\.lk-pill-open/, '');
  assert.notEqual(accentSel, openSel, 'and it is written as a modifier on the accent selector, so the two are comparable');
  const accent = accentSel.trim(), open = openSel.trim();
  assert.ok(spec(accent) > spec(base), 'the accent must beat it: ' + spec(accent) + ' vs ' + spec(base));
  assert.ok(spec(open) > spec(accent), 'and the state must beat the accent: ' + spec(open) + ' vs ' + spec(accent));
  assert.match(css, /#streak-pill\.lk-pill-open::before \{ background: transparent; box-shadow: none; \}/, 'the open state is the accent turned off, not a lighter pill');
});

test('the kept day comes from the server, not from this browser alone', () => {
  /* localStorage is one device's memory: a player who kept today on their phone rendered open on their laptop while the number read
     kept, which is the retention signal failing the player who came back. */
  assert.match(server, /keptDay: player\.lastDay \|\| null/, 'the join sends the day the server counts');
  assert.match(server, /streak: streakNow != null \? streakNow : \(Number\(player\.streak\) \|\| 0\), keptDay: keptDayNow != null \? keptDayNow :/, 'the reply carries the streak and the kept day on every ping (#1486, #1488), not only the one that moved it');
  assert.match(server, /keptDay: player\.lastDay \|\| null, today \}/, 'the join also sends the server\'s own answer to "which day is it for this player"');
  /* #1481 THE PING SENDS THE DAY ON EVERY REPLY, not only on the one that moves the number: the day's goal counts are keyed to it,
     so a client that only heard the day when the streak changed would file the new day's goals under yesterday. */
  assert.match(server, /keptDay: keptDayNow != null \? keptDayNow : \(player\.lastDay \|\| null\), today: todayNow \|\| dayOf\(/, 'and the ping sends the kept day and the server day on every reply, not only when the number moves');
  assert.match(app, /const k = state\._keptDay, t = state\._todayDay;/, 'the pill compares two values the SERVER sent, so a device whose clock disagrees cannot read open on a kept day');
  assert.ok(!/localDayIso/.test(app), 'and the browser date is no longer part of the decision');
  /* #1479 THIS ASSERTION PINNED THE DEFECT. It required `goalKeptToday()` to be the FIRST line of `keptTodayNow`, and that order is
     what let a REFUSED collect keep the day: the local count returned true before any server value was read, so the pill showed kept
     on a tap that was never awarded, and the same count rode the next ping up as `kept: 1`. The property is the other way round: the
     server's record decides, and the local count may only light the pill inside a bounded window that a refusal closes. */
  assert.match(app, /if \(known && k === t\) return true;/, 'the server\'s record of a kept day is the answer');
  assert.match(app, /const fresh = _keptOptimisticAt && Date\.now\(\) - _keptOptimisticAt < KEPT_OPTIMISTIC_MS;/, 'the local count may light the pill only inside a bounded window');
  assert.ok(!/function keptTodayNow\(\) \{\n  if \(goalKeptToday\(\)\) return true;/.test(app), 'and never as the answer on its own - that order is what let a refused collect keep the day');
  assert.match(app, /if \(st\) refuseCollectCredit\(\);/, 'a refused collect puts the day back rather than letting the credit age out');
  assert.match(app, /sp\.classList\.toggle\('lk-pill-open', !keptTodayNow\(\)\)/, 'and the collect lights it at once rather than waiting for a ping');
});
