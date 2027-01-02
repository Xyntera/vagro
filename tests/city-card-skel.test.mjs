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
  /* #1690 THE BLOCK IS BETWEEN ITS OWN MARKER AND THE NEXT ONE. This sliced from the #91 comment to the END of the file, so every
     later section of style.css became part of "the skeleton block" - and an unrelated rule that legitimately uses position:fixed
     failed an assertion about the World list. The region is the section, not the tail of the file. */
  const start = css.lastIndexOf('/* #91 World panel');
  const next = css.indexOf('/* #', start + 10);
  const block = css.slice(start, next > -1 ? next : css.length);
  assert.ok(block.length > 40, 'the skeleton override is a section of style.css');
  assert.match(block, /#panel-travel #travel-list > li\.lk-city-skel/);
  assert.match(block, /@keyframes lk-city-shimmer/);
  assert.match(block, /rgba\(255, 166, 92/);
  assert.match(block, /min-height:\s*72px/);
  assert.match(block, /pointer-events:\s*none/);
  assert.match(block, /@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*animation:\s*none !important/);
  assert.doesNotMatch(block, /lk-badge/);
  assert.doesNotMatch(block, /position:\s*fixed|#joy/);
});
