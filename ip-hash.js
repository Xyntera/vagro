/* #1459 A NETWORK IDENTIFIER THAT IS NOT AN ADDRESS.
   The join handler already computes the client address for rate limiting, and on 23 Dec the question "are these four joins one
   person or four" could only be answered by hand from a log line that carried the address in clear. Keeping the address itself
   would make the players table a record of who connected from where, which is a bigger thing to hold than this game needs.

   SO: a salted hash, first sixteen hex characters. Two joins from one address compare equal; nothing in the column can be turned
   back into an address by reading it.

   WHAT IT IS NOT, stated because the difference matters: with the default salt this is pseudonymisation, not anonymity. The IPv4
   space is small enough to enumerate, so anyone holding the table AND the salt can recover the address by brute force. Setting
   IP_HASH_SALT to a secret makes that infeasible; leaving it unset makes the column useful for "same network as" and not for
   "who". The salt is read at call time, so changing it changes every future hash and no past row - which is the honest behaviour
   for a value nobody should be joining across a salt change anyway.

   THREE FACTS A FUTURE READER WILL GET WRONG, so they are here:

   1. SETTING THE SALT IS A ONE-WAY DOOR IN PRACTICE. Removing it does not restore anything: new rows go back to unsalted and the
      table holds three eras rather than two. Nothing breaks, which is exactly why someone will assume it can be turned off cleanly.
   2. THE PRE-SALT ROWS ARE NOT COMPARABLE TO THE POST-SALT ONES, and the comparison they break - "are these joins one network" - is
      the only one these columns exist for. `join_views` ages its unsalted rows out (180 days unmarked, 7 days rig, prune.js), so
      that era closes itself; `join_refusals` has NO prune rule and its unsalted rows are therefore permanent until one is added.
      `players.ip_hash` was born after the salt was set, so it has no pre-salt era at all.
   3. A 16-hex-character hash is 64 bits. Two different addresses collide with probability 2^-64 per pair - for a million addresses,
      about 3 in 10^8. That is not a rate this detector can under-report through; it is not zero, and it is not a reason to widen
      the column. */
const { createHash } = require('node:crypto');

const LEN = 16;

const SALT_RE = /^[0-9a-f]{32,}$/i; /* at least 128 bits of hex: shorter is not a secret, and a typo is not a salt */

/* #1462 THE SALT MUST REFUSE RATHER THAN FALL BACK. Every case used to produce a well-formed hash - unset, empty, the literal string
   'undefined', malformed, three characters - so an unsalted row and a salted one were indistinguishable, and `ipHashWrites {ok:42}`
   could not tell a reader which they were looking at. Now: no salt, no hash. The caller counts the refusal, the join still completes,
   and the column is empty rather than wrong. */
function saltOk(salt) { return typeof salt === 'string' && SALT_RE.test(salt.trim()); }

function ipHash(ip, salt = process.env.IP_HASH_SALT) {
  if (typeof ip !== 'string') return null;
  const addr = ip.trim();
  if (!addr) return null;
  if (!saltOk(salt)) return null;
  return createHash('sha256').update(`${salt.trim()}|${addr}`).digest('hex').slice(0, LEN);
}

module.exports = { ipHash, saltOk, LEN };
