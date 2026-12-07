// #11 reduced motion: one short helper, not scattered checks; named effects gated.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('one reducedMotion helper, no scattered matchMedia checks', () => {
  const defs = app.match(/function reducedMotion\(\)/g) || [];
  assert.equal(defs.length, 1, 'exactly one reducedMotion() definition, got ' + defs.length);
  const raw = app.match(/matchMedia\('\(prefers-reduced-motion/g) || [];
  assert.equal(raw.length, 1, 'the only prefers-reduced-motion check lives in the helper, got ' + raw.length);
  assert.ok((app.match(/reducedMotion\(\)/g) || []).length >= 5, 'helper is actually used at the motion sites');
});

test('named effects are gated on reducedMotion()', () => {
  assert.match(app, /vkind === 'boat'\) \{ const bob = reducedMotion\(\) \? 0 :/, 'boat bobbing gated');
  assert.match(app, /const bobT = reducedMotion\(\) \? 0 :/, 'first-person head bob (camera sway) gated');
  assert.match(app, /prefGet\('shake', '1'\) === '1' && !reducedMotion\(\)/, 'landing shake gated');
});

test('CSS blanket rule still neuters animations under reduced motion', () => {
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation-duration:\.01ms!important/, 'blanket animation rule present in style.css');
});
