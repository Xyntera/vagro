/* #1425 The Ludo payout is a fact the server owns, so it is pinned here rather than driven through a browser.

   Three attempts to win a game with the rig did not produce this fact, and that was the right moment to stop: what has to be
   true is a property of ludoReward, not of a mouse. The properties:

     1. a game that has not finished pays nothing;
     2. a game already paid pays nothing - the `rewarded` flag, and a `paying` set that closes the window between the check
        and the write while an await is in flight;
     3. a game the computer won pays nothing, and it still marks the game rewarded so it can never be re-examined;
     4. a win against the computer pays LUDO_WIN_COMPUTER (10); a win against a person pays LUDO_WIN_HUMAN (25);
     5. the payout and the paid marker are one call to store.payLudo with a row that already carries rewarded: true, so a
        failed write cannot leave a game marked paid and unpaid at once.

   WHAT THIS TEST CANNOT SEE: it reads the function, it does not run it. It cannot prove store.payLudo's own transaction is
   atomic on Postgres (that is a database property and a different test), and it cannot prove the amount reaches the player's
   balance - only that the amount passed is the constant the games panel promises. It also cannot see whether the panel shows
   the sentence afterwards; that is the rig's job, and the string is asserted to exist separately. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../server.js', import.meta.url)), 'utf8');

const START = 'async function ludoReward(';
const at = src.indexOf(START);
assert.ok(at > 0, 'ludoReward exists - if it was renamed, update this test');
const END = src.indexOf('\n}\n', at);
assert.ok(END > at, 'ludoReward has a closing brace');
const body = src.slice(at, END);

test('the constants the games panel promises', () => {
  assert.match(src, /LUDO_WIN_HUMAN\s*=\s*25\b/, 'a win against a person pays 25');
  assert.match(src, /LUDO_WIN_COMPUTER\s*=\s*10\b/, 'a win against the computer pays 10');
  /* the panel's own copy must say the same numbers - the sentence a player reads before playing */
  const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');
  assert.match(html, /25 vs a person, 10 vs the computer/, 'and the games card says the same numbers');
});

test('a game pays once and only when it has finished', () => {
  /* the guard LINE, not any mention of the flag: the body also assigns g.rewarded = true later, and a bare match on the
     name passed a mutation that deleted the guard. Read the line that returns. */
  const line = body.split('\n').find(l => /if \(!g \|\|/.test(l) && /return;/.test(l));
  assert.ok(line, 'ludoReward opens with a guard that returns');
  assert.match(line, /g\.status !== 'finished'/, 'an unfinished game returns before paying');
  assert.match(line, /g\.rewarded/, 'and a paid game returns before paying again');
  assert.match(line, /paying\.has\(g\.id\)/, 'and an in-flight payout is closed off, so two requests cannot both pay');
  assert.match(body, /paying\.add\(g\.id\)/, 'the in-flight set is entered before the await');
  assert.match(body, /finally \{ paying\.delete\(g\.id\); \}/, 'and cleared however the payout ends');
});

test('the computer winning pays nothing, and still burns the game', () => {
  assert.match(body, /if \(!w \|\| w\.bot\) \{ g\.rewarded = true;/, 'a bot winner marks the game rewarded and returns');
  /* the bot guard sits above the payout and returns out of the function, so no path from it reaches store.payLudo */
  const bot = body.indexOf("if (!w || w.bot)");
  const pay = body.indexOf('store.payLudo(');
  assert.ok(bot > 0 && pay > bot, 'the bot guard comes before the payout call');
  const branch = body.slice(bot, body.indexOf('return;', bot) + 'return;'.length);
  assert.match(branch, /g\.rewarded = true/, 'and the branch marks the game rewarded');
  assert.ok(!branch.includes('payLudo'), 'and pays nothing');
});

test('the amount follows who was beaten', () => {
  assert.match(body, /g\.players\.some\(p => p && p\.bot\) \? LUDO_WIN_COMPUTER : LUDO_WIN_HUMAN/, 'a bot in the game means the computer amount');
});

test('the payout and the paid marker are one write', () => {
  assert.match(body, /rewarded: true, reward: \{ pid: w\.pid, points: value \}/, 'the row handed to the store already says it is paid');
  assert.match(body, /store\.payLudo\(done, winner\.id, value,/, 'and one call carries the marker and the credit together');
  assert.ok(body.indexOf('store.payLudo(') < body.indexOf('g.rewarded = true; g.reward = done.reward'), 'the in-memory flag is set after the store accepts the payout, not before');
});

test('the panel has a sentence for a win that names the amount it paid', () => {
  const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
  assert.match(app, /You won!' \+ \(g\.reward && g\.reward\.pid \? ' \+' \+ g\.reward\.points \+ ' points' : ''\)/, 'the status line adds the points only when the server recorded a reward');
});
