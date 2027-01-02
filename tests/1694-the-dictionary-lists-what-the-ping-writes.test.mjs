/* #1694 A COLUMN THE PING WRITES AND THE DICTIONARY DOES NOT LIST IS A COLUMN NOBODY CAN READ LATER.

   ops/FUNNEL.md is the page that says what each column means. Nine columns the first-touch ping writes were missing from it
   while every conclusion of the day was drawn from one of them - hint_at_3s, hint_at_10s, pointer_downs, pointer_moves,
   pad_touches, tap_source, first_collect_m, hidden_count and last_screen - and two of those nine had already been read wrongly
   for exactly the reason the page exists: pad_touches read 0 when the counter could only ever be 0, and hint_at_3s read false on
   a desktop where the card was never going to draw. A reviewer found the gap by reading. Reading again next month is not a plan.

   So the rule is a pin: every column the ping's own write sets must appear as a row in the dictionary's column table, and each
   of those rows must say what a null means, because "null" and "false" are the distinction that cost two readings. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

/* The ping's write, parsed rather than listed: a pin that carries its own copy of the column names fails when the copy is
   edited and passes when the ping grows a column, which is the opposite of what it is for. */
const ping = bodyOf(server, 'async firstTouchProbe(playerId, sid, p) {');
const setStart = ping.indexOf('UPDATE funnel_sessions SET');
const setEnd = ping.indexOf('WHERE session_id', setStart);
const pingCols = [...ping.slice(setStart, setEnd).matchAll(/([a-z][a-z0-9_]+)\s*=\s*COALESCE/g)].map(m => m[1]);

/* The probe also writes through three one-value marks on the same session row, and those are the other three of the nine that
   were missing: first_collect_m, hidden_count and last_screen (with hidden_ms and hidden_back_at beside them). They are parsed
   from the same server for the same reason - a name list here would go stale the day the ping grows a column. */
const marks = ['async sessionVisibility(playerId, sid, v) {', 'async sessionFirstCollectM(playerId, sid, m) {', "if (key === 'last_screen') {"]
  .flatMap(needle => {
    const body = bodyOf(server, needle);
    const from = body.indexOf('UPDATE funnel_sessions SET');
    const to = body.indexOf('WHERE', from);
    return from < 0 ? [] : [...body.slice(from, to).matchAll(/([a-z][a-z0-9_]+)\s*=\s*(?:COALESCE|GREATEST|\$)/g)].map(m => m[1]);
  });
const written = [...new Set([...pingCols, ...marks])];

/* The dictionary's column table, from its header to the paragraph after it. Rows are `| \`name\` | meaning |`. */
const tableStart = doc.indexOf('| column | meaning |');
const tableEnd = doc.indexOf('\nIndex:', tableStart);
const table = doc.slice(tableStart, tableEnd);
const rows = new Map([...table.matchAll(/^\|\s*`([a-z0-9_]+)`\s*\|\s*([^\n]*)$/gm)].map(m => [m[1], m[2]]));

test('the parse found the ping and the table, so a green here is not a green on nothing', () => {
  assert.ok(setStart > 0 && setEnd > setStart, 'the ping still sets columns in one statement');
  assert.ok(written.length >= 14, `the probe writes at least fourteen columns, parsed ${written.length}: ${written.join(', ')}`);
  for (const must of ['first_collect_m', 'hidden_count', 'last_screen', 'hint_at_3s', 'pad_touches']) assert.ok(written.includes(must), 'the parse found ' + must);
  assert.ok(tableStart > 0 && tableEnd > tableStart, 'the column table is still where this pin reads it');
  assert.ok(rows.size >= 25, `the table lists at least twenty-five columns, parsed ${rows.size}`);
});

test('every column the ping writes is a row in the dictionary', () => {
  const missing = written.filter(c => !rows.has(c));
  assert.deepEqual(missing, [], 'the ping writes a column the dictionary does not list: ' + missing.join(', ') +
    '. Add a row that says what it measures, what null means versus false, and its unit.');
});

test('and each of those rows says what a null means', () => {
  /* null-versus-false is the distinction this page exists for: a counter that never ran and a counter that read zero are two
     different findings, and so are a boolean nobody sampled and a boolean sampled false. A row that does not mention null is a
     row that leaves the reader to guess which one they are looking at. */
  const silent = written.filter(c => rows.has(c) && !/\bnull\b/i.test(rows.get(c)));
  assert.deepEqual(silent, [], 'these rows do not say what null means: ' + silent.join(', '));
});
