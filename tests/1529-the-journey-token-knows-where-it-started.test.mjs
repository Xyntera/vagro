/* #1529 THE `from_city` TERM OF THE JOURNEY TOKEN, DRIVEN.

   store.travelTokenUse spends a token only when the token's `from_city` is the city the server currently believes the player is in.
   The comment above it says the term is "ENFORCED BUT NOT DRIVEN: nothing in the API can move the stored city without a token today,
   so the state it guards needs a repair, a rollback or a future route" - and that a check which is enforced and never driven survives
   a refactor that breaks it, invisibly. This is the drive.

   The stored city is moved the way a repair or a rollback moves it: in the store's own file, between two boots, with a fresh port per
   boot and a stop that waits for the process to exit (the harness from #1493). A token issued from the city the player has since left
   must be refused, and the player must stay where the server believes they are. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const J = { 'content-type': 'application/json' };
let PORT = 9411 + (process.pid % 9);

async function boot(dataFile) {
  PORT += 1;
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: dataFile, PGSSL: 'false', TRAVEL_PRESENCE_MS: '0', TRAVEL_JOURNEY_SCALE: '6000' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const B = 'http://127.0.0.1:' + PORT;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  if (!up) { try { srv.kill(); } catch {} throw new Error('server did not start'); }
  const stop = () => new Promise((res) => { srv.once('exit', res); try { srv.kill(); } catch { res(); } });
  return { B, stop };
}

test('#1529 a token issued from the city the player has left cannot be spent', async () => {
  const DATA = '/tmp/lk-1529-' + process.pid + '.json';
  try { fs.rmSync(DATA, { force: true }); } catch {}
  const post = (B, p, body) => fetch(B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify(Object.assign({ tz: 330, x: 0, z: 0 }, body)) }).then((r) => r.json());
  try {
    const first = await boot(DATA);
    let p, tok;
    try {
      const b = await fetch(first.B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Move' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
      p = { id: b.player.id, auth: Object.assign({ authorization: 'Bearer ' + b.token }, J) };
      const here = b.player.city;
      await post(first.B, p, { city: here });
      tok = await fetch(first.B + '/api/travel', { method: 'POST', headers: p.auth, body: JSON.stringify({ playerId: p.id, to: 'athens' }) }).then((r) => r.json());
      assert.ok(tok.token, 'a journey from ' + here + ' to athens is issued: ' + JSON.stringify(tok).slice(0, 140));
      assert.equal(tok.from, here, 'and the token records the city it was issued from');
    } finally { await first.stop(); }

    /* the repair path: the stored city moves in the store's own file, exactly as a fix or a rollback moves it */
    const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    saved.players[p.id].city = 'mumbai';
    fs.writeFileSync(DATA, JSON.stringify(saved));

    const second = await boot(DATA);
    try {
      const spent = await post(second.B, p, { city: 'athens', travel: tok.token });
      assert.equal(spent.positionAccepted, false, 'the token was issued from a city the player has left, so it is refused: ' + JSON.stringify(spent).slice(0, 240));
      /* and it is the from_city refusal, not "still on your way": the token exists and is unexpired, but it matches no row for this
         player's current city, so the wait probe answers 0 as well. (The `at` field is null here on purpose - it comes from the
         in-memory track, and a reboot is exactly when that is empty.) */
      assert.equal(spent.stillTravelling, undefined, 'the refusal is the mismatch, not a journey still in progress: ' + JSON.stringify(spent).slice(0, 200));
      const still = await fetch(second.B + '/api/players/' + p.id, { headers: p.auth }).then((r) => r.json());
      assert.equal(still.player.city, 'mumbai', 'the player did not arrive anywhere: ' + still.player.city);
    } finally { await second.stop(); }
  } finally { try { fs.rmSync(DATA, { force: true }); } catch {} }
});

/* #1545 THE CONTROL THAT MAKES THE REFUSAL MEAN WHAT THE FILE SAYS. The case above proves a token issued from a city the player has
   left is refused - but on its own it cannot tell that refusal apart from ANY token being invalid after a restart: a nonce reset, a
   new process dropping an in-memory table, a store that re-reads its keys differently. The file's own comment says the `at` field is
   null "because a reboot is exactly when that is empty", which is the same admission. So: the same journey, the same reboot, the
   store UNTOUCHED - and the token must be accepted. Without this, the refusal above is consistent with the feature being broken. */
test('#1545 a token survives the same reboot when the city has not moved', async () => {
  const DATA = '/tmp/lk-1529-control-' + process.pid + '.json';
  try { fs.rmSync(DATA, { force: true }); } catch {}
  const post = (B, p, body) => fetch(B + '/api/players/' + p.id + '/ping', { method: 'POST', headers: p.auth, body: JSON.stringify(Object.assign({ tz: 330, x: 0, z: 0 }, body)) }).then((r) => r.json());
  try {
    const first = await boot(DATA);
    let p, tok, here;
    try {
      const b = await fetch(first.B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Stay' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
      p = { id: b.player.id, auth: Object.assign({ authorization: 'Bearer ' + b.token }, J) };
      here = b.player.city;
      await post(first.B, p, { city: here });
      tok = await fetch(first.B + '/api/travel', { method: 'POST', headers: p.auth, body: JSON.stringify({ playerId: p.id, to: 'athens' }) }).then((r) => r.json());
      assert.ok(tok.token, 'the journey is issued: ' + JSON.stringify(tok).slice(0, 140));
    } finally { await first.stop(); }

    /* NO EDIT TO THE STORE: the same file, the same player, the same city. Only the process is new. */
    const second = await boot(DATA);
    try {
      const spent = await post(second.B, p, { city: 'athens', travel: tok.token });
      /* the reply only says `positionAccepted` when it REFUSES - an accepted step is silent about it, so the control asserts the
         absence of the refusal and then the thing that matters: where the server now says the player is. */
      assert.notEqual(spent.positionAccepted, false, 'a token issued from the city the player is still in is not refused after a reboot: ' + JSON.stringify(spent).slice(0, 240));
      const now = await fetch(second.B + '/api/players/' + p.id, { headers: p.auth }).then((r) => r.json());
      assert.equal(now.player.city, 'athens', 'and the player arrived: ' + now.player.city);
    } finally { await second.stop(); }
  } finally { try { fs.rmSync(DATA, { force: true }); } catch {} }
});
