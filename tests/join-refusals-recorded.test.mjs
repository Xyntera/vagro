/* Dec 14: a refused join has no player, so it cannot live in funnel_sessions (player_id is NOT NULL). It gets its own table,
   because "how many people did our own guard turn away" is the number that tells a launch blocked by the guard apart from a
   launch blocked by capacity. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(/CREATE TABLE IF NOT EXISTS join_refusals \(id bigserial primary key, at timestamptz not null default now\(\), reason text not null, ip_hash text\)/.test(server), 'the refusal table is created at boot');
assert.ok(/CREATE INDEX IF NOT EXISTS join_refusals_at ON join_refusals \(at\)/.test(server), 'and is indexed by time so a window query is cheap');

/* both refusal paths record, with the reason, and neither blocks the response */
assert.ok(/store\.recordJoinRefusal\('global', clientIp\(req\)\)\.catch\(\(\) => \{\}\)/.test(server), 'the global ceiling records');
assert.ok(/store\.recordJoinRefusal\('ip-bucket', clientIp\(req\)\)\.catch\(\(\) => \{\}\)/.test(server), 'the bucket records');
assert.ok(/createHash\('sha256'\)\.update\(String\(ip \|\| ''\)\)\.digest\('hex'\)\.slice\(0, 16\)/.test(server), 'the address is hashed, never stored raw');
assert.ok(/INSERT INTO join_refusals \(reason, ip_hash\) VALUES \(\$1, \$2\)/.test(server), 'and the row is the reason plus the hash only');

/* the in-memory store keeps the same contract so a dev run does not throw on the refusal path */
assert.ok(/async recordJoinRefusal\(reason, ip\) \{ \(data\.joinRefusals/.test(server), 'the memory store implements it too');
