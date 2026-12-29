import test from 'node:test';
import assert from 'node:assert/strict';
import { localServer } from './support/local-server.mjs';

// Weekly board (?city=): a city outside the top 10 gets its own rank back
// as { you: { rank, points } }; inside the top 10, bad ids and cities with
// no points this week get no `you` field.
test('weekly board returns your rank only when outside the top 10', async t => {
  const base = await localServer(t, { env: { LEGACY_COLLECT: 'full' } }); /* the points in this test are the item values (banana = 100), so it runs the mode it was written against */
  const json = { 'content-type': 'application/json' };
  const { player, token } = await fetch(base + '/api/join', { method: 'POST', headers: json,
    body: JSON.stringify({ name: 'Weekly', adult: true, district: 'none' }) }).then(r => r.json());
  const auth = { ...json, authorization: 'Bearer ' + token };
  const collect = (city, n) => Promise.all(Array.from({ length: n }, () =>
    fetch(base + '/api/players/' + player.id + '/collect', { method: 'POST', headers: auth,
      body: JSON.stringify({ item: 'banana', city }) }).then(r => r.json())));
  // 12 cities, distinct totals: mumbai 1200 down to singapore 100 (banana = 100).
  const cities = ['mumbai', 'delhi', 'dubai', 'london', 'paris', 'newyork', 'tokyo', 'sydney', 'rio', 'cairo', 'capetown', 'singapore'];
  for (let i = 0; i < cities.length; i++) await collect(cities[i], cities.length - i);

  const weekly = city => fetch(base + '/api/cities/weekly' + (city ? '?city=' + city : '')).then(r => r.json());

  const plain = await weekly();
  assert.equal(plain.rows.length, 10, 'top 10 only');
  assert.deepEqual(plain.rows.map(r => r.id), cities.slice(0, 10), 'descending points order');
  assert.equal(plain.you, undefined, 'no you without ?city=');

  const last = await weekly('singapore');
  assert.equal(last.rows.length, 10, 'rows still top 10 with ?city=');
  assert.deepEqual(last.you, { rank: 12, points: 100 }, 'rank 12 city gets its rank back');

  const edge = await weekly('capetown');
  assert.deepEqual(edge.you, { rank: 11, points: 200 }, 'rank 11, just outside the top 10');

  assert.equal((await weekly('mumbai')).you, undefined, 'rank 1 city: no you, UI unchanged');
  assert.equal((await weekly('atlantis')).you, undefined, 'bad city id ignored');
  assert.equal((await weekly('istanbul')).you, undefined, 'valid city with no points this week: no you');
});
