/* #1704 A CONSENT ROW SHOULD NOT ASSERT SOMETHING NOBODY DID IN THAT SESSION.

   #1235 made the card post the box the player ticked. The recovery join - the path that rebuilds a lost account - still sends
   `adult: true`, and that is deliberate: its card has no consent box, so there is nothing to read. What was not honest is that
   the row could not tell the two apart, so a recovered account's record read as if the player had ticked a box in that session.

   The join now carries where the consent came from and the player row keeps it, first write wins, so the record says which of the
   two it was instead of leaving a reader to assume. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('both joins say which consent they carry', () => {
  const card = bodyOf(app, 'async function join(name, districtId) {').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(card, /adultSource: 'card'/, 'the card join says the tick came from the card');
  const recovery = app.split('\n').find(l => l.includes("api('/join'") && l.includes('acc.name'));
  assert.ok(recovery && recovery.includes("adultSource: 'recovery'"), 'and the recovery join says the consent came from the recovery path');
});

test('the row keeps it, and the first answer wins', () => {
  assert.match(server, /ADD COLUMN IF NOT EXISTS adult_source text/, 'the player row has a column for it');
  const set = bodyOf(server, 'async setAdultSource(id, source) {');
  assert.match(set, /WHERE id=\$1 AND adult_source IS NULL/, 'first write wins, like the network a player joined from');
  assert.match(set, /source === 'recovery' \? 'recovery' : 'card'/, 'and the only two answers are the two paths that exist');
  assert.match(server, /store\.setAdultSource\(player\.id, \(body && body\.adultSource\) \|\| 'card'\)/, 'the join writes it, and an old client that says nothing is recorded as the card path it is');
});
