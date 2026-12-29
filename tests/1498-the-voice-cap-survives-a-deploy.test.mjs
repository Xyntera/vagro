/* #1498 THE CAP THAT SPENDS MONEY COULD BE LIFTED BY DEPLOYING.

   `lkUsage.seconds` was module state, so every release set the month's usage to zero and the 3500-minute LiveKit cap could be reset by
   shipping - and this repo ships a dozen times a day. `voice: true` and `voiceTransport: livekit` in production mean the token route is
   reachable, so the cap is the only limit on voice spend.

   The usage is now a row keyed by month: read at boot, incremented where the minutes are counted, and the figure `lkOverCap` enforces.
   `billed_seconds` is in the table for the provider's own number when it reports one, because our figure is an estimate.

   What this drives: a month figure seeded in the store's own file is what the server reports after a restart. What it does NOT drive is
   the increment, because the counter only moves while a voice room has members and the tick fires; that half is the source, and this
   header says so rather than implying the file covers it.

   AND THE FIXTURE HAS TO BE A VALID STORE FILE: the first version of this test seeded `{players, voiceUsage}` and the loader replaced
   the whole object because `districts` was missing (`server.js:1106`), so the test read zero and I went looking for a bug in the
   server that was in my own fixture. A fixture that is not the shape the loader accepts tests the loader's fallback. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8921 + (process.pid % 20);
const DATA = '/tmp/lk-1498-' + process.pid + '.json';

test('the month\'s voice minutes are read from the store at boot, so a restart keeps them', async () => {
  const month = new Date().toISOString().slice(0, 7);
  /* a valid store file: players AND districts, or the loader discards everything else in it */
  fs.writeFileSync(DATA, JSON.stringify({ players: {}, districts: {}, voiceUsage: { [month]: 600 } }));
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false', VOICE_TRANSPORT: 'livekit' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');
    let minutes = null;
    for (let i = 0; i < 40; i++) { const h = await fetch(B + '/api/health').then((r) => r.json()); minutes = h.voiceMinutes; if (Number(minutes) >= 10) break; await new Promise((r) => setTimeout(r, 200)); }
    assert.equal(Number(minutes), 10, '600 seconds seeded in the store reads as 10 minutes after a restart: ' + minutes);
  } finally { cleanup(); }
});
