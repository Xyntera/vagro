/* #566 three from the reviewer's list: a shape-valid card with no row is counted instead of vanishing, the ring test no longer
   clears a taxi or a discovery selection (the comment promised it never did), and the city points label says whose points
   they are. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const map = readFileSync(new URL('../public/localmap.js', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('a shape-valid card with no row is counted, not silently dropped', () => {
  assert.match(server, /recordJoinRefusal\('card-missing'/, 'the missing-card counter exists');
  assert.match(server, /if \(shaped\) \{ try \{ await store\.recordJoinRefusal\('card-missing'/, 'only a shaped id is counted as a missing card');
});

test('the ring test leaves taxi and discovery selections alone', () => {
  assert.match(map, /!selected\.vehicle&&!selected\.discovery&&!selected\.taxiArrival&&!selected\.pickup&&Math\.hypot/, 'byRing excludes taxi and discovery stops');
});

test('the city points label says who earned them', () => {
  assert.match(app, /pts earned by everyone here/, 'the label names the group');
  assert.ok(!/' pts earned here'/.test(app), 'the ambiguous label is gone');
});
