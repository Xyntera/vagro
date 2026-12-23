/* #1462r THE AFTER-THE-FACT CHECK, as something that runs.

   A CDP driver has to remember to call markTarget (lib/cdp.mjs); nothing in this repository can make it. The only reliable check is
   the row: after a run, no unmarked account may have a headless user agent. This prints the count and exits non-zero when it is not
   zero, so it can be a step rather than a sentence in a document.

     DATABASE_URL=... node ops/rig/unmarked-check.mjs
     node ops/rig/unmarked-check.mjs --print-sql     # the query alone, no connection

   Exit 0: zero unmarked headless accounts. Exit 1: at least one, and it prints the rows. Exit 2: no DATABASE_URL. */
/* #1462z IT ANSWERS FOR THIS RUN, NOT FOR THE DATABASE. Without a lower bound it asks "is there any unmarked headless account",
   so a row from an earlier driver fails every later run until someone cleans it by hand - the cleanup task the failure message
   disclaims - and it names this driver for a row that may predate it. A true number attached to the wrong subject is the same
   defect as a count without its commit. */
/* #1462ac ONE CLOCK, NOT TWO. RUN_START came from the sandbox clock and was compared with the database's joined_at, so clock skew
   decided the answer - and a slow sandbox clock excluded this run's rows, which is a false PASS. The window is now measured on the
   database's own now(): the run's wall duration plus a two-minute grace, so skew can only include too much, which fails loudly. */
const RUN_MS = process.env.RUN_MS ? Number(process.env.RUN_MS) : null;
const SQL = `SELECT id, name, joined_at, ua FROM players
  WHERE test_marker IS NULL AND coalesce(ua,'') LIKE '%HeadlessChrome%'
    ${RUN_MS ? "AND joined_at >= now() - (($1::bigint + 120000) * interval '1 millisecond')" : ''}
  ORDER BY joined_at DESC LIMIT 50`;
const PARAMS = RUN_MS ? [RUN_MS] : [];

export { SQL };

/* #1462r ONLY WHEN RUN, NEVER ON IMPORT. A rig script that calls process.exit at import time kills any test runner that walks
   ops/rig - which is exactly how this file first landed, and the gate went red with a blank failing-file list. */
const runDirectly = process.argv[1] && import.meta.url === 'file://' + process.argv[1];
if (!runDirectly) { /* imported: export the query and do nothing */ }
else if (process.argv.includes('--print-sql')) { console.log(SQL); process.exit(0); }
else await main();

async function main() {
const url = process.env.DATABASE_URL;
if (!url) { console.error('unmarked-check: no DATABASE_URL, so the check did not run'); process.exit(2); }

const { Client } = await import('pg');
const client = new Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
await client.connect();
try {
  const { rows } = await client.query(SQL, PARAMS);
  if (!rows.length) { console.log('unmarked-check: 0 unmarked headless accounts' + (RUN_MS ? ' joined during this run' : ' in the whole database')); process.exit(0); }
  console.error('unmarked-check: ' + rows.length + ' unmarked headless account(s) - a driver joined without calling markTarget:');
  for (const r of rows) console.error('  ' + r.id + ' ' + r.name + ' ' + r.joined_at.toISOString());
  process.exit(1);
} finally { await client.end(); }
}
