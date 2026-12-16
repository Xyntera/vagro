/* #601 no suite process may open a TCP connection to another machine, and no name resolution in a suite process may leave it.

   WHAT IS CHECKED, EXACTLY (this header used to say "any connection", which was more than the code did):
   - net.Socket.prototype.connect, net.connect and net.createConnection, by host name or address. Any host that is not this
     machine is refused synchronously, before the socket leaves.
   - a custom `lookup` passed to connect, wrapped so every address it returns must be local. Without this, a local name that
     resolves to a remote address would pass the host check and connect anyway.
   - dns.lookup, dns.promises.lookup and the resolve* family, so a name cannot be resolved out of the process even when no
     socket is opened.
   WHAT IS NOT CHECKED, so nobody believes otherwise: a dgram UDP send, a Worker thread (its own module realm, so these patches
   do not follow it), a child process started without NODE_OPTIONS carrying this file, and a unix socket path - which is local
   by definition. None of those is a route to the database, because pg goes through net.connect with a host name.

   THE COST WE ACCEPT, knowingly: the suite can no longer use a remote test database at all. Local-only is the definition of
   safe here, and a remote CI database is foreclosed by this file. That is the trade for closing the path that wrote four
   players to production. */
import net from 'node:net';
import dns from 'node:dns';
import dnsP from 'node:dns/promises';

const local = (h) => {
  const host = String(h == null ? '' : h).toLowerCase();
  if (!host || host === 'localhost' || host === '::1' || host === '0.0.0.0' || host === '::ffff:127.0.0.1') return true;
  return /^127\./.test(host);
};
const refuse = (what) => { throw new Error('REFUSING: a suite process tried to reach ' + what + '. The suite may only talk to this machine (#601).'); };

/* a custom lookup can turn an allowed name into a remote address, so it is wrapped rather than trusted */
const wrapLookup = (fn) => function (hostname, options, cb) {
  const done = (err, address, family) => {
    if (!err && address) {
      const list = Array.isArray(address) ? address : [{ address }];
      for (const a of list) { const ip = a && a.address ? a.address : a; if (!local(ip)) return cb(new Error('REFUSING: a suite process resolved ' + hostname + ' to ' + ip + '. The suite may only talk to this machine (#601).')); }
    }
    return cb(err, address, family);
  };
  return fn(hostname, options, done);
};

const prepare = (args) => {
  if (args[0] && typeof args[0] === 'object' && typeof args[0].lookup === 'function') {
    args[0] = { ...args[0], lookup: wrapLookup(args[0].lookup) };
  }
  return args;
};
const check = (args) => {
  let host;
  if (args[0] && typeof args[0] === 'object') host = args[0].host;
  else host = typeof args[1] === 'string' ? args[1] : 'localhost';
  if (!local(host)) refuse(host);
};

const proto = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) { check(args); return proto.apply(this, prepare(args)); };
for (const name of ['connect', 'createConnection']) {
  const original = net[name];
  if (typeof original !== 'function' || original.__guarded) continue;
  const wrapped = function (...args) { check(args); return original.apply(this, prepare(args)); };
  wrapped.__guarded = true;
  net[name] = wrapped;
}

const origLookup = dns.lookup;
dns.lookup = function lookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  if (!local(hostname)) return process.nextTick(() => cb(new Error('REFUSING: a suite process tried to resolve ' + hostname + '. The suite may only talk to this machine (#601).')));
  return origLookup.call(this, hostname, options, cb);
};
const origPLookup = dnsP.lookup;
dnsP.lookup = async function lookup(hostname, options) { if (!local(hostname)) refuse(hostname); return origPLookup.call(this, hostname, options); };
for (const m of ['resolve4', 'resolve6', 'resolveTxt', 'resolveAny', 'resolveCname', 'resolveMx', 'resolveNs', 'resolveSrv', 'resolvePtr']) {
  const original = dnsP[m];
  if (typeof original !== 'function') continue;
  dnsP[m] = async function (hostname, ...rest) { if (!local(hostname)) refuse(hostname); return original.call(this, hostname, ...rest); };
}
