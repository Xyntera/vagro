/* #1668 THE TOTAL CANNOT BE AIMED WITH.

   load_ms says how long a player waited and nothing about where the wait went, so every fix to the boot has been a guess at
   which stage to attack. The loader already names its stages - Laying the roads, Raising the landmark, Setting the streetscape,
   Planning the blocks, Planting the trees, Warming up the city - and the builder already hands the frame back on a budget, so the
   measurement was sitting in the code as copy. This records it: each beat becomes a mark on the load's own clock, the yields are
   counted and timed, and the sample carries the split to the server, which rebuilds it field by field because it arrives from a
   browser.

   The pins here run the real code rather than matching it: the sanitiser out of server.js, loadSplit out of app.js, the beat out of
   cities.js, and then a real join and ping whose sample is read back out of the dev store's data file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localServerDetailed } from './support/local-server.mjs';

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

/* take one top-level function out of a file and run it, so the assertion is about behaviour and not about a string */
function extractFn(src, name) {
  const at = src.indexOf('function ' + name + '(');
  assert.ok(at > -1, name + ' is in the file');
  const end = src.indexOf('\n}\n', at);
  assert.ok(end > at, name + ' has a body');
  return src.slice(at, end + 3);
}

test('the sanitiser rebuilds the split instead of storing what arrived', () => {
  const src = read('server.js');
  const fn = new Function(extractFn(src, 'sanitiseLoadSplit') + '\nreturn sanitiseLoadSplit;')();

  const good = fn({ marks: [{ p: 'data', at: 1200 }, { p: 'Laying the roads', at: 1900 }], frames: 4, frameMs: 88, tasks: 9, taskMs: 31 });
  assert.deepEqual(good.marks.map(m => m.p), ['data', 'Laying the roads'], 'the labels survive');
  assert.equal(good.marks[1].at, 1900, 'and the times');
  assert.equal(good.frames, 4, 'the yield counts survive');
  assert.equal(good.frameMs, 88, 'and their totals');

  const many = fn({ marks: Array.from({ length: 40 }, (_, i) => ({ p: 'stage' + i, at: i * 10 })) });
  assert.equal(many.marks.length, 24, 'a client cannot send an unbounded array');

  const long = fn({ marks: [{ p: 'x'.repeat(200), at: 5 }] });
  assert.equal(long.marks[0].p.length, 24, 'a label is cut to the column the doc names');

  const junk = fn({ marks: [{ p: 'data', at: -5 }, { p: 'built', at: 'later' }, { at: 3 }] });
  assert.deepEqual(junk.marks, [{ p: 'data', at: 0 }, { p: 'built', at: 0 }], 'a time that is not a time is zero, and a mark with no name is dropped');

  assert.equal(fn(null), null, 'nothing is not a split');
  assert.equal(fn([1, 2, 3]), null, 'an array is not a split');
  assert.equal(fn({ marks: [] }), null, 'an empty split is not a split');
  /* THE REBUILD IS WHAT BOUNDS THE ROW, so a field nobody asked for cannot reach it: the sanitiser does not pass the object
     through, it constructs a new one from the four numbers and the capped marks. Pinned as the property rather than as a size
     check, because a length check on an object that can never exceed the length would be a check that cannot fail. */
  const padded = fn({ marks: [{ p: 'data', at: 1 }], pad: 'y'.repeat(5000) });
  assert.deepEqual(Object.keys(padded).sort(), ['assetBytes', 'assets', 'frameMs', 'frames', 'marks', 'taskMs', 'tasks'], 'nothing but the known fields reaches the row');
  assert.ok(JSON.stringify(padded).length < 200, 'and the row cannot be grown from the browser');
});

test('loadSplit turns the marks into offsets from the load start, and nothing else', () => {
  const src = read('public/app.js');
  const w = {};
  const fn = new Function('window', extractFn(src, 'loadSplit') + '\nreturn loadSplit;')(w);
  assert.equal(fn(), null, 'no timeline, no split - a sample without one is exactly what it was');

  w.__loadTimeline = { t0: 1000, marks: [{ p: 'data', at: 1400 }, { p: 'built', at: 9000 }, { p: 'reveal', at: 9100 }], frames: 6, frameMs: 240, tasks: 40, taskMs: 90 };
  const s = fn();
  assert.deepEqual(s.marks, [{ p: 'data', at: 400 }, { p: 'built', at: 8000 }, { p: 'reveal', at: 8100 }], 'each mark is an offset from the load its sample describes');
  assert.equal(s.frames, 6);
  assert.equal(s.frameMs, 240, 'the frame waits are carried, because on a phone they are the part that is pure waiting');

  w.__loadTimeline = { t0: 0, marks: Array.from({ length: 40 }, (_, i) => ({ p: 's' + i, at: i })) };
  assert.equal(fn().marks.length, 24, 'the client caps what it will send');
});

test('every beat the loader shows is also a mark, and the loader still gets its pace back', () => {
  const src = read('public/cities.js');
  const markLine = src.match(/const _mark = \(label\) => \{[\s\S]*?\};\n/);
  const beatLine = src.match(/const beat = \(done, text\) => \{[\s\S]*?\};\n/);
  assert.ok(markLine && beatLine, 'the mark and the beat are both in the builder');
  const tl = { t0: 0, marks: [] };
  const made = new Function('window', 'performance', 'pace', '_tl', markLine[0] + beatLine[0] + '\nreturn { beat };')(
    { __loadTimeline: tl }, { now: () => 5000 }, (d, t) => 'paced:' + t, tl);
  const back = made.beat(0.06, 'Laying the roads');
  assert.equal(back, 'paced:Laying the roads', 'the loader still gets the promise it awaits - the mark did not replace the pace');
  assert.deepEqual(tl.marks, [{ p: 'Laying the roads', at: 5000 }], 'and the label the player reads is the stage the split records');
});

test('a real ping stores its split, sanitised, and a later sample cannot overwrite it', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lk-split-'));
  const DATA = path.join(dir, 'world.json');
  const { base } = await localServerDetailed(t, { env: { DATA_FILE: DATA } });
  const sid = 'split1';
  const jr = await fetch(base + '/api/join', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vagro-session': sid, 'user-agent': 'Mozilla/5.0 (Linux; Android 15; moto g45 5G) Mobile Safari/537.36' },
    body: JSON.stringify({ name: 'Spl' + Math.random().toString(36).slice(2, 7), district: 'none', adult: true }),
  });
  const j = await jr.json();
  const headers = { 'content-type': 'application/json', 'x-vagro-session': sid, authorization: 'Bearer ' + j.token };
  const send = (load) => fetch(base + '/api/players/' + j.player.id + '/ping', {
    method: 'POST', headers, body: JSON.stringify({ x: 0, z: 0, city: j.player.city, moving: false, first: { load } }),
  }).then(r => r.status);

  const marks = Array.from({ length: 30 }, (_, i) => ({ p: i === 1 ? 'y'.repeat(200) : 'stage' + i, at: i * 100 }));
  assert.equal(await send({ city: j.player.city, ms: 22870, tapMs: 400, tapSource: 'input', split: { marks, frames: 12, frameMs: 900, tasks: 60, taskMs: 240 } }), 200);
  assert.equal(await send({ city: j.player.city, ms: 5, tapSource: 'input', split: { marks: [{ p: 'second', at: 1 }] } }), 200);

  const saved = JSON.parse(await readFile(DATA, 'utf8')).loadSamples[j.player.id + ':' + sid];
  assert.ok(saved, 'the sample is in the store');
  assert.equal(saved.ms, 22870, 'the first sample wins, so a later ping cannot rewrite the load the player waited for');
  assert.equal(saved.split.marks.length, 24, 'the split is stored capped');
  assert.equal(saved.split.marks[1].p.length, 24, 'and with its labels cut, because the browser is not the authority on the row');
  assert.equal(saved.split.frameMs, 900, 'the frame waits are stored, which is what the phone needs to report');
});

/* #1669 THE DUPLICATE TEXTURE FETCHES.
   Measured on a cold load of the hub: city-kit-roads__colormap.png requested five times and the city-builder texture four times
   inside one build, because every prop is its own glTF naming the same atlas. three's Cache is off by default, so each prop
   re-fetched, re-decoded and re-uploaded a texture the previous one already had, inside the window the player waits in.

   THIS IS A SOURCE PIN AND IT KNOWS IT. three.js cannot run here, so what is asserted is the order that makes the cache apply:
   it is switched on before the loader that reads it is constructed, and cleared after the batch rather than left on for the
   session. The behaviour is proved by load_split.assets on a real load - the count of .glb/.png requests the browser made since
   the load started - which is why that number is in the split at all. */
test('the prop loader shares one texture cache inside a build, and gives it back afterwards', () => {
  const app = read('public/app.js');
  const mount = app.slice(app.indexOf('async function mountLibraryArt('), app.indexOf('async function mountLibraryArt(') + 4000);
  const enable = mount.indexOf('Cache.enabled = true;');
  const loader = mount.indexOf('new GLTFLoader()');
  const clear = mount.indexOf('Cache.clear();');
  assert.ok(enable > -1, 'the cache is switched on');
  assert.ok(loader > enable, 'before the loader that reads it exists, or the first prop is fetched without it');
  assert.ok(clear > loader, 'and it is cleared after the batch, not left on for the life of the page');
  assert.ok(/Cache\.enabled = _cacheWas;/.test(mount), 'the previous setting is restored rather than assumed to be false');
  assert.ok(/OneFactor, Cache\}/.test(app), 'the module is imported, so the line above is not a no-op on an undefined name');
});

/* #1670 THE BUDGET IS FOR STAGES, NOT FOR REPEATS.
   Measured on the first live load with the split in it: the buildings stage is beaten once per batch, so it wrote ten
   'Raising the buildings' marks into a cap of twenty-four. A bigger city would have pushed the last stages off the end and the
   split would have looked complete while missing the part that was slow. */
test('a stage beaten repeatedly records once, so the cap holds the stages and not the repeats', () => {
  const src = read('public/cities.js');
  const markLine = src.match(/const _mark = \(label\) => \{[\s\S]*?\};\n/);
  const tl = { t0: 0, marks: [] };
  const made = new Function('window', 'performance', '_tl', markLine[0] + '\nreturn _mark;')({ __loadTimeline: tl }, { now: () => 1000 }, tl);
  for (let i = 0; i < 10; i++) made('Raising the buildings');
  made('Planting the trees');
  assert.deepEqual(tl.marks.map(m => m.p), ['Raising the buildings', 'Planting the trees'], 'ten beats of one stage are one mark, and the stage after it still lands');
});
