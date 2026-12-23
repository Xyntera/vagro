/* #1459 A NETWORK IDENTIFIER THAT IS NOT AN ADDRESS, AND ONE DEFINITION OF IT.

   The join handler computes the client address for rate limiting. Keeping the address itself would make `players` a record of who
   connected from where. The column holds a salted hash instead: two joins from one address compare equal, and nothing in the column
   can be turned back into an address by reading it.

   WHAT IT IS NOT: with an empty salt this is pseudonymisation, not anonymity - the IPv4 space is small enough to enumerate. That is
   why the salt is read from IP_HASH_SALT at call time and why the header of ip-hash.js says so rather than implying privacy.

   THE FUNCTION IS DRIVEN, and so is the one-definition rule: `recordJoinRefusal` and `recordJoinView` used to hash inline, so a
   change to one would have left the other two behind and the columns could no longer be compared - which is the only reason they
   exist.

   A RED HERE MEANS: the hash stopped being stable, stopped depending on the salt, started leaking the address, or a second
   definition grew back. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const require = createRequire(import.meta.url);
const { ipHash, saltOk, LEN } = require(join(root, 'ip-hash.js'));
const SALT = 'a'.repeat(64); /* the shape the real salt has: 64 hex characters */

/* stable, and short enough to index */
{
  assert.equal(ipHash('203.0.113.9', SALT), ipHash('203.0.113.9', SALT), 'the same address hashes the same');
  assert.equal(ipHash('203.0.113.9', SALT).length, LEN);
  assert.match(ipHash('203.0.113.9', SALT), /^[0-9a-f]+$/);
}

/* different addresses differ, and the address itself is nowhere in the value */
{
  const a = ipHash('203.0.113.9', SALT), b = ipHash('203.0.113.10', SALT);
  assert.notEqual(a, b);
  assert.ok(!a.includes('203') && !a.includes('113'), 'the address does not appear in the hash: ' + a);
}

/* the salt is part of the input, so a secret salt makes enumeration the only attack left */
{
  assert.notEqual(ipHash('203.0.113.9', 'a'.repeat(64)), ipHash('203.0.113.9', 'b'.repeat(64)), 'a different salt is a different hash');
  assert.equal(ipHash('203.0.113.9', SALT), ipHash('203.0.113.9', SALT));
}

/* nothing in, nothing out - and never the string "undefined" */
{
  for (const v of [null, undefined, '', '   ', 42, {}]) {
    assert.equal(ipHash(v, SALT), null, 'no address means no hash: ' + JSON.stringify(v));
  }
}

/* #1462 NO SALT, NO HASH: every one of these used to produce a well-formed hash, so an unsalted row was indistinguishable from a
   salted one and {ok:42} could not tell a reader which they were looking at */
{
  for (const bad of [undefined, null, '', '   ', 'undefined', 'abc', 'not-hex-at-all-'.repeat(4), 'a'.repeat(31)]) {
    assert.equal(ipHash('203.0.113.9', bad), null, 'a salt of ' + JSON.stringify(bad) + ' produces no hash');
    assert.equal(saltOk(bad), false, 'and is not accepted as one');
  }
  assert.equal(saltOk(SALT), true);
}

/* one definition, three columns */
{
  const server = readFileSync(join(root, 'server.js'), 'utf8');
  assert.equal((server.match(/createHash\('sha256'\)\.update\(String\(ip/g) || []).length, 0, 'no inline hash is left beside the shared one');
  assert.match(server, /async recordJoinRefusal\(reason, ip\) \{\s*\/\*[\s\S]*?\*\/\s*const h = ipHash\(String\(ip \|\| ''\)\) \|\| '';/, 'join_refusals uses it');
  assert.match(server, /async recordJoinView\([\s\S]{0,400}?const h = ipHash\(String\(ip \|\| ''\)\) \|\| '';/, 'join_views uses it');
  assert.match(server, /ALTER TABLE players ADD COLUMN IF NOT EXISTS ip_hash text/, 'and the column exists on players');
}

/* first write wins: the statement, not the caller, decides */
{
  const server = readFileSync(join(root, 'server.js'), 'utf8');
  assert.match(server, /UPDATE players SET ip_hash=\$2 WHERE id=\$1 AND ip_hash IS NULL/, 'a later session from elsewhere does not rewrite where the account first appeared');
}

console.log('ip hash: ok');
