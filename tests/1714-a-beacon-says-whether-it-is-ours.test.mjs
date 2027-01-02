/* #1714 A BEACON THAT CANNOT SAY WHETHER IT IS OURS MAKES A PROBE LOOK LIKE A PERSON.

   On 3 Jan twenty boot beacons arrived from a Linux desktop Chrome: they booted cleanly in 1.2 to 2.1 s and none of them ever
   joined. Nothing in the row could say whether that was a person, a monitor or one of our own checks, and the answer mattered -
   nine card views with no Play is a different night from nine machine loads. The join table has carried this distinction since
   #1424y; the beacon now reads the same marker header and records it.

   The pins are about the two halves that can go quietly wrong: a route that forgets to read the marker writes null for
   everything, and a summary that only counts kinds cannot answer the question the column exists for. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the beacon route reads the same marker the join does', () => {
  const route = bodyOf(server, "if (req.method === 'POST' && url.pathname === '/api/boot-beacon')");
  assert.match(route, /markerFor\(req\.headers\['x-vagro-test'\], ua, req\.headers\['x-vagro-rig-key'\], process\.env\.VAGRO_RIG_KEY\)\.isTest/, 'the marker is read from the same headers and the same key as a join');
  assert.match(route, /recordBootBeacon\(kind, ua, detail, screen, sessionId, visitId, beaconMarked\)/, 'and passed to the store, not dropped');
});

test('the column is written and the summary can answer it', () => {
  assert.match(server, /ALTER TABLE boot_beacons ADD COLUMN IF NOT EXISTS marked boolean/, 'the column exists on an old table too');
  assert.match(server, /INSERT INTO boot_beacons \(kind, ua, detail, screen, session_id, visit_id, marked\)/, 'the insert carries it');
  /* both halves in ONE query, which is the property: a summary that counted only kinds would look fine and answer nothing, and a
     second query could disagree with the first. "not true" so a null from a row written before the column existed counts as
     unmarked rather than disappearing from both sides of the split. */
  /* THE COLUMN IS QUALIFIED, and that is not style: shipped once as `count(*)::int as marked, count(*) filter (where marked is not
     true)`, which made the FILTER read the output alias - "is 25 not true" - and production reported 25 marked and 25 unmarked out
     of 25 rows. A pin on the query's shape passed it, so the pin now asserts the qualification that makes the two counts differ. */
  assert.match(server, /filter \(where boot_beacons\.marked\)::int as marked_n/, 'the marked half counts the column');
  assert.match(server, /filter \(where boot_beacons\.marked is not true\)::int as unmarked_n/, 'and the unmarked half asks the column, not an alias');
  assert.ok(!/as marked,/.test(server), 'no alias named marked, so the collision cannot come back');
  assert.match(server, /marked24h: \(m\.rows\[0\] && m\.rows\[0\]\.marked_n\) \|\| 0, unmarked24h: \(m\.rows\[0\] && m\.rows\[0\]\.unmarked_n\) \|\| 0/, 'and the summary reports both');
});

test('an unmarked beacon is the default, not a claim', () => {
  /* !!marked, so a missing value is false rather than undefined reaching Postgres and writing null: a null in a boolean column that
     means "was this ours" reads as neither, and the next reader has to guess again */
  assert.match(server, /!!marked\]\)/, 'the store coerces the marker to a boolean');
});
