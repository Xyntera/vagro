// #59 photo grid: a screen-only rule-of-thirds toggle. Default off, not stored, and absent from the saved image.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

function photoBlock() {
  const start = app.indexOf('/* list item 34: photo mode */');
  const end = app.indexOf('createClipRecorder', start);
  assert.ok(start > 0 && end > start, 'photo mode block not found');
  return app.slice(start, end);
}

test('grid toggle defaults off, is not stored, and the shutter still reads the canvas', () => {
  const block = photoBlock();
  assert.match(block, /gridBtn\.id = 'btn-photo-grid'/);
  assert.match(block, /grid\.id = 'photo-grid'/);
  assert.match(block, /setAttribute\('aria-pressed', 'false'\)/);
  assert.match(block, /setGrid\(false\)/);
  assert.match(block, /state\._snapCb/);
  assert.match(app, /renderer\.domElement\.toBlob\(cb, 'image\/png'\)/);
  const snap = block.slice(block.indexOf('const snap ='), block.indexOf('shut.onclick'));
  assert.ok(snap.length > 40, 'snap path not found');
  assert.doesNotMatch(snap, /photo-grid|btn-photo-grid|is-on/);
  for (const w of ['localStorage', 'sessionStorage', 'prefSet', 'prefGet', 'indexedDB', 'fetch(', 'lk-badge']) {
    assert.equal(block.includes(w), false, w);
  }
});

test('grid overlay css is at the end, 44px, non-interactive, and leaves the stick zone', () => {
  const at = css.lastIndexOf('/* #59 photo grid');
  assert.ok(at > css.length * 0.85, 'grid overrides belong at the end of style.css');
  const tail = css.slice(at);
  assert.equal(css.indexOf('/* #59 photo grid'), at, 'one grid override block');
  assert.match(tail, /#btn-photo-grid \{[^}]*min-height:\s*44px/);
  assert.match(tail, /#btn-photo-grid \{[^}]*min-width:\s*44px/);
  assert.match(tail, /#photo-grid \{[^}]*pointer-events:\s*none/);
  assert.match(tail, /#photo-grid span \{[^}]*pointer-events:\s*none/);
  assert.match(tail, /33\.333%/);
  assert.match(tail, /66\.666%/);
  assert.match(tail, /body\.lk-photo #stage > #photo-grid\.is-on \{[^}]*visibility:\s*visible !important/);
  assert.match(tail, /body\.lk-photo #stage > #photo-grid\.is-on \{[^}]*pointer-events:\s*none !important/);
  assert.match(tail, /max-width:\s*calc\(100vw - 180px\)/);
  assert.equal(tail.includes('lk-badge'), false);
});
