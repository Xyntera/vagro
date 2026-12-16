/* #601 one definition of "this machine", shared by the server's boot guard and the suite's socket guard.

   They had two: server.js compared exact strings and no-remote-db.mjs also allowed ::ffff:127.0.0.1 and any 127.* address. The
   server's was stricter, so nothing leaked, but two hand-kept lists that must agree and nothing asserting it is how the next
   change to one becomes a hole in the other. */
/* THE PROPERTY: the host is this machine - the loopback address itself, or one of the exact names for it. A prefix test is
   not that property: `127.0.0.1.evil.com` starts with "127." and is an ordinary hostname that can resolve anywhere, and it was
   allowed here (and in the suite guard) until #601e. So the address is parsed as an address and the first octet is checked. */
function isLocalHost(h) {
  const host = String(h == null ? '' : h).toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host === '::1' || host === '0.0.0.0' || host === '::ffff:127.0.0.1') return true;
  return require('node:net').isIP(host) === 4 && host.split('.')[0] === '127';
}

/* Every host a DATABASE_URL names, in the precedence pg-connection-string uses.
   - a query `host` overrides the authority, so when one is present the authority is not a target and is not returned;
   - `hostaddr` does NOT override it: pg-connection-string sets both host and hostaddr and pg connects to host, so hostaddr is
     only a startup parameter and the authority is still the target. Skipping the authority whenever any query key existed was
     the bug: `postgres://u:p@db.example.com/x?hostaddr=localhost` read as local and connected to db.example.com. */
function dbHostsOf(url) {
  const strip = (h) => String(h || '').replace(/^\[|\]$/g, '');
  const q = String(url).indexOf('?');
  let qs = null;
  if (q >= 0) { try { qs = new URLSearchParams(String(url).slice(q + 1)); } catch { qs = null; } }
  const queryHosts = qs ? qs.getAll('host').filter(Boolean).map(strip) : [];
  const hostaddrs = qs ? qs.getAll('hostaddr').filter(Boolean).map(strip) : [];
  if (queryHosts.length) return queryHosts;
  let authority = '';
  try { authority = strip(new URL(String(url)).hostname); } catch { return null; }
  return [authority, ...hostaddrs];
}

module.exports = { isLocalHost, dbHostsOf };
