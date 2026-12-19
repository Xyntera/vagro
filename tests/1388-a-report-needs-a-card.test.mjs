/* #1388 a report has to be about a card that exists.

   `store.reportPostcard` inserted into postcard_reports and counted, with nothing asking whether the id was a card. A card id
   is public - it is in the card's own row and in the reads it takes - so any id at all, including one nobody can see, came
   back `{ok:true, reports:1}` and the client removed the card from the screen with "Reported". Two consequences: a
   confirmation for something that did not happen, and a table that accepts a row per forged id (20 an hour per player,
   rate-limited but never bounded).

   No production path deletes a card, so the id a real client holds always has a row; this closes the forged-id case rather
   than a stale-card one. The id is now checked against postcards before anything is written, and the route refuses when the
   store finds no card.

   Fails on 513ee47, where the store inserts without the check and the route answers ok whatever the id was. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* brace-match a body from the first `{` at or after the needle, so a fixed character window cannot drift */
const body = (needle) => {
  const at = server.indexOf(needle);
  assert.ok(at > 0, 'found: ' + needle);
  const open = server.indexOf('{', at);
  let depth = 0, i = open;
  for (; i < server.length; i++) {
    if (server[i] === '{') depth++;
    else if (server[i] === '}') { depth--; if (!depth) break; }
  }
  return server.slice(open, i + 1);
};

/* the store asks postcards before it writes a report */
const store = body('async reportPostcard(cardId, playerId)');
const check = store.indexOf("FROM postcards WHERE id=$1");
const insert = store.indexOf('INSERT INTO postcard_reports');
const count = store.indexOf('FROM postcard_reports WHERE postcard_id=$1');
assert.ok(check > 0, 'the store looks the card up');
assert.ok(insert > check, 'before it writes the report');
assert.ok(count > insert, 'and the count still runs only for a card that is there');
assert.match(store, /if \(!card\.rowCount\) return null/, 'a missing card comes back as nothing, not as a report of zero');

/* the route refuses on that nothing, before it can say ok */
const route = body("if (action === 'postcards-report')");
const call = route.indexOf('const r = await store.reportPostcard(');
const refuse = route.indexOf('if (!r) return send(res, 404');
const ok = route.indexOf('send(res, 200, { ok: true, ...r })');
assert.ok(call > 0, 'the route calls the store');
assert.ok(refuse > call, 'and checks what it got back');
assert.ok(ok > refuse, 'so the ok answer can only follow a card that exists');
assert.match(route, /if \(!r\) return send\(res, 404, \{ error: '[^']+' \}\)/, 'the refusal is a 404 with a sentence, not a bare code');

/* the json store still answers, so a dev ping cannot throw on this route (#310) */
assert.match(server, /async reportPostcard\(\) \{ return \{ reports: 0, hidden: false \}; \}/, 'the dev store still answers');

console.log('1388 postcards: a report needs a card, and a missing card is a refusal rather than a confirmation');
