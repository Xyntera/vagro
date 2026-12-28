/* #1379 what `arrivals` holds, pinned to the WRITE rather than to a sentence.

   The first version of this file pinned the document, and it was wrong twice. It asserted the table is "one row per session"
   because the primary key is session_id - and the join path fills that column with the player id (`recordArrival`:
   `VALUES ($1,$1,...)` with ON CONFLICT (session_id) DO NOTHING), so the table holds one row per player, written at the join.
   The correction then shipped a better document and a test that still only matched words: the reviewer changed the write to
   insert a real session id, which makes the document false, and the suite stayed green.

   So this pins the write, the schema, and the document's claim about the write. Breaking `VALUES ($1,$1,` in server.js
   turns it red; that is the only proof that it is a check rather than a comment. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const funnel = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

/* 1. THE SCHEMA: keyed on session_id, not on player_id */
const create = server.indexOf('CREATE TABLE IF NOT EXISTS arrivals (');
assert.ok(create > 0, 'the arrivals table is still created here');
const stmt = server.slice(create, server.indexOf('`)', create));
assert.match(stmt, /arrivals \(session_id text primary key/, 'arrivals is keyed on session_id');
assert.ok(!/player_id text primary key/.test(stmt), 'and not on player_id');

/* 2. THE WRITE: the same value goes into session_id and player_id. This is the fact the document is about, and it is the one
   a later refactor would change without touching a word of prose. */
assert.match(server, /recordArrival[^;]{0,200}VALUES \(\$1,\$1,/, 'recordArrival writes the player id into session_id');
assert.match(server, /ON CONFLICT \(session_id\) DO NOTHING/, 'and a second join by the same player adds no row');

/* 3. THE DOCUMENT: it names the column, says what fills it, and says what a reader may compute over it */
assert.match(funnel, /keyed on `session_id`/, 'the document names the column the schema keys on');
assert.match(funnel, /one row per player, written at the join/, 'and says what the column actually holds');
assert.match(funnel, /recordArrival/, 'naming the write that fills session_id with the player id');
assert.match(funnel, /counts players who joined, never visits/, 'and the consequence for anyone reading the number');
assert.ok(!/It must never be keyed\s*per session/.test(funnel), 'and the instruction that contradicted the schema is gone');

console.log('1379 arrivals: session_id holds the player id, the write says so, and the document agrees with the write');
