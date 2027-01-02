/* #1693 A CARD VIEW IS NOT A PERSON.

   join_views marked a row as a rig only when the client said so with a header or a marker, which catches our own rigs and nothing
   else. Measured on 1 Jan: 259 rows with rig = false, 185 of them from seven Linux X11 addresses, one address alone producing 167
   views in six hours. Every count of "people who saw the join card" was inflated by a browser being driven in a loop.

   The flag is now decided on behaviour - the address's own recent rate - because the next loop will send a different user agent.
   Rows are flagged with a reason, never refused or deleted, so a threshold that turns out to be wrong can be re-read against the
   same rows. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const require = createRequire(import.meta.url);
const { flagForView, ADDRESS_VIEWS_PER_HOUR } = require('../join-view-flag.js');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('a person deciding is not a machine looping', () => {
  assert.deepEqual(flagForView({ marked: false, recentFromAddress: 0 }), { rig: false, reason: null }, 'a first view is a view');
  assert.deepEqual(flagForView({ marked: false, recentFromAddress: ADDRESS_VIEWS_PER_HOUR - 1 }), { rig: false, reason: null }, 'a few reloads while deciding is still a person');
  /* #1712 a busy address LABELS a view and does not exclude it: an address can be a household, a school or a carrier NAT, and the
     verdict that a view was a machine now rests on behaviour. */
  assert.deepEqual(flagForView({ marked: false, recentFromAddress: ADDRESS_VIEWS_PER_HOUR }), { rig: false, reason: 'address-rate' }, 'the sixth view in an hour from one address is labelled, and still counted as a person');
  assert.deepEqual(flagForView({ marked: false, recentFromAddress: 167 }), { rig: false, reason: 'address-rate' }, 'and even the address that produced 167 views is labelled rather than thrown away on the address alone');
});

test('a marked rig keeps its own reason, and a missing count is not evidence of anything', () => {
  assert.deepEqual(flagForView({ marked: true, recentFromAddress: 0 }), { rig: true, reason: 'marked' }, 'a rig that says so is flagged for the reason it said');
  assert.deepEqual(flagForView({ marked: false, recentFromAddress: NaN }), { rig: false, reason: null }, 'a count that could not be read does not flag a person');
  assert.deepEqual(flagForView(null), { rig: false, reason: null }, 'and neither does a missing payload');
});

test('the store flags with a reason, and keeps the row', () => {
  assert.match(server, /flag_reason text/, 'the column exists, so a row can say why it was excluded');
  assert.match(server, /const flag = flagForView\(\{ marked: !!rig, recentFromAddress: recent \}\)/, 'the decision comes from the one function, not from a second copy of the rule');
  assert.match(server, /INSERT INTO join_views \(ua, referrer, rig, ip_hash, visit_id, flag_reason\)/, 'and the flag is written with the row');
  assert.doesNotMatch(bodyOf(server, 'async recordJoinView(ua, referrer, rig, ip, visit) {'), /DELETE|return;/, 'the row is never dropped: a filter that deletes cannot be re-read later');
  assert.match(server, /SELECT count\(\*\)::int AS n FROM join_views WHERE ip_hash=\$1 AND at > now\(\) - interval '1 hour'/, 'the rate is read from the same table, over the hour before the write');
});
