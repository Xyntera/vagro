/* #1469 A COLLECT WHOSE PICKUP MARK CANNOT BE WRITTEN STILL PAYS, AND SOMETHING SAYS SO.

   The collect route opened with `try { store.markProgress(player.id, 'pickup'); } catch { /* measurement must never fail a
   collect *\/ }`. The intent is right and the code cannot deliver it: `markProgress` is async, the promise is never awaited, so
   the try/catch guards a call that has already returned and a rejected write goes straight past it to the process handler. What
   the operator then has is one line, `unhandledRejection: <error>`, with no route, no mark and no player in it - and a funnel
   event that is missing with nothing that says it went missing. The same shape sits on the ping path for `stamped`, `collected`,
   `moved` and the rest of the steps list.

   WHY THIS TEST DRIVES THE REAL ROUTE: a unit test of a helper would prove the helper. The defect is in the call site, and the
   call site only exists inside the route, so the test joins a player, asks for pickups, collects one, and reads what the server
   did. The one thing it cannot get from the network is a failed store write - that happens inside the process - so the local
   server is started with a preload (tests/support/refuse-pickup-save.mjs) that refuses exactly one disk write: the one carrying
   the pickup mark. Everything after it runs normally, so the payout and the player write are real.

   IT ASSERTS FOUR THINGS, in this order, and the order is the point:
     1. the refusal actually happened (a patch that never bit would make every check below meaningless),
     2. the collect still paid - the player is not the victim of a failed measurement,
     3. nothing escaped to the process-level handler,
     4. the failure is counted where an operator can read it, on /api/health (this app has no log drain).

   On the tree before this change, 1 and 2 pass and 3 and 4 fail: the rejected write reaches `unhandledRejection`, and nothing
   counts it. That is the defect, measured rather than argued. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localServerDetailed } from './support/local-server.mjs';

const PRELOAD = new URL('./support/refuse-pickup-save.mjs', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('a collect whose pickup mark cannot be written still pays, and the failure is recorded', async t => {
  const { base, stderr } = await localServerDetailed(t, { preload: PRELOAD });
  const json = { 'content-type': 'application/json' };

  const joined = await fetch(base + '/api/join', { method: 'POST', headers: json,
    body: JSON.stringify({ name: 'MarkFailure', adult: true, district: 'none' }) }).then(r => r.json());
  const { player, token } = joined;
  assert.ok(player && player.id && token, 'the join gave a player and a token: ' + JSON.stringify(joined).slice(0, 200));
  const auth = { ...json, authorization: 'Bearer ' + token };

  const view = await fetch(base + '/api/players/' + player.id + '/pickups?city=kerala', { headers: auth }).then(r => r.json());
  const slot = (view.slots || []).find(s => s.readyIn === 0) || (view.slots || [])[0];
  assert.ok(slot && slot.nonce, 'the pickups view offered a slot with its token: ' + JSON.stringify(view).slice(0, 300));

  const res = await fetch(base + '/api/players/' + player.id + '/collect', { method: 'POST', headers: auth,
    body: JSON.stringify({ city: view.city, slot: slot.id, nonce: slot.nonce, x: slot.x, z: slot.z }) });
  const out = await res.json();
  await sleep(300); /* the rejection is delivered on a microtask/next-tick after the response, so read stderr after it lands */

  /* 1. the instrument bit. Without this every check below is a statement about a run that did nothing. */
  const err = stderr();
  assert.match(err, /REFUSE-PICKUP-SAVE-ARMED/, 'the preload loaded into the local server');
  assert.match(err, /REFUSE-PICKUP-SAVE /, 'the pickup mark write was actually refused');

  /* 2. the player is not harmed by a measurement that failed. */
  assert.equal(res.status, 200, 'the collect answered 200: ' + JSON.stringify(out).slice(0, 300));
  assert.ok(out.gained > 0, 'the collect paid: ' + JSON.stringify(out).slice(0, 300));
  const after = await fetch(base + '/api/players/' + player.id).then(r => r.json());
  assert.equal(after.player.points, player.points + out.gained, 'and the points are on the player, not just in the reply');

  /* 3. nothing escaped the route to the process handler. */
  assert.ok(!/unhandledRejection/.test(err), 'no rejection escaped the collect to the process handler: ' + err.slice(-400));

  /* 4. the failure is counted where an operator can read it. */
  const health = await fetch(base + '/api/health').then(r => r.json());
  assert.ok(health.funnelWrites, 'the health body carries the funnel write counter, one for both paths: ' + JSON.stringify(Object.keys(health)).slice(0, 400));
  assert.equal(health.funnelWrites.failed, 1, 'the refused mark is counted as a failure, and as exactly one: ' + JSON.stringify(health.funnelWrites));
  assert.equal(health.funnelWrites.ok, 0, 'and it is not also counted as a success');
});

/* The class, not the instance: every funnel mark in the file must be held - awaited, or given its own then/catch. A future call
   site copied from the old shape would put the same hole back on another route, and the end-to-end test above only drives collect. */
test('no funnel mark is started without being held', () => {
  const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const sites = [];
  server.split('\n').forEach((line, i) => { if (/store\.markProgress\(/.test(line)) sites.push({ n: i + 1, line }); });
  assert.ok(sites.length >= 3, 'the mark call sites are still in the file: ' + sites.length);
  /* #1575b a third holder, and the better one: funnelWrite attaches its own catch, counts the failure and keeps the error, so a
     call wrapped in it is held even though there is no .then/.catch on the line. The rule is "every mark is held", not "every
     mark has a .catch written beside it". */
  const held = (line) => /await store\.markProgress\(/.test(line)
    || /store\.markProgress\([^)]*\)\.then\([^\n]*\.catch\(/.test(line)
    || /funnelWrite\(store\.markProgress\(/.test(line);
  const loose = sites.filter(s => !held(s.line)).map(s => s.n + ': ' + s.line.trim().slice(0, 100));
  assert.deepEqual(loose, [], 'a mark is started and not held, so a rejected write escapes any try/catch around it: ' + loose.join(' | '));
  assert.match(server, /const funnelWrites = \{ ok: 0, failed: 0, lastError: null, lastErrorAt: null \}/, 'the counter exists, and it keeps the error');
  /* #1689 the property, not the field order: this pinned 'build: BUILD_INFO' as the FIRST field of the shared body and broke when
     an honest change put one in front of it. What matters is that the counter is inside the object both statuses are built from. */
  assert.match(server, /const shared = \{[^;]*?funnelWrites/, 'and it is on the health body, both statuses');
  assert.ok(!/progressWrites/.test(server), 'and there is only one counter: a second one is a second place to forget to read');
});
