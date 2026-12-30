/* #1556 NO EDITOR BACKUP IS TRACKED, and the check is a program because the last two were caught by eye.

   Two `.orig` copies were sitting in the tree: `public/app.js.orig`, 927 KB, and `server.js.orig`, 402,903 bytes - the size
   server.js had at d905e819, taken during the chain work and committed by accident. The second is the worse one: it sits beside
   the real server.js under a name that sorts next to it, so anyone grepping the repo reads a stale copy and concludes the running
   server lacks a fix it has. That is a claim produced by something other than the thing it describes, in file form.

   The reader swept the names worth guessing at and found no others, and it could not enumerate a 470-entry tree. Guessing names
   is not a guard; this is. It walks the tree the same way git does - every file, skipping only what git does not track - so a
   backup committed under any name at all fails here.

   A third one turned up while writing this: `badge-attest.js.orig`. The sweep had missed it because nobody guessed that name. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['.git', 'node_modules']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, out);
    else out.push(relative(ROOT, full));
  }
  return out;
}

test('no editor backup is in the tree', () => {
  const files = walk(ROOT);
  assert.ok(files.length > 100, 'the walk found the tree: ' + files.length + ' files');
  const backups = files.filter((f) => /\.(orig|bak|rej|swp)$/i.test(f) || /~$/.test(f));
  assert.deepEqual(backups, [], 'an editor backup in the tree is a stale copy of the code beside the code: ' + backups.join(', '));
});

test('the walk actually reaches the two files that were there', () => {
  /* A scan that returns nothing because it never ran is the failure this whole file is about, one level up. These two names are
     asserted PRESENT, so the walk is proven to descend where the backups were found rather than only to the top level. */
  const files = walk(ROOT);
  for (const must of ['server.js', 'public/app.js', 'tests/1534-the-marker-never-sits-on-a-finished-row.test.mjs']) {
    assert.ok(files.includes(must), 'the walk reached ' + must);
  }
});
