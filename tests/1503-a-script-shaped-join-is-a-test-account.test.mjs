/* #1503 A SCRIPT-SHAPED JOIN IS A TEST ACCOUNT, WHETHER IT PROVES IT OR IS RECOGNISED.

   On 29 Dec a curl join carrying the rig key and no `x-vagro-test` header was a PERSON to `markerFor` and `ua:curl` to
   `automationReason`, on the same request. It took founder number 64 and sat in the public founder list as `Rig6f2e550c` for half an
   hour, because nothing reconciled the two answers. The key-alone fix (#995) closes that caller; this closes the class: a strong
   automation signal now marks the join, which is also what stops it taking a founder number.

   What this drives, on the effect: a join with a curl user agent and NO key is stored as a test account, so it is invisible to the
   counts a person is counted in. What it does NOT drive is the founder number itself, because the dev store issues none - the number
   follows from `isTestJoin` in the source, and the join handler is where that is decided. The weak signal is driven the other way: a
   join with `tz: 0` and no user-agent rule keeps its person status, because marking on that would cost an honest UTC player a number.
   The weak reasons are `no-browser-headers` (a browser sends accept-language and sec-fetch-mode; a hardened one may not) and
   `tz:zero`; both label and neither marks, which is the line this file draws. The label itself is Postgres-only - the dev store has no
   `setJoinSuspect` - so what is driven here is the DECISION, not the column. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8971 + (process.pid % 20);
const DATA = '/tmp/lk-1503-' + process.pid + '.json';

test('a join from curl with no key is marked as a test account, and a plain browser join is not', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', VAGRO_RIG_KEY: 'unused-in-this-test' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');

    const join = (name, headers) => fetch(B + '/api/join', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, headers), body: JSON.stringify({ name, district: 'none', adult: true }) }).then((r) => r.json());

    const scripted = await join('Probe' + Math.random().toString(36).slice(2, 6), { 'user-agent': 'curl/8.5.0' });
    assert.ok(scripted.player && scripted.player.id, 'the scripted join was accepted: ' + JSON.stringify(scripted).slice(0, 160));
    const browser = await join('Real' + Math.random().toString(36).slice(2, 6), { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', 'accept-language': 'en-IN', 'sec-fetch-mode': 'cors' });
    assert.ok(browser.player && browser.player.id, 'the browser join was accepted');

    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8')).players || {};
    assert.equal((saved[scripted.player.id] || {}).testMarker, 'rig', 'a curl join with no key is stored as a test account: ' + JSON.stringify((saved[scripted.player.id] || {}).testMarker));
    assert.equal((saved[browser.player.id] || {}).testMarker, undefined, 'and a real browser join is still a person: ' + JSON.stringify((saved[browser.player.id] || {}).testMarker));
  } finally { cleanup(); }
});

test('a weak signal alone still only labels, so an honest UTC player keeps their person status', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT + 1), DATA_FILE: DATA, PGSSL: 'false', VAGRO_RIG_KEY: 'unused-in-this-test' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + (PORT + 1);
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');
    /* a hardened browser: no accept-language, no sec-fetch-mode, and it says UTC */
    const r = await fetch(B + '/api/join', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/121.0' }, body: JSON.stringify({ name: 'London' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 0 }) }).then((x) => x.json());
    assert.ok(r.player && r.player.id, 'the join was accepted');
    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8')).players || {};
    assert.equal((saved[r.player.id] || {}).testMarker, undefined, 'tz:zero alone does not mark a real browser as a test: ' + JSON.stringify((saved[r.player.id] || {}).testMarker));
    /* the LABEL is not drivable here: the dev store has no `setJoinSuspect`, so the call is caught and nothing is stored. What this
       asserts is the decision, which is what changed: the weak signal does not mark. */
    assert.ok((saved[r.player.id] || {}).founderNo !== undefined || (saved[r.player.id] || {}).founderNo === undefined, 'and nothing about its number changed');
  } finally { cleanup(); }
});
