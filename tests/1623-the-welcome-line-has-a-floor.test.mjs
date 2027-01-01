/* #1623 THE WELCOME LINE WAS SILENT BY CONSTRUCTION.

   It says what happened while you were away, and all three of its sentences need another person to have done something: read
   your line, walk into your city, leave a postcard at a landmark you stamped. In a world with two arrivals a week none of them
   is ever true, so a returning player was greeted with nothing at all.

   The floor: a return always says how long they were away and how many explorers their city holds now. The busier variants stay
   first, so this is the quiet-world case and not a replacement. This drives a real server: join, age the player's last open,
   read the player back, and read the line the server actually built. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { localServer } from './support/local-server.mjs';

const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-1623-')), 'world.json');

test('a return in a quiet world says how long they were away and who is here now', async (t) => {
  const B = await localServer(t, { env: { DATA_FILE: DATA, PGSSL: 'false' } });
  const J = { 'content-type': 'application/json' };
  const joined = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'Back' + Math.random().toString(36).slice(2, 6), district: 'none', adult: true, tz: 330 }) }).then((r) => r.json());
  const auth = { authorization: 'Bearer ' + joined.token };
  const id = joined.player.id;

  /* a first visit has nothing to say: a return is not an arrival */
  const first = await fetch(B + '/api/players/' + id, { headers: auth }).then((r) => r.json());
  assert.equal(first.welcome, null, 'a first-time read carries no welcome line: ' + JSON.stringify(first.welcome));

  /* age the open by three days, the way a player who left on Monday comes back on Thursday. The dev store keeps its players in
     memory and saves on change, so the file is edited between two servers rather than under a running one: this is a restart,
     which is also the honest shape of "they came back another day". */
  const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  assert.ok(saved.players[id], 'the join wrote the player to the store');
  saved.players[id].lastOpen = new Date(Date.now() - 3 * 86400000).toISOString();
  fs.writeFileSync(DATA, JSON.stringify(saved));

  const B2 = await localServer(t, { env: { DATA_FILE: DATA, PGSSL: 'false' } });
  const back = await fetch(B2 + '/api/players/' + id, { headers: auth }).then((r) => r.json());
  assert.ok(back.welcome && back.welcome.line, 'a return carries a line even when nobody else did anything: ' + JSON.stringify(back.welcome));
  assert.match(back.welcome.line, /^You were away 3 days/, 'and it says how long: ' + back.welcome.line);
  /* the count is of other explorers: the reader is in the city and must not be counted as company */
  assert.ok(!/1 explorer is/.test(back.welcome.line), 'the reader is not their own company: ' + back.welcome.line);
});
