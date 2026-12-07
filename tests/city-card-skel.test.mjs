// #91 World panel city cards show a dark/orange shimmer until the list arrives.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('World panel paints city-card skeletons before the places request', () => {
  const fn = app.slice(app.indexOf('async function renderTravel'), app.indexOf('function renderTrails'));
  const skel = fn.indexOf("sk.className = 'lk-city-skel'");
  const fetchAt = fn.indexOf("boundedRead('/cities')");
  assert.ok(skel > 0 && fetchAt > skel, 'skeletons are inserted before /cities is read');
  assert.match(fn, /setAttribute\('aria-hidden', 'true'\)/);
  assert.match(fn, /setAttribute\('aria-busy', 'true'\)/);
  assert.match(fn, /removeAttribute\('aria-busy'\)/);
  assert.doesNotMatch(fn, /className = 'lk-badge'|class="lk-badge"|lk-badge/);
  assert.doesNotMatch(fn, /Loading places…/);
});

test('shimmer stays inside the World list and stops under reduced motion', () => {
  const block = css.slice(css.lastIndexOf('/* #91 World panel'));
  assert.ok(block.length > 40, 'skeleton override is at the end of style.css');
  assert.match(block, /#panel-travel #travel-list > li\.lk-city-skel/);
  assert.match(block, /@keyframes lk-city-shimmer/);
  assert.match(block, /rgba\(255, 166, 92/);
  assert.match(block, /min-height:\s*72px/);
  assert.match(block, /pointer-events:\s*none/);
  assert.match(block, /@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*animation:\s*none !important/);
  assert.doesNotMatch(block, /lk-badge/);
  assert.doesNotMatch(block, /position:\s*fixed|#joy/);
});
