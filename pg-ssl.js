/* #1435 THE DATABASE CONNECTION DOES NOT CHECK WHO IT IS TALKING TO.

   `ssl: { rejectUnauthorized: false }` encrypts the connection and accepts any certificate on the other end, so a machine that can
   answer on the database host and port is trusted with every query. That is the default Heroku Postgres setup and it is a real gap,
   not a theoretical one: the pool carries player data and the token check rides on it.

   THE FIX IS A PIN, NOT A FLAG. With a CA in the environment the connection verifies the certificate against it and refuses
   anything else. Without one, the old behaviour stays exactly as it was, because turning verification on with no CA to verify
   against would take the site down on the next deploy - and a security change that can do that needs its rollback to be a config
   value, not a revert.

   ROLLBACK, in order of preference:
     1. PGSSL_VERIFY=off          -> back to { rejectUnauthorized: false } with no code change
     2. unset PGSSL_CA            -> same, because a pin with nothing to pin is not attempted
     3. PGSSL=false               -> no TLS at all (unchanged, and only for a local socket)
   PGSSL_CA accepts either the PEM itself or a path to it; a literal "\n" is unescaped so a PEM can live in one config line. */
const fs = require('fs');

function unescapePem(v) { return String(v || '').replace(/\\n/g, '\n'); }

function readCa(raw) {
  const v = unescapePem(raw).trim();
  if (!v) return null;
  if (v.includes('-----BEGIN CERTIFICATE-----')) return v;
  try { return fs.readFileSync(v, 'utf8'); } catch { return null; } /* a path that does not resolve is not a pin */
}

function sslFor(env = process.env) {
  if (env.PGSSL === 'false') return false;
  if (env.PGSSL_VERIFY === 'off') return { rejectUnauthorized: false }; /* the rollback, and it needs no deploy */
  const ca = readCa(env.PGSSL_CA);
  if (!ca) return { rejectUnauthorized: false }; /* no CA to pin: keep today's behaviour rather than break the site */
  return { ca, rejectUnauthorized: true };
}

module.exports = { sslFor, readCa, unescapePem };
