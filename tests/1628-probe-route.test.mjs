import { localServer } from '/home/sandbox/lw-clean/tests/support/local-server.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os';
const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1628-')), 'world.json');
test('the first-touch probe is accepted on the session-goal route', async (t) => {
  const B = await localServer(t, { env: { DATA_FILE: DATA, PGSSL: 'false' } });
  const J = { 'content-type': 'application/json' };
  const j = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Probe' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then(r => r.json());
  const auth = { ...J, authorization: 'Bearer ' + j.token };
  const post = (body) => fetch(B + '/api/players/' + j.player.id + '/session-goal', { method: 'POST', headers: auth, body: JSON.stringify(body) });
  const good = await post({ field: 'first_touch', probe: { hintAtPlay: true, hintAt10s: false, downs: 12, moves: 40, padTouches: 3, tapSource: 'boot-replay' } });
  assert.ok([200, 202].includes(good.status), 'the probe field is accepted: ' + good.status);
  const bad = await post({ field: 'first_touch_typo', probe: {} });
  assert.equal(bad.status, 400, 'an unknown field is still refused');
});
