/* Dec 14: a refused join has no player, so it cannot live in funnel_sessions (player_id is NOT NULL). It gets its own table,
   because "how many people did our own guard turn away" is the number that tells a launch blocked by the guard apart from a
   launch blocked by capacity. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(/CREATE TABLE IF NOT EXISTS join_refusals \(id bigserial primary key, at timestamptz not null default now\(\), reason text not null, ip_hash text\)/.test(server), 'the refusal table is created at boot');
assert.ok(/CREATE INDEX IF NOT EXISTS join_refusals_at ON join_refusals \(at\)/.test(server), 'and is indexed by time so a window query is cheap');

/* both refusal paths record, with the reason, and neither blocks the response */
/* #1459 the pin names the property, not the shape of the call: the refusal is recorded AND the write is counted both ways, because
   a bare `.catch(() => {})` makes "nothing was refused" and "the write failed" the same observation. */
assert.ok(/store\.recordJoinRefusal\('global', clientIp\(req\)\)[^\n]*joinRefusalWrites\.ok\+\+[^\n]*joinRefusalWrites\.failed\+\+/.test(server), 'the global ceiling records, and counts the write both ways');
assert.ok(/store\.recordJoinRefusal\('ip-bucket', clientIp\(req\)\)[^\n]*joinRefusalWrites\.ok\+\+[^\n]*joinRefusalWrites\.failed\+\+/.test(server), 'the bucket records, and counts the write both ways');
/* #1459 the hash is one function now, shared with join_views and players.ip_hash: three inline copies would drift and a hash that
   differs by table cannot answer the only question these columns exist for. The property this line protects is unchanged - the
   address is hashed, never stored raw - and it is the shared function that guarantees it. */
assert.ok(/const h = ipHash\(String\(ip \|\| ''\)\) \|\| '';/.test(server), 'the address is hashed through the one shared definition, never stored raw');
assert.ok(/INSERT INTO join_refusals \(reason, ip_hash\) VALUES \(\$1, \$2\)/.test(server), 'and the row is the reason plus the hash only');

/* the in-memory store keeps the same contract so a dev run does not throw on the refusal path */
assert.ok(/async recordJoinRefusal\(reason, ip\) \{ \(data\.joinRefusals/.test(server), 'the memory store implements it too');
