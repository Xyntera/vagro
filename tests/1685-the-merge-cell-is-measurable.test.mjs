/* #1685 THE CELL SIZE IS A TRADE, SO IT HAS TO BE MEASURABLE.

   The city merges with a 32-unit cell and the hub with 48, and nothing recorded why - so finding out what the trade is worth meant
   editing the source and deploying twice. The override is read from the query string, which makes it a URL parameter, which means
   it is also something a player can type: so the cases that matter are not only "64 reads as 64" but "nonsense falls back to the
   default" and "an absurd number cannot leave the world unmerged or merge it into a single draw". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const here = new URL('../public/', import.meta.url);
const src = readFileSync(new URL('merge.js', here), 'utf8')
  .replace("'/vendor/three.module.js'", `'${new URL('vendor/three.module.js', here).href}'`)
  .replace("'./indexed-static.js'", `'${new URL('indexed-static.js', here).href}'`);
const { cellFromSearch } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

test('the default is the default when nothing is asked for', () => {
  assert.equal(cellFromSearch('', 32), 32);
  assert.equal(cellFromSearch('?perf=1', 32), 32, 'an unrelated parameter does not change the cell');
  assert.equal(cellFromSearch('', 48), 48, 'and each call site keeps its own default');
});

test('a measured override is honoured', () => {
  assert.equal(cellFromSearch('?cell=64', 32), 64);
  assert.equal(cellFromSearch('?perf=1&cell=96', 32), 96);
  assert.equal(cellFromSearch('?cell=8', 32), 8, 'the bottom of the range is allowed');
  assert.equal(cellFromSearch('?cell=512', 32), 512, 'and the top');
});

test('nonsense falls back rather than leaving the world in a state nobody chose', () => {
  assert.equal(cellFromSearch('?cell=abc', 32), 32, 'a word is not a cell size');
  assert.equal(cellFromSearch('?cell=', 32), 32, 'and neither is an empty value');
  assert.equal(cellFromSearch('?cell=0', 32), 32, 'zero would divide by nothing');
  assert.equal(cellFromSearch('?cell=-5', 32), 32, 'a negative cell is not a cell');
  assert.equal(cellFromSearch('?cell=99999', 32), 32, 'and a cell bigger than the world would merge it into one draw');
  assert.equal(cellFromSearch('?cell=Infinity', 32), 32);
  assert.equal(cellFromSearch('?cell=NaN', 32), 32);
});

test('both scenes read the override, so a measurement is the same measurement in each', () => {
  const cities = readFileSync(new URL('cities.js', here), 'utf8');
  const world = readFileSync(new URL('world.js', here), 'utf8');
  assert.ok(/cellFromSearch\([^)]*location[^)]*search[^)]*,\s*32\)/.test(cities), 'the city merges at 32 by default and reads the override');
  assert.ok(/cellFromSearch\([^)]*location[^)]*search[^)]*,\s*48\)/.test(world), 'the hub merges at 48 by default and reads the override');
  assert.ok(/import \{ mergeStatic, cellFromSearch \}/.test(cities) && /import \{ mergeStatic, cellFromSearch \}/.test(world), 'both import it, or the name is undefined at the call site');
});
