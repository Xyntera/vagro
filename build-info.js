/* #1458 WHAT IS DEPLOYED, READABLE BY ANYONE.
   On 23 Dec the only way to know which commit was live was `ops/deploy/liveness.sh`, which fetches the page, reads the bundle and
   compares it to a sha the caller already had. A check whose answer can only be read by the thing that produced it is not a check -
   it is the same defect as a test fixture that names a commit only its author can resolve. `/api/health` carried no build
   identifier at all, so the reviewer, a monitor, or a person with a browser had to take a report's word for what was running.

   THE BUILD ALREADY RECORDS ITSELF: the bundle writes `public/dist/preload.json` with the commit it was built from, the time, and
   the chunks the page preloads. This reads that file rather than inventing a second source of truth, because two sources of truth
   for "what is deployed" is how they come to disagree.

   THE FIELD RULE, the same one `/api/people` and `/api/health` follow: every field exists on every branch, and a field that cannot
   be measured says so in its own words rather than reporting a number. `builtFrom: null` is "this file could not be read", which is
   NOT "nothing is deployed" - the note says that, so a dashboard at 3am cannot read a null as a healthy unknown. */
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { str } = require('./safe-read'); /* #1424zh every read of an unknown error's property goes through the guarded reader: a getter that throws would throw inside the path that exists to report a missing manifest */

const REL = 'public/dist/preload.json';

function readBuild(dir = __dirname) {
  try {
    const p = JSON.parse(readFileSync(join(dir, REL), 'utf8'));
    /* #1458 THE PATH BETWEEN "readable" AND "unreadable": a manifest that parses and carries no built_from. It fell through to the
       ordinary note, so `builtFrom: null` arrived with reassurance next to it - the exact reading the note exists to prevent. */
    if (!p || typeof p.built_from !== 'string' || !p.built_from) {
      return {
        builtFrom: null,
        builtAt: typeof p.builtAt === 'string' ? p.builtAt : (typeof p.built_at === 'string' ? p.built_at : null),
        chunks: Array.isArray(p.chunks) ? p.chunks.filter((c) => typeof c === 'string') : null,
        source: REL,
        note: `${REL} carries no built_from, so which commit produced this bundle is NOT MEASURED here - this is not a claim that nothing is deployed`,
      };
    }
    return {
      builtFrom: typeof p.built_from === 'string' && p.built_from ? p.built_from : null,
      builtAt: typeof p.built_at === 'string' && p.built_at ? p.built_at : null,
      chunks: Array.isArray(p.chunks) ? p.chunks.filter((c) => typeof c === 'string') : null,
      source: REL,
      note: 'builtFrom is the commit the bundle was built from, which is one commit behind the dist commit that carried it; chunks are the ones the page preloads, in order',
    };
  } catch (e) {
    return {
      builtFrom: null,
      builtAt: null,
      chunks: null,
      source: null,
      note: `${REL} could not be read (${str(e, 'code') || 'no-code'}), so the build is not measured here - this is not a claim that nothing is deployed`,
    };
  }
}

/* #1467 MERGES WITHOUT A GREEN SUITE, read from the audit the build writes. Always an object, always a number or an explicit null with
   its own note: a missing field would read as "nothing to report", and that is the shape of the bug this build keeps meeting. */
function readMergeAudit(dir = __dirname) {
  try {
    const a = JSON.parse(readFileSync(join(dir, 'public/dist/merge-audit.json'), 'utf8'));
    return {
      count: typeof a.count === 'number' ? a.count : null,
      /* #1516 the headline is the debt, and it is a separate name from the total: `unproven` is merges whose proof is missing,
         `provable` is how many could be checked by their artifact at all. A reader that sees only `count` cannot tell an unchecked
         history from a proven one. */
      unproven: typeof a.unproven === 'number' ? a.unproven : null,
      provable: typeof a.provable === 'number' ? a.provable : null,
      newestUnprovenSha: a.newestUnprovenSha || null, /* #1462g the newest merge the count includes, so the number is readable alone */
      oldestUnprovenAt: a.oldestUnprovenAt || null,
      newestUnprovenAt: a.newestUnprovenAt || null,
      /* #1462u NOT TRUNCATED. `slice(0, 20)` beside a full `count` would have read "count 21" with twenty entries and said nothing -
         the exact defect the count's companion field was added to prevent, five merges away. The file is written by our own gate and
         is small; a reader that needs a page can ask for one. */
      merges: Array.isArray(a.merges) ? a.merges : [],
      /* #1504 how many merges carried a green local gate, so the zero above is readable as "all of them were gated" rather than as
         "nothing was measured" */
      locallyGated: typeof a.locallyGated === 'number' ? a.locallyGated : null,
      note: a.note || null,
    };
  } catch (e) {
    return { count: null, unproven: null, provable: null, newestUnprovenSha: null, oldestUnprovenAt: null, newestUnprovenAt: null, merges: [], note: `merge-audit.json could not be read (${str(e, 'code') || 'no-code'}), so merges without a green suite were NOT measured here` };
  }
}

module.exports = { readBuild, readMergeAudit };
