'use strict';

/* #1424zg /api/health is unauthenticated and it carries the DM purge state, so the purge's last failure must not be a driver
   message: those name tables, columns and constraints. What goes on the wire is a code from a fixed vocabulary, which is what an
   operator actually needs (permission? timeout? no table?) and tells an anonymous reader nothing about the schema. The message
   itself stays in the log line, where only the operator reads it. */
function dbErrorCode(e) {
  /* READING THE ERROR MUST NOT THROW. A code or a message that is not a string is not a code or a message, and a property that
     throws on access (a proxy, a getter, an object whose toString blows up) would throw inside an error path - which on the
     presence path sets `counted` and then never releases, the exact permanent pin this module has already had twice. */
  let raw = '', rawMsg = '';
  try { raw = e && e.code; } catch { raw = ''; }          /* separately, so a hostile message cannot discard a good code */
  try { rawMsg = e && e.message; } catch { rawMsg = ''; }
  const code = typeof raw === 'string' ? raw : '';
  if (code === '57014') return 'timeout';                       /* query_canceled: statement_timeout, or a cancelled query */
  if (code === '42P01') return 'no-table';                      /* undefined_table */
  if (code === '42501' || code === '28000' || code === '28P01') return 'permission';
  if (code === '53300' || code === '57P03') return 'unavailable'; /* too_many_connections, cannot_connect_now: the server is there and refusing */
  if (code === '40001' || code === '40P01') return 'conflict';  /* serialization_failure, deadlock_detected */
  if (/^08/.test(code)) return 'unreachable';                   /* connection exception class: 08006 connection_failure, 08001 cannot_connect */
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return 'timeout';
  return 'other';
}

/* #1424zh a connect that cannot be established is now bounded at five seconds instead of waiting forever, which means it now
   REJECTS - and a rejection on a route that does not catch it reaches the request wrapper, which sends err.message. A database
   failover would therefore produce 400s carrying a Postgres string, the same disclosure shape as the DM purge message, on the path
   the bound was added to. A connect failure answers with a fixed sentence instead. */
const STORAGE_DOWN_MESSAGE = 'storage is unavailable, try again shortly';

function isStorageDown(e) {
  /* the same guard as dbErrorCode: reading an error must not throw, because a throw here lands inside a request's error path */
  let code = '', msg = '';
  try { const c = e && e.code; code = typeof c === 'string' ? c : ''; } catch { code = ''; }
  try { const m = e && e.message; msg = typeof m === 'string' ? m : ''; } catch { msg = ''; }
  if (/^08/.test(code)) return true;                                            /* connection exception class */
  if (code === '53300' || code === '57P01' || code === '57P03') return true;    /* too many clients, admin shutdown, cannot connect now */
  if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code)) return true;
  /* THE MESSAGE, NOT THE NAME. pg-pool produces two timeout shapes and neither carries a code: the queue wait throws a plain
     Error('timeout exceeded when trying to connect') with name Error, and the connect timeout replaces the message with
     'Connection terminated due to connection timeout'. Classifying on e.name === 'TimeoutError' missed both, which is how the
     player got 400 {"error":"timeout exceeded when trying to connect"} - the disclosure this whole file exists to prevent, from the
     bound that was added to prevent a hang. A message test catches both and needs no code. */
  if (/timeout/i.test(msg) && /connect/i.test(msg)) return true;
  return false;
}

module.exports = { dbErrorCode, isStorageDown, STORAGE_DOWN_MESSAGE };
