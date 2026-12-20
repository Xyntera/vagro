/* #421 deliberate version of the bug the persistence guard caught by accident: a guard that reads a field off the player
   row the query never selected is not a guard. The share handler refused test accounts with `pl.test_marker`, but the
   Postgres player query did not return test_marker, so the refusal was always false and a marked account published a card.
   This test derives the allowed fields from the query itself and then fails if any getPlayer caller reads a field that is
   not in it. Source check, not a runtime one - it cannot prove the guard's logic, only that the data it reads exists. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../server.js', import.meta.url), 'utf8');

const sel = src.match(/SELECT ([^`]*?) FROM players WHERE id=\$1/);
assert.ok(sel, 'the player query by id was not found in server.js');

const allowed = new Set();
for (const part of sel[1].split(',')) {
  const p = part.trim();
  if (!p) continue;
  const alias = p.match(/AS "([^"]+)"/);
  const col = p.split(/\s+/)[0];
  allowed.add(col);
  allowed.add(col.replace(/_([a-z])/g, (_, c) => c.toUpperCase())); // the file store spells these in camelCase
  if (alias) allowed.add(alias[1]);
}

/* properties that are not columns of the row: methods and locally added state */
const NOT_A_COLUMN = new Set(['id', 'then', 'toJSON']);

const callers = [...src.matchAll(/const (\w+) = (?:await )?(?:store\.)?getPlayer\([^)]*\)/g)];
test('the query returns the fields the code reads off its result', () => {
  assert.ok(callers.length >= 3, 'expected several getPlayer call sites, found ' + callers.length);
  const bad = [];
  for (const m of callers) {
    const v = m[1];
    const from = m.index;
    const to = src.indexOf('\n  if (req.method', from) === -1 ? from + 2500 : Math.min(src.indexOf('\n  if (req.method', from), from + 4000);
    /* #1394 the cap is a fixed window, so it can land inside a token: a block cut after "player.i" of "player.id" invents a
       read called `player.i` and the test then reports a field the query never had. End the block at the last line break
       before the cap, so a match is always a whole word the source actually contains. */
    const block = src.slice(from, Math.max(from, src.lastIndexOf('\n', to)));
    for (const r of block.matchAll(new RegExp('\\b' + v + '\\.(\\w+)', 'g'))) {
      const prop = r[1];
      if (NOT_A_COLUMN.has(prop) || allowed.has(prop)) continue;
      bad.push(v + '.' + prop);
    }
  }
  assert.deepEqual([...new Set(bad)], [], 'these reads come off a player row the query does not select: ' + [...new Set(bad)].join(', '));
});

test('the share guard reads a field the query returns', () => {
  const start = src.indexOf("url.pathname === '/api/share'");
  const guard = src.slice(start, src.indexOf("url.pathname === '/api/presence'", start));
  const read = [...guard.matchAll(/\bpl\.(\w+)/g)].map(m => m[1]).filter(p => !NOT_A_COLUMN.has(p));
  assert.ok(read.length > 0, 'the share handler no longer reads the player row - did the guard move?');
  for (const prop of read) assert.ok(allowed.has(prop), 'the share guard reads pl.' + prop + ', which the player query does not return');
});
