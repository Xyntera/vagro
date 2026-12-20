// npm run check: syntax-check every public/*.js as an ES module, then run node --test. Exits non-zero on any failure.
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const files = readdirSync(pub).filter(f => f.endsWith('.js')).sort();
let bad = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(join(pub, f)), encoding: 'utf8' });
  if (r.status !== 0) { bad++; console.error('FAIL ' + f + '\n' + (r.stderr || '')); }
}
console.log(`syntax: ${files.length - bad}/${files.length} files OK`);
if (bad) process.exit(1);
/* #601 the committed way to run the suite is a way to reach production if it inherits the shell: this child gets no
   DATABASE_URL and the suite flag, so npm run check is safe by construction rather than by the caller's memory. */
const suiteEnv = { ...process.env }; delete suiteEnv.DATABASE_URL; suiteEnv.NODE_OPTIONS = ((suiteEnv.NODE_OPTIONS || '') + ' --import ./tests/support/no-remote-db.mjs').trim();
const t = spawnSync(process.execPath, ['--test'], { cwd: root, stdio: 'inherit', env: suiteEnv }); /* the guard arrives through NODE_OPTIONS, once */
/* #1424j the gate's output is the release manifest, so anything that changes what ships is printed here rather than learned from
   git status afterwards. On 20 Dec a tree holding two unrelated changes was deployed as one commit: the pass count was the number
   in every report and nothing in the gate's output said the release contained more than the commit described. Non-fatal by default
   so it costs a developer nothing; fatal when the deploy path sets VAGRO_GATE_STRICT=1, because a release containing paths no
   commit describes must not leave the gate green. */
const git = (...a) => { const r = spawnSync('git', a, { cwd: root, encoding: 'utf8' }); return r.status === 0 ? (r.stdout || '').trim() : null; };
const ahead = git('rev-list', '--count', 'origin/main..HEAD');
const dirty = (git('status', '--porcelain') || '').split('\n').filter(Boolean).map(l => l.slice(3).trim());
const strict = process.env.VAGRO_GATE_STRICT === '1';
/* The manifest carries its own inputs - the base it is measured from, the commit it is measured at, when that base last moved,
   and whether the count is a count at all - because a manifest that cannot say those things is a line that looks like one.
   Three ways a ref can make this line lie, each answered here rather than trusted:
   1. A shallow clone only holds the commits it fetched, so rev-list counts a subset and a release forty commits ahead can print
      "0 commits ahead". When the repository is shallow the number is not a count and the line says so instead of printing it.
   2. A remote-tracking ref only moves on fetch. A stale origin/main over-reports, and a base someone else pushed past can read
      as 0 while the tree is a mix. The base's own commit date is printed so staleness is visible.
   3. A detached HEAD has a valid HEAD^{commit} and a working count, so a tree at an older commit prints "clean, 0 commits ahead"
      for a release that is not on main at all. A detached head is only accepted when the base is an ancestor of it - which is
      what a gate-made release is: main plus one commit. (Asking whether HEAD is an ancestor of the base is false for every such
      release and blocked a deploy on the first run of this check.)
   AND THE LIMIT OF ALL OF THIS: status --porcelain respects .gitignore, so anything ignored that the deploy copies changes the
   release without appearing here. "Anything that changes what ships is printed here" is true for tracked and untracked-unignored
   paths, and this comment is where that stops being true. The deploy re-prints the same values at build time and refuses if they
   moved, which is what makes the manifest a statement about the release rather than about a moment.
   A ref is verified as a ref; a bare rev-parse echoes a name it does not know, and --verify still answers 0 for any well-formed
   sha that is not an object, so existence is asked with cat-file -e and the display form afterwards. */
const exists = (ref) => { const r = spawnSync('git', ['cat-file', '-e', ref + '^{commit}'], { cwd: root }); return r.status === 0; };
const base = exists('origin/main') ? git('rev-parse', '--short', 'origin/main') : null;
const head = exists('HEAD') ? git('rev-parse', '--short', 'HEAD') : null;
const baseDate = base ? git('log', '-1', '--format=%cI', 'origin/main') : null;
const shallow = git('rev-parse', '--is-shallow-repository') === 'true';
const onBranch = !!git('symbolic-ref', '-q', 'HEAD');
/* the base must be an ancestor of HEAD: the release is main plus this commit. Asking it the other way round is false for every
   release this gate makes, because the gate commits onto a detached HEAD - it blocked a deploy on the first run of the check. */
const ancestor = (base && head) ? spawnSync('git', ['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], { cwd: root }).status === 0 : false;
const problems = [];
if (ahead === null || !base || !head) problems.push('git could not answer (no origin/main or no HEAD here?)');
if (shallow) problems.push('this is a shallow clone, so the commits-ahead count is not a count');
if (base && head && !onBranch && !ancestor) problems.push('HEAD is detached and ' + base + ' is not an ancestor of it, so this tree is not a release of main');
if (ahead === null || !base || !head) console.log('tree: the release manifest is unknown - ' + problems.join('; '));
else console.log('tree: ' + (dirty.length ? dirty.length + ' uncommitted path' + (dirty.length === 1 ? '' : 's') + ' (' + dirty.join(', ') + '), ' : 'clean, ') + (shallow ? 'commits ahead unknown (shallow clone)' : ahead + ' commit' + (ahead === '1' ? '' : 's') + ' ahead') + ' of ' + base + ' (last moved ' + (baseDate || 'unknown') + ') at ' + head + (onBranch ? '' : ' (detached' + (ancestor ? ', the base is an ancestor of it' : ', the base is NOT an ancestor of it') + ')') + (dirty.length ? ' - this release contains more than HEAD' : ''));
if (problems.length) console.log('tree: WARNING ' + problems.join('; '));
if (strict && (dirty.length || problems.length)) { console.error('FAIL the deploy path is strict and the release manifest is not complete: ' + (problems.concat(dirty.length ? [dirty.length + ' uncommitted path(s)'] : []).join('; '))); process.exit(1); }
process.exit(t.status === null ? 1 : t.status);
