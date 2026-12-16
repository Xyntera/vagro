/* #601 no suite process may open a TCP connection to another machine, and no name resolution in a suite process may leave it.

   WHAT IS CHECKED, AND WHAT WAS MEASURED FOR EACH SENTENCE BELOW. Where an API is asynchronous the refusal arrives through
   its error callback or rejected promise rather than as a throw, so "refused" below means the call fails with the REFUSING
   error, not that it throws:
   - net.Socket.prototype.connect, net.connect and net.createConnection, by host name or address: refused synchronously.
   - a custom `lookup` passed to connect: wrapped, so every address it returns must be local (measured: a lookup returning a
     remote address was allowed before this and is refused now).
   - dns.lookup in both call shapes, dns.promises.lookup, the whole resolve family on the callback form, the promise form and
     dns.Resolver.prototype (measured after this change: dns.resolve4, dns.resolveTxt, new dns.Resolver().resolve4,
     dns.promises.resolve4 and dns.promises.lookup all fail with REFUSING; at 1311 the callback half and the Resolver
     prototype reached the resolver, because only the promise half was patched).
   - dgram.send, by address: refused. A literal address never reaches dns, so this needed its own check (measured: 8.8.8.8:53
     left the process before this, and is refused after it). A name is caught by the patched dns.lookup as well.
   NOT CHECKED: a Worker thread (its own module realm, so these patches do not follow it - measured: the worker got a socket),
   and a child process started without NODE_OPTIONS carrying this file. A unix socket path is local by definition.

   THE COST WE ACCEPT, and it is wider than "no remote CI database": both guards test the NAME and neither resolves it, so any
   local database reached by a name - a compose service called `db`, host.docker.internal, a *.local machine name - is refused
   even though it is on this machine. Only a literal loopback address (localhost, 127.x, ::1) is allowed. That is the trade for
   closing the path that wrote four players to production, and it will bite the next person who runs a database in docker.

   */
import net from 'node:net';
import dbHost from '../../db-host.js'; /* the same definition of "this machine" the server's boot guard uses */
const { isLocalHost } = dbHost;
import dns from 'node:dns';
import dnsP from 'node:dns/promises';
import dgram from 'node:dgram';

const local = isLocalHost;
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

/* a UDP send to a literal address never touches dns, so it needs its own check (measured: 8.8.8.8:53 left the process) */
const origSend = dgram.Socket.prototype.send;
dgram.Socket.prototype.send = function send(...args) {
  /* only the forms that carry a destination are policed: send(msg, port, address[, cb]) and
     send(msg, offset, length, port, address[, cb]). A connected socket's send(msg[, cb]) carries none and must pass through
     untouched - an earlier version read args[2] as an address in every shape and broke that documented signature. */
  let address;
  if (typeof args[1] === 'number' && typeof args[2] === 'string') address = args[2];
  else if (typeof args[3] === 'number' && typeof args[4] === 'string') address = args[4];
  if (address && !local(address)) refuse(address);
  return origSend.apply(this, args);
};

const origLookup = dns.lookup;
dns.lookup = function lookup(hostname, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  if (!local(hostname)) return process.nextTick(() => cb(new Error('REFUSING: a suite process tried to resolve ' + hostname + '. The suite may only talk to this machine (#601).')));
  return origLookup.call(this, hostname, options, cb);
};
const origPLookup = dnsP.lookup;
dnsP.lookup = async function lookup(hostname, options) { if (!local(hostname)) refuse(hostname); return origPLookup.call(this, hostname, options); };
/* dns.promises.Resolver is a different class with its own prototype: patching dns.Resolver.prototype left it open, which made
   the header's sentence literally true and the hole still there. */
{
  const PR = dnsP.Resolver && dnsP.Resolver.prototype;
  if (PR) for (const m of ['resolve4', 'resolve6', 'resolveTxt', 'resolveAny', 'resolveCname', 'resolveMx', 'resolveNs', 'resolveSrv', 'resolvePtr', 'reverse', 'lookup']) {
    const onResolver = PR[m];
    if (typeof onResolver !== 'function') continue;
    PR[m] = async function (hostname, ...rest) { if (!local(hostname)) refuse(hostname); return onResolver.call(this, hostname, ...rest); };
  }
}
const RESOLVERS = ['resolve4', 'resolve6', 'resolveTxt', 'resolveAny', 'resolveCname', 'resolveMx', 'resolveNs', 'resolveSrv', 'resolvePtr', 'reverse'];
for (const m of RESOLVERS) {
  const promiseForm = dnsP[m];
  if (typeof promiseForm === 'function') dnsP[m] = async function (hostname, ...rest) { if (!local(hostname)) refuse(hostname); return promiseForm.call(this, hostname, ...rest); };
  const callbackForm = dns[m];
  if (typeof callbackForm === 'function') dns[m] = function (hostname, ...rest) { if (!local(hostname)) refuse(hostname); return callbackForm.call(this, hostname, ...rest); };
  const onResolver = dns.Resolver && dns.Resolver.prototype && dns.Resolver.prototype[m];
  if (typeof onResolver === 'function') dns.Resolver.prototype[m] = function (hostname, ...rest) { if (!local(hostname)) refuse(hostname); return onResolver.call(this, hostname, ...rest); };
}
