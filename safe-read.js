/* safe-read.js - reading an unknown object's properties without the read itself being able to throw.

   WHY THIS EXISTS AS ITS OWN FILE. Three times today a guard that looked right had a path that threw: a `typeof` on `code` while
   `String()` was called on `message`; then a `typeof` on `message` while `name` was read bare; then a handler that read
   `err.message` in three places while the classifier guarded it. Each fix was correct and each one left the same shape one line
   over, because the property read is the thing that throws and a `typeof` around a value that has already been read cannot help.

   A property that throws on access - a proxy, a getter, an object with a hostile prototype - throws from inside the error path,
   which is the worst place for it: on the presence path it sets `counted` and never releases, and in a request handler it makes
   the handler that answers errors throw. So every read of an unknown object's `code`, `message` or `name` in the error path goes
   through here, and the rule is one line: a value that is not a string is not a string. */
'use strict';

/* the property, if it is a string; otherwise the empty string. Never throws. */
function str(o, prop) {
  try {
    const v = o == null ? undefined : o[prop];
    return typeof v === 'string' ? v : '';
  } catch {
    return '';
  }
}

/* something to put in a log line when the object may be hostile: its message, else its name, else a fixed phrase. Never throws. */
function describe(e) {
  const m = str(e, 'message');
  if (m) return m;
  const n = str(e, 'name');
  if (n) return n;
  try { return typeof e === 'string' ? e : 'an error with nothing readable on it'; } catch { return 'an error with nothing readable on it'; }
}

module.exports = { str, describe };
