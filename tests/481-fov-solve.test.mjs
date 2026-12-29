/* The resting distance is solved for the field of view the camera will actually use.

   Main, 2:09am: "restingDistance() is evaluated at a fixed 55 in both places while the camera's fov moves 55 to 60.5 on desktop
   and 72 to 79.2 narrow, and window.__camRest reports restingDistanceInfo(camera.fov), so it publishes a distance and a fraction
   the camera is not using."

   On a narrow phone the camera aims at 72 and the distance was solved at 55, so the avatar sat at about 0.14 of frame height
   against a target of 0.19, while __camRest published 0.19 for a fov the camera was not using. One function decides the field of
   view now, and the spawn solve, the per-frame ease and the report all read it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* 1. one place decides the field of view */
/* #1512 THE PREVIEW BRANCH IS GONE. It was the only thing that made the aimed field of view depend on a flag, and the flag was
   assigned once, to false. baseFov is now one constant, so this asserts the removal rather than a branch nothing could enter. */
assert.match(app, /function baseFov\(\) \{ return 55; \}/,
  'baseFov is the one place the aimed field of view is decided, and it is one number');
assert.ok(!/_protoPrague/.test(app), 'the preview flag is gone, not merely unset');
assert.match(app, /const fovT = baseFov\(\) \*/, 'the per-frame ease reads it');
assert.match(app, /cam\.dist = restingDistance\(baseFov\(\)\)/, 'and so does the spawn solve');
assert.match(app, /window\.__camRest = restingDistanceInfo\(baseFov\(\)\)/, 'and the report describes the same field of view');
assert.ok(!/cam\.dist = restingDistance\(\)/.test(app), 'no call is left solving at the default 55 while the camera aims elsewhere');

/* 2. the probe says which field of view it assumed, because the builder cannot see the viewport */
const pub = fileURLToPath(new URL('../public/', import.meta.url));
const hooks = `
import { pathToFileURL } from 'node:url';
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('/') && !spec.startsWith('//')) return { url: pathToFileURL(${JSON.stringify(pub)} + spec.slice(1)).href, shortCircuit: true };
  return next(spec, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(hooks));
const ctx2d = new Proxy({}, { get: (_t, p) => (p === 'measureText' ? () => ({ width: 0 }) : (p === 'createLinearGradient' || p === 'createRadialGradient') ? () => ({ addColorStop: () => {} }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d }) };
globalThis.window = globalThis;
const THREE = await import('/vendor/three.module.js');
const { buildCity } = await import('../public/cities.js');
const w = await buildCity(new THREE.Scene(), 'lima');
assert.equal(w.spawnProbe.fov, 55, 'the probe reports the field of view its solve assumes: ' + JSON.stringify(w.spawnProbe.fov));

/* #482 the solve reads the same constant the report publishes, so the two cannot disagree while the test stays green */
{
  const cities = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
  assert.match(cities, /const PROBE_FOV = 55;/, 'the probe names its assumed field of view');
  assert.match(cities, /const CAM_DIST = restingDistance\(PROBE_FOV\)/, 'and solves at that same constant');
  assert.ok(!/const CAM_DIST = restingDistance\(\)/.test(cities), 'not at the default while reporting something else');

  /* #486 the two files cannot see each other, so they are compared here: the builder cannot read the viewport, so it assumes
     the desktop field of view, and if baseFov's desktop branch ever moves the probe would clear an arm for a field of view the
     camera no longer uses. The literal is extracted from baseFov and compared with the probe's constant, so neither can drift
     silently while both stay 55. */
  const baseFov = app.match(/function baseFov\(\) \{ return (\d+); \}/);
  assert.ok(baseFov, 'baseFov still decides the aimed field of view in one expression');
  const desktop = Number(baseFov[1]);
  const probe = Number(cities.match(/const PROBE_FOV = (\d+);/)[1]);
  assert.equal(probe, desktop, 'the probe solves at the desktop field of view the camera actually aims at, got ' + probe + ' against ' + desktop);
}
