/* #1667 THE CHECKER'S CLAIM HAS TO BE THE THING IT MEASURED.

   Its page scan read the top level of public/ only, so public/ember/index.html and public/docs-site/index.html were never opened
   while it printed "every address the pages carry is in the doc". All eight of theirs happened to be in the doc, so nothing was
   wrong - which is the state a guard must never be in: right by luck, and unable to say so.

   Two things are pinned here. The walk reaches nested pages and reports how many it opened. And the coverage rule is exercised in
   both directions with fixtures, because a branch that has only ever seen an empty set has never been seen to work. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scanPages, pageProblems } from '../ops/chain/mainnet-doc-check.mjs';

const A = '0x' + '1'.repeat(40), B = '0x' + '2'.repeat(40);

function fixture() {
  const dir = mkdtempSync(path.join(tmpdir(), 'lk-doc-'));
  writeFileSync(path.join(dir, 'top.html'), '<p>' + A + '</p>');
  mkdirSync(path.join(dir, 'ember'));
  writeFileSync(path.join(dir, 'ember', 'index.html'), '<p>' + B + '</p>');
  mkdirSync(path.join(dir, 'docs-site'));
  writeFileSync(path.join(dir, 'docs-site', 'index.html'), '<p>' + A + '</p>');
  mkdirSync(path.join(dir, 'dist'));
  writeFileSync(path.join(dir, 'dist', 'app.js'), 'const x = "' + B + '";');
  return dir;
}

test('the walk reaches nested pages and leaves the build alone', () => {
  const found = scanPages(fixture());
  const files = [...new Set(found.map((f) => f.file))].sort();
  assert.deepEqual(files, ['docs-site/index.html', 'ember/index.html', 'top.html'], 'three pages, and dist is not one of them');
  assert.equal(found.length, 3, 'three addresses across them');
});

test('an address a page carries and the doc does not is a failure', () => {
  const doc = new Set([A.toLowerCase()]);
  const problems = pageProblems(doc, scanPages(fixture()));
  assert.equal(problems.length, 1, 'exactly the one that is missing: ' + JSON.stringify(problems));
  assert.match(problems[0], /ember\/index\.html/, 'and it names the nested page, not just the top level');
});

test('and an address the doc does carry passes', () => {
  const doc = new Set([A.toLowerCase(), B.toLowerCase()]);
  assert.deepEqual(pageProblems(doc, scanPages(fixture())), []);
});
