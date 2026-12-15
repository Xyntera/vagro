/* #496 every placed prop becomes solid, on one rule.

   From the older open list: "the lamp spots with no colliders ... a player walks through the imported streetlight." The slice
   path carried the collider push inline; the background half - which places the rest set, lamps included, six seconds after
   play - had nothing at all, so those props were ghosts. Two callers, one rule now, and the helper is the only place a prop
   collider is created.

   What this cannot see: the collider is created in the browser at placement time, so the node test asserts the wiring and the
   rule rather than walking a player into a lamp. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const code = strip(app);

/* one rule */
assert.match(app, /^function propCollider\(world, o, pl\) \{/m, 'there is one place a placed prop becomes solid');
const fn = app.slice(app.indexOf('function propCollider(world, o, pl) {'), app.indexOf('async function mountLibraryArt('));
assert.match(fn, /lib: 1/, 'and it is the thing that marks a prop collider');
assert.match(fn, /window\.__libColliderFailed/, 'a prop that cannot get one leaves a trace rather than a silent ghost');

/* the collider is only ever created here */
const pushes = code.match(/cols\.push\(\{ x: pl\.x/g) || [];
assert.equal(pushes.length, 1, 'exactly one place pushes a prop collider, got ' + pushes.length);

/* both halves of the mount call it, and neither has its own copy */
const sliceCall = code.indexOf('propCollider(world, o, pl);');
const bgCall = code.indexOf('propCollider(world, o, spot);');
assert.ok(sliceCall > 0, 'the slice path registers one');
assert.ok(bgCall > 0, 'and so does the background half');
assert.ok(sliceCall < bgCall, 'the slice places first, the background half after play');
const mountBody = code.slice(code.indexOf('async function mountLibraryArt('));
assert.ok(!/new Box3\(\)\.setFromObject\(o\)/.test(mountBody), 'no second copy of the box arithmetic in the mount');
console.log('prop colliders: ok');
