/* #1549 THE OFFER LOG WAITED FOR A TOKEN THAT HAD NOT ARRIVED AND THEN FORGOT THE EVENT.

   `logSessionGoal` returned early when the account token was not there yet, and the caller advanced `state._sessGoal` anyway.
   The next draw saw no change, so the offer was never logged and never retried. Measured on the live funnel before the fix:
   2 sessions carried `goal_offered` against 502 rows, while 89 rows carried `goal_reached` - the same route, the same token,
   the same helper - so the write path was healthy and the client was dropping the event.

   This drives the helper rather than matching its sentence: the source is sliced out, given a fake state and a fake api, and
   asked what it does in the four states that matter. The call site is fenced separately, because the property that was broken
   lived in the caller: the hold must move only when the log says it landed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* Delimited by code, not by a guessed window: from the sent-set declaration to the line that follows the helper. */
const start = app.indexOf('const _sessGoalSent = new Set();');
const end = app.indexOf('\nlet _goalsFast', start);
assert.ok(start > 0 && end > start, 'the helper can be found and sliced');

function load(state, api) {
  const src = app.slice(start, end);
  const factory = new Function('state', 'api', src + '\nreturn { logSessionGoal, _sessGoalSent };');
  return factory(state, api);
}

test('with no token it sends nothing, says so, and does not poison the dedupe set', () => {
  const calls = [];
  const state = { account: null };
  const { logSessionGoal, _sessGoalSent } = load(state, (...a) => { calls.push(a); return Promise.resolve({}); });
  assert.equal(logSessionGoal('offered', 'collect'), false, 'an unsent event is reported as owed, not as done');
  assert.equal(calls.length, 0, 'nothing left the page');
  assert.equal(_sessGoalSent.size, 0, 'and the event is not marked sent, so the next draw can still send it');
});

test('with a token it sends once and reports it landed', () => {
  const calls = [];
  const state = { account: { playerId: 'p_1', token: 't' } };
  const { logSessionGoal } = load(state, (path, opts) => { calls.push({ path, opts }); return Promise.resolve({}); });
  assert.equal(logSessionGoal('offered', 'collect'), true, 'a handed-over write counts as landed');
  assert.equal(calls.length, 1, 'one POST');
  assert.equal(calls[0].path, '/players/p_1/session-goal');
  assert.equal(JSON.parse(calls[0].opts.body).field, 'offered');
  assert.equal(JSON.parse(calls[0].opts.body).goal, 'collect');
});

test('the same event is not sent twice in one page load', () => {
  const calls = [];
  const state = { account: { playerId: 'p_1', token: 't' } };
  const { logSessionGoal } = load(state, () => { calls.push(1); return Promise.resolve({}); });
  logSessionGoal('offered', 'collect');
  assert.equal(logSessionGoal('offered', 'collect'), true, 'a repeat still reports the event as recorded');
  assert.equal(calls.length, 1, 'and sends nothing');
});

test('the token arriving later lets the same event through', () => {
  const calls = [];
  const state = { account: null };
  const { logSessionGoal } = load(state, (path) => { calls.push(path); return Promise.resolve({}); });
  assert.equal(logSessionGoal('offered', 'collect'), false, 'the first draw had no token');
  state.account = { playerId: 'p_1', token: 't' };
  assert.equal(logSessionGoal('offered', 'collect'), true, 'the next draw sends it');
  assert.equal(calls.length, 1, 'exactly once');
});

test('a throw inside the helper is owed, not sent', () => {
  const state = { account: { playerId: 'p_1', token: 't' } };
  const { logSessionGoal } = load(state, () => { throw new Error('boom'); });
  assert.equal(logSessionGoal('offered', 'collect'), false, 'telemetry never throws into the frame, and never claims success');
});

test('both places that draw a goal log it, and both hold on failure', () => {
  /* #1552 there are two: the collect step, which returns before the general path, and the general path itself. The first one
     is the goal every fresh player is given, and it was the one that never logged. */
  const sites = app.match(/if \(logSessionGoal\(state\._sessGoal \? 'changed' : 'offered', [^)]+\)\) state\._sessGoal = [^;]+;/g) || [];
  assert.equal(sites.length, 2, 'the collect step and the general path both log, and neither advances on a failed send');
});

test('the caller holds its goal only when the log landed', () => {
  assert.match(app, /if \(state\._sessGoal !== pick\[0\]\) \{ if \(logSessionGoal\(state\._sessGoal \? 'changed' : 'offered', pick\[0\]\)\) state\._sessGoal = pick\[0\]; \}/,
    'the assignment sits inside the branch that ran the log, so an event it could not send is offered again next draw');
});
