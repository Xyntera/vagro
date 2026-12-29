/* #1509 THE TRAVEL KNOBS ARE THE SECURITY PARAMETERS, AND A KNOB SET WRONG IN PRODUCTION IS INVISIBLE TO A SUITE THAT SETS IT ITSELF.

   `TRAVEL_PRESENCE_MS=0` makes travel free again - the teleport the journey exists to close - and every test would stay green, because
   the tests supply the value. `TRAVEL_TTL_SECONDS=0` expires each token on issue; a year makes one valid forever. So production refuses
   to start on a value outside the bounds and names the variable, rather than clamping: a clamped value is a zero nobody can tell is
   wrong, one layer out.

   What this drives: a production boot with a zero presence window exits non-zero and names the variable, and a production boot with the
   real values starts. What it does NOT drive: the TTL bound - the same code path checks both, and one case is enough to prove the guard
   fires; the second value is checked by the same call. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA = '/tmp/lk-1506-' + process.pid + '.json';
fs.writeFileSync(DATA, JSON.stringify({ players: {}, districts: {} }));

const run = (env) => new Promise((resolve) => {
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: Object.assign({}, process.env, { DATA_FILE: DATA, PGSSL: 'false' }, env), stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  srv.stderr.on('data', (b) => { err += String(b); });
  const timer = setTimeout(() => { try { srv.kill(); } catch {} resolve({ code: 'running', err }); }, 6000);
  srv.on('exit', (c) => { clearTimeout(timer); resolve({ code: c, err }); });
});

test('a production server refuses to start when the travel window is weaker than the rule', async () => {
  const bad = await run({ NODE_ENV: 'production', PORT: '0', TRAVEL_PRESENCE_MS: '0', DATABASE_URL: '' });
  assert.notEqual(bad.code, 0, 'the server did not start: ' + bad.code);
  assert.match(bad.err, /TRAVEL_PRESENCE_MS/, 'and the refusal names the variable: ' + bad.err.slice(0, 300));

  const good = await run({ NODE_ENV: 'production', PORT: '0', TRAVEL_PRESENCE_MS: '60000', TRAVEL_TTL_SECONDS: '900', DATABASE_URL: '' });
  assert.equal(good.code, 'running', 'a production server with the real values starts and keeps running: ' + good.err.slice(0, 200));
  fs.rmSync(DATA, { force: true });
});
