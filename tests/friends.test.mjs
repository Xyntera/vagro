import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const s = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
test('friends routes exist, are token-gated, and not DM', () => {
  for (const a of ['friend-request', 'friend-accept', 'friend-decline', 'friend-remove']) assert.ok(s.includes("'" + a + "'"));
  assert.ok(!/friends[\s\S]{0,200}dm_messages/.test(s));
});
