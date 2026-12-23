'use strict';

const { str } = require('./safe-read'); /* every read of an unknown object's code, message or name goes through one guarded reader */

/* #1424zg /api/health is unauthenticated and it carries the DM purge state, so the purge's last failure must not be a driver
   message: those name tables, columns and constraints. What goes on the wire is a code from a fixed vocabulary, which is what an
   operator actually needs (permission? timeout? no table?) and tells an anonymous reader nothing about the schema. The message
   itself stays in the log line, where only the operator reads it. */
function dbErrorCode(e) {
  /* READING THE ERROR MUST NOT THROW. A code or a message that is not a string is not a code or a message, and a property that
     throws on access (a proxy, a getter, an object whose toString blows up) would throw inside an error path - which on the
     presence path sets `counted` and then never releases, the exact permanent pin this module has already had twice. */
  const code = str(e, 'code');
  if (code === '57014') return 'timeout';                       /* query_canceled: statement_timeout, or a cancelled query */
  if (code === '42P01') return 'no-table';                      /* undefined_table */
  if (code === '42501' || code === '28000' || code === '28P01') return 'permission';
  /* #1446 A 42 THAT IS NOT 42P01 IS A BUG IN OUR SQL, and it used to say 'other'. 42P02 undefined_parameter, 42703 undefined_column,
     42601 syntax_error, 42883 undefined_function - the class that says "a statement is wrong", which is what the daily snapshot hit
     when a wrapper dropped its parameter list and the only clue on the wire was the word `other`. It sits AFTER the permission line
     because 42501 is class 42 as well and 'permission' is the more useful answer. Still a class, never a message: no table name, no
     column, no query text. */
  if (/^42/.test(code)) return 'sql-error';
  if (code === '53300' || code === '57P03') return 'unavailable'; /* too_many_connections, cannot_connect_now: the server is there and refusing */
  if (code === '40001' || code === '40P01') return 'conflict';  /* serialization_failure, deadlock_detected */
  if (/^08/.test(code)) return 'unreachable';                   /* connection exception class: 08006 connection_failure, 08001 cannot_connect */
  const name = str(e, 'name');
  if (name === 'TimeoutError' || name === 'AbortError') return 'timeout';
  return 'other';
}

/* #1424zh a connect that cannot be established is now bounded at five seconds instead of waiting forever, which means it now
   REJECTS - and a rejection on a route that does not catch it reaches the request wrapper, which sends err.message. A database
   failover would therefore produce 400s carrying a Postgres string, the same disclosure shape as the DM purge message, on the path
   the bound was added to. A connect failure answers with a fixed sentence instead. */
const STORAGE_DOWN_MESSAGE = 'storage is unavailable, try again shortly';

function isStorageDown(e) {
  /* the same guarded reads as dbErrorCode, for the same reason: a throw here lands inside a request's error path */
  const code = str(e, 'code');
  const msg = str(e, 'message');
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
