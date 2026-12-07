// #49 meet at the landmark: deep-link parsing is covered by real behaviour tests
// (the parser is a pure module, no DOM), wiring by source patterns like the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseMeetLink, meetLinkUrl, MEET_SPOT } from '../public/meet-link.js';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

const LANDMARKS = { paris: 'eiffel', london: 'clock', dubai: 'spire', mumbai: 'gateway' };

test('valid meet link parses city + landmark slug', () => {
  assert.deepEqual(parseMeetLink('?city=paris&at=eiffel', LANDMARKS), { city: 'paris', at: 'eiffel' });
  assert.deepEqual(parseMeetLink('?city=london&at=clock', LANDMARKS), { city: 'london', at: 'clock' });
});

test('city only travels without a bearing', () => {
  assert.deepEqual(parseMeetLink('?city=paris', LANDMARKS), { city: 'paris', at: null });
  assert.deepEqual(parseMeetLink('?city=paris&at=', LANDMARKS), { city: 'paris', at: null });
});

test('bad links are ignored whole', () => {
  assert.equal(parseMeetLink('?city=nowhere&at=eiffel', LANDMARKS), null, 'unknown city');
  assert.equal(parseMeetLink('?city=paris&at=nope', LANDMARKS), null, 'unknown landmark kills the link, no travel');
  assert.equal(parseMeetLink('?city=paris&at=london', LANDMARKS), null, 'landmark of another city');
  assert.equal(parseMeetLink('', LANDMARKS), null, 'no query');
  assert.equal(parseMeetLink('?at=eiffel', LANDMARKS), null, 'no city');
  assert.equal(parseMeetLink('?city=paris&at=eiffel', {}), null, 'city with no landmark on record');
  assert.equal(parseMeetLink(null, LANDMARKS), null, 'null search');
});

test('parsing is case and whitespace tolerant', () => {
  assert.deepEqual(parseMeetLink('?city=Paris&at=EIFFEL', LANDMARKS), { city: 'paris', at: 'eiffel' });
  assert.deepEqual(parseMeetLink('?city=%20paris%20&at=%20eiffel%20', LANDMARKS), { city: 'paris', at: 'eiffel' });
});

test('meet link URL is the /play deep link', () => {
  assert.equal(meetLinkUrl('https://www.vagro.xyz', 'paris', 'eiffel'), 'https://www.vagro.xyz/play?city=paris&at=eiffel');
  assert.deepEqual(MEET_SPOT, { x: 0, z: -26 }, 'landmark square is the map bearing target');
});

test('deep link runs on both boot paths', () => {
  assert.match(app, /inviteJoin\(\); meetJoin\(\);/, 'new-player join runs the meet link after the invite join');
  assert.match(app, /enterWorld\(\);\n\s*meetJoin\(\);/, 'returning-player boot runs the meet link after the last-city restore');
  assert.match(app, /function meetJoin\(\)/, 'meetJoin defined once');
  assert.match(app, /parseMeetLink\(location\.search, MEET_LANDMARKS\)/, 'meetJoin parses the live query');
  assert.match(app, /localMap\.chooseTarget\(link\.city, MEET_SPOT\)/, 'landmark bearing goes through the map target');
});

test('copy meet link button lives in the landmark hint, clipboard only', () => {
  assert.match(html, /id="landmark-hint"[^>]*><span id="landmark-hint-text"><\/span><button[^>]*id="meet-link-btn"[^>]*>Copy meet link<\/button>/, 'button sits inside the hint chip after the text span');
  assert.match(app, /\$\('meet-link-btn'\)\.onclick/, 'button wired');
  assert.match(app, /navigator\.clipboard\.writeText\(meetLinkUrl\(location\.origin, state\.city, slug\)\)/, 'copies the meet URL, nothing else shared');
  assert.match(app, /b\.textContent = 'Link copied'/, 'inline text feedback on copy');
  assert.match(app, /b\.textContent = 'Copy failed'/, 'inline text feedback when clipboard fails');
  assert.match(app, /lht\.textContent !== t\) lht\.textContent = t/, 'hint text goes through the span, never wiping the button');
  assert.match(css, /#meet-link-btn \{[^}]*border: 1px solid #ff8a2a/, 'dark + orange button style at the end of style.css');
});
