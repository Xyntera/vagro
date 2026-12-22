/* liveness.sh must FAIL for a commit whose bundle is not the one being served.

   WHY THIS EXISTS. The first version of the check normalised chunk names away and then compared the served app.js with the sha's
   app.js. Normalising erases the only signal that says WHICH build is on the wire, so every commit in history passed: the live
   manifest named c4d70944 while the served bundle was built from a later commit, and the check said PASS for both. A check that
   passes for every input is worse than no check, because it is quoted as proof.

   WHAT THIS PINS, against a fixture repository and a fixture web root rather than the real ones:
     - serving commit A's bundle and asking about A  -> PASS
     - serving commit A's bundle and asking about B  -> FAIL, because B's bundle is not what is served
   The second case is the one the old check got wrong. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = new URL('../ops/deploy/liveness.sh', import.meta.url).pathname;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const write = (p, s) => { mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, s); };

/* a fixture repo with two commits, each carrying its own bundle: A -> B, B changes source AND dist */
const repo = mkdtempSync(join(tmpdir(), 'liveness-repo-'));
git(repo, 'init', '-q'); git(repo, 'config', 'user.email', 't@t'); git(repo, 'config', 'user.name', 't');
const bundle = (tag) => `import "./chunk-${tag}.js";console.log("app ${tag}");`;
const manifest = (tag, from) => JSON.stringify({ chunks: [`chunk-${tag}.js`], built_from: from, built_at: '2026-12-22T00:00:00.000Z' });

write(join(repo, 'public/app.js'), '// source A\n');
write(join(repo, 'public/dist/app.js'), bundle('AAA'));
write(join(repo, 'public/dist/chunk-AAA.js'), '// chunk A\n');
const A = (() => { write(join(repo, 'public/dist/preload.json'), manifest('AAA', '0'.repeat(40))); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'A'); return git(repo, 'rev-parse', 'HEAD'); })();
write(join(repo, 'public/dist/preload.json'), manifest('AAA', A)); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'A2'); const A2 = git(repo, 'rev-parse', 'HEAD');

/* B is a REBUILD: the code is byte-identical, only the chunk names moved. That is the case the old check could not tell apart,
   because it normalised the names away and the two app.js files then compared equal. Nothing here changes source, so the
   "source changed after the build" check cannot be the one that catches it - the chunk-identity check has to. */
write(join(repo, 'public/dist/app.js'), bundle('BBB'));
write(join(repo, 'public/dist/chunk-BBB.js'), '// chunk B\n');
write(join(repo, 'public/dist/preload.json'), manifest('BBB', A2)); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'B'); const B = git(repo, 'rev-parse', 'HEAD');

/* a web root that serves the bundle COMMITTED AT A2 - i.e. the site is behind the repo, which is the case that matters */
const web = mkdtempSync(join(tmpdir(), 'liveness-web-'));
write(join(web, 'dist/app.js'), bundle('AAA'));
write(join(web, 'dist/preload.json'), manifest('AAA', A2));
const server = createServer((req, res) => {
  try { const body = readFileSync(join(web, req.url.replace(/^\//, ''))); res.writeHead(200); res.end(body); }
  catch { res.writeHead(404); res.end('nope'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const run = (sha) => new Promise((resolve) => {
  const env = { ...process.env, LIVENESS_REPO: repo };
  delete env.DATABASE_URL; /* nothing here touches a database, and a child that inherited one could reach the live one */
  delete env.NODE_OPTIONS; /* the suite's guard path is relative to the caller's cwd; this child has none of it */
  const p = spawn('bash', [SCRIPT, sha, base], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', code => resolve({ code, out: out.trim() }));
});

const servedA2 = await run(A2);
assert.equal(servedA2.code, 0, 'the served bundle IS A2: ' + servedA2.out);
assert.match(servedA2.out, /verdict=PASS$/, 'and the verdict says so');

const servedB = await run(B);
assert.equal(servedB.code, 1, 'the served bundle is NOT B, so asking about B must fail: ' + servedB.out);
assert.match(servedB.out, /verdict=FAIL reason=/, 'and the verdict names a reason rather than passing');

server.close();
console.log('liveness: passes for the bundle that is served, fails for the commit that is not');
