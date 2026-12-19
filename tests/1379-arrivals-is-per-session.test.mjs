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

/* what the document says, in the same words as the schema */
assert.ok(!/one row per player\*\*, the social record/.test(funnel), 'the document no longer calls arrivals one row per player');
assert.match(funnel, /\*\*one row per session\*\*, keyed on `session_id`/, 'it says one row per session');
assert.match(funnel, /#1379 corrects this line/, 'and it says the line was corrected, so a reader who remembers the old wording knows');
assert.ok(!/It must never be keyed\s*per session/.test(funnel), 'and the instruction that contradicted the schema is gone');

console.log('1379 arrivals: schema keys on session_id, and the document says so');
