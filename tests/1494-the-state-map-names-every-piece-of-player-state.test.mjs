/* #1494 THE MAP MUST NOT ROT INTO A WISH LIST. ops/STATE-MAP.md is an inventory of what the server holds and what the client
   supplies; the risk with a document like this is that it is written once, read once, and quietly stops being true. So the rows that
   are not the server's are pinned to the evidence they rest on.

   What a source pin cannot do is prove the table's judgement - "server" versus "client" is a reading, not a string. What it can do is
   notice the day a row's evidence moves: if `speedFor(body.veh)` stops being the call site, or the flight badge stops being awarded
   from the ping body, the row that says "client" is wrong and this file goes red.

   Each pin names the one thing it owns, per the rule in tests/README.md. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const map = readFileSync(new URL('../ops/STATE-MAP.md', import.meta.url), 'utf8');

test('the map carries the rule that sits above the classes', () => {
  assert.ok(map.includes('The server cannot prove a player was anywhere'), 'the rule is stated in the map');
  assert.ok(/never become \(c\)/.test(map), 'and says a position-derived fact can never become checked');
  assert.ok(/Nothing of value may\s*>?\s*be gated on a position-derived fact/.test(map) || map.includes('Nothing of value may'), 'and says nothing of value may gate on one');
});

test('every BADGE_DEFS[n] the map names resolves, and the prose beside it is that badge', () => {
  /* THE READER'S DESIGN, and it is better than a string search: a "does not contain BADGE_DEFS[5]" test dies to a rewrap and would
     not notice a re-index. This extracts every index the document names, parses the array out of server.js BY POSITION, and checks
     that each index resolves and that the prose names the same badge. It fails on the old spelling, on a re-index, and on a rename.
     POSITION, not badge id: `BADGE_DEFS[4]` is the fifth entry, which is the badge whose id is 5 - the two numbers differ, and
     conflating them is what made the first version of this document wrong. */
  const block = server.slice(server.indexOf('const BADGE_DEFS = ['), server.indexOf('];', server.indexOf('const BADGE_DEFS = [')));
  const names = [...block.matchAll(/\{ id: (\d+), name: '([^']+)'/g)].map((m) => ({ id: m[1], name: m[2] }));
  assert.ok(names.length >= 5, 'the badge definitions were parsed by position: ' + JSON.stringify(names));

  const cited = [...new Set([...map.matchAll(/BADGE_DEFS\[(\d+)\]/g)].map((m) => m[1]))];
  assert.ok(cited.length > 0, 'the map cites at least one definition');
  for (const n of cited) {
    assert.ok(names[Number(n)], 'BADGE_DEFS[' + n + '] resolves in server.js, so the document is not naming an undefined entry');
  }
  /* the prose: the map calls the Pilot badge by name beside the index it cites, and that index must BE Pilot */
  const flat = map.replace(/\n\s+/g, ' ');
  const m = flat.match(/the Pilot badge[\s\S]{0,240}?BADGE_DEFS\[(\d+)\]/i);
  assert.ok(m, 'the map names the Pilot badge beside the definition it cites');
  assert.equal(names[Number(m[1])].name, 'Pilot', 'and the index it cites is the entry whose name is Pilot, which is ' + JSON.stringify(names[Number(m[1])]));
  assert.ok(map.includes('never be (c)'), 'the flew end state is written down');
});

test('the map keeps its three classes and names the rows in the middle one', () => {
  for (const row of ['(a) the client holds it', '(b) the server holds it, the client asserts it, nothing checks it', '(c) the server holds it and checks it']) {
    assert.ok(map.includes(row), 'the map still defines ' + row);
  }
  for (const row of ['Vehicles owned', 'pos.veh', 'facts.flew', 'tz']) {
    assert.ok(map.includes(row), 'the map still names ' + row);
  }
});

test('the three client-supplied facts the map names are still client-supplied', () => {
  assert.ok(/speedFor\(body\.veh\)/.test(server), 'the speed class still comes from the ping body');
  assert.ok(/body\.veh === 'plane'/.test(server) && /body\.y >= 10/.test(server), 'the flight badge is still awarded from the ping body');
  assert.ok(/Number\(player\.tzOffset\)/.test(server), 'the day is still built from an offset the client sent');
});

test('and the states the map calls the server side still take no value from the body', () => {
  assert.ok(!/body\.points/.test(server), 'no route takes a points total from the body');
  assert.ok(/bumpDay\(/.test(server), 'kept_days is still written server-side');
});

test('every (b) row names a drive, and the drive exists', () => {
  /* #1528 THE (b) LIST IS SHORT ENOUGH TO CLOSE, and closing it needs evidence rather than a reading. The map names one drive per
     (b) row; this checks that each named file is really in the tree, so a row cannot be called "driven" by a file that was renamed
     or never written. The drives themselves assert the behaviour - this only keeps the index of them honest. */
  const section = map.slice(map.indexOf('## The (b) rows'), map.indexOf('## The (a) row'));
  const named = [...new Set([...section.matchAll(/tests\/[A-Za-z0-9._-]+\.test\.mjs/g)].map((m) => m[0]))];
  assert.ok(named.length >= 3, 'the (b) section names its drives: ' + JSON.stringify(named));
  for (const f of named) {
    assert.ok(readFileSync(new URL('../' + f, import.meta.url), 'utf8').length > 0, f + ' is in the tree');
  }
  for (const row of ['facts.flew', 'tz', 'pos.veh']) assert.ok(section.includes(row), 'the (b) section still lists ' + row);
});
