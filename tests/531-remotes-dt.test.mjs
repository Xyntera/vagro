/* A remote avatar is drawn, not simulated, so it had no reason to inherit the physics dt clamp.

   updateRemotes eased with Math.min(1, dt * k), which saturates at dt >= 1/k - about 330 ms for a walking avatar (k=3) and
   140 ms for a vehicle (k=7). With the clamped dt of 0.05 that meant the whole roster converged at half rate on a slow phone,
   and on a frame slow enough to saturate, an avatar jumped the whole distance in one step.

   The fix is the same shape as the camera's (#525): the real frame time, bounded at 0.25 s, eased with the exp form, which
   gives the same result for the same elapsed time at any frame rate. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function updateRemotes(dt) {');
assert.ok(at > 0, 'updateRemotes is still there');
const body = app.slice(at, at + 1400);
assert.ok(!/g\.position\.x \+= dx \* Math\.min\(1, dt \* k\)/.test(body), 'the linear clamp is gone from the position write (the comment still names it)');
assert.match(body, /const e = 1 - Math\.exp\(-dt \* k\);/, 'and the ease is written by time');
assert.match(body, /g\.position\.x \+= dx \* e; g\.position\.z \+= dz \* e;/, 'both axes use it');
/* the real frame time, and only for this updater */
assert.match(app, /updateRemotes\(dtRaw\);/, 'updateRemotes gets the real frame time');
assert.match(app, /const dtRaw = Math\.min\(\.25, \(t - lastT\) \/ 1000 \|\| \.016\), dt = Math\.min\(\.05, dtRaw\);/, 'bounded at 0.25 s, the same bound the camera uses');
/* physics is untouched: the player still gets the clamped dt, split into sub-steps */
assert.match(app, /const n = Math\.min\(3, Math\.ceil\(dt \/ \.02\)\), h = dt \/ n; for \(let i = 0; i < n; i\+\+\) updatePlayer\(h\);/, 'the player still steps on the clamped dt');

/* the property, from the expression in the file: the same elapsed time lands in the same place however it is split */
const expr = /\(1 - Math\.exp\(-dt \* k\)\)|1 - Math\.exp\(-dt \* k\)/.exec(body);
assert.ok(expr, 'the ease expression is in the file');
const ease = new Function('dt', 'k', 'return 1 - Math.exp(-dt * k)');
const spread = (f) => { let worst = 0; for (const T of [.05, .125, .25]) { const out = []; for (const n of [1, 2, 4, 8]) { let v = 0; for (let i = 0; i < n; i++) v += (10 - v) * f(T / n); out.push(v); } worst = Math.max(worst, Math.max(...out) - Math.min(...out)); } return worst; };
assert.ok(spread(dt => ease(dt, 3)) < .01, 'an avatar 10 m away lands in the same place whether the time is split 1, 2, 4 or 8 ways');
assert.ok(spread(dt => Math.min(1, dt * 3)) > .5, 'and the clamp it replaced does not');
console.log('remotes dt: ok');
