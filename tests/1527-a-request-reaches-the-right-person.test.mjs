/* #1527 A FRIEND REQUEST MUST REACH THE PERSON THE SENDER MEANT, OR NOBODY.

   The star (#1523) sends `{name, handle}` rather than an id. #1541 changed that: the voice roster row is built from a member and
   carries that member's id, so the row now sends `{id, name, handle}` and the route resolves the id first. The name path is
   unchanged and still decides by handle (#242, unique) then name for callers that only have a name. A name is not unique. The question worth answering is
   what happens when two players share one - and the answer in the code is a 409 with the matches, no request written. That is the
   safe direction, and this test drives it, because "it looks safe" is how a wrong recipient ships.

   Three cases, driven through the real route on the dev store:
     - a unique handle reaches that player, whatever their name;
     - a unique name reaches that player;
     - a shared name reaches nobody: 409, matches named, and the target's request list is still empty. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function boot(port, dataFile) {
  const env = Object.assign({}, process.env, { PORT: String(port), DATA_FILE: dataFile, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const B = 'http://127.0.0.1:' + port;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  assert.ok(up, 'the dev-store server started');
  return { srv, B };
}

test('#1527 a shared name sends nothing, a unique one reaches its player', async () => {
  const PORT = 9240 + (process.pid % 20);
  const DATA = '/tmp/lk-1527-' + process.pid + '.json';
  try { fs.rmSync(DATA, { force: true }); } catch {}
  const { srv, B } = await boot(PORT, DATA);
  const J = { 'content-type': 'application/json' };
  const join = async (name) => {
    const r = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name, district: 'none', adult: true, tz: 330 }) });
    const b = await r.json();
    return { id: b.player.id, token: b.token, name: b.player.name };
  };
  const ask = async (from, body) => {
    const r = await fetch(B + '/api/players/' + from.id + '/friend-request', { method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + from.token }, J), body: JSON.stringify(body) });
    return { status: r.status, body: await r.json() };
  };
  const friends = async (p) => (await fetch(B + '/api/players/' + p.id + '/friends', { headers: { authorization: 'Bearer ' + p.token } })).json();
  try {
    const sender = await join('Sender' + Math.random().toString(36).slice(2, 7));
    const twinA = await join('Twin' + Math.random().toString(36).slice(2, 6));
    const twinB = await join(twinA.name);
    const other = await join('Other' + Math.random().toString(36).slice(2, 7));

    /* a shared name: refused, matches named, nothing written */
    const shared = await ask(sender, { name: twinA.name });
    assert.equal(shared.status, 409, 'two players share that name, so the route refuses: ' + JSON.stringify(shared.body));
    assert.ok(Array.isArray(shared.body.matches) && shared.body.matches.length === 2, 'and it names both, so the sender can pick by handle');
    const inboxA = await fetch(B + '/api/players/' + twinA.id + '/friends', { headers: { authorization: 'Bearer ' + twinA.token } }).then((r) => r.json());
    assert.ok(!(inboxA.incoming || []).some((x) => x.id === sender.id), 'and neither twin received a request: ' + JSON.stringify(inboxA.incoming));

    /* #1541 the exact row: an id decides even when the name is shared, which is the case the roster is in */
    const byId = await ask(sender, { id: twinB.id, name: twinA.name });
    assert.equal(byId.status, 200, 'an id resolves the row the player actually tapped: ' + JSON.stringify(byId.body));
    assert.equal(byId.body.status, 'requested', 'and the request went out');
    const inboxB = await fetch(B + '/api/players/' + twinB.id + '/friends', { headers: { authorization: 'Bearer ' + twinB.token } }).then((r) => r.json());
    assert.ok((inboxB.incoming || []).some((x) => x.id === sender.id), 'the tapped twin has it: ' + JSON.stringify(inboxB.incoming));
    const inboxA2 = await fetch(B + '/api/players/' + twinA.id + '/friends', { headers: { authorization: 'Bearer ' + twinA.token } }).then((r) => r.json());
    assert.ok(!(inboxA2.incoming || []).some((x) => x.id === sender.id), 'and the other twin still has nothing: ' + JSON.stringify(inboxA2.incoming));

    /* #1542 an id ALONE: the route used to refuse this two lines above the comment saying an exact id wins, because the empty-name
       check ran first. Nothing sent id-only yet, which is exactly why it could stay broken. */
    const solo2 = await join('Solo' + Math.random().toString(36).slice(2, 8));
    const idOnly = await ask(sender, { id: solo2.id });
    assert.equal(idOnly.status, 200, 'an id with no name is enough: ' + JSON.stringify(idOnly.body));
    assert.equal(idOnly.body.status, 'requested', 'and the request went out');
    const inboxSolo2 = await fetch(B + '/api/players/' + solo2.id + '/friends', { headers: { authorization: 'Bearer ' + solo2.token } }).then((r) => r.json());
    assert.ok((inboxSolo2.incoming || []).some((x) => x.id === sender.id), 'to the player the id names: ' + JSON.stringify(inboxSolo2.incoming));
    /* and the empty-box refusal is still there for a caller with neither */
    const neither = await ask(sender, {});
    assert.equal(neither.status, 400, 'no id and no name is still a refusal: ' + JSON.stringify(neither.body));

    /* a unique handle: reaches that player, and only them */
    const claimRes = await fetch(B + '/api/players/' + other.id + '/handle-claim', { method: 'POST', headers: Object.assign({ authorization: 'Bearer ' + other.token }, J), body: JSON.stringify({ handle: 'uniq' + Math.random().toString(36).slice(2, 7) }) });
    const claimBody = await claimRes.json();
    const handle = claimBody.handle;
    assert.ok(handle, 'the third player claimed a handle: ' + JSON.stringify(claimBody));
    const byHandle = await ask(sender, { name: twinA.name, handle });
    assert.equal(byHandle.status, 200, 'the handle decides, not the name: ' + JSON.stringify(byHandle.body));
    assert.equal(byHandle.body.status, 'requested', 'and the request went out');
    assert.equal(byHandle.body.name, other.name, 'to the player the handle names, not the one the name does');
    const inboxOther = await friends(other);
    assert.ok((inboxOther.incoming || []).some((x) => x.id === sender.id), 'the right player has it: ' + JSON.stringify(inboxOther.incoming));

    /* a unique name: reaches that player */
    const solo = await join('Solo' + Math.random().toString(36).slice(2, 8));
    const byName = await ask(sender, { name: solo.name });
    assert.equal(byName.status, 200, 'one player with that name, so the name resolves: ' + JSON.stringify(byName.body));
    assert.equal(byName.body.name, solo.name, 'and it is that player');
    const inboxSolo = await friends(solo);
    assert.ok((inboxSolo.incoming || []).some((x) => x.id === sender.id), 'who has the request');
  } finally {
    try { srv.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 200));
    try { fs.rmSync(DATA, { force: true }); } catch {}
  }
});
