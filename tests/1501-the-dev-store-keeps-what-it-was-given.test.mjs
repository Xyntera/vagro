/* #1501 THE DEV STORE KEEPS WHAT IT WAS GIVEN, OR REFUSES LOUDLY.

   `initJson` read the store file and then replaced the WHOLE object whenever `districts` was absent, so a file of `{players, voiceUsage}`
   was silently discarded and the server correctly answered from an empty store. Two runs went looking for a bug in code that was fine -
   the store had thrown the data away without saying so, which looks exactly like a store that never had it. A silent replacement is the
   one behaviour that turns a correct server into a wild goose chase.

   What this drives, on the effect rather than the text: a file that has the data but not every key the loader wants still answers with
   that data, and a file that cannot be read stops the server with the file named instead of starting empty and overwriting it on the first
   save. The second half matters more than the first: starting empty is how a corrupt file becomes a lost one.
   A fixture that is not the shape the loader accepts used to test the loader's fallback; this file tests what the loader does instead. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { localServer } from './support/local-server.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/* #1616 the port comes from the boot line, not from the pid, and each store file is a temp file in a directory of its own */

test('a store file without districts keeps the players and the voice figure it does have', async (t) => {
  const month = new Date().toISOString().slice(0, 7);
  const DATA = path.join(fs.mkdtempSync(path.join(tmpdir(), 'lw-1501-a-')), 'world.json');
  fs.writeFileSync(DATA, JSON.stringify({ players: {}, voiceUsage: { [month]: 600 } }));
  const env = Object.assign({}, process.env, { DATA_FILE: DATA, PGSSL: 'false', VOICE_TRANSPORT: 'livekit'  });
  const B = await localServer(t, { env });
    let minutes = null;
    for (let i = 0; i < 40; i++) { const h = await fetch(B + '/api/health').then((r) => r.json()); minutes = h.voiceMinutes; if (Number(minutes) >= 10) break; await new Promise((r) => setTimeout(r, 200)); }
    assert.equal(Number(minutes), 10, 'the voice figure in a file without districts is read, not discarded: ' + minutes);
});

test('a store file that cannot be parsed stops the server and names the file', async (t) => {
  const DATA = path.join(fs.mkdtempSync(path.join(tmpdir(), 'lw-1501-b-')), 'world.json');
  fs.writeFileSync(DATA, '{ this is not json');
  const env = Object.assign({}, process.env, { PORT: '0', DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  srv.stderr.on('data', (b) => { err += String(b); });
  try {
    const code = await new Promise((r) => { srv.on('exit', (c) => r(c)); setTimeout(() => { try { srv.kill(); } catch {} r('still running'); }, 8000); });
    assert.notEqual(code, 0, 'the server refuses to start on an unreadable store rather than starting empty');
    assert.match(err, /lw-1501-b-/, 'the refusal names the file: ' + err.slice(0, 300));
    assert.equal(fs.readFileSync(DATA, 'utf8'), '{ this is not json', 'the file it could not read is left exactly as it was');
  } finally { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} }
});
