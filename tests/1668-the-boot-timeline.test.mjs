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
  /* the stage list is passed in from the same file the server requires, so the test runs the real function against the real
     vocabulary rather than a copy of it */
  const stages = JSON.parse(read('public/boot-stages.json')).stages;
  assert.ok(/require\('\.\/public\/boot-stages\.json'\)/.test(src), 'the server reads the list from that file');
  const fn = new Function('BOOT_STAGES', extractFn(src, 'sanitiseLoadSplit') + '\nreturn sanitiseLoadSplit;')(new Set(stages));

  const good = fn({ marks: [{ p: 'data', at: 1200 }, { p: 'Laying the roads', at: 1900 }], frames: 4, frameMs: 88, tasks: 9, taskMs: 31 });
  assert.deepEqual(good.marks.map(m => m.p), ['data', 'Laying the roads'], 'the labels survive');
  assert.equal(good.marks[1].at, 1900, 'and the times');
  assert.equal(good.frames, 4, 'the yield counts survive');
  assert.equal(good.frameMs, 88, 'and their totals');

  /* the cap is tested with real stage names, because an invented label is now dropped before the cap can apply - the two rules
     are in that order on purpose: vocabulary first, then the array bound */
  const real = JSON.parse(read('public/boot-stages.json')).stages;
  const many = fn({ marks: Array.from({ length: 40 }, (_, i) => ({ p: real[i % real.length], at: i * 10 })) });
  assert.equal(many.marks.length, 24, 'a client cannot send an unbounded array');

  const long = fn({ marks: [{ p: 'x'.repeat(200), at: 5 }, { p: 'data', at: 7 }] });
  assert.deepEqual(long.marks, [{ p: 'data', at: 7 }], 'a label nobody declared is dropped whole, not truncated into the column');

  /* #1672 A TIME THAT IS NOT A TIME IS DROPPED, NOT REPAIRED. Rounding junk to 0 stored a stage at the very start of the load,
     which reads as a measurement and is not one. */
  const junk = fn({ marks: [{ p: 'data', at: -5 }, { p: 'built', at: 'later' }, { p: 'reveal', at: 10 }, { at: 3 }] });
  assert.deepEqual(junk.marks, [{ p: 'reveal', at: 10 }], 'a mark whose time is not a time is dropped, not rounded to zero');

  /* #1672 THE VOCABULARY IS ENFORCED, NOT JUST THE LENGTH. FUNNEL.md names the stages; a label outside that list is dropped
     rather than stored, or the column means whatever a browser decides it means. */
  const invented = fn({ marks: [{ p: 'Almost done', at: 5 }, { p: 'data', at: 9 }, { p: 'built', at: 900 }] });
  assert.deepEqual(invented.marks.map(m => m.p), ['data', 'built'], 'a stage that is not in the list never reaches the column');
  assert.equal(fn({ marks: [{ p: 'Totally a stage', at: 1 }] }), null, 'a split made only of invented stages is no split');

  /* #1672 a counter that is not a number is null, not zero: the row says "not reported" instead of claiming a measurement */
  const badCounts = fn({ marks: [{ p: 'data', at: 1 }], frames: 'later', frameMs: -4, assets: 3 });
  assert.equal(badCounts.frames, null, 'a frame count that is not a number is not reported');
  assert.equal(badCounts.frameMs, null, 'nor a negative total');
  assert.equal(badCounts.assets, 3, 'and a real count still lands');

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

  const realStages = JSON.parse(read('public/boot-stages.json')).stages;
  const marks = Array.from({ length: 30 }, (_, i) => ({ p: i === 1 ? 'y'.repeat(200) : realStages[i % realStages.length], at: i * 100 }));
  assert.equal(await send({ city: j.player.city, ms: 22870, tapMs: 400, tapSource: 'input', split: { marks, frames: 12, frameMs: 900, tasks: 60, taskMs: 240 } }), 200);
  assert.equal(await send({ city: j.player.city, ms: 5, tapSource: 'input', split: { marks: [{ p: 'second', at: 1 }] } }), 200);

  const saved = JSON.parse(await readFile(DATA, 'utf8')).loadSamples[j.player.id + ':' + sid];
  assert.ok(saved, 'the sample is in the store');
  assert.equal(saved.ms, 22870, 'the first sample wins, so a later ping cannot rewrite the load the player waited for');
  assert.ok(saved.split.marks.length <= 24 && saved.split.marks.length >= 20, 'the split is stored capped: ' + saved.split.marks.length + ' marks');
  assert.ok(saved.split.marks.every(m => realStages.includes(m.p)), 'and every stored label is a stage the doc names, so the column cannot be given a meaning by a browser');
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
  /* the property is that Cache is in the import list, not that it is the last name in it: #1681 appended two more classes and the
     old pin went red while the import was still there */
  const three = app.match(/import \{[^}]*\} from '\/vendor\/three\.module\.js';/);
  assert.ok(three && /\bCache\b/.test(three[0]), 'the module is imported, so the line above is not a no-op on an undefined name');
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

/* #1672 ONE LIST, TWO READERS. The sanitiser enforces a vocabulary out of public/boot-stages.json; the builder beats its labels
   from cities.js and the client marks data/built/reveal from app.js. If a stage is renamed in the source and not in the list,
   the server would drop it silently and the split would lose a stage without anything failing. So the list is checked against
   the source here: every label the code can emit has to be in the file the server enforces. */
test('every stage the code can emit is in the list the server enforces', () => {
  const stages = new Set(JSON.parse(read('public/boot-stages.json')).stages);
  const cities = read('public/cities.js');
  const beats = [...cities.matchAll(/beat\([^,]+, '([^']+)'/g)].map(m => m[1]);
  assert.ok(beats.length >= 6, 'the builder still beats its stages: ' + beats.length);
  for (const b of beats) assert.ok(stages.has(b), 'the builder beats "' + b + '" and the sanitiser would drop it');
  /* 'built' comes from the builder, 'data' and 'reveal' from the client - each is checked where it is actually written */
  assert.ok(/_mark\('built'\)/.test(cities), 'the builder still marks built');
  const app = read('public/app.js');
  for (const p of ['data', 'reveal']) assert.ok(new RegExp("p: '" + p + "'").test(app), 'the client still marks ' + p);
  for (const p of ['data', 'built', 'reveal']) assert.ok(stages.has(p), p + ' is in the list the server enforces');
});
