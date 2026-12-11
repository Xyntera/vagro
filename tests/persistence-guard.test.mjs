import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

/* Persistence guard (Dec 4, strong-engine pass 2): locks the bug class that silently
   dropped wallet/wallet_verified in prod - a player column existed in getPlayer's
   SELECT but had no Postgres write path, so saves erased it.
   Rule: every column getPlayer reads must have (a) an INSERT path in putPlayer AND
   (b) an UPDATE path in putPlayer's ON CONFLICT or a dedicated setter - or be on the
   explicit static list (set once at join, never changes). Add a column? Add its write
   path here and in server.js, or this test fails before prod finds out. */

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

const selectMatch = src.match(/SELECT id, token, name, handle, district, city, points, look, auth, pos, facts, wallet, wallet_verified AS "walletVerified", joined_at AS "joinedAt", last_seen AS "lastSeen", streak, last_day AS "lastDay", tz_offset AS "tzOffset", last_open AS "lastOpen", test_marker AS "testMarker" FROM players/);
const SELECT_COLS = ['id', 'token', 'name', 'handle', 'district', 'city', 'points', 'look', 'auth', 'pos', 'facts', 'wallet', 'wallet_verified', 'joined_at', 'last_seen', 'streak', 'last_day', 'tz_offset', 'last_open', 'test_marker'];

const insertMatch = src.match(/INSERT INTO players \(([^)]+)\)/);
const INSERT_COLS = insertMatch ? insertMatch[1].split(',').map(s => s.trim()) : [];

const updateMatch = src.match(/ON CONFLICT \(id\) DO UPDATE SET ([^*]+?)\`, \/\* points deliberately/);
const UPDATE_COLS = updateMatch ? [...updateMatch[1].matchAll(/(\w+)=/g)].map(m => m[1]) : [];

// dedicated write paths in server.js (function name -> columns it persists)
const SETTERS = {
  setToken: ['token'],
  setHandle: ['handle'], // #242 handles: set once by the migration, changed only by the claim screen
  setPlayerFact: ['facts'],
  setWallet: ['wallet', 'wallet_verified'],
  addPoints: ['points'], // atomic SQL increment; putPlayer deliberately never overwrites points
  payLudo: ['points'],
  setStreak: ['streak', 'last_day'], // #304 consecutive days visited: one write path, counted server side once per UTC day
  setTz: ['tz_offset'], // #375 the player's own UTC offset, written once and only when it changes
  markOpened: ['last_open'], // #385 the moment they last opened the game
  setTestMarker: ['test_marker'], // #419 the share guard reads it, so the row has to carry it
};
const SETTER_COLS = Object.values(SETTERS).flat();

// columns written once at join and never meant to change afterwards
const STATIC_COLS = ['id', 'auth', 'joined_at'];

test('getPlayer SELECT list stays in sync with the guard (edit both together)', () => {
  assert.ok(selectMatch, 'getPlayer SELECT changed - update SELECT_COLS in this test and re-audit write paths');
});

test('every player column has an insert path', () => {
  for (const c of SELECT_COLS) assert.ok(INSERT_COLS.includes(c) || c === 'facts' || c === 'wallet' || c === 'wallet_verified' || c === 'handle' /* set by the migration + setHandle, never by putPlayer */ || c === 'tz_offset' /* #375 defaulted at the migration, written only by setTz */ || c === 'last_open' /* #385 null at first open, written only by markOpened */ || c === 'test_marker' /* #419 null at the migration, written only by setTestMarker */, `${c} missing from putPlayer INSERT (or its default/migration)`);
});

test('every player column has an update path or is static by design', () => {
  for (const c of SELECT_COLS) {
    if (STATIC_COLS.includes(c)) continue;
    const covered = UPDATE_COLS.includes(c) || SETTER_COLS.includes(c);
    assert.ok(covered, `${c} has no UPDATE path: add it to putPlayer ON CONFLICT or a dedicated setter (this is how wallet was silently dropped in prod)`);
  }
});

test('the dedicated setters still exist in server.js', () => {
  for (const fn of Object.keys(SETTERS)) assert.ok(src.includes(`async ${fn}(`), `${fn} missing`);
});

test('points is never overwritten by a full-row save (atomic writers only)', () => {
  assert.ok(!UPDATE_COLS.includes('points'), 'putPlayer ON CONFLICT must not write points - addPoints/payLudo own it atomically');
});

/* Dec 5 list item #2: every property the server reads or writes on a `player` object must map to a
   persisted column. A new `player.foo` with no column is a silent save drop waiting to happen. */
test('every player.<field> used in server.js maps to a persisted column', () => {
  const FIELD_TO_COL = { id: 'id', token: 'token', name: 'name', district: 'district', city: 'city', points: 'points', look: 'look', auth: 'auth', pos: 'pos', facts: 'facts', wallet: 'wallet', walletVerified: 'wallet_verified', joinedAt: 'joined_at', lastSeen: 'last_seen', streak: 'streak', lastDay: 'last_day', tzOffset: 'tz_offset', lastOpen: 'last_open', testMarker: 'test_marker' }; /* #426 the share guard and the postcard list both read it */
  const used = [...new Set([...src.matchAll(/\bplayer\.([a-zA-Z_]+)/g)].map(m => m[1]))];
  for (const f of used) assert.ok(FIELD_TO_COL[f], `player.${f} is used in server.js but has no persisted column - add a column, write path and guard entry`);
  for (const col of Object.values(FIELD_TO_COL)) assert.ok(SELECT_COLS.includes(col), `${col} not in SELECT list`);
});
