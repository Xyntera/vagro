/* #1587 THE HERO CLIP'S TWO RULES, RUN RATHER THAN READ.
   The landing hero is a portrait gameplay clip inside the page's phone frame. Two things must be true of it and neither is
   visible in the markup once someone edits it: it never plays with sound, and it does not play at all for a visitor who has
   reduced motion set (they get the poster). This pin executes the page's own guard block against a stubbed video element and a
   stubbed matchMedia, so it asserts what the code DOES on both settings rather than the words it is written in. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');

/* the guard block, taken verbatim from the page */
const marker = "var v = document.getElementById('hv'); if (!v) return;";
const at = html.indexOf(marker);
assert.ok(at > 0, 'the landing page still carries the hero clip guard');
const start = html.lastIndexOf('(function () {', at);
const end = html.indexOf('})();', at) + 5;
const block = html.slice(start, end);

function stubVideo() {
  return {
    muted: false, autoplay: true, attrs: new Set(['autoplay']), paused: true, pauseCalls: 0, listeners: {},
    pause() { this.pauseCalls++; this.paused = true; },
    removeAttribute(a) { this.attrs.delete(a); },
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
    fire(ev) { (this.listeners[ev] || []).forEach(f => f()); },
  };
}

function run(video, reduce) {
  const document = { getElementById: id => (id === 'hv' ? video : null) };
  const window = { matchMedia: q => ({ matches: reduce && /prefers-reduced-motion/.test(q) }) };
  // eslint-disable-next-line no-new-func
  new Function('document', 'window', block)(document, window);
  return video;
}

test('the clip is muted whatever the markup says', () => {
  const v = run(stubVideo(), false);
  assert.equal(v.muted, true, 'the hero clip is muted from script, not only from the attribute');
});

test('reduced motion: the clip does not play, and the poster is what shows', () => {
  const v = run(stubVideo(), true);
  assert.equal(v.autoplay, false, 'autoplay is switched off for a reduced-motion visitor');
  assert.ok(!v.attrs.has('autoplay'), 'the autoplay attribute is removed, not just the property');
  assert.ok(v.pauseCalls >= 1, 'the clip is paused straight away');
  v.fire('loadeddata');
  assert.ok(v.pauseCalls >= 2, 'and paused again once it has data, so a late autoplay cannot start it');
});

test('ordinary visitor: the clip keeps playing', () => {
  const v = run(stubVideo(), false);
  assert.equal(v.autoplay, true, 'a normal visitor still gets the moving clip');
  assert.equal(v.pauseCalls, 0, 'and nothing pauses it');
});

test('the hero element still carries the attributes that make it a hero clip', () => {
  const tag = html.match(/<video id="hv"[^>]*>/);
  assert.ok(tag, 'the hero video element exists');
  for (const attr of ['muted', 'loop', 'playsinline', 'poster="/media/hero-okb-poster.jpg"']) {
    assert.ok(tag[0].includes(attr), 'the hero video keeps ' + attr);
  }
  assert.ok(!/autoplay[^>]*unmuted/.test(tag[0]));
});
