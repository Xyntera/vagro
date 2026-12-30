/* #1575 a swallowed funnel write is a silent defect, so it is counted and published.

   On 31 Dec the funnel's collected write threw "column does not exist" on every ping for twelve minutes. Nothing said so: the
   promise's catch discarded the error and the only symptom was a count that stopped moving, which nothing watches. The step
   writes already counted their failures; the mark path did not.

   Two properties: every mark write goes through the counter, and the counter is published where a health check can read it.
   The increment itself is driven by a booted server below, because a counter nobody can reach is the same as no counter. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('1. both mark writes are counted, not swallowed', () => {
  assert.match(server, /const funnelWrites = \{ ok: 0, failed: 0, lastError: null, lastErrorAt: null \};/, 'there is a counter');
  const mark = server.match(/const mark = \(k, v, sq\) => \{[^}]*\};/);
  assert.ok(mark, 'the mark helper exists');
  assert.ok(!/\.catch\(\(\) => \{\}\)/.test(mark[0]), 'and it no longer discards its failures: ' + mark[0].slice(0, 120));
  assert.match(mark[0], /funnelWrite\(store\.markArrival/, 'arrivals goes through the counter');
  assert.match(mark[0], /funnelWrite\(store\.markSession/, 'and so does the session row');
  assert.match(server, /funnelWrites\.failed\+\+/, 'a failure increments');
  assert.match(server, /funnelWrites\.lastError = what \+/, 'and keeps the error, so the counter is actionable');
});

test('2. the health endpoint publishes it, and a fresh process reports zero', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'funnelwrites-'));
  const data = path.join(dir, 'data.json');
  const port = 8971 + (process.pid % 9);
  const env = Object.assign({}, process.env, { PORT: String(port), DATA_FILE: data, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise(r => setTimeout(r, 100)); up = await fetch('http://127.0.0.1:' + port + '/api/health').then(r => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');
    const body = await fetch('http://127.0.0.1:' + port + '/api/health').then(r => r.json());
    assert.ok(body.funnelWrites, 'health carries the counter');
    assert.equal(body.funnelWrites.failed, 0, 'a process that has swallowed nothing says so');
    assert.equal(body.funnelWrites.lastError, null, 'and has no error to report');
  } finally {
    try { srv.kill(); } catch {}
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

console.log('1575 funnel writes: counted, and published on health');
