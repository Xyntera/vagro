/* #505 a definition plus three copies is the shape this night spent hours removing, so the copies get a drift guard.

   The node-UA exclusion lives in four places in ops/FUNNEL.md: the `human` CTE that defines the filter, and the three
   queries people actually run. They cannot be compared byte for byte - the copies differ in column order and in where the
   comments sit - so the invariant is the one that catches the realistic mistake: every SQL block that narrows on
   `test_marker IS NULL` must also carry the three probe exclusions. It passes on today's file and fails the moment a
   fourth query is written from memory, which is exactly how the first one lost them. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../ops/FUNNEL.md', import.meta.url), 'utf8');
const blocks = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map(m => m[1]);
assert.ok(blocks.length >= 5, 'the sql blocks were found: ' + blocks.length);

const humanish = blocks.filter(b => /test_marker IS NULL/i.test(b));
assert.ok(humanish.length >= 4, 'blocks that narrow to unmarked players were found: ' + humanish.length);

for (const b of humanish) {
  const label = (b.match(/^\s*(?:--|WITH|SELECT)[^\n]{0,60}/) || [''])[0].trim().slice(0, 60);
  assert.match(b, /<>\s*'node'/, 'a block narrowing on test_marker must exclude the node UA: ' + label);
  assert.match(b, /%curl\/%/, 'and the curl probe: ' + label);
  assert.match(b, /%\s*QA/, 'and the QA name pattern: ' + label);
}

/* the block that is the definition sits under its own heading, so a reader knows which one to copy from */
const cte = blocks.find(b => /WITH human AS/.test(b));
assert.ok(cte, 'the human CTE is still the definition');
assert.ok(doc.indexOf('## Human filter') > 0 && doc.indexOf('## Human filter') < doc.indexOf('WITH human AS'), 'and it is under the Human filter heading, before the CTE');
