/* #1498 THE CAP THAT SPENDS MONEY COULD BE LIFTED BY DEPLOYING.

   `lkUsage.seconds` was module state, so every release set the month's usage to zero and the 3500-minute LiveKit cap could be reset by
   shipping - and this repo ships a dozen times a day. `voice: true` and `voiceTransport: livekit` in production mean the token route is
   reachable, so the cap is the only limit on voice spend.

   The usage is now a row keyed by month: read at boot, incremented where the minutes are counted, and the figure `lkOverCap` enforces.
   `billed_seconds` is in the table for the provider's own number when it reports one, because our figure is an estimate.

   What this drives: a month figure seeded in the store's own file is what the server reports after a restart. What it does NOT drive is
   the increment, because the counter only moves while a voice room has members and the tick fires; that half is the source, and this
   header says so rather than implying the file covers it.

   AND THE ZERO HAD NO PROVENANCE, so a working cap and a broken one looked the same from outside: `voiceUsage` on health now names the
   month, the seconds, where the figure came from and when it was read, and this file asserts `source === 'store'` after a restart - the
   difference between a durable zero and a memory zero. #1500 then closed the read's other direction: a failed read used to leave the
   figure at 0, which lifted the cap for the life of the process, and now it sets the figure to the CAP and retries, so the second test
   here seeds a corrupt month value and asserts voice is refused rather than free.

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
    const h = await fetch(B + '/api/health').then((r) => r.json());
    assert.equal(h.voiceUsage && h.voiceUsage.source, 'store', 'the figure names the store as its source, so a durable zero is distinguishable from a memory zero: ' + JSON.stringify(h.voiceUsage));
    assert.equal(Number(h.voiceUsage && h.voiceUsage.seconds), 600, 'the seconds behind the minutes are the stored ones: ' + JSON.stringify(h.voiceUsage));
    assert.equal(h.voiceUsage && h.voiceUsage.month, month, 'the figure names its month: ' + JSON.stringify(h.voiceUsage));
  } finally { cleanup(); }
});

/* #1500 AN UNKNOWN SPEND IS THE MAXIMUM. A read that fails must not leave the cap enforcing against zero - that is the deploy hole with a
   different door. The dev store answers a present-but-not-a-number row by throwing, which is the shape of a real read failure, so this
   drives the fail-closed path rather than a hook that pretends to fail. */
test('a month figure that cannot be read refuses voice at the cap instead of lifting it', async () => {
  const month = new Date().toISOString().slice(0, 7);
  fs.writeFileSync(DATA, JSON.stringify({ players: {}, districts: {}, voiceUsage: { [month]: 'corrupt' } }));
  const env = Object.assign({}, process.env, { PORT: String(PORT + 1), DATA_FILE: DATA, PGSSL: 'false', VOICE_TRANSPORT: 'livekit' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + (PORT + 1);
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');
    let h = null;
    for (let i = 0; i < 40; i++) {
      h = await fetch(B + '/api/health').then((r) => r.json());
      if (h.voiceUsage && h.voiceUsage.source === 'unknown') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(h.voiceUsage && h.voiceUsage.source, 'unknown', 'a failed read is recorded as unknown, not as zero: ' + JSON.stringify(h.voiceUsage));
    assert.equal(Number(h.voiceMinutes), Number(h.voiceMinuteCap), 'the cap is in force at its own value while the month figure is unknown: ' + h.voiceMinutes + ' vs ' + h.voiceMinuteCap);
  } finally { cleanup(); }
});
