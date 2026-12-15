/* #562 the expired-invite fallback reads the inviter's CURRENT city, so the sentence says "last in <city>" rather than
   implying a fixed past spot, and a person not seen for 30 days is unresolved. The flag is a boolean, not a timestamp. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the public player carries a coarse recent flag, not a last-seen time', () => {
  const i = src.indexOf('function publicPlayer(p)');
  const body = src.slice(i, i + 700);
  assert.match(body, /recent/, 'the flag is on the payload');
  assert.match(body, /30 \* 86400000/, 'thirty days is the bound');
  assert.ok(!/lastSeen:/.test(body), 'the exact time is not published');
});
