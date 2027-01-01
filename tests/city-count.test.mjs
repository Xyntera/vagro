import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY_COUNT, NOT_A_CITY } from '../public/city-count.js';

/* Counts the keys of the CITY_DEFS object literal in public/cities.js without importing it (that
   module pulls in three.js through absolute browser paths). Skips comments and strings so braces
   inside either cannot skew the depth, then records an identifier followed by ':' at depth 1. */
function literalKeys(src, anchor) {
  const start = src.indexOf(anchor);
  assert.notEqual(start, -1, 'anchor not found in public/cities.js: ' + anchor);
  let i = src.indexOf('{', start) + 1;
  let depth = 1;
  const keys = [];
  let atKeyStart = true;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); i = end === -1 ? src.length : end + 2; continue; }
    if (ch === '/' && src[i + 1] === '/') { const end = src.indexOf('\n', i); i = end === -1 ? src.length : end + 1; continue; }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch; i++;
      while (i < src.length && src[i] !== quote) { if (src[i] === '\\') i++; i++; }
      i++; atKeyStart = false; continue;
    }
    if (ch === '{' || ch === '[') { depth++; i++; atKeyStart = false; continue; }
    if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) break;
      i++; atKeyStart = ch === '}'; continue;
    }
    if (ch === ',') { atKeyStart = depth === 1; i++; continue; }
    if (atKeyStart && depth === 1 && /[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < src.length && /[\w$]/.test(src[j])) j++;
      if (src[j] === ':') { keys.push(src.slice(i, j)); atKeyStart = false; i = j + 1; continue; }
    }
    if (!/\s/.test(ch)) atKeyStart = false;
    i++;
  }
  return keys;
}

test('the landing share count matches CITY_DEFS', () => {
  const src = readFileSync(new URL('../public/cities.js', import.meta.url), 'utf8');
  /* CITY_DEFS is built in two places: the exported literal, then Object.assign(CITY_DEFS, {...})
     with the later cities. A third place would make this count drift and the test fail, which is
     the point: the share line must never say the wrong number. */
  const keys = [
    ...literalKeys(src, 'export const CITY_DEFS = {'),
    ...literalKeys(src, 'Object.assign(CITY_DEFS, {'),
  ];
  assert.ok(keys.length > 30, 'expected the full city list, got ' + keys.length);
  /* #1658 CITY_COUNT IS THE CITIES, NOT EVERY PLACE. It used to equal keys.length, which counts the hub and the two anchored
     districts (bogotadowntown is La Candelaria in bogota, lagosisland is Lagos Island in lagos) as cities. The excluded names
     live in city-count.js so there is one place that says what a city is not; this holds the constant to that list. */
  for (const name of NOT_A_CITY) assert.ok(keys.includes(name), 'NOT_A_CITY names a key CITY_DEFS has: ' + name);
  assert.equal(CITY_COUNT, keys.length - NOT_A_CITY.length, 'CITY_COUNT in public/city-count.js is stale: CITY_DEFS has ' + keys.length + ' keys, ' + NOT_A_CITY.length + ' of them not cities');
});
