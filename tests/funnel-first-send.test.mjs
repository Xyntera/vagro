/* #313 incident 5: the client used to send the three first-touch keys on every ping for the life of the page, and the server
   ran up to three no-op writes per player per ping. Each key now goes only until the server echoes that it has it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

assert.ok(app.includes("state._firstGot || (state._firstGot = {})"), 'the client keeps what the server already has');
assert.ok(app.includes("!got.firstMoveMs"), 'and skips a key it has already sent');
assert.ok(app.includes("if (pr && Array.isArray(pr.firstGot))"), 'the ping response marks keys as sent');
assert.ok(server.includes("firstGot") && server.includes("firstGot }"), 'the server echoes which keys it took');
console.log('funnel first send: ok');
