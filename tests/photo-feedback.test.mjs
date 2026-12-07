import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const start = app.indexOf('/* #86:');
const end = app.indexOf('createClipRecorder', start);
const block = app.slice(start, end);

test('shutter and postcard show Saving... at once and always put the label back', () => {
  assert.ok(start > 0 && end > start, 'photo bar block found');
  assert.match(block, /active\.textContent = 'Saving\.\.\.'/);
  assert.match(block, /other\.disabled = true/);
  assert.match(block, /snapTimer = setTimeout\(restore, 8000\)/);
  assert.match(block, /finally \{ restore\(\); \}/);
  assert.match(block, /makePostcard\(raw, placeName\(state\.city\)\)/);
  assert.equal(block.includes('lk-badge'), false);
  assert.equal(block.includes('fetch('), false);
});

test('Saving... style is an override at the end of style.css and keeps a 44px target', () => {
  const at = css.lastIndexOf('/* #86 photo tap:');
  assert.ok(at > css.length * 0.9, 'override is at the end of style.css');
  const tail = css.slice(at);
  assert.match(tail, /#btn-shutter\.is-saving \{[^}]*min-height: 68px/);
  assert.match(tail, /#photo-bar button:disabled \{ opacity: \.85; \}/);
  assert.equal(tail.includes('lk-badge'), false);
  assert.equal(/position:\s*fixed/.test(tail), false);
});
