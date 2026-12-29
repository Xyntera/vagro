/* #1479 THE OMISSION IS REFUSED AT THE DOOR, NOT FOUND IN THE DATA LATER.

   Every static guard we have for "this driver marks itself" is a guard on a spelling. #1477g was written that way and it was wrong
   twice in one night: scoped to the folder the rigs lived in, then matching one way of writing a devtools connection. A driver can
   import the marking library and drop the result; a shell script can drive Chrome through a path no pattern names.

   The join route cannot be spelled around. A browser whose user agent says a script is driving it (headless Chrome, puppeteer,
   playwright) and that carries no valid rig key is refused here, before a player row exists, so there is nothing to clean up and
   nothing for returning-watch to find. A rig that marks itself is unaffected; so is every phone, because no phone browser sends
   those strings. This test is the door, not the sentence: it makes the requests. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8951 + (process.pid % 200);
const DATA = '/tmp/lk-1479-' + process.pid + '.json';

async function boot() {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  process.on('exit', cleanup);
  const B = 'http://127.0.0.1:' + PORT;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  if (!up) { cleanup(); throw new Error('server did not start'); }
  return { B, cleanup };
}

const join = (B, ua, extra) => fetch(B + '/api/join', {
  method: 'POST',
  headers: Object.assign({ 'content-type': 'application/json', 'user-agent': ua }, extra || {}),
  body: JSON.stringify({ name: 'J' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true }),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

test('an unmarked automation join is refused before a row exists', async () => {
  const { B, cleanup } = await boot();
  try {
    const headless = await join(B, 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36');
    assert.equal(headless.status, 403, 'a headless browser with no rig key gets no player row');
    assert.equal(headless.body.player, undefined, 'and no player came back with the refusal');

    const phone = await join(B, 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36');
    assert.equal(phone.status, 201, 'a phone still joins: the refusal is the automation user agent, not the route');
    assert.ok(phone.body.player && phone.body.player.id, 'and it is a real player');

    const puppeteer = await join(B, 'Mozilla/5.0 AppleWebKit/537.36 puppeteer/21.0.0');
    assert.equal(puppeteer.status, 403, 'puppeteer is refused the same way');
  } finally { cleanup(); }
});
