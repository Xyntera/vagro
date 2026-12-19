/* #1377 the chat column's discontinuity is written down where it will be read.

   #1375 moved the chat arrival mark into the accepted branch, which was right, and made every chat figure before it wrong in
   a way nobody can see afterwards: a refused message and an accepted one are the same row. The rows cannot be cleaned (a
   player who later chatted legitimately has the same row), so the honest thing is to mark the break.

   This is a documentation pin, not a behaviour test, and it says so: it asserts the two places a reader would look carry the
   commit that moved the mark and what it means for the series - the schema comment beside the column, and the funnel
   document. Deleting either now leaves the suite red instead of leaving a step change to be mistaken for player behaviour. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const funnel = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');

/* the schema comment sits directly above the arrivals create, so it is in the file a reader opens to ask what the column is */
const create = server.indexOf('CREATE TABLE IF NOT EXISTS arrivals (');
assert.ok(create > 0, 'the arrivals table is still created here');
const before = server.slice(Math.max(0, create - 1200), create);
assert.match(before, /#1377 arrivals\.chat and funnel_sessions\.chat are not comparable across 3cee3bd/, 'the schema says which commit moved the mark');
assert.match(before, /before the rate limit and before any validation/, 'and what was wrong before it');
assert.match(before, /only when the message\s*was accepted/, 'and what it means after it');
assert.match(before, /Do not try to clean old rows/, 'and that the old rows are not to be cleaned');

/* the funnel document is where a report reader looks */
const at = funnel.indexOf('## The chat column, and where it changed');
assert.ok(at > 0, 'the funnel document has the section');
const section = funnel.slice(at, at + 1400);
assert.match(section, /3cee3bd/, 'it names the commit');
assert.match(section, /429/, 'and the refusal that used to count as a conversation');
assert.match(section, /steps down across that date is the fix/, 'and how to read a step change across it');

/* and the client claim in the document is true of the code */
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /if \(e\.status >= 400 && e\.status < 500\) refuse\(msg, 'chat', true\); else chatStatus\(msg, true\);/, 'the chat box still answers a refusal as a refusal (#1376)');

console.log('1377 chat break: named in the schema and in ops/FUNNEL.md');
