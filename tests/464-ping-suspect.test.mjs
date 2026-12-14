/* A session that arrives with no browser is marked even if it never joins a city.

   Main, 7:17pm: "a session that arrives with no browser should still be marked even if it never joins a city, because the probes
   that hit this evening did exactly that." The join handler was the only door writing the label; the ping handler is the first
   request every client makes, including one that loads the page and never joins. And the label must be first-write-wins, so a
   later request cannot overwrite the reason a rule matched with a weaker one.

   This is a source assertion: it reads the two call sites in server.js. It can see that the ping path asks the same question the
   join path asks, and it cannot see a live probe being labelled. That is checked against the table. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const setter = src.slice(src.indexOf('async setJoinSuspect('), src.indexOf('async setJoinSuspect(') + 320);
assert.ok(/AND join_suspect IS NULL/.test(setter), 'the label is written once, first reason wins: ' + setter.slice(0, 200));

const pingAt = src.indexOf("action === 'ping'");
assert.ok(pingAt > 0, 'the ping handler is still in server.js');
const ping = src.slice(pingAt, pingAt + 2000);
assert.ok(/suspectReason\(req\.headers/.test(ping), 'the ping path asks the same question the join path asks');
assert.ok(/setJoinSuspect\(player\.id/.test(ping), 'and stores the answer against the player');
assert.ok(!/setTestMarker/.test(ping), 'without turning a suspect session into a marked one, which would exempt it from the join limit');
