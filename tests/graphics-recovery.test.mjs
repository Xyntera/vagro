import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRecoveryNotice, GRAPHICS_NOTICE_DELAY } from '../public/graphics-recovery.js';

function fake() {
  const q = []; let id = 0;
  return { q, timers: { set: (fn, ms) => { q.push({ id: ++id, fn, ms }); return id; }, clear: i => { const k = q.findIndex(x => x.id === i); if (k >= 0) q.splice(k, 1); } } };
}

test('a restore inside the delay never shows the notice', () => {
  const f = fake(); const log = [];
  const n = createRecoveryNotice(() => log.push('show'), () => log.push('hide'), GRAPHICS_NOTICE_DELAY, f.timers);
  n.lost(); assert.equal(n.pending, true); assert.equal(f.q[0].ms, 1000);
  n.restored();
  assert.deepEqual(log, []); assert.equal(f.q.length, 0); assert.equal(n.shown, false);
});

test('a loss that lasts past the delay shows it, restore hides it', () => {
  const f = fake(); const log = [];
  const n = createRecoveryNotice(() => log.push('show'), () => log.push('hide'), 1000, f.timers);
  n.lost(); f.q[0].fn();
  assert.deepEqual(log, ['show']); assert.equal(n.shown, true);
  n.restored();
  assert.deepEqual(log, ['show', 'hide']); assert.equal(n.shown, false);
});

test('repeated loss events arm one timer only', () => {
  const f = fake(); const n = createRecoveryNotice(() => {}, () => {}, 1000, f.timers);
  n.lost(); n.lost(); n.lost();
  assert.equal(f.q.length, 1);
});

test('app.js keeps movement paused immediately and routes the notice through the gate', () => {
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(src, /createRecoveryNotice\(/);
  assert.match(src, /webglcontextlost[^\n]*state\.graphicsDown=true[^\n]*inert=true/);
});

test('default real timers work (no Illegal invocation) and delay the notice', async () => {
  const log = [];
  const n = createRecoveryNotice(() => log.push('show'), () => log.push('hide'), 20);
  n.lost(); assert.deepEqual(log, []);
  await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(log, ['show']);
  n.restored(); assert.deepEqual(log, ['show', 'hide']);
});

test('pitch ease is cancelled when first person resumes (#148 review)', () => {
  const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(src, /cam\._pitchEase != null && fpMode\) cam\._pitchEase = null/);
});
