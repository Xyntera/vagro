/* #1688 ?city= WAS A PARAMETER THAT DID NOTHING.

   A share link can carry a city. A player who followed one landed wherever the server had them and nothing said so, which is a URL
   parameter silently ignored - the same defect as a column named for one thing and measuring another. It cannot be honoured by
   building that world directly: #1510 settled that the server owns the city, and a client rendering a city the server does not hold
   gets every ping refused. So the parameter is a request, and the page says so by opening the travel panel on the city asked for.

   The decision is tested on its own, then the two properties that keep it honest: it never writes state.city, and it is reached on
   the transition into play rather than at import. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const defs = { mumbai: { name: 'Mumbai' }, kerala: { name: 'Kerala' }, paris: { name: 'Paris' } };
const decide = new Function('search', 'currentCity', 'defs', 'URLSearchParams',
  bodyOf(app, 'function cityParamRequest(').replace(/^\{/, '').replace(/\}$/, ''));
const request = (search, current) => decide(search, current, defs, URLSearchParams);

test('a valid city that is not where the player is becomes a request', () => {
  assert.equal(request('?city=mumbai', 'kerala'), 'mumbai');
  assert.equal(request('?perf=1&city=paris', 'kerala'), 'paris', 'and it does not care what else is in the query');
});

test('nothing is asked for when the parameter says nothing new', () => {
  assert.equal(request('', 'kerala'), '', 'no parameter, no request');
  assert.equal(request('?perf=1', 'kerala'), '', 'an unrelated parameter is not a city');
  assert.equal(request('?city=', 'kerala'), '', 'an empty value asks for nothing');
  assert.equal(request('?city=kerala', 'kerala'), '', 'the city the player is already in is not a request to travel');
});

test('an unknown city is not a request, because there is nowhere to send the player', () => {
  assert.equal(request('?city=atlantis', 'kerala'), '');
  assert.equal(request('?city=<script>', 'kerala'), '');
});

test('the page asks rather than lying, and never writes the city itself', () => {
  const body = bodyOf(app, 'function honourCityParam(');
  assert.match(body, /openTravelAt\(/, 'it opens the travel panel on the city that was asked for - the action that actually moves a player');
  assert.doesNotMatch(body, /state\.city\s*=/, 'it does not set the city: #1510 made the server the authority, and a client that renders a city the server does not hold gets every ping refused');
  assert.match(body, /pushToast\(/, 'and it says why the panel opened, rather than moving the player somewhere unexplained');
});

test('it runs once, on the transition into play, not at import', () => {
  const body = bodyOf(app, 'function honourCityParam(');
  assert.match(body, /_cityParamDone/, 'a guard, so a later transition into play does not reopen the panel');
  const stage = bodyOf(app, 'function setStage(');
  assert.match(stage, /honourCityParam\(\)/, 'and it is reached from the transition into play');
  assert.equal((app.match(/honourCityParam\(\);/g) || []).length, 1, 'called from exactly one place - a second call site is a second chance to reopen the panel');
});
