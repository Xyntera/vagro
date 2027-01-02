/* #1702 A VIEW THAT NOBODY TOUCHED IS NOT A PERSON DECIDING.

   #1693 flagged a card view on the address's rate: more than six views an hour from one address is a machine. That cannot see a
   loop that reloads slowly, and it says nothing about what happened after the card appeared. The parent's rule had two halves,
   and this is the second: a view with no pointer, no scroll and no dwell is a machine whatever it claims to be.

   Twenty seconds after the card appears the client sends how long the page stayed, how many pointer downs it saw, and whether
   anything scrolled. A row that stayed that long with none of those is flagged, with its own reason, and a row already flagged
   keeps the reason it had - the reasons answer different questions and the first one to say machine is the one to read.

   Rows are still never deleted: the whole point of a flag is that a threshold which turns out wrong can be re-read. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const require = createRequire(import.meta.url);
const { flagForDwell, NO_INTERACTION_MS, IDLE_VIEWS_BEFORE_FLAG } = require('../join-view-flag.js');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* #1703 ONE QUIET VIEW IS A READER. The first version flagged a single view that stayed the window with no input, which writes a
   person who read the card before touching it as a rig - and the direction of that error is the bad one, because the funnel then
   undercounts arrivals and the card looks like it converts better than it does. A slow loop repeats; a reader does not. */
test('a reader who reads before touching is never flagged, and a slow loop still is', () => {
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS, hands: 0, scrolled: false, priorIdleFromAddress: 0 }),
    { rig: false, reason: null }, 'one quiet view is a reader: the false positive the reviewer found');
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS, hands: 0, scrolled: false, priorIdleFromAddress: IDLE_VIEWS_BEFORE_FLAG }),
    { rig: true, reason: 'no-interaction' }, 'the same quiet view, repeated from one address, is a loop');
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS, hands: 1, scrolled: false, priorIdleFromAddress: 9 }),
    { rig: false, reason: null }, 'a hand of any kind is a person whatever the count says');
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS, hands: 0, scrolled: true, priorIdleFromAddress: 9 }),
    { rig: false, reason: null }, 'and so is a scroll');
  assert.deepEqual(flagForDwell({ dwellMs: NO_INTERACTION_MS - 1, hands: 0, priorIdleFromAddress: 9 }),
    { rig: false, reason: null }, 'under the window says nothing either way');
  assert.deepEqual(flagForDwell({}), { rig: false, reason: null }, 'a missing payload says nothing');
  assert.deepEqual(flagForDwell({ marked: true, dwellMs: NO_INTERACTION_MS, priorIdleFromAddress: 9 }),
    { rig: false, reason: null }, 'a marked row keeps its own reason rather than taking this one');
});

test('the client sends the second signal, and it can only describe this view', () => {
  assert.match(html, /'\/api\/join-view\?v=' \+ encodeURIComponent\(visit\) \+ '&d=' \+ d/, 'the beacon carries the visit id it is about');
  assert.match(html, /'&dn=' \+ ivDown \+ '&sc=' \+ \(ivScrolled \? 1 : 0\)/, 'with the hand count and the scroll flag');
  /* #1703 a hand is not only a tap: a pointer that moves, a key, a touch that moves and a wheel all mean somebody is there */
  for (const ev of ['pointerdown', 'pointermove', 'mousemove', 'touchstart', 'touchmove', 'keydown']) {
    assert.ok(html.includes("addEventListener('" + ev + "', onIvHand"), 'the beacon counts ' + ev);
  }
  assert.match(html, /removeEventListener\('pointerdown', onIvHand/, 'and the listeners come off when it is sent, so the cost is bounded');
  const send = html.indexOf("'&d=' + d");
  assert.ok(html.indexOf('}, 20000);', send) > 0, 'it waits long enough for a person to have touched the card');
});

test('the server writes it onto the row the view already made, and only ever upgrades the flag', () => {
  assert.match(server, /ADD COLUMN IF NOT EXISTS dwell_ms int, ADD COLUMN IF NOT EXISTS pointer_downs int, ADD COLUMN IF NOT EXISTS scrolled boolean/, 'the columns describe the same view');
  assert.match(server, /UPDATE join_views SET dwell_ms=\$3, pointer_downs=\$4, scrolled=\$5/, 'the update writes all three');
  assert.match(server, /WHERE id = \(SELECT id FROM join_views WHERE visit_id=\$1 AND ip_hash=\$2 ORDER BY at DESC LIMIT 1\)/, 'and targets the newest row for this visit and address, so a late beacon cannot land on someone else');
  /* #1712 the behaviour signal is the only thing that can exclude a view, so when it fires it also names itself as the reason.
     A row already flagged for another reason is not overwritten by a later NULL - only a real verdict replaces it. */
  assert.match(server, /rig = rig OR \$6, flag_reason = CASE WHEN \$6 THEN \$7 WHEN flag_reason IS NULL THEN NULL ELSE flag_reason END/, 'a row already flagged keeps its own reason unless a behaviour signal supersedes it');
  assert.match(server, /SELECT count\(\*\)::int AS n FROM join_views WHERE ip_hash=\$1 AND at > now\(\) - interval '1 hour'\s+AND dwell_ms >= \$2/, 'and the repetition the rule needs is counted from the same table');
  /* #1711 WHAT THE COUNT MEANS, not just that it exists. Deleting the two behaviour clauses left everything green, and without them
     the third quiet view from an address is flagged even when the two before it were people who touched the card - the false
     positive back in a narrower form. The count is of QUIET views: long enough, no hands, nothing scrolled. */
  const dwellFrom = server.indexOf('async recordJoinViewDwell');
  const countQ = server.slice(server.indexOf('SELECT count(*)::int AS n FROM join_views WHERE ip_hash=$1', dwellFrom), server.indexOf(']', server.indexOf('SELECT count(*)::int AS n FROM join_views WHERE ip_hash=$1', dwellFrom)));
  assert.match(countQ, /COALESCE\(pointer_downs,0\) = 0/, 'only views nobody touched are counted');
  assert.match(countQ, /scrolled IS NOT TRUE/, 'and only ones nothing scrolled in');
  assert.match(countQ, /at > now\(\) - interval '1 hour'/, 'inside the same hour the rule is about');
  /* the slice has to be the function, not everything after it: a slice to the end of the file reads other people's DELETE
     statements and fails an honest change, which is the defect this sweep exists for. */
  const dwell = bodyOf(server, 'async recordJoinViewDwell(ip, visit, dwellMs, hands, scrolled) {');
  assert.ok(dwell.length > 100 && dwell.length < 4000, 'the function body is what this reads');
  assert.doesNotMatch(dwell, /DELETE/i, 'and nothing is deleted');
});

test('dwell is time on screen, so a background tab is a person and not a machine', () => {
  /* #1709 a card opened in a background tab, or a phone that switched apps and came back, is a person. Counting wall-clock time
     would call that a view that stayed with no hand on it - the same false positive the reviewer found, in a different shape. */
  assert.match(html, /document\.visibilityState === 'hidden'/, 'the beacon asks whether the page is on screen');
  assert.match(html, /ivSeen \+= t - ivShown/, 'and sums only the stretches it was visible for');
  assert.match(html, /var now = Date\.now\(\), seen = ivSeen \+ \(ivShown \? now - ivShown : 0\)/, 'including the stretch in progress when the beacon goes');
  assert.match(html, /var d = Math\.max\(0, Math\.min\(now - ivT0, seen\)\)/, 'so a hidden page reports nothing rather than reporting a machine');
});
