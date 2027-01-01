/* #1497 ACCEPTANCE IS SIGNALLED BY ABSENCE, AND ABSENCE IS THE THING THAT BREAKS SILENTLY.

   The two accepted-ping replies carry no `positionAccepted` key at all; only a refusal carries it, as `false`, with `at` naming the
   point the server believes. The client tests `=== false` (public/app.js:3853), so it is correct today - but a client written
   `if (pr.positionAccepted)` would read every accepted step as refused, and the first refactor that adds an explicit `true` would
   change nothing visibly while changing the meaning of every check on the field.

   This pins the absence rather than the value, which is the only way to notice that change. The refusal half is pinned in the
   source rather than driven, because the dev store's acceptPosition still answers {ok:true} and no step is refused in a route test
   until the mirror lands. That limit is here rather than in someone's head. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { localServer } from './support/local-server.mjs';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* #1615 no port from a pid: the shared helper starts the server with PORT=0 and reads the port from the boot line the child printed, so the server is provably this test's own. */
const J = { 'content-type': 'application/json' };

test('an accepted ping has no positionAccepted key; a refused one has it as false and names the point', async (t) => {
  const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1497-')), 'world.json');
  delete process.env.DATABASE_URL;
  const B = await localServer(t, { env: { DATA_FILE: DATA, PGSSL: 'false'  } });
  {

    const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Pa' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
    const auth = Object.assign({ authorization: 'Bearer ' + b.token }, J);
    const ping = (x) => fetch(B + '/api/players/' + b.player.id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify({ tz: 330, x, z: 0, city: b.player.city }) }).then((r) => r.json());

    const accepted = await ping(0);
    assert.equal('positionAccepted' in accepted, false, 'an accepted step says nothing about acceptance: ' + JSON.stringify(accepted).slice(0, 200));

    /* the second half of the property is the refusal branch, and it cannot be driven from here: the dev store's acceptPosition
       still answers {ok:true}, so no step is ever refused in this process. It is pinned in the source instead, and the header says
       so - a route-level refusal arrives with the mirror that makes the gate real. */
    assert.ok(/positionAccepted: false, at: step\.at \|\| null/.test(server), 'the refusal branch sets it to false and names the point');
    assert.equal('positionAccepted' in (await ping(0)), false, 'a second accepted step is silent about it too');
  }
});
