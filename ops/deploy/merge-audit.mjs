#!/usr/bin/env node
/* #1467 mergesWithoutGreenSuite, DERIVED FROM THE COMMITS RATHER THAN COUNTED BY ANYONE.

   GitHub Actions stopped on a billing failure on 23 December 2026 and merges continued through ops/deploy/merge-pr.sh --no-ci, each of
   which writes `CI-absent: true` into its merge commit body. A promise was made to the user on the strength of that: anything merged
   without a green CI run gets counted and shown on health.

   A COUNTER IS A CLAIM; THE COMMIT BODY IS A FACT. So this walks the merge commits in the repository and derives the number from them.
   It cannot drift from the history, because it is the history.

   ALWAYS PRESENT, ALWAYS A NUMBER: zero merges is `0`, not a missing field. A missing field reads as "nothing to report", which is the
   shape of the bug this whole build has been chasing.

   usage: node ops/deploy/merge-audit.mjs <out.json>   (run inside the repository, at build time) */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const out = process.argv[2];
const rev = process.argv[3] || 'HEAD'; /* the deployed sha, so the count is the history of what shipped, not of a branch */
if (!out) { console.error('usage: merge-audit.mjs <out.json> [rev]'); process.exit(2); }

let log = '';
try {
  log = execFileSync('git', ['log', rev, '--merges', '--format=%H%x1f%cI%x1f%s%x1f%b%x1e'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  /* a tree with no repository cannot answer, and saying so is the only honest output */
  writeFileSync(out, JSON.stringify({ newestUnprovenSha: null, count: null, merges: [], note: 'no git repository at build time, so merges without a green suite were not measured' }) + '\n');
  console.error('merge-audit: no git repository, wrote count=null');
  process.exit(0);
}

const merges = [];
for (const rec of log.split('\x1e')) {
  const t = rec.trim();
  if (!t) continue;
  const [sha, at, subject, body = ''] = t.split('\x1f');
  if (!/CI-absent:\s*true/.test(body)) continue;
  merges.push({ sha, at, subject: String(subject || '').slice(0, 120) });
}
merges.sort((a, b) => String(b.at).localeCompare(String(a.at)));
/* #1462g THE NUMBER SAYS WHAT IT COUNTS TO. "count 8" could be 8-as-merged-history or 8-as-a-head-that-predates the newest
   merge it lists, and telling them apart took a second fetch and a comparison. newestUnprovenSha is the newest merge the count
   includes, so a reader can compare it against the merge they are asking about without a second fetch.
   NOT the build's own sha: that made this file different in every commit, and the bundle check rightly refuses a shipped file
   that a fresh build of the same commit cannot reproduce. A field that identifies the build cannot live in the build. */
const payload = {
  newestUnprovenSha: merges.length ? merges[0].sha : null,
  count: merges.length,
  oldestUnprovenAt: merges.length ? merges[merges.length - 1].at : null,
  newestUnprovenAt: merges.length ? merges[0].at : null,
  merges,
  note: 'derived from merge commits whose body carries CI-absent: true; zero means no merge shipped without a green suite',
};
writeFileSync(out, JSON.stringify(payload) + '\n');
console.log(`merge audit: ${payload.count} merge(s) without a green suite`);
