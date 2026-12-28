/* #1379 the funnel document and the schema have to agree about what an arrival row is.

   ops/FUNNEL.md said arrivals is "one row per player" and that it "must never be keyed per session". The schema keys it on
   session_id and has since it was written - 665 rows across 128 accounts on 20 Dec 2026. A document that says otherwise is
   how someone computes a per-player rate over session rows and believes the number.

   This checks the schema itself rather than the sentence alone: the primary key of arrivals in server.js, and that the
   document describes the same thing. It fails on 11ab58e, where the document says one row per player. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const funnel = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

/* what the schema actually says */
const create = server.indexOf('CREATE TABLE IF NOT EXISTS arrivals (');
assert.ok(create > 0, 'the arrivals table is still created here');
const stmt = server.slice(create, server.indexOf('`)', create));
assert.match(stmt, /arrivals \(session_id text primary key/, 'arrivals is keyed on session_id');
assert.ok(!/player_id text primary key/.test(stmt), 'and not on player_id');

/* what the document says, and now it has to say BOTH facts, because the first version of this test pinned only one of them.
   #1379 was right that the schema keys on session_id and wrong to conclude that the table holds one row per session: the
   join path writes the player id into that column (server.js:693, `VALUES ($1,$1,...)` with ON CONFLICT DO NOTHING), and on
   28 Dec 2026 the table measured 983 rows, 979 players, 966 of them with session_id = player_id. A document that says
   "one row per session" makes a reader divide by visits; a document that says "one row per player" hides why the column is
   called session_id. It says both, and it names the write that makes them both true. */
assert.match(funnel, /keyed on `session_id`/, 'it names the column the schema keys on');
assert.match(funnel, /one row per player, written at the join/, 'and says what the column actually holds');
assert.match(funnel, /recordArrival/, 'naming the write that fills session_id with the player id');
assert.match(funnel, /counts players who joined, never visits/, 'and the consequence for anyone reading the number');
assert.ok(!/It must never be keyed\s*per session/.test(funnel), 'and the instruction that contradicted the schema is gone');

console.log('1379 arrivals: schema keys on session_id, and the document says so');
