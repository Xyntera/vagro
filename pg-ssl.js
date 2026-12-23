/* #1435 THE DATABASE CONNECTION DOES NOT CHECK WHO IT IS TALKING TO.

   `ssl: { rejectUnauthorized: false }` encrypts the connection and accepts any certificate on the other end, so a machine that can
   answer on the database host and port is trusted with every query. That is the default Heroku Postgres arrangement and it is a
   real gap: the pool carries player rows and the token check rides on it.

   THE FIX IS A PIN, NOT A FLAG. With a CA in the environment the connection verifies the certificate against it - chain AND
   hostname - and refuses anything else. Without one, the old behaviour stays exactly as it was, because turning verification on
   with no CA to verify against would take the site down on the next deploy.

   ROLLBACK, in order of preference:
     1. PGSSL_VERIFY=off          -> back to { rejectUnauthorized: false } with no code change
     2. unset PGSSL_CA            -> same, because a pin with nothing to pin is not attempted
     3. PGSSL=false               -> no TLS at all (unchanged, and only for a local socket)

   #1437 THREE THINGS THE FIRST VERSION GOT WRONG, all of them found in review before the pin was trusted:
     - `PGSSL_VERIFY=off` worked and `OFF` did not, so a rollback typed in capitals left verification ON while the operator
       believed it was off. The worst possible failure for a rollback is the one that looks like it worked: the flag is now
       case-insensitive and trimmed, and `off`, `false`, `0` and `no` all mean off.
     - A `PGSSL_CA` that was set but unreadable fell through to accepting anything, so the config said a pin was set and the
       connection was not pinned. A pin that is not a pin is worse than no pin, because it is believed: that now throws at boot.
     - The pin verifies the HOSTNAME too, and a certificate that does not name the host in DATABASE_URL fails with
       ERR_TLS_CERT_ALTNAME_INVALID. `checkHost()` answers that question before a deploy, and the boot line says what the
       connection will do and why. */
const fs = require('fs');

/* #1439 `n`, `N`, `nope`, `nil` are in the off set for the same reason `OFF` is: a rollback that looks like it worked is the
   worst kind. The failure mode this prevents is the opposite direction - a flag that reads as off and leaves verification ON. */
const OFF = new Set(['off', 'false', '0', 'no', 'n', 'nope', 'nil']);

function unescapePem(v) { return String(v || '').replace(/\\n/g, '\n'); }

function readCa(raw) {
  const v = unescapePem(raw).trim();
  if (!v) return null;
  if (v.includes('-----BEGIN CERTIFICATE-----')) return v;
  try { return fs.readFileSync(v, 'utf8'); } catch { return null; } /* unreadable: sslFor turns that into a refusal to start */
}

/* what the connection will do, in the words an operator needs at 3am */
function describeSsl(ssl) {
  if (ssl === false) return 'TLS off (PGSSL=false)';
  if (ssl && ssl.rejectUnauthorized === true) return 'verifying the server certificate against PGSSL_CA, including the hostname';
  return 'accepting ANY server certificate (no pin)';
}

function sslFor(env = process.env) {
  if (env.PGSSL === 'false') return false;
  const flag = String(env.PGSSL_VERIFY == null ? '' : env.PGSSL_VERIFY).trim().toLowerCase();
  if (OFF.has(flag)) return { rejectUnauthorized: false }; /* the rollback, and it needs no deploy */
  const raw = String(env.PGSSL_CA == null ? '' : env.PGSSL_CA).trim();
  if (!raw) return { rejectUnauthorized: false }; /* no CA configured: today's behaviour, unchanged */
  const ca = readCa(raw);
  if (!ca || !ca.includes('-----BEGIN CERTIFICATE-----')) {
    /* configured but unusable: refuse to start rather than quietly connect unpinned */
    throw new Error('PGSSL_CA is set but does not contain a readable certificate: refusing to start with a pin that is not a pin');
  }
  return { ca, rejectUnauthorized: true };
}

/* THE HOSTNAME QUESTION, answered without opening a connection. A correct CA whose certificate does not name the host in
   DATABASE_URL fails with ERR_TLS_CERT_ALTNAME_INVALID, so this takes the certificate the server PRESENTS (not the CA) and asks
   node's own checker whether it names this host. Run it against the presented leaf before setting PGSSL_CA. */
function checkServerCert(certPem, host, tls = require('node:tls')) {
  const cert = new (require('node:crypto').X509Certificate)(certPem);
  /* node's checker reads the lowercase `subjectaltname` a TLS peer object carries, not X509Certificate's camelCase field: passing
     the certificate object directly answers "Cert does not contain a DNS name" for every certificate, which would make this check
     always fail and look like a bad pin. */
  const err = tls.checkServerIdentity(host, { subjectaltname: cert.subjectAltName, subject: cert.subject });
  return err ? { ok: false, why: err.code || err.message } : { ok: true, subject: cert.subject, altNames: cert.subjectAltName };
}

/* #1438 the mode, in one word, for the health endpoint: never omitted, never ambiguous. A caller that cannot resolve the mode says
   'unverified', because the safe reading of an unknown connection is that it is not verified. */
function tlsMode(env = process.env) {
  try {
    const ssl = sslFor(env);
    if (ssl === false) return 'off';
    return ssl && ssl.rejectUnauthorized === true ? 'verified' : 'unverified';
  } catch { return 'unverified'; }
}

module.exports = { sslFor, readCa, unescapePem, describeSsl, checkServerCert, tlsMode };
