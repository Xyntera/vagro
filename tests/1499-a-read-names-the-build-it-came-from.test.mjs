/* #1499 A READ THAT CARRIES A NUMBER MUST NAME THE BUILD THAT PRODUCED IT.

   The reader's /api/season fetch at 07:40:01Z returned the old payload and the same URL eighteen seconds later returned the new one:
   a read taken seconds after a deploy can be served by the previous build, and that is precisely when someone claims a number is
   confirmed from outside. /api/health names its build; the season payload did not, so the reading was ambiguous and the timing was
   luck.

   What this drives: the live season payload carries `build.builtFrom`, and it is the same value the health surface reports, so a
   number and its provenance travel together. What it does NOT do is decide when a read counts - that is a rule for the reader
   (uptime above 90 s, or a payload that names its build), and it is stated here rather than implied. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8911 + (process.pid % 10);
const DATA = '/tmp/lk-1499-' + process.pid + '.json';

test('the season payload names the build it came from, and it matches health', async () => {
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    const B = 'http://127.0.0.1:' + PORT;
    let up = false;
    for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
    assert.ok(up, 'the server started');
    const health = await fetch(B + '/api/health').then((r) => r.json());
    const season = await fetch(B + '/api/season').then((r) => r.json());
    /* the mutation first: the payload carries a build at all, so an undefined below is a missing field and not a missing route */
    assert.ok(season.build && typeof season.build === 'object', 'the season payload carries a build: ' + JSON.stringify(season.build));
    assert.equal(season.build.builtFrom, health.build.builtFrom, 'and it is the same builtFrom health reports');
    assert.equal(season.build.builtAt, health.build.builtAt, 'and the same builtAt');
  } finally { cleanup(); }
});
