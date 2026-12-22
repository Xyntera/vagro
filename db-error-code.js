'use strict';

/* #1424zg /api/health is unauthenticated and it carries the DM purge state, so the purge's last failure must not be a driver
   message: those name tables, columns and constraints. What goes on the wire is a code from a fixed vocabulary, which is what an
   operator actually needs (permission? timeout? no table?) and tells an anonymous reader nothing about the schema. The message
   itself stays in the log line, where only the operator reads it. */
function dbErrorCode(e) {
  const raw = e && e.code;
  const code = typeof raw === 'string' ? raw : ''; /* a non-string code is not a SQLSTATE, and String() on an object whose toString throws would throw inside an error path */
  if (code === '57014') return 'timeout';                       /* query_canceled: statement_timeout, or a cancelled query */
  if (code === '42P01') return 'no-table';                      /* undefined_table */
  if (code === '42501' || code === '28000' || code === '28P01') return 'permission';
  if (code === '53300' || code === '57P03') return 'unavailable'; /* too_many_connections, cannot_connect_now: the server is there and refusing */
  if (code === '40001' || code === '40P01') return 'conflict';  /* serialization_failure, deadlock_detected */
  if (/^08/.test(code)) return 'unreachable';                   /* connection exception class: 08006 connection_failure, 08001 cannot_connect */
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return 'timeout';
  return 'other';
}

module.exports = { dbErrorCode };
