/* #1428 EVERY CITY THE CLIENT OFFERS ITEMS IN GETS PICKUPS FROM THE SERVER.

   Why this is a test and not a client filter: `goalOffered('collect')` cannot know what the server spawned. The client asks for
   slots and draws what comes back; if a city is in `CITY_ITEMS` and has no spots in `public/spots.json`, the collect goal is
   offered in a place with nothing to collect and the day cannot close. That is the #1426 shape one goal over, and the place to
   pin it is where the slots are built, from the data the server actually reads.

   The hub is the one exemption and it is not a hole: `elysiumhub` has no stage and therefore no spots in spots.json, so the
   server falls back to HUB_SPOTS (#259) - a ring plus three spots on the plaza path. This test evaluates that fallback's own
   source and requires it to yield at least five spots, so "the hub is exempt" can never quietly become "the hub is empty".

   A RED HERE MEANS: a city was added to CITY_ITEMS without spots, or the hub fallback stopped producing spots, or the client's
   city list and the server's spot data drifted apart. The first assertion to read is the one that names the city.

   WHAT THE WALKER CANNOT SEE, so a green here is not a claim about every form: it requires `computed === false`, so
   `CITY_ITEMS['bracket'] = {...}` is missed, and it reads only the first two arguments of `Object.assign`, so a third source
   object is missed. A second normal two-argument `Object.assign(CITY_ITEMS, {...})` IS collected. Both misses were tried by review
   and stayed green - this is the coverage the guard has, not the coverage the property deserves.

   AND WHAT `>= 40` BUYS, EXACTLY: the count is 40, so a one-entry miss reads 39 and goes red. That catches a city CONVERTED into a
   form the walker cannot parse, because the conversion shrinks the sample. It does NOT catch a city ADDED in such a form, which
   neither shrinks the count nor fails anything. The assertion measures a number; only the walker's own reach measures coverage. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as acorn from '../ops/vendor/acorn.mjs';

const citiesSrc = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
const spots = JSON.parse(readFileSync(new URL('../public/spots.json', import.meta.url), 'utf8'));
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* the client's city list, by walking the AST: brace-matching under-counts these objects (it read 40 cities as 13) */
const cityItems = new Set();
(function walk(n) {
  if (!n || typeof n !== 'object') return;
  if (n.type === 'VariableDeclarator' && n.id && n.id.name === 'CITY_ITEMS' && n.init && n.init.type === 'ObjectExpression')
    for (const p of n.init.properties) if (p.key) cityItems.add(p.key.name ?? p.key.value);
  /* A MEMBER ASSIGNMENT DEFINES A CITY TOO. `CITY_ITEMS.zeta = {...}` adds a city the walker above would never see, and the
     guard's own case - a city the client offers items in that the server never serves - is exactly that shape, one entry
     smaller. Collected here so the count cannot quietly under-report. */
  if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'MemberExpression'
      && n.left.object && n.left.object.name === 'CITY_ITEMS' && n.left.computed === false && n.left.property)
    cityItems.add(n.left.property.name);
  if (n.type === 'CallExpression' && n.callee && n.callee.object && n.callee.object.name === 'Object'
      && n.callee.property && n.callee.property.name === 'assign') {
    const [tgt, obj] = n.arguments;
    if (tgt && tgt.name === 'CITY_ITEMS' && obj && obj.type === 'ObjectExpression')
      for (const p of obj.properties) if (p.key) cityItems.add(p.key.name ?? p.key.value);
  }
  for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') walk(v); }
})(acorn.parse(citiesSrc, { ecmaVersion: 'latest', sourceType: 'module' }));

/* the full list, not a floor that absorbs a miss: a city the walker cannot see must fail the parse, not shrink the sample */
assert.ok(cityItems.size >= 40, 'the city list parsed in full: ' + cityItems.size + ' cities with items');

const hasSpots = (id) => Array.isArray(spots[id]) && spots[id].length > 0;
/* the predicate has to be able to say no, or the loop below proves nothing */
assert.equal(hasSpots('a-city-that-does-not-exist'), false, 'the check can fail: an unknown city has no spots');
assert.equal(hasSpots('elysiumhub'), false, 'the hub has no stage spots in spots.json - that is why it has a fallback');

const HUB = 'elysiumhub';
const bare = [...cityItems].filter(id => id !== HUB && !hasSpots(id));
assert.deepEqual(bare, [], 'every city with items has server spots: missing ' + bare.join(','));

/* the hub's exemption, checked rather than assumed: the server's own fallback source, evaluated */
const at = server.indexOf('const HUB_SPOTS = (() => {');
assert.ok(at > 0, 'the hub fallback still exists in the server');
const src = server.slice(at + 'const HUB_SPOTS = '.length, server.indexOf('\n})();', at) + 5);
const hubSpots = eval(src); /* the fallback is pure arithmetic with no dependencies */
assert.ok(Array.isArray(hubSpots) && hubSpots.length >= 5, 'the hub fallback yields at least five spots: ' + (hubSpots && hubSpots.length));
assert.ok(hubSpots.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])), 'and each one is a pair of numbers');
assert.match(server, /function citySpots\(city\) \{[^\n]*elysiumhub' \? HUB_SPOTS/, 'and citySpots is where the fallback is applied');

console.log('every city gets pickups: ' + cityItems.size + ' cities, ' + (cityItems.size - 1) + ' from spots.json, 1 hub fallback with ' + hubSpots.length + ' spots');
