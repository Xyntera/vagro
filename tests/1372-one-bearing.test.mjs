/* #1372 one bearing, one formula.

   The yaw that looks from the player at a point was typed out by hand in three places: the join link's arrival, the clue
   view, and the "N m that way" toast. They agreed because the three expressions happened to be the same text, and nothing
   in the tree made them one - so a change to one would have left the other two pointing somewhere else, and the agreement
   would have been a memory rather than a property.

   They all call bearingTo now. This test holds two things: the helper's formula points the camera at the point it is given
   (measured, not matched as text), and no player-relative bearing is computed inline anywhere else in the file, comments
   aside. It fails on #1371, where the helper does not exist and all three call sites compute their own. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
/* comments are stripped so a note about the old formula cannot pass for the formula */
const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

const braceAt = (from) => {
  const open = code.indexOf('{', from);
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return [open, i];
};

/* one definition */
const at = code.indexOf('function bearingTo(');
assert.ok(at > 0, 'bearingTo exists');
assert.equal((code.match(/function bearingTo\(/g) || []).length, 1, 'and there is exactly one of it');
const [open, close] = braceAt(at);
const body = code.slice(at, close + 1);

/* the formula itself: the camera sits behind the player at -sin(yaw), -cos(yaw) (see the camera pose in the crossing
   code), so it looks along +sin(yaw), +cos(yaw). The yaw that looks at an offset must therefore satisfy
   (sin yaw, cos yaw) parallel to (dx, dz) - that is the property, and it is measured here rather than read as text. */
const bearingTo = new Function('player', body + '\nreturn bearingTo;')({ x: 0, z: 0 });
for (const [x, z] of [[0, 10], [10, 0], [-6, -6], [3, -7], [0, -1]]) {
  const yaw = bearingTo(x, z);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const len = Math.hypot(x, z);
  const dot = (fx * x + fz * z) / len;
  assert.ok(Math.abs(dot - 1) < 1e-9, `yaw ${yaw} looks at ${fx.toFixed(3)},${fz.toFixed(3)} but the point is ${x},${z}`);
}
/* and it follows the player, not the origin */
const moved = new Function('player', body + '\nreturn bearingTo;')({ x: 100, z: 40 });
assert.ok(Math.abs(moved(100, 50)) < 1e-9, 'a point due +z of a moved player is yaw 0');
assert.ok(Math.abs(moved(110, 40) - Math.PI / 2) < 1e-9, 'a point due +x of a moved player is yaw pi/2');

/* no bearing from the player is computed inline anywhere else */
const inline = [];
const re = /Math\.atan2\(/g;
let m;
while ((m = re.exec(code))) {
  if (m.index > open && m.index < close) continue;
  const o = code.indexOf('(', m.index);
  let d = 0, j = o;
  for (; j < code.length; j++) {
    if (code[j] === '(') d++;
    else if (code[j] === ')') { d--; if (!d) break; }
  }
  const args = code.slice(o, j + 1);
  if (/player\.x|player\.z/.test(args)) inline.push(args);
}
assert.equal(inline.length, 0, 'a player-relative bearing is still computed by hand: ' + inline.join(' | '));

/* the three call sites, each named by its own line rather than by a count */
const joinAt = code.indexOf("pushToast('You joined your friend here.'");
assert.ok(joinAt > 0, 'the join-link arrival line is still there');
assert.ok(/cam\.yaw = bearingTo\(r\.x, r\.z\);/.test(code.slice(joinAt - 400, joinAt)), 'the join link turns the camera through the one helper');

const clueAt = code.indexOf('cam._clueView=token;');
assert.ok(clueAt > 0, 'the clue view is still there');
assert.ok(/cam\.yaw=bearingTo\(target\.x,target\.z\);/.test(code.slice(clueAt - 600, clueAt)), 'the clue view turns the camera through the one helper');

const lineAt = code.indexOf("pushToast(Math.round(p.d) + ' m that way'");
assert.ok(lineAt > 0, 'the "N m that way" line is still there');
assert.ok(/cam\.yaw = bearingTo\(p\.x, p\.z\);/.test(code.slice(lineAt - 200, lineAt)), 'the "N m that way" line turns the camera through the one helper');

console.log('1372 one bearing: helper verified on 7 points, no inline player bearing left');
