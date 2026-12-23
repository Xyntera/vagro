/* query-accessor.js - the one place a store query function is handed to a caller.

   WHY THIS IS A MODULE AND NOT A LINE. `store.pruneQuery` is the only store method ever passed around as a function value, and it was
   written as `(q) => pool.query(q)`. Every caller sent a statement, so nobody noticed - until the daily snapshot sent
   `INSERT INTO backup_snapshots (day, bytes, gz) VALUES ($1, $2, $3)` and Postgres answered 42P02, "there is no parameter $1". The
   test written afterwards rebuilt the pattern inside itself instead of importing it, so it proved a copy while the shipped
   expression was guarded only by a text pin. Both halves are fixed the same way: there is one definition, and the test calls it. */
'use strict';

/* `run` is the raw query function (`(q, p) => pool.query(q, p)`). The accessor keeps the single-argument form working, because a
   caller with no parameters should not have to pass an empty list, and forwards the list when there is one. */
function makeQueryAccessor(run) {
  return (q, params) => (params === undefined ? run(q) : run(q, params));
}

module.exports = { makeQueryAccessor };
