/* #1510 THE GAME REPORTS ITS OWN FRAME TIME.

   Every frame-time measurement made from outside the game measured the harness: the browser this was measured in delivers
   requestAnimationFrame at 25 Hz on `about:blank` - a page that cannot be paced by the game's loop - and the game "measured" at
   exactly that, on the landing screen and in the scene alike. The fix is not a better outside measurement; it is the page reporting
   its own numbers, once per session, aggregated.

   This drives the route: a report is stored, a second report for the same session is not a second measurement, a distribution that
   cannot exist is refused, and the health surface carries the aggregate. What it cannot prove is that a real phone's numbers are
   good - that is the point of the rows arriving. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 9090 + (process.pid % 30);
const DATA = '/tmp/lk-1507-' + process.pid + '.json';
const J = { 'content-type': 'application/json' };

test('a session reports its frame times once, and health carries the aggregate', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');

    const before = (await fetch(B + '/api/health').then((r) => r.json())).clientPerf;
    assert.equal(before.sessions, 0, 'no sessions reported yet: ' + JSON.stringify(before));



    const row = { sessionId: 'sess-' + Math.random().toString(36).slice(2, 9), why: 'frames', frames: 600, medianMs: 16.7, p95Ms: 33.4, worstMs: 120.2, device: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', conn: '4g', dpr: 3, w: 390, h: 844, sha: 'abc123' };
    const first = await fetch(B + '/api/perf', { method: 'POST', headers: J, body: JSON.stringify(row) });
    assert.equal(first.status, 200, 'a report is stored: ' + first.status);

    const again = await fetch(B + '/api/perf', { method: 'POST', headers: J, body: JSON.stringify(row) });
    assert.equal(again.status, 409, 'the same session reporting twice is not a second measurement: ' + again.status);

    const impossible = await fetch(B + '/api/perf', { method: 'POST', headers: J, body: JSON.stringify(Object.assign({}, row, { sessionId: 'sess-' + Math.random().toString(36).slice(2, 9), medianMs: 90, p95Ms: 20 })) });
    assert.equal(impossible.status, 400, 'a distribution that cannot exist is refused rather than stored: ' + impossible.status);

    const nonsense = await fetch(B + '/api/perf', { method: 'POST', headers: J, body: JSON.stringify({ sessionId: 'sess-' + Math.random().toString(36).slice(2, 9), frames: 'lots', medianMs: -1 }) });
    assert.equal(nonsense.status, 400, 'and so is a report with no numbers: ' + nonsense.status);

    const stored = JSON.parse(fs.readFileSync(DATA, 'utf8')).clientPerf;
    assert.equal(stored.length, 1, 'exactly one row was written: ' + stored.length);
    assert.equal(stored[0].median, 16.7, 'and it is the number that was sent: ' + stored[0].median);
    /* #1510 the sha comes from the server's own build, not from a client global that nothing sets */
    const running = (await fetch(B + '/api/health').then((r) => r.json())).build.builtFrom;
    assert.ok(running, 'the server names its own build: ' + running);
    assert.equal(stored[0].sha, running, 'and the row carries that sha, not the one the client claimed (abc123): ' + stored[0].sha);

    /* #1510 A ROW THAT CANNOT BE PRODUCED BY A PLAYER IS NOT A PLAYER NUMBER. The first two rows in production were a headless browser
       at 1600x813 with dpr 1, and every agent that measures the live build will produce rows of exactly that kind. They are marked and
       excluded, and the marked count is reported so it is visible that rows exist rather than that they never happened. */
    const deskRow = Object.assign({}, row, { sessionId: 'desk-' + Math.random().toString(36).slice(2, 9), device: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36', dpr: 1, w: 1600, h: 813 });
    assert.equal((await fetch(B + '/api/perf', { method: 'POST', headers: J, body: JSON.stringify(deskRow) })).status, 200, 'a desktop row is stored, not refused');
    const markedSummary = (await fetch(B + '/api/health').then((r) => r.json())).clientPerf;
    assert.equal(markedSummary.sessions, 1, 'and it does not count as a session - the phone row is still the only one: ' + JSON.stringify(markedSummary));
    assert.equal(markedSummary.marked, 1, 'but it is visible as a marked row: ' + JSON.stringify(markedSummary));
    assert.equal(markedSummary.p50OfMedians, 16.7, 'and it does not move the median: ' + JSON.stringify(markedSummary));

    /* the aggregate is cached, and a write clears the cache: a new row has to be visible on the next read rather than up to a
       minute later, which is the difference between a number that is watched and one that is remembered */
    const summary = await fetch(B + '/api/health').then((r) => r.json()).then((h) => h.clientPerf);
    assert.equal(summary.sessions, 1, 'health carries the session count: ' + JSON.stringify(summary));
    assert.equal(summary.p50OfMedians, 16.7, 'and the median of the sessions medians: ' + JSON.stringify(summary));
    assert.equal(summary.worstSingleFrame, 120.2, 'and the worst single frame: ' + JSON.stringify(summary));
  } finally { cleanup(); }
});
