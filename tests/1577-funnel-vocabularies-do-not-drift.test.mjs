/* #1577 THE FIVE LISTS THAT NAME THE SAME ACTIONS, AND THE MAP THAT SAYS WHICH IS WHICH.

   `docs/funnel-vocabularies.md` records what each list is for and where the names differ. This reads the map's JSON block and
   compares it with the lists in server.js, so changing a list without changing the map is red - and the failure mode the map
   exists to prevent is a query joining two lists on a name that differs, which returns zero rows and reads as no data.

   Not a refactor: the lists stay where they are. This is the guard the parent asked for, and it is deliberately about the
   CONTENT of each list rather than its shape, so a list can be reordered or reformatted without a false red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../docs/funnel-vocabularies.md', import.meta.url), 'utf8');
const map = JSON.parse(doc.slice(doc.indexOf('```json') + 7, doc.indexOf('```', doc.indexOf('```json') + 7)));

const listOf = (name) => {
  const m = server.match(new RegExp('const ' + name + ' = (?:new Set\\(\\[|\\[)([^\\])]*)\\]'));
  assert.ok(m, 'server.js still has ' + name);
  return [...m[1].matchAll(/'([a-z0-9_]+)'/g)].map(x => x[1]);
};

test('every list in the map is still the list in the code', () => {
  for (const name of ['FUNNEL_STEPS', 'STEPS', 'SESSION_GOALS']) {
    assert.deepEqual(listOf(name).slice().sort(), map[name].slice().sort(), name + ' matches the map - if you changed it, change docs/funnel-vocabularies.md too');
  }
  /* DAILY_GOALS is a table of [name, copy, count] rather than a list of strings */
  const daily = [...(server.match(/const DAILY_GOALS = \[(.*?)\];/s) || [, ''])[1].matchAll(/\['([a-z0-9_]+)'/g)].map(x => x[1]);
  assert.deepEqual(daily.slice().sort(), map.DAILY_GOALS.slice().sort(), 'DAILY_GOALS matches the map');
});

test('the step columns are the ones the map names', () => {
  for (const col of map.STEP_COLUMNS) assert.ok(server.includes(col), 'the map names a column the schema does not have: ' + col);
});

test('the equivalents are real: both spellings exist, and they are not the same word', () => {
  const all = new Set([...listOf('FUNNEL_STEPS'), ...listOf('STEPS'), ...listOf('SESSION_GOALS'), ...map.DAILY_GOALS]);
  for (const [a, b] of Object.entries(map.equivalents)) {
    assert.notEqual(a, b, 'an equivalent pair cannot be one word');
    assert.ok(all.has(a) || server.includes("'" + a + "'"), 'the map says ' + a + ' is used somewhere');
    assert.ok(all.has(b) || server.includes("'" + b + "'"), 'the map says ' + b + ' is used somewhere');
  }
  /* and the map has an entry for every action that is spelled two ways, which is what makes a join safe to write */
  assert.deepEqual(Object.keys(map.equivalents).sort(), ['city', 'collect', 'trail'], 'the three known differences are the three recorded');
});

console.log('1577 funnel vocabularies: five lists, one map, and the map is checked against the code');

/* #1627 THE TWO COLUMNS THAT LOOK ALIKE. `collected` is a tally and `collected_seq` is the client's report clock; reading one as
   the other produced a wrong number in a report on 1 Jan and a design question built on it. The map now says which is which, and
   this fails if the map loses that, or if the writer ever collapses the two into one value. */
test('the map says collected is a tally and collected_seq is a clock', () => {
  assert.match(doc, /\| `collected` \| how many pickups/, 'the map defines collected as the tally');
  assert.match(doc, /\| `collected_seq` \| the client's \*\*report sequence number\*\*/, 'and collected_seq as the sequence');
  assert.match(doc, /collected_seq` is a clock, not a tally/, 'in words that cannot be skimmed as the same thing');
});

test('the writer keeps them distinct, which is what makes the distinction true', () => {
  const update = server.match(/UPDATE funnel_sessions SET collected=\$2, collected_seq=\$3[^']*/);
  assert.ok(update, 'the funnel update still writes the two from two different parameters');
  /* the client's sequence is incremented per report, never set from the pickup count */
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /const colseq = \(state\._colSeq = \(state\._colSeq \|\| 0\) \+ 1\)/, 'collected_seq comes from a counter that goes up on every report');
  assert.ok(!/_colSeq = state\._collected/.test(app), 'and it is never the pickup count');
});
