// #76 dust puffs: fixed pool of flat sprites, run-on-land only, off for reduced motion and low graphics.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const world = fs.readFileSync(new URL('../public/world.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

function fnBody(name) {
  const i = app.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' defined');
  const start = app.indexOf('{', i);
  let depth = 0;
  for (let j = start; j < app.length; j++) {
    if (app[j] === '{') depth++;
    else if (app[j] === '}') { depth--; if (!depth) return app.slice(start, j + 1); }
  }
  throw new Error('unbalanced braces in ' + name);
}

test('dust pool is 10 flat sprites, built once', () => {
  assert.match(app, /const DUST_N = 10, DUST_LIFE = \.6, DUST_GAP = \.9/);
  assert.match(app, /function buildDustPuffs\(\) \{[^}]*if \(dustPool\) return;/);
  assert.match(app, /new (?:THREE\.)?PlaneGeometry\(1, 1\)/);
  assert.match(app, /m\.rotation\.x = -Math\.PI \/ 2/);
  assert.match(app, /dustNext = \(dustNext \+ 1\) % DUST_N/);
  assert.equal((app.match(/dustPool\.push\(/g) || []).length, 0, 'the live pool is never grown; build fills a local array');
});

test('dust update allocates nothing per frame', () => {
  const body = fnBody('updateDustPuffs');
  assert.ok(!/new ((?:THREE\.)?|Array|Object|Map|Set)/.test(body), 'no allocations inside updateDustPuffs');
  assert.ok(!/\.push\(/.test(body), 'no array growth inside updateDustPuffs');
  assert.match(body, /DUST_LIFE/);
  assert.match(body, /\.5 \* \(1 - k\)/);
});

test('dust only while running on dry land', () => {
  const body = fnBody('updateDustPuffs');
  assert.match(body, /keys\['shift'\] \|\| state\.runTouch/, 'shift or the Run button');
  assert.match(body, /player\.moving/, 'not while standing');
  assert.match(body, /!player\.vkind/, 'not in a vehicle');
  assert.match(body, /!state\._ride/, 'not riding along');
  assert.match(body, /!state\._swim/, 'not while swimming');
  assert.match(body, /dustDry\(player\.x, player\.z\)/, 'player must be on dry land');
  assert.match(body, /player\.x - fx \* \.46/, 'spawned behind the feet');
  const dry = fnBody('dustDry');
  for (const pred of ['inSwim', 'inRiver', 'inWater', 'inSea', 'inPool', 'inSeaOpen']) {
    assert.match(dry, new RegExp('w\\.' + pred), pred + ' blocks dust');
  }
});

test('dust is off for reduced motion, low data and battery saver', () => {
  const body = fnBody('dustSuppressed');
  assert.match(body, /reducedMotion\(\)/);
  assert.match(body, /lowData\(\)/);
  assert.match(body, /effQuality\(\) === 'saver'/);
  assert.match(fnBody('updateDustPuffs'), /if \(dustSuppressed\(\)\)/);
});

test('dust is updated every frame and cleared on city load', () => {
  const calls = app.match(/updateDustPuffs\(dt\)/g) || [];
  assert.ok(calls.length >= 2, 'hooked into the RAF loop and the probe step, got ' + calls.length);
  assert.match(app, /resetDustPuffs\(\); \/\/ #76/);
  assert.match(app, /get dust\(\) \{ return dustPool; \}/);
  assert.match(world, /inWater, \/\/ #76/);
});

test('dust css stays at the end and does not use lk-badge or cover the stick', () => {
  assert.equal(css.includes('lk-badge'), true, 'the existing badge class stays in the sheet');
  const at = css.lastIndexOf('/* #76 ');
  assert.ok(at > css.length * 0.9, 'dust override is at the end of style.css');
  const tail = css.slice(at);
  assert.equal(tail.includes('lk-badge'), false);
  assert.equal(/position:\s*fixed/.test(tail), false);
  assert.match(tail, /#joy/);
});
