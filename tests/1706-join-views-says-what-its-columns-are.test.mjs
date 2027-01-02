/* #1706 THE TABLE THAT DECIDES WHO COUNTS AS A PERSON HAD NO DICTIONARY.

   ops/FUNNEL-WORTH-READING.md listed join_views' columns in a sentence and stopped: `at`, `ua`, `referrer`, `rig`,
   `ip_hash`, `visit_id`. Three columns added since - `flag_reason`, `dwell_ms`, `pointer_downs`, `scrolled` - were not
   there, and the file is the page a reader is sent to when asking whether a count is people. The same defect the reviewer
   found in FUNNEL.md, in the other page.

   The pin reads the schema out of server.js rather than a list written here: every column the table is created with or
   altered to gain must appear in the dictionary, and every column the dictionary names must exist, because a dictionary
   that invents a column is the same lie in the other direction. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../ops/FUNNEL-WORTH-READING.md', import.meta.url), 'utf8');

/* the CREATE TABLE's columns, then every ADD COLUMN the same table gains */
const createAt = server.indexOf('CREATE TABLE IF NOT EXISTS join_views (');
const create = server.slice(createAt, server.indexOf('`);', createAt));
/* the CREATE is one line, so the body is split on commas and each part names its column first */
const body = create.slice(create.indexOf('(') + 1);
const created = body.split(',').map(part => (part.trim().match(/^([a-z_][a-z0-9_]*)\s/) || [])[1]).filter(Boolean);
/* one ALTER can add several columns, and only the first is preceded by the table name: take every statement that names
   join_views and read all of its ADD COLUMNs. */
const alters = [...server.matchAll(/ALTER TABLE join_views[^`]*/g)].map(m => m[0]).join(' ');
const added = [...alters.matchAll(/ADD COLUMN IF NOT EXISTS ([a-z_][a-z0-9_]*)/g)].map(m => m[1]);
const schema = [...new Set([...created, ...added])].sort();

/* the dictionary's rows for this table: the paragraph that starts at the join_views bullet and runs to the next bullet */
const start = doc.indexOf('- **`join_views`**');
const end = doc.indexOf('\n- **`funnel_sessions`**', start);
const section = doc.slice(start, end > start ? end : doc.length);
/* one row can name two columns (`id`, `at`), so every backticked name in the row's first cell counts */
const rows = [...section.matchAll(/^\s*\|\s*([^|]*)\|([^\n]*)$/gm)];
const documented = [...new Set(rows.flatMap(([, first]) => [...first.matchAll(/`([a-z_][a-z0-9_]*)`/g)].map(x => x[1])))];

test('the schema and the dictionary were both found, so a green here is not a green on nothing', () => {
  assert.ok(schema.length >= 10, `the table has at least ten columns, parsed ${schema.length}: ${schema.join(', ')}`);
  assert.ok(documented.length >= 10, `the dictionary lists at least ten, parsed ${documented.length}`);
  assert.ok(section.length > 500, 'the section is the one this reads');
});

test('every column the table has is in the dictionary', () => {
  /* `id` and `at` are one row in the dictionary, and the two of them are the only pair allowed to share one */
  const missing = schema.filter(c => !documented.includes(c) && !(c === 'id'));
  assert.deepEqual(missing, [], 'the table has a column the dictionary does not list: ' + missing.join(', '));
});

test('and the dictionary does not invent a column', () => {
  const extra = documented.filter(c => !schema.includes(c));
  assert.deepEqual(extra, [], 'the dictionary names a column the table does not have: ' + extra.join(', '));
});

test('each column says what its null means, which is the distinction that has cost us twice', () => {
  const data = rows.filter(([, first]) => !/^\s*(column|---)/.test(first.replace(/`/g, '')));
  const silent = data.filter(([, , meaning]) => !/\bnull\b/i.test(meaning)).map(([, first]) => first.replace(/`/g, '').trim());
  assert.deepEqual([...new Set(silent)], [], 'these rows do not say what null means: ' + [...new Set(silent)].join(', '));
});
