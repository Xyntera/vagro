import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeAttestor } = require('../badge-attest.js');
test('attestor signs a 65 byte claim for a fixed contract', () => {
  const a = makeAttestor('11'.repeat(32), '0x' + '22'.repeat(20));
  assert.match(a.address, /^0x[0-9a-fA-F]{40}$/);
  const sig = a.signClaim('0x' + '33'.repeat(20), 2, 1900000000);
  assert.match(sig, /^0x[0-9a-f]{130}$/);
  assert.equal(sig, a.signClaim('0x' + '33'.repeat(20), 2, 1900000000));
});
import { localServerDetailed } from './support/local-server.mjs';
test('badge routes: info, metadata, attest refuses without a verified wallet', async t => {
  /* #1655 THE STORE IS THIS RUN'S OWN. This file was the last one in the sweep that still keyed its world file on process.pid:
     two tests in one process shared a store, a rerun inside the same process inherited the previous run's players, and every
     run left /tmp/badge-test-<pid>.json behind. The shared helper makes a temp directory per call and removes it in t.after,
     and it owns the boot-line parse this file was doing by hand - one implementation of "start a server and find its port". */
  const started = await localServerDetailed(t, { env: { BADGE_ATTESTOR_KEY: '11'.repeat(32), BADGES_ADDRESS: '0x' + '22'.repeat(20) } });
  const base = started.base;
  const info = await (await fetch(base + '/api/badges/info')).json();
  assert.equal(info.enabled, true); assert.equal(info.badges.length, 5); assert.ok(info.badges.some(b => b.id === 5 && b.name === 'Pilot'));
  const meta = await (await fetch(base + '/api/badge/3.json')).json(); assert.match(meta.name, /Voyager/);
  assert.equal((await fetch(base + '/api/badge/9.json')).status, 404);
  const j = await (await fetch(base + '/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Badger', adult: true, district: 'none' }) })).json();
  const id = (j.player && j.player.id) || j.playerId, token = j.token || (j.player && j.player.token);
  const r = await fetch(base + '/api/players/' + id + '/badges/attest', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ badgeId: 2 }) });
  assert.ok([400, 401, 403].includes(r.status), 'status ' + r.status);
  const r2 = await fetch(base + '/api/players/' + id + '/badges/attest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ badgeId: 2 }) });
  assert.ok([401, 403].includes(r2.status));
});
