/* #1462at every vocabulary the client speaks has to be a vocabulary the server accepts.

   #1462s found the card's three marks refused with 400 `unknown field` for a whole build cycle, silently, because the client and
   the route each had their own list and nothing read them against each other. This is that check for the other two lists the
   client sends by name: the emotes and the day's goal keys.

   A vocabulary mismatch is invisible by construction - the server answers 400, the client swallows it, and the feature simply
   does not happen. So the check is cheap and the failure it prevents is silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canary } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const nextThing = readFileSync(new URL('../public/next-thing.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* 1. EMOTES: the keys the client can name, against the list the route accepts. `none` is not in the server's list on purpose -
   the route special-cases it before the check, as the stop signal. */
const emoLine = app.match(/const EMO = \{([^}]+)\}/);
assert.ok(emoLine, 'the client still has its emote table');
const clientEmotes = [...emoLine[1].matchAll(/([a-z]+):/g)].map(m => m[1]);
const emoteList = server.match(/const EMOTES = \[([^\]]+)\]/);
assert.ok(emoteList, 'the server still has its emote list');
const serverEmotes = [...emoteList[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
canary(clientEmotes.length, 15, 'client emotes found');
canary(serverEmotes.length, 15, 'server emotes found');
assert.deepEqual(clientEmotes.filter(e => !serverEmotes.includes(e)), [],
  'every emote the client can send is one the route accepts');
assert.match(server, /String\(body\.emote \|\| ''\) === 'none'\) \{ emotes\.delete/, 'and the stop signal is handled before the list');

/* 2. GOALS: the keys the day's goals carry, against the route's enum. */
const goalLine = nextThing.match(/export const GOALS = \[([\s\S]*?)\];/);
assert.ok(goalLine, 'the goals table is still here');
const clientGoals = [...goalLine[1].matchAll(/\['([a-z]+)'/g)].map(m => m[1]);
const goalEnum = server.match(/const SESSION_GOALS = \[([^\]]+)\]/);
assert.ok(goalEnum, 'the server still has its goal enum');
const serverGoals = [...goalEnum[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
canary(clientGoals.length, 4, 'client goals found'); /* #1526 the city goal left the set */
assert.deepEqual(clientGoals.filter(g => !serverGoals.includes(g)), [],
  'every goal key the client offers is one the route accepts');

console.log('1462at vocabularies: ' + clientEmotes.length + ' emotes and ' + clientGoals.length + ' goals, both accepted by the route');
