/* A failure served on /api/health must be a code, never the driver's message.

   WHY. /api/health is unauthenticated and it carries the DM purge state, and dmPurgeState.lastError was the raw e.message sliced to
   200 characters. So any anonymous reader learned whatever Postgres said - a table name, a column, a constraint - and the purge
   runs every hour on a dyno with SOCIAL on. The failures that matter most are exactly the ones that name the schema:
   undefined_table, permission denied, a column missing after a bad migration.

   WHAT THIS PINS: the value on the wire comes from a fixed vocabulary, that vocabulary is reachable from the SQLSTATE the error
   carried, and no input's message text survives into the answer. The classification lives in its own module so this is the code
   the server runs, not a copy of it. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { dbErrorCode } = require('../db-error-code.js');

const VOCABULARY = new Set(['timeout', 'no-table', 'permission', 'unavailable', 'conflict', 'unreachable', 'other']);
const pgError = (code, message) => Object.assign(new Error(message || 'driver said something'), { code });

test('a SQLSTATE becomes a word from the fixed vocabulary', () => {
  assert.equal(dbErrorCode(pgError('42P01', 'relation "dm_messages" does not exist')), 'no-table');
  assert.equal(dbErrorCode(pgError('57014', 'canceling statement due to statement timeout')), 'timeout');
  assert.equal(dbErrorCode(pgError('42501', 'permission denied for table dm_messages')), 'permission');
  assert.equal(dbErrorCode(pgError('28P01', 'password authentication failed for user "vagro"')), 'permission');
  assert.equal(dbErrorCode(pgError('53300', 'sorry, too many clients already')), 'unavailable');
  assert.equal(dbErrorCode(pgError('08006', 'connection failure')), 'unreachable');
  assert.equal(dbErrorCode(pgError('40P01', 'deadlock detected')), 'conflict');
});

test('no message text survives into the answer, whatever the message says', () => {
  const leaky = pgError('42P01', 'relation "dm_messages" does not exist');
  assert.ok(!dbErrorCode(leaky).includes('dm_messages'), 'the table name does not reach the wire');
  const stranger = new Error('connect ECONNREFUSED 10.0.0.7:5432 while reading players');
  assert.equal(dbErrorCode(stranger), 'other', 'an unclassified failure says only that');
  assert.ok(!dbErrorCode(stranger).includes('10.0.0.7'), 'and not the address');
});

test('a message that looks like a code is not a code', () => {
  assert.equal(dbErrorCode(new Error('57014')), 'other', 'the message is not read for a code');
  assert.equal(dbErrorCode({ code: '42P01' }), 'no-table', 'the property is');
  assert.equal(dbErrorCode({ code: 42 }), 'other', 'and a non-SQLSTATE value is not trusted');
});

test('nothing at all still answers from the vocabulary', () => {
  for (const e of [null, undefined, {}, 'boom', 0, new Error('')]) {
    assert.ok(VOCABULARY.has(dbErrorCode(e)), 'always a word from the set: ' + JSON.stringify(e) + ' -> ' + dbErrorCode(e));
  }
});

test('a timeout object with no SQLSTATE is still a timeout', () => {
  assert.equal(dbErrorCode(Object.assign(new Error('took too long'), { name: 'TimeoutError' })), 'timeout');
});

console.log('dm purge failures: a code from a fixed vocabulary on the wire, the message only in the log');
