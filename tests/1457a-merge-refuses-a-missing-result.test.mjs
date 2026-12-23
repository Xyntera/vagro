/* #1457 A MISSING RESULT IS NEVER A PASS - the merge step, and the rule the message-verb check taught.

   On 23 Dec 2026 a poll loop read the GitHub suite check, printed its answer, and the merge call underneath it did not consume
   that answer: PR #870 merged with the suite check red. The only reason it was noticed is that the red happened to be about
   fixtures. A green CI on the same path would have deleted the evidence that the merge was unconditional.

   TWO PLACES, ONE DEFECT: the message-verb check exited 0 on a commit it could not read, and the merge ran after a poll whose
   result nobody read. Both took "no answer" as "fine".

   THE FIXTURES ARE CAPTURES, not retyped shapes: each file under tests/fixtures/check-runs-*.json is a real
   /commits/<sha>/check-runs response, trimmed to the fields the rule reads. The success one is e2a3f193, the failed one is
   478c2c89 - the run this test exists because of.

   THE SCRIPT IS DRIVEN, not inspected, and it is driven hermetically: merge-pr.sh takes its API base from $API, and curl reads a
   file:// URL, so each case runs the shipped script end to end against a captured response with no network and no mock of the
   script's own logic.

   A RED HERE MEANS: the merge went through on a result that was missing, pending, unreadable or failed - or it stopped refusing
   when the response could not be parsed at all. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const script = join(root, 'ops/deploy/merge-pr.sh');
const fixture = (name) => join(here, 'fixtures', name);

/* drive the shipped script against a captured response served from a file:// API root */
const dir = join('/tmp', 'merge-pr-' + process.pid);
const sha = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
const serve = (body) => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'commits', sha), { recursive: true });
  mkdirSync(join(dir, 'pulls'), { recursive: true });
  /* #1463 the script reads the PR before the PUT now, so every case serves an open, unmerged one */
  writeFileSync(join(dir, 'pulls', '870'), JSON.stringify({ state: 'open', merged: false }));
  writeFileSync(join(dir, 'commits', sha, 'check-runs'), body);
};
const merge = (body) => {
  serve(body);
  try {
    return { code: 0, out: execFileSync('bash', [script, '870', sha], {
      cwd: root, encoding: 'utf8',
      /* a named environment, not an inherited one: #601 refuses a test that spawns with the shell's environment, and it is right
         to - this one needs PATH and three values, and has no business carrying DATABASE_URL into anything */
      env: { PATH: process.env.PATH, HOME: process.env.HOME, API: 'file://' + dir, GH_TOKEN: 'x', WAIT_SECONDS: '8' },
    }) };
  } catch (e) {
    return { code: e.status === undefined ? 1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

/* the rule itself, on the captures */
const verdict = (body) => execFileSync('jq', ['-r', '-f', join(root, 'ops/deploy/check-verdict.jq')], { input: body, encoding: 'utf8' }).trim();
assert.equal(verdict(readFileSync(fixture('check-runs-success.json'), 'utf8')), 'success');
assert.match(verdict(readFileSync(fixture('check-runs-failed.json'), 'utf8')), /^failed:/);
assert.equal(verdict('{"check_runs":[]}'), 'none', 'no check runs is its own answer, not an empty string');

/* NOTHING MERGED: no suite check reported for this commit */
{
  const r = merge('{"check_runs":[]}');
  assert.equal(r.code, 1, 'a missing suite check blocks: ' + r.out.trim());
  assert.match(r.out, /no suite check reported .* NOT a pass: nothing merged/);
}

/* NOTHING MERGED: the check did not pass */
{
  const r = merge(readFileSync(fixture('check-runs-failed.json'), 'utf8'));
  assert.equal(r.code, 1, 'a failed suite check blocks: ' + r.out.trim());
  assert.match(r.out, /did not pass \(failed:/);
}

/* NOTHING MERGED: the response could not be parsed at all - an unreadable answer is not a pass either */
{
  const r = merge('<html>502 Bad Gateway</html>');
  assert.equal(r.code, 1, 'an unreadable response blocks: ' + r.out.trim());
  assert.match(r.out, /could not be read, so there is no result to merge on/);
}

/* NOTHING MERGED: an empty body - the reviewer's case, and the one this test was missing. A regression here would ship green. */
{
  const r = merge('');
  assert.equal(r.code, 1, 'an empty body blocks: ' + r.out.trim());
  assert.match(r.out, /could not be read, so there is no result to merge on/);
}

/* NOTHING MERGED: a null body, which parses as JSON and carries no check_runs at all */
{
  const r = merge('null');
  assert.equal(r.code, 1, 'a null body blocks: ' + r.out.trim());
  assert.match(r.out, /API refused the request/);
}

/* NOTHING MERGED, AND THE WORDS POINT AT THE CREDENTIAL, NOT AT CI: an API error is not "the workflow did not run" */
{
  const r = merge('{"message":"Bad credentials","documentation_url":"https://docs.github.com"}');
  assert.equal(r.code, 1, 'an API error blocks: ' + r.out.trim());
  assert.match(r.out, /API refused the request for .* \(Bad credentials\) - the workflow may be fine and the credential may not be/);
  assert.doesNotMatch(r.out, /the workflow did not run/, 'and does not blame the workflow for a bad token');
}

/* NOTHING MERGED: a run that never finishes is a timeout, and it says so rather than reporting a verdict */
{
  const r = merge('{"check_runs":[{"name":"suite","status":"in_progress","conclusion":null,"app":{"slug":"github-actions"}}]}');
  assert.equal(r.code, 1, 'a pending check blocks after the wait: ' + r.out.trim());
  assert.match(r.out, /still pending after 8s\. This is a timeout, not a verdict/);
}

/* AND THE GATE DOES OPEN: on a success the script goes on to merge, which is where the file:// API refuses a PUT. Reaching that
   refusal is the proof that the verdict was read and accepted - not that a merge happened. */
{
  const r = merge(readFileSync(fixture('check-runs-success.json'), 'utf8'));
  assert.match(r.out, /suite check for .*: success/);
  assert.match(r.out, /refused the merge/, 'past the verdict and into the merge call: ' + r.out.trim());
}

/* the merge names the sha, so GitHub refuses a merge whose head moved while this was waiting */
{
  const s = readFileSync(script, 'utf8');
  assert.match(s, /--arg sha "\$SHA" '\{merge_method:"merge",sha:\$sha\}'/, 'the merge is pinned to the sha the suite ran on');
  assert.match(s, /set -uo pipefail/);
}

rmSync(dir, { recursive: true, force: true });
console.log('merge refuses a missing result: ok');
