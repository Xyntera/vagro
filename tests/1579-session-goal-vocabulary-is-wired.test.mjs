/* #1579 EVERY FIELD THE SERVER ACCEPTS MUST HAVE A SENDER.

   The session-goal route accepts a fixed list of fields and writes each to its own column. A field in that list with no caller
   in the client is a column that looks like coverage and answers with NULL - `ping_acked_at` was exactly that, and the four
   `step_at_*` columns were too, because the client built `'step_' + key` and the key already carried a leading underscore, so
   every one of those writes answered 400 into a swallowed catch.

   This compares the two sets directly instead of trusting that a call exists somewhere. It reads the allow-list out of the
   server and the senders out of the client, and it resolves the one concatenated sender against the call sites of the function
   that builds it - a literal-only scan finds `logSessionGoal('step_` and stops, which is how this survived. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const accepted = (() => {
  const m = server.match(/if \(!\[([^\]]*)\]\.includes\(field\)\)/);
  assert.ok(m, 'server.js still validates the session-goal field against a list literal');
  return [...m[1].matchAll(/'([A-Za-z0-9_]+)'/g)].map(x => x[1]);
})();

/* THE CALL SITES ARE READ LINE BY LINE, because every sender in this file is a single line and a line is a delimiter the code
   owns. An earlier version walked the text char by char for the argument, which the suite's own ratchet (#1400) counts as a
   hand-rolled brace match - correctly: the helper exists so a parser is not copied into every test. */
const sendLines = app.split('\n').filter(l => l.includes('logSessionGoal(') && !l.includes('function logSessionGoal('));

/* the literals passed to the touch() marks, so the one concatenated sender can be resolved */
const touchKeys = [...app.matchAll(/touch\('([A-Za-z0-9_]+)'\)/g)].map(m => m[1]);

/* the goal keys are the SECOND argument on some lines, and a goal name is not a field name */
const goals = [...(server.match(/const SESSION_GOALS = \[([^\]]*)\]/) || [, ''])[1].matchAll(/'([a-z0-9_]+)'/g)].map(m => m[1]);

const sent = (() => {
  const out = new Set();
  for (const line of sendLines) {
    const expr = line.slice(line.indexOf('logSessionGoal(') + 'logSessionGoal('.length);
    /* delimited by the SECOND ARGUMENT the call owns, not by a comma: the transform inside this expression contains one
       (`replace(/^_/, '')`), and stopping at the first comma would truncate it into a syntax error. */
    const dyn = expr.match(/^'([A-Za-z0-9_]+)'\s*\+\s*(.+),\s*missionStep\(\)/);
    if (dyn) {
      /* EVALUATE THE EXPRESSION, DO NOT REIMPLEMENT IT. The bug this test exists for was a transform inside the concatenation,
         so a test that strips or prefixes on its own would agree with the code by construction and see nothing. This runs the
         client's own expression text once per key, which is the only way to read what the client really sends. */
      assert.ok(touchKeys.length, 'the function that builds ' + dyn[1] + ' has call sites to resolve: ' + expr);
      const fn = new Function('key', "return '" + dyn[1] + "' + " + dyn[2]);
      for (const k of touchKeys) out.add(String(fn(k)));
    } else {
      /* a literal, or a ternary of literals: every quoted field name it can send */
      for (const lit of expr.matchAll(/'([A-Za-z0-9_]+)'/g)) out.add(lit[1]);
    }
  }
  return out;
})();

test('every field the session-goal route accepts has a sender in the client', () => {
  assert.ok(accepted.length > 5, 'the allow-list was read (' + accepted.length + ' fields)');
  const unsent = accepted.filter(f => !sent.has(f));
  assert.deepEqual(unsent, [], 'server accepts these fields and no client sends them, so their columns can only ever be NULL: ' + unsent.join(', '));
});

test('every field the client sends is one the route accepts', () => {
  const unknown = [...sent].filter(f => !accepted.includes(f) && !goals.includes(f)).sort();
  assert.deepEqual(unknown, [], 'the client sends these fields and the route answers 400 into a swallowed catch: ' + unknown.join(', '));
});

/* THE VALUE THE STEP CARRIES, NOT ONLY THE FIELD THAT CARRIES IT. #1579 pinned the field names and left the vocabulary they
   carry unread, so a new mission step - 'hunt', say - would answer 400 `unknown step` into the same swallowed catch the field
   bug used, with the suite green. The route validates the step against STEPS; the client sends `missionStep() || 'none'`. Those
   two sets have to be the same set, in both directions, for the same reason the field sets do. */
const steps = [...(server.match(/const STEPS = \[([^\]]*)\]/) || [, ''])[1].matchAll(/'([a-z0-9_]+)'/g)].map(m => m[1]);
const missionReturns = [...new Set([...bodyOf(app, 'function missionStep() {').matchAll(/return '([a-z0-9_]+)'/g)].map(m => m[1]))];

test('every step the pill can name is one the route accepts', () => {
  assert.ok(steps.length >= 4, 'the route\'s step list was read (' + steps.length + ')');
  assert.ok(missionReturns.length >= 3, 'the pill\'s steps were read (' + missionReturns.length + ')');
  const rejected = missionReturns.filter(v => !steps.includes(v));
  assert.deepEqual(rejected, [], 'the client sends these steps and the route answers 400 into a swallowed catch: ' + rejected.join(', '));
});

test('every step the route accepts is one the pill can name, or the null fallback', () => {
  /* `none` is not a mission step: it is what the client sends when missionStep() returned null, so it belongs to the route's
     list without appearing in the function. Everything else must be reachable. */
  const unreachable = steps.filter(v => v !== 'none' && !missionReturns.includes(v));
  assert.deepEqual(unreachable, [], 'the route accepts steps the pill can never produce, so their column can only ever be NULL: ' + unreachable.join(', '));
  assert.ok(steps.includes('none'), 'the null fallback the client sends is still accepted');
});
