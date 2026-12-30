/* #1380 one fact, one writer: the chat column is written by the route that knows the message was accepted, and by nothing else.

   #1375 moved the server's chat mark into the accepted branch, and the document and the comment then described the column as
   "written in the accepted branch". That was true of one of its two writers. The other was the client: the ping's funnel steps
   mapped chat onto the same columns (mark('chat')), and mark writes both tables. So arrivals.chat had a server-authoritative
   door and a client-asserted one, and funnel_sessions.chat had only ever had the client's claim.

   The client's claim was correct - it marks the step after the POST resolves, and api() throws on 4xx - so no data is wrong.
   The guarantee was wrong: "the client does not lie today" is not "the client cannot lie", and a future client that marked
   optimistically would reopen the hole with the server none the wiser and the document still saying it was safe.

   This test fails on 58e96dd, where the ping still maps chat. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const funnel = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

const braceAt = (src, from) => {
  const open = src.indexOf('{', from);
  let depth = 0, i = open;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (!depth) break; }
  }
  return [open, i];
};

/* the route writes both tables, and only in its accepted branch */
const chatAt = server.indexOf("if (action === 'chat') {");
assert.ok(chatAt > 0, 'the chat route exists');
const [, chatEnd] = braceAt(server, chatAt);
const route = server.slice(chatAt, chatEnd + 1);
const markAt = route.indexOf("store.markArrival(player.id, 'chat')");
assert.ok(markAt > 0, 'the route marks the arrival');
assert.ok(route.indexOf("store.markSession(player.id, SID_OF(req), 'chat')") > markAt, 'and the session row in the same step');
const accepted = route.indexOf('return send(res, 201,');
assert.ok(markAt < accepted, 'both marks are written before the accepted reply');
/* the POST branch alone: the GET branch below it has its own 400 and 405, which are not refusals of a message */
const getAt = route.indexOf("if (req.method === 'GET') {", route.indexOf("if (req.method === 'POST') {"));
assert.ok(getAt > 0, 'the GET branch follows the POST branch');
const post = route.slice(0, getAt);
let r = post.indexOf('return send(res, 4');
while (r >= 0) { assert.ok(r < markAt, 'a refusal returns before the mark: ' + post.slice(r, r + 50)); r = post.indexOf('return send(res, 4', r + 1); }

/* the ping no longer maps chat onto those columns */
const pingAt = server.indexOf('if (FUNNEL_STEPS.has(st))');
assert.ok(pingAt > 0, 'the ping step mapping exists');
const pingLine = server.slice(pingAt, pingAt + 700);
assert.ok(!/mark\('chat'\)/.test(pingLine), 'the ping no longer writes chat');
assert.match(pingLine, /mark\('stamped'\)/, 'it still writes stamped');
/* #1562 the pickup step no longer writes `collected` (it wrote points above the join bonus into a column that holds a pickup
   count). The column still gets its mark, from the ping's own client count - so the assertion moves to the writer that remains
   rather than being dropped. */
assert.match(server.slice(pingAt), /mark\('collected', Number\(body\.collected\) \|\| 0, Number\(body\.colseq\) \|\| 0\)/, 'and collected, from the client count');
assert.match(pingLine, /#1380 chat is not mapped here/, 'and says why, so it is not re-added as an obvious omission');

/* the document says the same thing as the code */
assert.match(funnel, /One writer, from #1380/, 'the funnel document records the single writer');
assert.match(funnel, /The ping no longer maps that step/, 'and what changed');

/* the pickup mark is the deliberate exception, and the reason is written where the mark is */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const pickupAt = app.indexOf("markStep('pickup')");
assert.ok(pickupAt > 0, 'the pickup mark exists');
const after = app.slice(pickupAt, pickupAt + 1400);
assert.match(after, /#1380 DECISION, not an oversight/, 'the pickup mark is documented as a decision');
assert.match(after, /the player has already done by the time the award is refused/, 'with the reason it differs from chat');

console.log('1380 chat: one writer (the route, on both tables), the ping no longer maps it, pickup documented as the exception');
