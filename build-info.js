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

module.exports = { readBuild };
