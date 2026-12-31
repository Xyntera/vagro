import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { localServer } from './support/local-server.mjs';

const html = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

test('the landing clip opens on request, pauses on close and keeps the native link fallback', () => {
  assert.match(html, /id="watch" href="\/media\/hub-walk.mp4"/);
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

test('only a configured mainnet token address replaces the pre-launch disclosure', async t => {
  const fixture = '0x' + '12'.repeat(20);
  for (const address of ['', 'bad address', '0x' + '0'.repeat(40), fixture]) {
    const base = await localServer(t, { env: { VAGRO_CHAIN: 'xlayer-test', VAGRO_LAUNCHED_TOKEN_CA: address } });
    const html = await (await fetch(base)).text();
    const token = html.match(/<details id="token">([\s\S]*?)<\/details>/)[1];
    if (address === fixture) {
      assert.ok(token.includes('explorer/xlayer/address/' + address));
      assert.ok(token.includes('href="/media/vagro-launch-preview.mp4"'));
      assert.ok(!token.includes('no official VAGRO'));
    } else {
      assert.ok(token.includes('no official VAGRO'));
      assert.ok(!token.includes('href='));
    }
  }
});
