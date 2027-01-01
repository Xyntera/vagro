/* #1658 ONE NUMBER, ONE DEFINITION, AND A RECONCILER THAT CAN FAIL.

   Three things went wrong together and none of them was visible from any single test:
   1. public/city-count.js said 40, because it was pinned to the number of keys in CITY_DEFS - which counts the hub and the two
      anchored districts (bogotadowntown is La Candelaria in bogota, lagosisland is Lagos Island in lagos) as cities. The world
      has 37. Every copy surface said 37, so the share line and the pages disagreed while both were "pinned".
   2. ops/derive-counts.mjs re-derived the number from the server's CITIES list with its own field-length heuristic, so the repo
      held two definitions of "city" that happened to agree.
   3. That script stopped matching the join-card sentence the day the copy changed from "No account." to "No account needed.",
      and it exited 1 on every run since - while ops/deploy/deploy-pr.sh called it as `|| echo "WARN: place counts not derived"`.
      A reconciler whose failure is a warning is not a reconciler; it is a comment that runs.

   This test is the three in order: the count comes from the file that names its exclusions, the reconciler RUNS and succeeds
   here (so a broken pattern is red in CI, not a warning in a deploy log), and every surface states the same number. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CITY_COUNT, NOT_A_CITY } from '../public/city-count.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const words = (n) => {
  const ones = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
  const tens = ['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
  if (n < 20) return ones[n];
  const t = Math.floor(n / 10), r = n % 10;
  return tens[t] + (r ? '-' + ones[r] : '');
};

test('the count is a city count: the hub and the two districts are named and excluded', () => {
  assert.equal(CITY_COUNT, 37, 'the world has 37 cities');
  assert.deepEqual([...NOT_A_CITY].sort(), ['bogotadowntown', 'elysiumhub', 'lagosisland'], 'and it says which three are not cities');
});

test('the reconciler runs, and it says the same number', () => {
  const r = spawnSync(process.execPath, ['ops/derive-counts.mjs'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, 'derive-counts exited ' + r.status + ': ' + (r.stderr || '').slice(-300));
  assert.match(r.stdout, new RegExp(CITY_COUNT + ' cities'), 'and it reports ' + CITY_COUNT + ' cities');
});

test('the deploy stops when the count does not reconcile', () => {
  const deploy = read('ops/deploy/deploy-pr.sh');
  const line = deploy.split('\n').find((l) => l.includes('ops/derive-counts.mjs'));
  assert.ok(line, 'the deploy still runs it');
  assert.ok(!/\|\|\s*echo/.test(line), 'and does not treat its failure as a warning: ' + line.trim());
});

test('every surface states that one number', () => {
  const landing = read('public/landing.html');
  const said = [...landing.matchAll(/(\d+)\s+cities?\b/gi)].map((m) => Number(m[1]));
  assert.ok(said.length > 0, 'the landing page names the count');
  for (const n of said) assert.equal(n, CITY_COUNT, 'landing says ' + n + ' cities, the world has ' + CITY_COUNT);

  const docs = read('public/docs-site/index.html');
  const docsSaid = [...docs.matchAll(/(\d+)\s+cities?\b/gi)].map((m) => Number(m[1]));
  assert.ok(docsSaid.length > 0, 'the docs page names the count');
  for (const n of docsSaid) assert.equal(n, CITY_COUNT, 'docs say ' + n + ' cities, the world has ' + CITY_COUNT);

  const man = read('public/manifest.webmanifest');
  const manSaid = [...man.matchAll(/(\d+)\s+cities?\b/gi)].map((m) => Number(m[1]));
  for (const n of manSaid) assert.equal(n, CITY_COUNT, 'the manifest says ' + n + ' cities');

  const index = read('public/index.html');
  const word = words(CITY_COUNT);
  const spelled = word.charAt(0).toUpperCase() + word.slice(1);
  assert.ok(index.includes('<p class="lk-sub">' + spelled + ' cities.'), 'the join card says "' + spelled + ' cities."');

  const card = read('public/founder-card.js');
  assert.match(card, /import\s*\{\s*CITY_COUNT\s*\}\s*from\s*'\/city-count\.js'/, 'the founder card imports the count');
  assert.match(card, /CITY_COUNT \+ ' cities, one world'/, 'and draws it rather than a typed number');
});
