/* #1689 A TEST THAT TALKS TO ANOTHER FILE'S SERVER ASSERTS AGAINST ANOTHER FILE'S STATE.

   node --test runs the suite's files concurrently, and every route test asks the kernel for a free port. Two ways that goes wrong,
   and both showed up today as a red suite on a commit that only added beacon columns:

   - within one file, asking twice in a row can return the SAME port, because the probe socket is closed before the caller's server
     has bound it. social-retention asks for eight ports in a row; two of its servers ended up on one port and the second answered
     with the first one's data.
   - across files, the port can be taken between the probe and the listen, and the file then reads a stranger's state.

   The symptom is never a crash. It is assertions that are true of your own server failing against someone else's, which is why it
   read as a flaky test rather than as a broken one. freePort now never hands the same port out twice in a process, and a spawned
   server says which instance it is so a test can refuse to talk to one it did not start. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freePort } from './support/port.mjs';
import { localServerDetailed } from './support/local-server.mjs';

test('freePort never hands the same port out twice in one process', async () => {
  const seen = new Set();
  for (let i = 0; i < 12; i++) {
    const port = await freePort();
    assert.ok(!seen.has(port), 'port ' + port + ' was handed out twice - the second server would answer with the first one\'s state');
    seen.add(port);
  }
});

test('a server says which instance it is, so a test can refuse a stranger', async (t) => {
  const nonce = 'inst-test-' + process.pid;
  const { base } = await localServerDetailed(t, { env: { LK_INSTANCE: nonce } });
  const health = await (await fetch(base + '/api/health')).json();
  assert.equal(health.instance, nonce, 'the health endpoint echoes the instance it was started with');
});

test('a server started without the variable says null rather than inventing one', async (t) => {
  const { base } = await localServerDetailed(t);
  const health = await (await fetch(base + '/api/health')).json();
  assert.equal(health.instance, null, 'production carries the field and it is null, which costs nothing and cannot be mistaken for an identity');
});

test('the retention file checks the instance before it asserts anything', () => {
  const src = readFileSync(new URL('./social-retention.test.mjs', import.meta.url), 'utf8');
  assert.match(src, /LK_INSTANCE: nonce/, 'it tells each server which instance it is');
  assert.match(src, /h\.instance === s\.nonce/, 'and the readiness loop insists on hearing that instance back');
});
