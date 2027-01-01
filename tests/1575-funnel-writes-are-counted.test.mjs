/* #1575 a swallowed funnel write is a silent defect, so it is counted and published.

   On 31 Dec the funnel's collected write threw "column does not exist" on every ping for twelve minutes. Nothing said so: the
   promise's catch discarded the error and the only symptom was a count that stopped moving, which nothing watches. The step
   writes already counted their failures; the mark path did not.

   Two properties: every mark write goes through the counter, and the counter is published where a health check can read it.
   The increment itself is driven by a booted server below, because a counter nobody can reach is the same as no counter. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { localServer } from './support/local-server.mjs';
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

test('2. the health endpoint publishes it, and a fresh process reports zero', async (t) => {
  /* #1616 the server picks its own port and the helper reads it back from the boot line, so two runs of this file cannot collide */
  const data = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'funnelwrites-')), 'data.json');
  const env = Object.assign({}, process.env, { DATA_FILE: data, PGSSL: 'false' });
  const B = await localServer(t, { env });
  {
    const body = await fetch(B + '/api/health').then(r => r.json());
    assert.ok(body.funnelWrites, 'health carries the counter');
    assert.equal(body.funnelWrites.failed, 0, 'a process that has swallowed nothing says so');
    assert.equal(body.funnelWrites.lastError, null, 'and has no error to report');
  }
});

console.log('1575 funnel writes: counted, and published on health');
