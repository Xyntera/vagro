/* #1702 A VIEW THAT NOBODY TOUCHED IS NOT A PERSON DECIDING.

   #1693 flagged a card view on the address's rate: more than six views an hour from one address is a machine. That cannot see a
   loop that reloads slowly, and it says nothing about what happened after the card appeared. The parent's rule had two halves,
   and this is the second: a view with no pointer, no scroll and no dwell is a machine whatever it claims to be.

   Fifteen seconds after the card appears the client sends how long the page stayed, how many pointer downs it saw, and whether
   anything scrolled. A row that stayed that long with none of those is flagged, with its own reason, and a row already flagged
   keeps the reason it had - the reasons answer different questions and the first one to say machine is the one to read.

   Rows are still never deleted: the whole point of a flag is that a threshold which turns out wrong can be re-read. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const require = createRequire(import.meta.url);
const { flagForDwell, NO_INTERACTION_MS } = require('../join-view-flag.js');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('a hand on the card is a person, and the absence of one for long enough is not', () => {
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS, pointerDowns: 0, scrolled: false }), { rig: true, reason: 'no-interaction' }, 'long enough with nothing done to it is a machine');
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS, pointerDowns: 1 }), { rig: false, reason: null }, 'one pointer down is a person');
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS, scrolled: true }), { rig: false, reason: null }, 'and so is a scroll');
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS - 1 }), { rig: false, reason: null }, 'under the threshold says nothing either way');
  assert.deepEqual(flagForDwell({}), { rig: false, reason: null }, 'and so does a missing payload');
  assert.deepEqual(flagForDwell({ marked: true, dwellMs: NO_INTERACTION_MS }), { rig: false, reason: null }, 'a marked row keeps its own reason rather than taking this one');
});

test('the client sends the second signal, and it can only describe this view', () => {
  assert.match(html, /'\/api\/join-view\?v=' \+ encodeURIComponent\(visit\) \+ '&d=' \+ d/, 'the beacon carries the visit id it is about');
  assert.match(html, /'&dn=' \+ ivDown \+ '&sc=' \+ \(ivScrolled \? 1 : 0\)/, 'with the pointer count and the scroll flag');
  assert.match(html, /removeEventListener\('pointerdown', onIvDown/, 'and the listeners come off when it is sent, so the cost is bounded');
  const send = html.indexOf("'&d=' + d");
  assert.ok(html.indexOf('}, 15000);', send) > 0, 'it waits long enough for a person to have touched the card');
});

test('the server writes it onto the row the view already made, and only ever upgrades the flag', () => {
  assert.match(server, /ADD COLUMN IF NOT EXISTS dwell_ms int, ADD COLUMN IF NOT EXISTS pointer_downs int, ADD COLUMN IF NOT EXISTS scrolled boolean/, 'the columns describe the same view');
  assert.match(server, /UPDATE join_views SET dwell_ms=\$3, pointer_downs=\$4, scrolled=\$5/, 'the update writes all three');
  assert.match(server, /WHERE id = \(SELECT id FROM join_views WHERE visit_id=\$1 AND ip_hash=\$2 ORDER BY at DESC LIMIT 1\)/, 'and targets the newest row for this visit and address, so a late beacon cannot land on someone else');
  assert.match(server, /rig = rig OR \$6, flag_reason = CASE WHEN flag_reason IS NULL AND \$6 THEN \$7 ELSE flag_reason END/, 'a row already flagged keeps its own reason');
  /* the slice has to be the function, not everything after it: a slice to the end of the file reads other people's DELETE
     statements and fails an honest change, which is the defect this sweep exists for. */
  const dwell = bodyOf(server, 'async recordJoinViewDwell(ip, visit, dwellMs, downs, scrolled) {');
  assert.ok(dwell.length > 100 && dwell.length < 4000, 'the function body is what this reads');
  assert.doesNotMatch(dwell, /DELETE/i, 'and nothing is deleted');
});
