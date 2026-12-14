/* #400 the tap-to-playable instrument had a hole that made two rigs lie: `__earlyPlayAt` is only written when the city
   hands back a core early, so a run that took the normal path recorded no play time at all and read as "never playable"
   while the page was playing. Two marks now cover both paths - play-possible on any transition into play, and where the
   reveal starts - so the breakdown can be taken on a slow profile as well as a fast one. Instrumentation only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const stage = app.slice(app.indexOf('function setStage(s)'), app.indexOf('function setStage(s)') + 900);
assert.ok(/if \(s === 'play' && state\.stage !== 'play'\)/.test(stage), 'the play mark fires on a transition into play, not on every frame');
assert.ok(/window\.__playAt = Math\.round\(performance\.now\(\)\)/.test(stage), 'and records a time');
assert.ok(/state\.stage = s;/.test(stage), 'setStage still sets the stage');

const reveal = app.slice(app.indexOf('async function revealPrebuild'), app.indexOf('async function revealPrebuild') + 900);
/* #476 the stamp moved after the prebuild resolves, so it marks when the world is on screen rather than when the reveal started;
   input-late reads it, so this is also the assertion that the label has something to read */
assert.ok(/window\.__revealAt = Math\.round\(performance\.now\(\)\)/.test(reveal), 'the reveal is marked');
/* #477 main, 1:33am: indexOf is -1 when the await is gone, and -1 is less than any stamp index, so this assertion was satisfied by
   deleting the thing it orders against. The await has to exist before the comparison means anything. */
assert.ok(reveal.indexOf('await _prebuild.p') >= 0, 'the prebuild await is still in revealPrebuild');
assert.ok(reveal.indexOf('await _prebuild.p') < reveal.indexOf('window.__revealAt = Math.round'), 'and marked after the prebuild resolves');

/* the early-handoff mark stays: the fast path is the one that was working */
assert.ok(/window\.__earlyPlayAt = Math\.round\(performance\.now\(\)\)/.test(app), 'the early handoff mark is still there');

/* instrumentation only: nothing here may change what the player sees */
assert.ok(!/__playAt|__revealAt/.test(app.slice(0, app.indexOf('function setStage'))), 'the marks are not read before they are written');
