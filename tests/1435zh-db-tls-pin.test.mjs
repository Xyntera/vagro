/* #1435 THE DATABASE CONNECTION DOES NOT CHECK WHO IT IS TALKING TO.

   `ssl: { rejectUnauthorized: false }` encrypts the traffic and accepts any certificate on the other end, so anything that can
   answer on the database host and port is trusted with every query. That is the default Heroku Postgres arrangement and it is a
   gap, not a theory: the pool carries player rows and the token check rides on it.

   WHAT THIS PINS: the settings come from one function; a CA in the environment turns verification ON; without a CA the old
   behaviour is unchanged (because a pin with nothing to pin, turned on, takes the site down on the next deploy); and the rollback
   is a config value, not a revert.

   AND IT PROVES THE PIN CAN FAIL: a real TLS server with a certificate this process does not trust is refused when verification
   is on, and accepted when it is off. That is the whole claim, run rather than described. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:https';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { sslFor, readCa } = require('../pg-ssl.js');

const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';

/* ---- the rule ---- */
assert.deepEqual(sslFor({}), { rejectUnauthorized: false }, 'no CA: the old behaviour, unchanged');
assert.deepEqual(sslFor({ PGSSL: 'false' }), false, 'PGSSL=false still means no TLS');
assert.deepEqual(sslFor({ PGSSL_VERIFY: 'off', PGSSL_CA: PEM }), { rejectUnauthorized: false }, 'the rollback wins over the pin');
const pinned = sslFor({ PGSSL_CA: PEM });
assert.equal(pinned.rejectUnauthorized, true, 'a CA turns verification on');
assert.equal(pinned.ca, PEM, 'and the CA is the one given');
assert.equal(sslFor({ PGSSL_CA: PEM.replace(/\n/g, '\\n') }).rejectUnauthorized, true, 'a PEM stored with literal \\n still pins');
assert.equal(sslFor({ PGSSL_CA: '/no/such/ca.pem' }).rejectUnauthorized, false, 'a path that does not resolve is not a pin');
assert.equal(readCa(''), null, 'and an empty value is no CA');

/* ---- the server uses it ---- */
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
assert.match(server, /require\('\.\/pg-ssl\.js'\)/, 'the server requires the rule');
assert.match(server, /const ssl = sslFor\(process\.env\)/, 'and takes the connection settings from it');
assert.ok(!/rejectUnauthorized: false\s*\}/.test(server), 'the inline accept-anything setting is gone from the server');

/* ---- and the pin can fail: a real handshake against a certificate we do not trust ---- */
const dir = mkdtempSync(join(tmpdir(), 'tls-'));
const key = join(dir, 'key.pem'), crt = join(dir, 'crt.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '1', '-subj', '/CN=not-the-database'], { stdio: 'ignore' });
const { readFileSync: read } = await import('node:fs');
const tlsServer = createServer({ key: read(key), cert: read(crt) }, (req, res) => res.end('hello'));
await new Promise(r => tlsServer.listen(0, '127.0.0.1', r));
const port = tlsServer.address().port;

const attempt = (opts) => new Promise((resolve) => {
  const req = require('node:https').request({ host: '127.0.0.1', port, path: '/', method: 'GET', ...opts, timeout: 4000 }, (res) => {
    res.resume(); resolve({ ok: true, status: res.statusCode, error: null });
  });
  req.on('error', (e) => resolve({ ok: false, error: e.code || e.message }));
  req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'timeout' }); });
  req.end();
});

const verified = await attempt({ ...sslFor({ PGSSL_CA: read(crt, 'utf8') }) });
assert.equal(verified.ok, false, 'a certificate we do not trust is refused when the pin is on: ' + JSON.stringify(verified));
assert.match(String(verified.error), /SELF_SIGNED|UNABLE_TO_VERIFY|CERT/i, 'and it is refused for the certificate reason: ' + verified.error);

const unpinned = await attempt({ ...sslFor({}) });
assert.equal(unpinned.ok, true, 'while the old setting connects anyway: ' + JSON.stringify(unpinned));

tlsServer.close();
console.log('db tls pin: the rule is one place, the rollback is a config value, and an untrusted certificate is refused');
