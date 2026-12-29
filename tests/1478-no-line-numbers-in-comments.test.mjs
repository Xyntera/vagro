/* #1478 A LINE NUMBER IN A COMMENT IS A CLAIM THAT GOES STALE WITHOUT ANYONE EDITING IT.

   Swept tonight for a different reason and found three: `public/app.js:5456` cited the collect guard, which had moved to 5514 by the
   time the sweep ran (moved by the very commits that week's work was made of); `app.js:33` cited an import that is now at 190; and
   `server.js:1346` cited the /play route, which is at 1753 and 1346 is ITEM_WEIGHTS. All three were true when written and none of
   them was edited to become false - that is the defect: a citation drifts while the sentence around it stays confident.

   The rule is not "never cite", it is "cite something that cannot move": a function name, an element id, a named route. This test
   holds the five shipped source files to it, so the next citation has to be an anchor rather than a coordinate. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const files = ['../public/app.js', '../server.js', '../public/index.html', '../public/style.css', '../streak.js'];
/* #1490 THE PATTERN WAS TOO NARROW TO CATCH THE FILE IT WAS WRITTEN FOR. It named four stems, so `style.css:1576` was invisible - and
   `public/app.js` carried three of those (the chip standing down, twice, and the [tabindex] ring). It now matches any `<file>.<ext>:<digits>`,
   `line NNN` and `#LNNN`. WHAT IT STILL CANNOT SEE, said here so a green run is not read as coverage: a citation with no number at all,
   or a right-looking anchor that points at the wrong function, passes by construction. This test catches the coordinate; only a reader
   catches the wrong name. */
const CITE = /\b[A-Za-z0-9_.-]+\.(?:js|mjs|cjs|html|css|json|md|sh|py):\d+|\bline\s+\d{2,}\b|#L\d{2,}/g;

test('no source comment cites another file by line number', () => {
  const found = [];
  for (const f of files) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const m of src.match(CITE) || []) found.push(f.replace('../', '') + ' -> ' + m);
  }
  assert.deepEqual(found, [], 'a line number is a coordinate that moves; name the function, the id or the route instead: ' + found.join(', '));
});
