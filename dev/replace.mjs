/* #1462aa AN EDIT THAT MATCHED NOTHING MUST FAIL, not report success.

   Twice on 23 Dec a patch reported success and changed nothing: a rewrite that replaced everything from a test to the end of its
   file (deleting a desktop test the next PR body then described as updated), and a `String.replace` whose pattern had been removed
   by that rewrite. Both printed "ok", both were counted as done, and the second one was only found by a reviewer reading the tree.

   It is the same defect as the rest of the day in its most mechanical form: an operation whose success condition is "it returned"
   rather than "the thing changed".

     node dev/replace.mjs <file> <edits.json>

   edits.json: [{ "old": "...", "new": "...", "count": 1 }] - `count` defaults to 1 and is required exactly, so a pattern that now
   matches twice is a failure too, not a silent first-match. The file is written only when every edit applied, and the exit code is
   non-zero otherwise, naming the edit that matched nothing. */
import { readFileSync, writeFileSync } from 'node:fs';

const [target, editsPath] = process.argv.slice(2);
if (!target || !editsPath) {
  console.error('replace: usage: node dev/replace.mjs <file> <edits.json>');
  process.exit(2);
}

const original = readFileSync(target, 'utf8');
const edits = JSON.parse(readFileSync(editsPath, 'utf8'));
if (!Array.isArray(edits) || !edits.length) {
  console.error('replace: the edit list is empty - nothing to do is not a success');
  process.exit(2);
}

let text = original;
let changed = 0;
for (const [i, e] of edits.entries()) {
  const want = e.count === undefined ? 1 : e.count;
  const found = text.split(e.old).length - 1;
  if (found !== want) {
    console.error('replace: edit ' + i + ' matched ' + found + ' time(s), expected ' + want + '. Nothing was written. The pattern may have been changed by an earlier edit, or by a previous commit - a patch that matches nothing must fail.');
    process.exit(1);
  }
  text = text.split(e.old).join(e.new);
  /* #1462ad A two-step restore can legitimately return the file to its original text. The refusal stays - a false refusal is a red
     you can read, a false success is not - but the message says which it was. */
  if (text === original) { console.error('replace: edit ' + i + ' left the file unchanged since the edit before it (a replacement identical to its source, or a two-step restore). Nothing was written.'); process.exit(1); }
  changed++;
}

if (text === original || changed === 0) {
  console.error('replace: the file is byte-identical after ' + changed + ' edit(s); refusing to report success for a no-op');
  process.exit(1);
}
writeFileSync(target, text);
console.log('replace: ' + changed + ' edit(s) applied to ' + target + ' (' + original.length + ' -> ' + text.length + ' bytes)');
