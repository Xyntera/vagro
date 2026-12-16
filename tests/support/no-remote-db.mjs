/* #601 no suite process may open a connection to another machine.

   The server-side refusal covers a test that boots server.js. It does not cover a test that builds its own database client -
   tests/social-api.test.mjs already does `new pg.Client({ connectionString: PGBASE + '/lk8957' })`, so the pattern is in the
   tree and nothing stopped the next file pointing it at DATABASE_URL. This preload is the guard for that whole class: it is
   imported into the suite process itself, so it sits under pg, fetch, tls, everything, and refuses any socket that is not on
   this machine. A test that legitimately needs a remote host would fail loudly here rather than reach production, and none
   does today: every remote URL in tests/ is a string assertion, not a request.

   KNOWN LIMIT, written down rather than hidden: a host check cannot tell this machine from a tunnel that forwards a local
   port to a remote database (an SSH -L or a cloud sql proxy listening on 127.0.0.1). A suite run inside such a tunnel would
   pass both this guard and the server's. The only thing that closes that is a database that does not exist outside the dyno. */
import net from 'node:net';

const local = (h) => {
  const host = String(h == null ? '' : h).toLowerCase();
  if (!host || host === 'localhost' || host === '::1' || host === '0.0.0.0' || host === '::ffff:127.0.0.1') return true;
  return /^127\./.test(host);
};

const check = (args) => {
  let host;
  if (args[0] && typeof args[0] === 'object') host = args[0].host;            /* connect(options[, cb]) */
  else host = typeof args[1] === 'string' ? args[1] : 'localhost';            /* connect(port[, host][, cb]) */
  if (!local(host)) {
    throw new Error('REFUSING: a suite process tried to connect to ' + host + '. The suite may only talk to this machine (#601).');
  }
};

/* the prototype covers `new net.Socket().connect(...)`, which pg reaches; the module functions cover
   net.connect()/net.createConnection(), which the same call also reaches by a path that does not go through the prototype */
const proto = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) { check(args); return proto.apply(this, args); };
for (const name of ['connect', 'createConnection']) {
  const original = net[name];
  if (typeof original !== 'function' || original.__guarded) continue;
  const wrapped = function (...args) { check(args); return original.apply(this, args); };
  wrapped.__guarded = true;
  net[name] = wrapped;
}
