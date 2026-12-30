/* #1324 hid "Say hello in chat" from a player alone in a city, because the words asked for something no one would hear.

   #1524 SUPERSEDED THAT RULE, and this file now pins the new one rather than deleting the history: the set belongs to the
   server (#1521 counts all five from kept_days), so the client cannot subtract a goal the server counts. Hiding the chat row
   made the client's all-done check close a day the server still had open, which is the streak not being kept. What the panel
   does instead of hiding the row is say, once, that nobody else is here right now (goalAloneNote).

   What is kept from #1324: the two pickers still consult goalOffered, so there is one place that answers "is this goal in the
   day's set" - it now answers yes for every goal. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function goalOffered(');
assert.ok(at > 0, 'goalOffered exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const offered = (g, online) => new Function('state', body + '\nreturn goalOffered;')({ _online: online })(g);

const GOALS = [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['chat', 'Say hello in chat', 1], ['route', 'Travel 400 m on a vehicle', 400]]; /* #1526 the city goal left the set */

/* every goal, alone or with company: the set is the server's and the client does not filter it */
for (const online of [undefined, 0, 1, 2, 7]) {
  for (const g of GOALS) assert.equal(offered(g, online), true, g[0] + ' stays in the set at online=' + online);
}

/* a state that throws does not take a goal away */
assert.equal(new Function('state', body + '\nreturn goalOffered;')(null)(['chat', 'Say hello in chat', 1]), true, 'no state still offers every goal');

/* both pickers still consult it: one place answers the question */
assert.ok(/if \(held && \(s\.n\[held\[0\]\] \|\| 0\) < held\[2\] && goalOffered\(held\)\) pick = held;/.test(app),
  'the held goal is read against the set');
assert.ok(/for \(const g of order\) if \(\(s\.n\[g\[0\]\] \|\| 0\) < g\[2\] && goalOffered\(g\)\) \{ pick = g; break; \}/.test(app),
  'and so is the rotation');

/* the replacement for the hidden row: one sentence, where the rows are */
assert.ok(/function goalAloneNote\(\)/.test(app), 'the panel has a line for a quiet city');
assert.ok(/Nobody else is in this city right now; a chat you send is still kept for the next player\./.test(app),
  'and it says what is true rather than hiding the goal');
