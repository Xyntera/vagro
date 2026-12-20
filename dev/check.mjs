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
/* the manifest carries its own inputs - the base it is measured from and the commit it is measured at - so "0 commits ahead"
   is a statement about a named pair rather than a line that might be empty for the wrong reason */
/* a ref is verified as a ref; a bare rev-parse echoes a name it does not know, and --verify still answers 0 for any well-formed
   sha that is not an object, so existence is asked with cat-file -e and the display form afterwards */
const exists = (ref) => { const r = spawnSync('git', ['cat-file', '-e', ref + '^{commit}'], { cwd: root }); return r.status === 0; };
const base = exists('origin/main') ? git('rev-parse', '--short', 'origin/main') : null;
const head = exists('HEAD') ? git('rev-parse', '--short', 'HEAD') : null;
if (ahead === null || !base || !head) console.log('tree: git could not answer (no origin/main or no HEAD here?) - the release manifest is unknown');
else if (dirty.length) console.log('tree: ' + dirty.length + ' uncommitted path' + (dirty.length === 1 ? '' : 's') + ' (' + dirty.join(', ') + '), ' + ahead + ' commit' + (ahead === '1' ? '' : 's') + ' ahead of ' + base + ' at ' + head + ' - this release contains more than HEAD');
else console.log('tree: clean, ' + ahead + ' commit' + (ahead === '1' ? '' : 's') + ' ahead of ' + base + ' at ' + head);
if (strict && (dirty.length || ahead === null || !base || !head)) { console.error('FAIL the deploy path is strict and the release manifest is not complete (dirty paths: ' + dirty.length + ', base: ' + (base || 'unresolved') + ', head: ' + (head || 'unresolved') + '), so the release cannot be described'); process.exit(1); }
process.exit(t.status === null ? 1 : t.status);
