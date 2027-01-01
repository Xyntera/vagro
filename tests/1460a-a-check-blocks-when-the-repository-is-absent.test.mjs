/* #1460 RULES THAT JUDGE TEXT FAIL; RULES THAT RUN THE ARTIFACT AGAINST THE ABSENCE CASE HOLD.

   Three times on 23 December a check was green locally and wrong everywhere else, and each time the cause was the same: the artifact
   could not see what it was checking and reported success anyway.
     - tests/1456zh named a fixture commit that existed only in the author's clone;
     - the message-verb check ran inside the gate's `git archive`, could not read its commit, and exited 0;
     - tests/1458c read `git rev-parse HEAD` in the same export.

   A rule that judges text cannot catch this class - it has to decide which code is wrong, and that is intent, which is not in the
   text. This rule asks a behavioural question instead: **does the artifact block when the repository is absent?** No judgement of
   style, no allowlist of shapes, just: run it where there is no .git and no VAGRO_GIT_REPO, and require it to fail in its own words.

   THE TABLE IS HAND-MAINTAINED AND THE GREP KEEPS IT HONEST: every file under tests/ or ops/ that invokes git must appear either in
   TABLE (and be run) or in EXEMPT (with a reason). The grep only enumerates - it does not judge - so it cannot be fooled by syntax.

   A RED HERE MEANS: an artifact went back to passing when it cannot see what it is checking, or a new artifact started reading git
   history without being covered. */
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const dir = mkdtempSync(join(tmpdir(), 'absence-'));
const manifest = join(dir, 'preload.json');
writeFileSync(manifest, JSON.stringify({ built_from: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef', chunks: [] }));

/* no .git anywhere above the temporary directory, and VAGRO_GIT_REPO deliberately unset */
const absent = (cmd, args) => {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  try {
    return { code: 0, out: execFileSync(cmd, args, { cwd: dir, encoding: 'utf8', env }) };
  } catch (e) {
    return { code: e.status === undefined ? 1 : e.status, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

/* the artifacts that read git history, and what each says when it cannot */
const TABLE = [
  { artifact: 'ops/deploy/commit-message-check.sh', run: () => absent('bash', [join(root, 'ops/deploy/commit-message-check.sh'), 'HEAD']), words: /CANNOT READ/ },
  /* the tree sha differs from the manifest's, so the equality branch cannot answer for it: the script has to ask the repository,
     and there is none */
  { artifact: 'ops/deploy/built-from-check.sh', run: () => absent('bash', [join(root, 'ops/deploy/built-from-check.sh'), manifest, 'cafebabecafebabecafebabecafebabecafebabe']), words: /is not an ancestor|names no commit/ },
  { artifact: 'tests/1456zh-a-commit-message-matches-its-stat.test.mjs', run: () => { const t = join(dir, 'zh'); mkdirSync(t, { recursive: true }); copyFileSync(join(here, '1456zh-a-commit-message-matches-its-stat.test.mjs'), join(t, 'zh.test.mjs')); return absent(process.execPath, [join(t, 'zh.test.mjs')]); }, words: /not a git repository|must be readable/ },
  { artifact: 'tests/1458c-built-from-names-this-tree.test.mjs', run: () => { const t = join(dir, 'tests'); mkdirSync(t, { recursive: true }); copyFileSync(join(here, '1458c-built-from-names-this-tree.test.mjs'), join(t, '1458c.test.mjs')); return absent(process.execPath, [join(t, '1458c.test.mjs')]); }, words: /not a git repository/ },
];

for (const { artifact, run, words } of TABLE) {
  const r = run();
  assert.notEqual(r.code, 0, artifact + ' must fail where there is no repository: ' + r.out.slice(0, 300));
  assert.match(r.out, words, artifact + ' must say so in its own words, not just exit non-zero: ' + r.out.slice(0, 300));
}

/* files that invoke git and are NOT run above, each with the reason it does not need to be */
const EXEMPT = {
  'ops/deploy/deploy-pr.sh': 'the gate itself: it runs in the clone, and its git failures block the release',
  'ops/deploy/deploy-tail.sh': 'the merge-and-deploy half: same, and it fails the release rather than passing',
  'ops/deploy/liveness.sh': 'given a sha and a served bundle; it reads the deployed tree, not the local one',
  'ops/deploy/tree-assert.sh': 'compares two shas inside the repository it is handed, and fails loudly',
  'ops/deploy/deploy-sha.sh': 'deploys an already-merged sha from the clone; a git failure stops the deploy rather than passing it',
  'ops/deploy/deploy-all.sh': 'the entry point that runs the gate in the clone; a git failure there stops the release rather than passing it',
  'tests/1467a-merges-without-a-green-suite.test.mjs': 'drives merge-audit.mjs against VAGRO_GIT_REPO and asserts every listed merge carries its marker; it fails loudly when the repository cannot be read',
  'dev/check.mjs': 'the local dev check: it warns and exits 0 without a repository unless VAGRO_GATE_STRICT=1, which is the documented behaviour for a developer command rather than a gate artifact. If npm run check ever becomes the gate, this exemption becomes a hole - it is safe only while the gate is ops/deploy',
  'ops/deploy/merge-audit.mjs': 'it does not block without a repository: it writes count=null with a note saying it was not measured, and health serves that null rather than a zero. The block would be pointless here - the audit is a record, not a gate',
  'ops/deploy/suite.sh': 'the suite runner: it reads HEAD only to name the artifact gate-<sha>.json, and falls back to an empty sha rather than failing. Safe because merge-pr refuses an artifact whose sha does not match the head',
  'ops/deploy/preload-manifest.mjs': 'safe because liveness.sh refuses a manifest without built_from (manifest-has-no-built_from, liveness.sh:57): it writes built_from=unknown rather than blocking, tests/1424y pins that deliberately, and if liveness ever stops checking it this exemption becomes a hole - which is why the dependency is named here',
  'tests/1424y-liveness-proves-the-served-bundle.test.mjs': 'drives liveness.sh with a fixture bundle; its git use is inside the script it drives',
  'tests/1424y-preload-manifest.test.mjs': 'drives preload-manifest.mjs in a temp repo it creates itself',
  'tests/487-gate-bundle.test.mjs': 'drives the gate functions in the repository the suite runs in',
  'tests/collect-city-mismatch.test.mjs': 'reads a committed file at a sha; it asserts the sha resolves and fails if it does not',
  'tests/tree-assert.test.mjs': 'drives tree-assert.sh with real shas and asserts both directions',
  'ops/deploy/push.sh': 'the developer push entry point: it refuses a main destination before git is invoked, and with no repository it dies at git rev-parse --show-toplevel with a non-zero exit rather than passing. It is never run by the app, the gate or a route - only by the builder',
  'tests/1460a-a-check-blocks-when-the-repository-is-absent.test.mjs': 'this file: it is the rule',
  'tests/1614-helpers-resolve-one-clone.test.mjs': 'reads the HEAD of the clone the deploy helpers resolve to, and only when that path exists on the machine - on a runner it has no repository to read and says so rather than passing as if it had checked. Its portable half is a text rule about the helpers, not a git call',
};

/* the enumeration: every file that invokes git, and nothing silently outside the two lists.
   #1464 a shell grep inside a JS string was two languages of quoting stacked, and it broke on its own pattern. The scan is a JS walk
   and a JS regex now, which is one language and cannot be quoted wrong. */
{
  const { readdirSync, statSync } = await import('node:fs');
  const CALL = /(execFileSync\(\s*['"]git|execSync\(\s*['"]git|spawnSync\(\s*['"]git|spawn\(\s*['"]git|git -C |git rev-parse|git show |git cat-file|git diff|git merge-base|git rev-list|git ls-files|git hash-object|git fetch|git symbolic-ref|sh -c .git |\$\(git |['"`]git status|['"`]git log |['"`]git archive)/;
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    if (e.name === 'node_modules' || e.name === '.git') return [];
    const full = join(d, e.name);
    if (e.isDirectory()) return walk(full);
    if (!/\.(mjs|sh|js)$/.test(e.name)) return [];
    return [full];
  });
  const files = ['tests', 'ops', 'dev'].flatMap((d) => { try { return walk(join(root, d)); } catch { return []; } })
    .filter((f) => CALL.test(readFileSync(f, 'utf8')))
    .map((f) => f.slice(root.length + 1)).sort();
  const covered = new Set([...TABLE.map((t) => t.artifact), ...Object.keys(EXEMPT)]);
  const missing = files.filter((f) => !covered.has(f));
  assert.deepEqual(missing, [], 'these invoke git and are in neither the table nor the exempt list: ' + missing.join(', '));
  assert.ok(files.length >= 6, 'the scan found the artifacts it is supposed to enumerate: ' + files.length + ' (' + files.join(', ') + ')');
}

rmSync(dir, { recursive: true, force: true });
console.log('a check blocks when the repository is absent: ok');
