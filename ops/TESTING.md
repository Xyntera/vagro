# How to test this repo

Written 14 Dec after five defects shipped through a full test suite in one day, every one of them
guarded by a test that passed. The pattern was not carelessness. Each test asserted the shape of the
code, or the name of a thing, instead of running the thing and looking at the result.

These are rules, not principles. Each one has a before and an after from commits in this repo, so a
reader can see what the bad version looked like while it was passing.

## 1. Assert behaviour, never source text

If a test reads a `.js` file as a string and matches a regex against it, it is testing that someone
typed something, not that anything works. It cannot fail when the behaviour breaks and it fails when
someone reformats.

**Before** - `tests/413-library-wiring.test.mjs`, which still exists and still passes while every
prop spot in every city is filled twice:

```js
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.ok(/plan\.rest\.filter\(r => propIds\.has\(r\.id\)\)\.slice\(0, propSpots\.length\)/.test(fn),
  'and only records a prop spot can take, as many as there are spots');
```

**After** - `tests/410-library-place.test.mjs`, which imports the module and calls it:

```js
import { planPlacements, pickFor, recordFor } from '../public/assets/place.js';
assert.equal(pickFor({ kind: 'bench' }, pool, 'lima').id, 'kaykit-city-builder-bits/bench');
```

The wiring test exists because the wiring lives in `app.js`. The fix is extraction, not a cleverer
regex. If a unit can only be reached from inside `app.js`, that is the signal to move it into its own
module, which is why `plan.js`, `place.js` and `library-loader.js` have the only trustworthy tests in
the set.

## 2. Real inputs. A stub that returns itself cannot fail

A tolerant stub turns "this crashes without a world" into a test that passes with or without the fix.

**Before** - `tests/405-frame-null-world.test.mjs` runs the frame loop with a Proxy that returns
itself for every property and never throws, so a `worldData` read reintroduced inside `updateRemotes`,
`drawExploreMap` or `localMap.tick` passed.

**After** - `tests/405-callees-null-world.test.mjs` (4c2323a) brace-matches the real `updateRemotes`,
runs it with `worldData: null`, puts a real remote in the roster, and stubs the two functions that
must not be reached so they throw. It fails if the guard moves.

Real inputs means: a real `null`, a real spot list, the real `manifest.json` from the repo, a canvas
that throws if it is touched. Anything tolerant is a hole.

## 3. Do not keep an assertion that cannot fail

`tests/405-callees-null-world.test.mjs` ends with:

```js
assert.deepEqual([remote.group.position.x, remote.group.position.z], [0, 0],
  'and it must not move the remote it cannot stand on');
```

The remote stub's `position.set()` is a no-op, so `x` and `z` read 0 whether or not the code moved it.
The line proves nothing. The throwing stubs elsewhere in the same file are what actually catch it.
Delete a line like this rather than keep it: it reads as coverage and it is decoration.

## 4. Pin the data, not the kind

"Some record of this kind exists" passes when one record vanishes, and one record vanishing is the
likelier accident than a whole category.

**Before** - `tests/408-library-plan.test.mjs`:

```js
assert.ok(manifest.assets.some(a => (a.categories || []).includes('Buildings')), 'buildings are still in the manifest');
```

**After** - same file, 4c2323a:

```js
assert.equal(buildingsInManifest.length, 8, 'the manifest carries eight building records, got ' + buildingsInManifest.length);
assert.equal(plan.rest.length, 36, 'the background set is 36 records, got ' + plan.rest.length);
assert.equal(plan.slice.length, 10, 'the slice is 10 records, got ' + plan.slice.length);
```

A pinned number will fail the first time the library grows. That is correct: it is a decision to
re-read, not a nuisance. Comment the numbers with what they are and how to change them.

**When it fails, do this:** open `ops/library/manifest.jsonl`, find the record that was added or removed,
decide which half it belongs to (`inSlice` in `public/assets/plan.js`), then update the two counts here and
the building count if the record is a building - in the same commit as the library change, naming what was
added. Do not delete the assertion to make the suite green.

## 5. Test the seam, not each module alone

Every module here is tested alone, so a contract between two modules has no test at all. That is how
every prop spot in every city came to be filled twice: the slice pass and the background pass each
worked correctly and nothing compared them.

The test that would have caught it needs no framework and no new code:

```js
// every published spot is filled exactly once, across both halves
const slice = planPlacements(city, spots, sliceRecords, budget).placements;
const background = planCityArt(city, spots, plan, budget).bgPool;  // the real module, assets/spots.js - illustrative call shape
const all = [...slice, ...background];
const perSpot = new Map();
for (const p of all) {
  const key = p.x.toFixed(2) + ',' + p.z.toFixed(2);
  perSpot.set(key, (perSpot.get(key) || 0) + 1);
}
for (const [key, n] of perSpot) assert.equal(n, 1, 'spot ' + key + ' filled ' + n + ' times');
```

Write this test first, watch it fail on today's code, then fix the code. A seam test written after the
fix tests the fix; a seam test written before it tests the contract.

For that to be possible the seam needs a home. `app.js` is where things go to become untestable, so a
contract that lives there cannot be tested at all. Move it into a module and the test has something
to call.

## 6. A header that overclaims is a comment that lies

Comments and test headers are read as evidence by whoever comes next. Three from 14 Dec:

- `public/app.js:3841` sets `node.castShadow = false; /* an unlit prop has no shading to cast */`, and
  the next thing that touches the object, `o.traverse(n => { if (n.isMesh) n.castShadow = true; })`,
  sets it back. The line and its comment are dead.
- `public/app.js:3816` says the material model is "multiplied by the palette when a tint is given".
  After #426 the multiply only runs for materials with no texture, so 36 of the library's 49 material
  rows never see it. Two comments in the same function now disagree.
- `ops/deploy/deploy-pr.sh` takes `--ours` for the generated paths with the comment "take the deploy
  commit's side". During a rebase `ours` is the branch being rebased onto, which is `main`.

And `tests/405-callees-null-world.test.mjs` opens by naming three callees; it exercises two. If the
header names a thing, the file has to do it, or the header names less.

## 7. Say when a finding depends on a path you did not run

A true statement about the code is not always a true statement about the product. On 14 Dec a finding
that the boot world publishes no spots was built from a call site, and a cold-boot count of 17
falsified it: the hub a player lands in is built by `cities.js`, not by the `buildWorld` on the line
above the mount.

Write it as a conditional and mark it unverified: "if the boot world comes from `buildWorld`, then the
mount reads an empty spot list". That is useful and cannot be wrong. An assertion that skips the
conditional step is the same species of mistake as the Proxy stub: something that looks like evidence
and is not.

### A runtime example, not a test one

A guard that fails open is the same species as a test that cannot fail: it reports success when it cannot see. The deploy
gate's tail check asked `ps -p <pid> -o args= | grep -q deploy-tail.sh`; in this container `ps -p` returns nothing for a live
detached process, so the check concluded the tail was dead and a resume started a second tail - failing open every time it
mattered, silently, for as long as it existed. It was only found when the check was rewritten to say why it believed what it
believed ("cannot prove tail pid N is dead; treating it as alive"). A guard should fail closed and print the reason it could
not prove the safe thing.

## The short version

Three tests that run the real thing with a real null, a real spot list and a real manifest are worth
more than thirty that grep the source. A test that cannot fail is worse than no test, because it gets
cited as proof.
