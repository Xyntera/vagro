// #64 lazy-load panels not needed at start: world map outlines, football and
// drive practice must load on first use, not in the startup module graph.
// Static checks on the real app.js source (no DOM needed): the three modules
// have no static import, and each first-use site awaits a dynamic import().
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('no static import of the lazy modules', () => {
  for (const mod of ['/worldmap.js', '/football.js', '/drive-practice.js']) {
    assert.ok(!app.includes(`from '${mod}'`), mod + ' must not be statically imported');
    assert.ok(!app.includes(`from "${mod}"`), mod + ' must not be statically imported');
  }
});

test('world map outlines load on first map open', () => {
  /* #252 the import is wrapped in loadChunk() so a missing chunk tells the player to reload; the guarantee this test
     protects is that the map still awaits its outlines at first open, not the exact spelling */
  assert.ok(/await (loadChunk\()?import\('\/worldmap\.js'\)/.test(app), 'renderTravel awaits the worldmap import');
  assert.ok(app.includes('LAND_PATH'), 'LAND_PATH still drawn');
});

test('football and drive practice load on first frame, once', () => {
  for (const mod of ['/football.js', '/drive-practice.js']) {
    assert.ok(app.includes(`import('${mod}')`), mod + ' dynamically imported');
  }
  // Single-flight guards: a second frame while loading must not re-import.
  assert.ok(app.includes('footballLoad'), 'football single-flight guard');
  assert.ok(app.includes('drivePracticeLoad'), 'drive practice single-flight guard');
  // A failed load must be retryable on the next frame, not stuck.
  assert.ok(app.includes('footballLoad=null'), 'football load failure resets the guard');
  assert.ok(app.includes('drivePracticeLoad=null'), 'drive practice load failure resets the guard');
});

test('callers tolerate the modules not being loaded yet', () => {
  // Every use outside the lazy constructors is null-guarded.
  assert.ok(app.includes('football?.canStart'), 'football visit guards a not-yet-loaded football');
  assert.ok(app.includes('football && football.snapshot'), 'football snapshot guards a not-yet-loaded football');
  assert.ok(app.includes('drivePractice?.snapshot'), 'local map guards a not-yet-loaded drive practice');
});
