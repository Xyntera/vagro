/* A failure served on /api/health must be a code, never the driver's message.

   WHY. /api/health is unauthenticated and it carries the DM purge state, and dmPurgeState.lastError was the raw e.message sliced to
   200 characters. So any anonymous reader learned whatever Postgres said - a table name, a column, a constraint - and the purge
   runs every hour on a dyno with SOCIAL on. The failures that matter most are exactly the ones that name the schema:
   undefined_table, permission denied, a column missing after a bad migration.

   WHAT THIS PINS: the value on the wire comes from a fixed vocabulary, that vocabulary is reachable from the SQLSTATE the error
   carried, and no input's message text survives into the answer. The classification lives in its own module so this is the code
   the server runs, not a copy of it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { dbErrorCode, isStorageDown, STORAGE_DOWN_MESSAGE } = require('../db-error-code.js');

const VOCABULARY = new Set(['timeout', 'no-table', 'permission', 'unavailable', 'conflict', 'unreachable', 'sql-error', 'other']);
const pgError = (code, message) => Object.assign(new Error(message || 'driver said something'), { code });

test('a SQLSTATE becomes a word from the fixed vocabulary', () => {
  assert.equal(dbErrorCode(pgError('42P01', 'relation "dm_messages" does not exist')), 'no-table');
  /* #1446 every other 42 is a bug in our SQL, and it used to say 'other'. 42P02 is the one that cost an hour on 23 Dec: a wrapper
     dropped a parameter list and the only clue on the wire was the word `other`. */
  assert.equal(dbErrorCode(pgError('42P02', 'there is no parameter $1')), 'sql-error');
  assert.equal(dbErrorCode(pgError('42703', 'column "nope" does not exist')), 'sql-error');
  assert.equal(dbErrorCode(pgError('42601', 'syntax error at or near "SELEC"')), 'sql-error');
  assert.equal(dbErrorCode(pgError('42883', 'function nope() does not exist')), 'sql-error');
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

test('a connect failure answers a fixed sentence, never the driver string', () => {
  const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.0.7:5432'), { code: 'ECONNREFUSED' });
  const unreachable = Object.assign(new Error('connection to server at "db.internal" port 5432 failed'), { code: '08006' });
  const cannotConnect = Object.assign(new Error('sorry, too many clients already'), { code: '53300' });
  /* THE TWO SHAPES PG-POOL ACTUALLY PRODUCES, with no code at all: the queue wait (index.js:205) and the connect timeout
     (index.js:247). These are the literal strings, because a classifier tested only on shapes we invented is a classifier nobody
     has checked. */
  const queueWait = new Error('timeout exceeded when trying to connect');
  const connectTimeout = new Error('Connection terminated due to connection timeout');
  assert.equal(queueWait.code, undefined, 'the queue wait carries no code');
  assert.equal(connectTimeout.code, undefined, 'and neither does the connect timeout');
  for (const e of [refused, unreachable, cannotConnect, queueWait, connectTimeout]) assert.ok(isStorageDown(e), 'a connect failure is recognised: ' + (e.message || e.code));
  assert.ok(!isStorageDown(Object.assign(new Error('relation "x" does not exist'), { code: '42P01' })), 'an ordinary query error is not a connect failure');
  assert.ok(!isStorageDown(new Error('bad request')), 'nor is anything with no code at all');
  assert.ok(!isStorageDown(null), 'nor is nothing');
  assert.equal(STORAGE_DOWN_MESSAGE, 'storage is unavailable, try again shortly', 'the sentence is fixed');
  assert.ok(!/10\.0\.0\.7|ECONNREFUSED|5432|pg_|relation/.test(STORAGE_DOWN_MESSAGE), 'and carries no address, code or driver text');
});

test('the pg-pool strings the classifier depends on are still in the driver', () => {
  /* THE CLASSIFIER MATCHES ON WORDS A DRIVER OWNS. If pg-pool rewords either of them, production falls back to the 400 path with
     the driver's sentence in a player's response, and every test above stays green because the strings are ours. So: read the
     installed driver and assert the two literals are still there. A dependency upgrade then fails the suite instead of the player.
     If this test fails, the fix is to update the classifier's match, not to delete this test. */
  const src = readFileSync(new URL('../node_modules/pg-pool/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('timeout exceeded when trying to connect'), 'pg-pool still throws this for a queue wait');
  assert.ok(src.includes('Connection terminated due to connection timeout'), 'and this for a connect timeout');
});

test('a message that is not a string is not read as one', () => {
  const hostile = { code: '42P01', get message() { throw new Error('toString blew up'); } };
  assert.equal(dbErrorCode(hostile), 'no-table', 'the code path still works');
  assert.equal(isStorageDown(hostile), false, 'and a throwing message is not a connect failure');
  assert.equal(isStorageDown({ message: { toString() { throw new Error('nope'); } } }), false, 'nor is an object pretending to be one');
});

test('an object that throws on every property read cannot make the classifier throw', () => {
  /* A PROXY, not just a throwing message: the three hand-rolled guards today each covered one property and left the next one bare,
     so the test that would have caught them has to be an object that throws on all of them. */
  const hostile = new Proxy({}, { get() { throw new Error('every property throws'); } });
  assert.doesNotThrow(() => dbErrorCode(hostile), 'the classifier survives it');
  assert.equal(dbErrorCode(hostile), 'other', 'and says nothing it does not know');
  assert.doesNotThrow(() => isStorageDown(hostile), 'the storage classifier survives it');
  assert.equal(isStorageDown(hostile), false, 'and does not call it a connect failure');
  const { describe } = require('../safe-read.js');
  assert.equal(describe(hostile), 'an error with nothing readable on it', 'and a log line still has something to say');
});

console.log('dm purge failures: a code from a fixed vocabulary on the wire, the message only in the log');
