/* A taxi destination is not the landmark, and a stamp must not clear it.

   The clear exists so the goal bar stops pointing at a landmark already in the passport (#547). It matches the landmark
   by its own name, and falls back to the base ring so a renamed stop still clears (#566 spared taxis and discoveries
   inside that ring). The ring test only excluded `vehicle` and `discovery`, but a taxi arrival selection is built as
   `{...target, name, taxiArrival:true}` (chooseTaxiArrival) and carries neither flag - so a taxi destination that happens
   to sit within landmarkArrivalR + 4 of the base was still cleared by a stamp, which is the one thing the comment above
   the guard promises never happens. A pickup selection is the same shape: `{...pickup, name:'Taxi pickup', pickup:true}`.
   */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const map = readFileSync(fileURLToPath(new URL('../public/localmap.js', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');

function ringGuard() {
  const m = /const byRing=!!\(([^;]*)\);/.exec(map);
  assert.ok(m, 'the ring guard exists');
  return m[1];
}

test('the ring guard spares a taxi arrival and a pickup, not only a vehicle and a discovery', () => {
  const g = ringGuard();
  for (const flag of ['!selected.vehicle', '!selected.discovery', '!selected.taxiArrival', '!selected.pickup']) {
    assert.ok(g.includes(flag), 'the guard excludes ' + flag);
  }
  assert.match(g, /Math\.hypot\(selected\.x-lb\.x,selected\.z-lb\.z\)<=ring\+4/, 'and still falls back to the base ring');
});

test('the flags the guard reads are the ones those selections actually carry', () => {
  const arrival = /function chooseTaxiArrival\([^)]*\)\{([^}]*)\}/.exec(map);
  assert.ok(arrival, 'chooseTaxiArrival exists');
  assert.match(arrival[1], /taxiArrival:true/, 'a taxi arrival carries taxiArrival:true and nothing that would spare it');
  assert.ok(!/vehicle:/.test(arrival[1]) && !/discovery:/.test(arrival[1]), 'it carries neither vehicle nor discovery, which is why the old guard cleared it');
  assert.match(map, /name:'Taxi pickup',pickup:true/, 'a pickup selection carries pickup:true');
});

test('a stamp still clears the landmark itself, by name and by the base ring', () => {
  assert.match(map, /const byName=!!\(nm&&String\(selected\.name\|\|''\)\.indexOf\(nm\)===0\)/, 'the name match is untouched');
  assert.match(map, /if\(byName\|\|byRing\)clear\(\);/, 'the clear still fires on either match');
  assert.match(app, /try \{ localMap\.clearStampedLandmark\(\); \} catch/, 'and the stamp response still calls it');
});
