/* #405 the guard was incomplete and the bug it was written for still froze the page. `if (worldData)` covered the five
   updaters; the rest of the frame still read worldData.clouds, worldData.butterflies, worldData.colliders and
   worldData.groundY() with no condition. requestAnimationFrame is the loop's first statement and renderer.render is its
   last, so a throw does not stop the loop - it kills the frame, nothing is painted, and the canvas holds the last frame.
   That is the frozen page behind a Retry button, on a first-ever build that fails, every frame.

   This test runs the real loop body, taken from app.js, in a sandbox where worldData is null, and asserts two things: it
   runs to completion, and it still calls render. Asserting that the updaters are guarded would pass on the broken bytes,
   which is why it is not what this does. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const start = app.indexOf('function loop(t) {');
assert.ok(start > 0, 'the frame loop was found');
let depth = 0, end = -1;
for (let i = app.indexOf('{', start); i < app.length; i++) {
  if (app[i] === '{') depth++;
  else if (app[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
const body = app.slice(app.indexOf('{', start) + 1, end - 1);
assert.ok(body.length > 4000, 'the loop body was extracted, ' + body.length + ' bytes');

/* everything the body mentions is answered by a chainable stub, except the handful that must behave like themselves */
const renders = [];
const makeStub = () => {
  const fn = function () { return stub; };
  const stub = new Proxy(fn, {
    get(_, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.unscopables) return undefined; /* a truthy value here would make every name unscopable and the with-scope empty */
      if (k === 'render') return (...a) => { renders.push(a); return stub; };
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      return stub;
    },
    apply() { return stub; },
    set() { return true; },
  });
  return stub;
};
const stub = makeStub();
const real = new Set(['Math', 'Date', 'Number', 'String', 'Boolean', 'Array', 'Object', 'JSON', 'Symbol', 'Error', 'isNaN', 'parseInt', 'parseFloat', 'undefined', 'NaN', 'Infinity', 'console', 'performance']);
/* a real object that answers the keys the frame actually branches on, and the stub for everything else */
const hybrid = (obj) => new Proxy(obj, {
  get(t, k) { if (k === Symbol.unscopables || k === Symbol.toPrimitive) return k === Symbol.toPrimitive ? () => 0 : undefined; return k in t ? t[k] : stub; },
  set(t, k, v) { t[k] = v; return true; },
});
const renderer = hybrid({
  getContext: () => hybrid({ isContextLost: () => false }),
  render: (...a) => { renders.push(a); return undefined; },
});
const sandbox = {
  worldData: null,          // the case that froze the page: a first-ever build that failed, no previous world to read
  /* the loop's one early return is _cityBusy / graphicsDown / a lost context - none of them is this bug, so the frame has
     to get past it for the test to mean anything */
  state: hybrid({ _cityBusy: false, graphicsDown: false, stage: 'play', city: 'hub' }),
  renderer, scene: stub, camera: stub,
  requestAnimationFrame: () => 0,
  reducedMotion: () => false,   // so the decorative loops that read worldData actually run
  document: stub, window: stub, localStorage: stub, navigator: stub,
  Math, Date, Number, String, Boolean, Array, Object, JSON, Symbol, Error, isNaN, parseInt, parseFloat, console, performance,
};
const proxy = new Proxy(sandbox, {
  has(_, k) { return typeof k === 'string' && !real.has(k); },
  get(t, k) { if (k === Symbol.unscopables) return undefined; return k in t ? t[k] : stub; },
  set(t, k, v) { t[k] = v; return true; },
});
const ctx = vm.createContext({ ...sandbox, __proxy: proxy, __real: [...real] });
const src = 'with (__proxy) { ' + body + ' }';
let threw = null;
try {
  vm.runInContext('(function(){ ' + src + ' })()', ctx, { timeout: 5000 });
} catch (e) { threw = e; }
assert.equal(threw, null, 'a frame with no world must not throw: ' + (threw && threw.message));
assert.ok(renders.length >= 1, 'and it must still paint: render was called ' + renders.length + ' times');
