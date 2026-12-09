// #173 city ambience: kind from city data, seamless noise, fade from silence, no downloads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cityAmbienceKind, createCityBed, writeSeamlessNoise, mulberry32 } from '../public/city-ambience.js';

test('kind priority: downtown, then river, then coast, else park', () => {
  assert.equal(cityAmbienceKind('london', { river: [[0, 0, 1, 1]] }, { hmax: 12 }), 'river');
  assert.equal(cityAmbienceKind('amsterdam', { canalRing: { r0: 50, r1: 54 } }, { hmax: 9 }), 'river');
  assert.equal(cityAmbienceKind('bangkok', { water: 'west', river: [[0, 0, 1, 1]] }, { hmax: 10 }), 'river');
  assert.equal(cityAmbienceKind('newyork', { water: 'west' }, { hmin: 10, hmax: 40 }), 'downtown');
  assert.equal(cityAmbienceKind('sydney', { water: 'east' }, { hmin: 7, hmax: 20 }), 'coast');
  assert.equal(cityAmbienceKind('elysiumhub', {}, { hmin: 12, hmax: 40 }), 'downtown');
  assert.equal(cityAmbienceKind('bogotadowntown', { name: 'Bogotá - La Candelaria' }, { hmax: 8 }), 'downtown');
  assert.equal(cityAmbienceKind('seoul', { name: 'Seoul' }, undefined), 'downtown');
  assert.equal(cityAmbienceKind('delhi', { water: null }, { hmax: 12 }), 'park');
  assert.equal(cityAmbienceKind('madrid', {}, { hmax: 12 }), 'park');
  assert.equal(cityAmbienceKind('kerala', { water: 'west' }, {}), null);
  assert.equal(cityAmbienceKind('nope', null, null), null);
});

function objectAt(src, index) {
  const start = src.indexOf('{', index);
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return '';
}
test('every authored city maps to one of the four beds', () => {
  const raw = fs.readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const styles = new Map();
  for (const m of src.matchAll(/(^|[^a-z0-9])([a-z0-9]+): \{ roof: /gm)) {
    const id = m[2];
    if (styles.has(id)) continue;
    const text = objectAt(src, m.index + m[1].length);
    styles.set(id, {
      hmin: Number((text.match(/\bhmin:\s*(\d+)/) || [])[1] || 0),
      hmax: Number((text.match(/\bhmax:\s*(\d+)/) || [])[1] || 0)
    });
  }
  const got = {};
  for (const m of src.matchAll(/^  ([a-z0-9]+): \{ name: /gm)) {
    if (got[m[1]]) continue;
    const text = objectAt(src, m.index);
    if (!/\bsun\s*:/.test(text)) continue;
    const def = {};
    if (/\briver\s*:/.test(text)) def.river = [[]];
    if (/\bcanalRing\s*:/.test(text)) def.canalRing = {};
    const water = text.match(/\bwater\s*:\s*'(north|south|east|west)'/);
    if (water) def.water = water[1];
    const kind = cityAmbienceKind(m[1], def, styles.get(m[1]));
    assert.ok(kind === 'coast' || kind === 'river' || kind === 'downtown' || kind === 'park', m[1] + ' -> ' + kind);
    got[m[1]] = kind;
  }
  assert.equal(got.london, 'river');
  assert.equal(got.paris, 'river');
  assert.equal(got.amsterdam, 'river');
  assert.equal(got.bangkok, 'river');
  assert.equal(got.newyork, 'downtown');
  assert.equal(got.tokyo, 'downtown');
  assert.equal(got.sydney, 'coast');
  assert.equal(got.hongkong, 'downtown');
  assert.equal(got.dubai, 'downtown');
  assert.equal(got.toronto, 'downtown');
  assert.equal(got.elysiumhub, 'downtown');
  assert.equal(got.bogotadowntown, 'downtown');
  assert.equal(got.seoul, 'downtown');
  assert.equal(got.delhi, 'park');
  assert.equal(got.cairo, 'park');
  assert.equal(got.madrid, 'park');
  assert.equal(got.bogota, 'park');
  assert.ok(Object.keys(got).length >= 40, 'expected the city list, got ' + Object.keys(got).length);
});

test('noise loop joins the last sample to the first', () => {
  const d = new Float32Array(4000);
  writeSeamlessNoise(d, mulberry32(0xC17A));
  assert.equal(d[d.length - 1], d[0]);
  let peak = 0;
  for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > peak) peak = Math.abs(d[i]);
  assert.ok(peak > 0.2 && peak <= 0.91, 'normalized, peak ' + peak);
});

function fakeAC() {
  const make = (type) => {
    const n = {
      type,
      buffer: null,
      loop: false,
      onended: null,
      frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      detune: { value: 0 },
      Q: { value: 0 },
      gain: {
        value: 0,
        events: [],
        setValueAtTime(v, t) { this.events.push(['set', v, t]); this.value = v; },
        setTargetAtTime(v, t) { this.events.push(['target', v, t]); },
        cancelScheduledValues() { this.events.push(['cancel']); },
        exponentialRampToValueAtTime(v, t) { this.events.push(['exp', v, t]); }
      },
      connect(to) { return to; },
      disconnect() {},
      start() { n.started = true; },
      stop() { n.stopped = true; }
    };
    return n;
  };
  return {
    sampleRate: 8000,
    currentTime: 1,
    state: 'running',
    destination: {},
    createGain: () => make('gain'),
    createOscillator: () => make('osc'),
    createBufferSource: () => make('src'),
    createBiquadFilter: () => make('filter'),
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len), length: len })
  };
}

test('beds start silent, loop, and fade out without a file fetch', () => {
  const ac = fakeAC();
  const coast = createCityBed(ac, 'coast', { steady: true, random: mulberry32(1) });
  assert.equal(coast.kind, 'coast');
  assert.equal(coast.gain.gain.events[0][0], 'set');
  assert.equal(coast.gain.gain.events[0][1], 0);
  coast.stop();
  assert.ok(coast.gain.gain.events.some(e => e[0] === 'target' && e[1] === 0), 'fade out uses setTargetAtTime');
  const down = createCityBed(ac, 'downtown', { steady: true, random: mulberry32(2) });
  assert.equal(down.kind, 'downtown');
  down.stop();
  const park = createCityBed(ac, 'park', { steady: true, random: mulberry32(3) });
  assert.equal(park.kind, 'park');
  park.stop();
  const src = fs.readFileSync(new URL('../public/city-ambience.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /fetch\(|\.mp3|\.ogg|\.wav|Audio\(/);
});

test('the game gates the bed on the gesture, Sound, and Low data', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /audioUnlocked && prefGet\('ambience', '0'\) === '1' && state\.stage === 'play' && !state\.transit && !state\.muted && !lowData\(\)/);
  assert.match(app, /cityBed\.city !== state\.city/);
  assert.match(app, /addEventListener\('pointerdown', noteAudioGesture/);
  assert.match(app, /setTargetAtTime\(1/);
  assert.match(app, /steady: reducedMotion\(\)/);
  const cities = fs.readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
  assert.match(cities, /export function cityAmbienceKind\(id\)/);
  assert.match(cities, /STYLE\[id\]/);
});
