/* #1375 the chat arrival mark is written when the message is accepted, not when the request arrives.

   The route marked `markArrival(player.id, 'chat')` as its first statement, before the rate-limit check and before any
   validation. So a player whose message was refused - 429 too fast, an empty body, an unknown room, a safety rejection -
   was still recorded as having chatted. That column is what the funnel and the returning-session watch read, so a refused
   first message looked exactly like a player who talked.

   The client's own goal (bumpGoal('chat') in the chat form) already waited for the POST to resolve, so the goal was never
   the broken part; the measurement was.

   This asserts the order inside the route's POST branch, with an existence check before each index comparison: a missing
   string gives indexOf -1, which would satisfy "before" for the wrong reason. Fails on #1374, where the mark is the first
   statement of the route and therefore precedes every refusal. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const at = server.indexOf("if (action === 'chat') {");
assert.ok(at > 0, 'the chat route exists');
const open = server.indexOf('{', at);
let depth = 0, i = open;
for (; i < server.length; i++) {
  if (server[i] === '{') depth++;
  else if (server[i] === '}') { depth--; if (!depth) break; }
}
const route = server.slice(open, i + 1);

const post = route.indexOf("if (req.method === 'POST') {");
assert.ok(post > 0, 'the POST branch exists');
/* the POST branch alone: the GET branch below it has its own 400 and 405, which legitimately come after the mark */
const getAt = route.indexOf("if (req.method === 'GET') {", post);
assert.ok(getAt > post, 'the GET branch is still after the POST branch');
const postBody = route.slice(post, getAt);

const mark = postBody.indexOf("store.markArrival(player.id, 'chat')");
assert.ok(mark > 0, 'the route still marks the chat arrival');

const accepted = postBody.indexOf('return send(res, 201,');
assert.ok(accepted > 0, 'the accepted reply exists');
assert.ok(mark < accepted, 'the mark is written before the accepted reply is sent');

/* every refusal in the POST branch comes before the mark */
const refusals = [];
let idx = postBody.indexOf('return send(res, 4');
while (idx >= 0) { refusals.push(idx); idx = postBody.indexOf('return send(res, 4', idx + 1); }
assert.ok(refusals.length >= 4, 'the POST branch still has its refusals: 429, two 400s and the safety 422, got ' + refusals.length);
for (const r of refusals) assert.ok(r < mark, 'a refusal returns before the arrival is marked: ' + postBody.slice(r, r + 60));

/* and the rate limit is one of them, named, so deleting it cannot leave this green */
assert.match(postBody, /return send\(res, 429, \{ error: 'too many messages' \}\)/, 'the rate limit still refuses with 429');
assert.match(postBody, /return send\(res, 422,/, 'and the safety rejection is still there');

console.log('1375 chat mark: written on accept, after all ' + refusals.length + ' refusals');
