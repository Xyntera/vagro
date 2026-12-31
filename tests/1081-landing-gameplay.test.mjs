import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

test('the landing clip opens on request, pauses on close and keeps the native link fallback', () => {
  assert.match(html, /id="watch" href="\/media\/world.mp4"/);
  const events = {};
  const calls = [];
  const clip = {
    play() { calls.push('play'); return Promise.resolve(); },
    pause() { calls.push('pause'); }
  };
  const film = {
    querySelector: () => clip,
    showModal() { calls.push('open'); },
    addEventListener(type, listener) { events[type] = listener; }
  };
  const watch = { addEventListener(type, listener) { events[type] = listener; } };
  const context = {
    window: {}, location: { search: '', hash: '' }, addEventListener() {},
    document: { getElementById: id => ({ film, watch })[id] }
  };
  vm.runInNewContext(script, context);
  events.click({ ctrlKey: true });
  assert.deepEqual(calls, []);
  events.click({ preventDefault() { calls.push('prevent'); } });
  events.close();
  assert.deepEqual(calls, ['prevent', 'open', 'play', 'pause']);

  delete film.showModal;
  delete events.click;
  vm.runInNewContext(script, { ...context });
  assert.equal(events.click, undefined);
});
