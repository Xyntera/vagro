/* The gate proves the bundle it commits is the bundle a fresh build of that commit produces.

   Main, 4:21am: "make deploy-pr.sh rebuild public/dist and diff it against the committed bundle, failing the gate when they
   differ. A clean tree is not evidence that the bundle matches the source, and a stale dist is the one failure that ships
   silently and looks like a feature that did not deploy."

   The diff only means something if the build is reproducible, and it was not: esbuild's chunk hash includes the chunk's path,
   so the gate's random mktemp staging directory produced different chunk names for identical source. Measured before this
   change: two builds of the same tree under two mktemp dirs differed in 26 chunk names, and two builds under one fixed path
   were byte-identical. So the staging path is fixed, both the build and the verification go through one implementation, and
   the verification can actually fail. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sh = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');

/* one implementation of the build, used by both the gate's build and the verification */
assert.match(sh, /^build_tree\(\) \{/m, 'there is one build function');
assert.match(sh, /build_tree "\$B\/public"/, 'the gate builds through it');
assert.match(sh, /build_tree "\$V\/public"/, 'and so does the verification');

/* the staging path is fixed, because a random one makes the bundle unreproducible and the diff meaningless */
assert.match(sh, /local B=\/tmp\/vagro-build-\$\$/, 'the build stages at a fixed per-run path');
assert.match(sh, /local V=\/tmp\/vagro-build-\$\$/, 'and the verification uses that same path, because the hash depends on it');
assert.ok(!/vagro-build"(\s|$)/m.test(sh), 'no shared path without a per-run suffix, which two concurrent runs would clobber');
assert.ok(!/mktemp -d \/tmp\/vbuild/.test(sh), 'and no longer at a random one');
assert.ok(!/local V=\/tmp\/vagro-verify/.test(sh), 'nor staged at a second fixed path, which fails the diff against its own directory');
assert.match(sh, /chunk hash includes the chunk's path/, 'with the reason written down, so nobody restores mktemp for tidiness');

/* the verification exists, runs on the commit, and blocks */
assert.match(sh, /^verify_dist\(\) \{/m, 'there is a verification');
assert.match(sh, /git archive HEAD public \| tar -x -C "\$V"/, 'it builds the committed tree, not the working copy');
/* #1424y the manifest is excluded from the byte diff and compared structurally instead: it carries built_from and built_at, which
   are facts about the run - the committed one was written on the source commit, the fresh one on the dist commit seconds later -
   so they are supposed to differ. The chunk list is the part that must match, and a stale or hand-edited one still blocks. */
assert.match(sh, /diff -rq -x preload\.json "\$V\/public\/dist" public\/dist/, 'and diffs it against the committed bundle, except the manifest');
assert.match(sh, /the committed preload manifest does not list the chunks a fresh build produces/, 'the manifest is compared structurally, and a stale chunk list still blocks');
assert.match(sh, /BLOCKED: the committed bundle is not what a fresh build of this commit produces\. Either the bundle in the commit is stale or hand-edited, or the build stopped being deterministic/, 'a difference blocks the gate, and the message names both causes');
assert.match(sh, /verify_dist \|\| exit 1/, 'and it is wired in with a hard stop');
/* #1424y a git status that cannot run must not be counted as a clean tree: the count used to be the status of wc */
assert.match(sh, /git -C "\$REPO" status --porcelain > \/tmp\/gate-dirty-\$\$\.txt 2> \/tmp\/gate-dirty-\$\$\.err/, 'the dirty count captures git status with its own exit check');
assert.ok(!/status --porcelain \| sed/.test(sh), 'and no longer pipes it into sed and wc, which reported wc\'s status');
const commitAt = sh.indexOf('git commit -qm "$MSG"');
const verifyAt = sh.indexOf('verify_dist || exit 1');
assert.ok(commitAt > 0 && verifyAt > commitAt, 'the verification runs on the commit that was just made');
console.log('gate bundle: ok');
