/* #1464 a share card that is opened is the only evidence the share pipe carries anyone.

   Two cards exist in the whole record, both made by one player on 15 Dec, and nothing ever recorded whether either was opened.
   So "nobody presses share" and "a shared card lands on nobody" were the same fact, and the arrival work cannot be judged
   without telling them apart.

   The property: the page and the image are counted, separately, on a card that exists, on a GET, and the counter can never fail
   the card. Two counters because they are two events - a page opened is a person, an image fetched is an unfurl in a chat (or a
   person), and neither is a join.

   Structural, against server.js, because both routes are inline in the request handler and neither is exported. Every check is a
   position in the file or a pattern on it, never a guessed-length window: #1400 exists because three tests read a function with
   `slice(at, at + N)` and one of them false-failed on an honest change. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

/* 1. THE COLUMNS EXIST. A counter with nowhere to land is a comment. */
assert.match(server, /ALTER TABLE share_cards ADD COLUMN IF NOT EXISTS page_views int not null default 0, ADD COLUMN IF NOT EXISTS image_views int not null default 0/,
  'share_cards carries both counters');

/* 2. THE POSTGRES STORE INCREMENTS EACH ONE, inside that one method, and the increment cannot break a card. */
const methodAt = server.indexOf('async countShareView(id, kind)');
assert.ok(methodAt > 0, 'the store has countShareView');
const nextMethodAt = server.indexOf('async ', methodAt + 10);
assert.ok(nextMethodAt > methodAt, 'the method has an end: the next store method follows it');
const imageAt = server.indexOf('image_views = image_views + 1');
const pageAt = server.indexOf('page_views = page_views + 1');
assert.ok(imageAt > methodAt && imageAt < nextMethodAt, 'an image fetch increments the image counter, inside countShareView');
assert.ok(pageAt > methodAt && pageAt < nextMethodAt, 'a page open increments the page counter, inside countShareView');
/* #1464 the failure is counted, not just swallowed: a schema regression that dropped the column would zero both counters
   forever, and a zero nobody can tell is broken reads as a real zero. Same shape as ipHashWrites. */
assert.ok(server.indexOf('shareViewWrites.ok++', methodAt) > methodAt, 'a successful count is counted');
assert.ok(server.indexOf('shareViewWrites.failed++', methodAt) > methodAt, 'and a failed one is counted too');
assert.match(server, /const shareViewWrites = \{ ok: 0, failed: 0 \};/, 'the counters exist');
assert.match(server, /ipHashWrites, shareViewWrites, joinRefusalWrites,/, 'and health carries them beside the join hash counters');
assert.ok(!/throw/.test(server.slice(methodAt, nextMethodAt)), 'the method still never throws at the request');

/* 3. THE ROUTE COUNTS, on a card that exists, on a GET, and tells the two events apart. */
const routeAt = server.indexOf("parts[0] === 's' && parts.length === 2");
assert.ok(routeAt > 0, 'the /s/<id> route exists');
const countAt = server.indexOf('countShareView', routeAt);
assert.ok(countAt > routeAt, 'the route counts a view');
assert.ok(countAt > server.indexOf('if (!card) return isImg', routeAt), 'counted only after the card is found: a dead link is not a view of a card');
assert.ok(countAt < server.indexOf('if (isImg) {', routeAt), 'counted before the image is served, so an image fetch reaches it too');
assert.match(server, /if \(req\.method === 'GET'\) store\.countShareView\(card\.id, isImg \? 'image' : 'page'\)\.catch\(\(\) => \{\}\);/,
  'GET only (a HEAD is a probe), and the image counted apart from the page');
assert.ok(!/countShareView\([^)]*HEAD/.test(server), 'a HEAD is never counted');

/* 4. THE DEV STORE ANSWERS, or a dev server throws on a card that a person opens. */
assert.match(server, /async countShareView\(\) \{/, 'the json dev store has the method too');

console.log('1464 share views: page and image counted apart, on a GET, on a card that exists, and never at the cost of the card');
