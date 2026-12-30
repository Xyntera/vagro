/* #1462s the card's marks are a vocabulary, and both sides have to speak it.

   Since #1462 the client has sent `next_thing_seen`, `next_thing_tapped` and `next_thing_go_failed` to `/session-goal`, and the
   route accepted only `offered`, `changed`, `reached` and `greeted`. Every one of the card's three came back 400 `unknown field`
   and the client swallows that in a `.catch(() => {})`, so the card's own measurement - did the fourth minute land - has never
   been recorded. Nothing in the suite noticed, because the client and the server were never read against each other.

   This is the class: every field the client can send must be a field the route accepts, and every accepted field must have a
   column the store writes. A sweep that finds nothing goes red rather than passing for the wrong reason. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canary } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* what the client sends. Read the whole first argument, not just a leading literal: two call sites choose the field with a
   ternary (`acted ? 'next_thing_tapped' : 'next_thing_go_failed'`, `state._sessGoal ? 'changed' : 'offered'`), and a pattern that
   only saw `logSessionGoal('name'` missed four of the seven. */
/* #1552 the FIELD is the first argument; the second is the goal key, and a literal there is not a field. Split on the first
   comma so a goal literal cannot enter this list - `logSessionGoal('offered', 'collect')` used to put 'collect' in it, which
   is a goal the route already knows, not a field the route must accept. */
const sent = [...app.matchAll(/logSessionGoal\(([^\n]{0,160})/g)]
  /* #1563 a literal that is a CONCATENATION PREFIX is not a field name: `logSessionGoal('step_' + key, ...)` sends one of four
     step fields, and reading 'step_' as a field made the route look like it refuses something the client sends. Drop any literal
     immediately followed by `+`. */
  .flatMap(m => [...m[1].split(',')[0].matchAll(/'(?<name>[a-z][a-z_]+)'(?!\s*\+)/g)].map(x => x.groups.name));
const uniq = [...new Set(sent)];
canary(uniq.length, 5, 'the client sends session-goal fields');

/* what the route accepts */
const enumMatch = server.match(/if \(!\[([^\]]+)\]\.includes\(field\)\) return send\(res, 400, \{ error: 'unknown field' \}\)/);
assert.ok(enumMatch, 'the route still has its field allow-list');
const accepted = [...enumMatch[1].matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
canary(accepted.length, 7, 'the route accepts fields');

/* 1. EVERY FIELD THE CLIENT SENDS IS ACCEPTED. This is the assertion that would have caught the card's marks going nowhere. */
const refused = uniq.filter(f => !accepted.includes(f));
assert.deepEqual(refused, [], 'every field the client sends is accepted by the route: refused ' + refused.join(', '));

/* 2. EVERY CARD MARK HAS ITS OWN COLUMN, and the store writes it. `next_thing_tapped` means the button RAN (#1462e), so it
   cannot share a column with a press that reached nothing. */
for (const f of ['next_thing_seen', 'next_thing_tapped', 'next_thing_go_failed']) {
  assert.ok(accepted.includes(f), 'the route accepts ' + f);
  assert.match(server, new RegExp('ADD COLUMN IF NOT EXISTS ' + f + ' text'), 'the migration adds a column for ' + f);
  assert.match(server, new RegExp('ADD COLUMN IF NOT EXISTS ' + f + '_at timestamptz'), 'and a timestamp for ' + f);
  assert.match(server, new RegExp(f + ": 1"), 'and the store knows the field ' + f);
}

/* 3. THE STORE'S WRITE NAMES THE COLUMN RATHER THAN A GUESSED ONE: `${field}` must be one of the three, so the SET clause cannot
   be built from an arbitrary string. */
assert.match(server, /\{ next_thing_seen: 1, next_thing_tapped: 1, next_thing_go_failed: 1 \}\[field\]/,
  'the store gates the three card fields by name before building the UPDATE');

console.log('1462as card marks: the client, the route and the store speak the same vocabulary (' + uniq.length + ' fields)');
