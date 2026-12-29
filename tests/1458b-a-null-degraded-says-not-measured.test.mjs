/* #1458 A NULL IS NOT "FINE" ON A DASHBOARD AT 3AM.

   `dbPrune.degraded` is null until a prune completes on this boot, which is the field rule working - the alternative is a `false`
   that was never measured. But the rule only pays off if it survives being read quickly, and a bare null in a field named
   `degraded` reads as "nothing to report". So each of the three states gets its own sentence, and the null one has to say the word.

   THE FUNCTION IS DRIVEN with the three states the server actually produces: null (no run yet on this boot), false (a run with a
   snapshot in hand), true (a run that counted without one). A note that answered "ok" for both null and false would put the
   ambiguity straight back, so the null case is asserted to NOT contain "healthy".

   A RED HERE MEANS: the null case started reading like a healthy one, or the field went missing from the health body. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const require = createRequire(import.meta.url);
const { pruneNote } = require(join(root, 'health-notes.js'));

/* no run yet on this boot - the state the server is in for the first minutes after every deploy */
{
  const n = pruneNote({ runs: 0, failures: 0, lastOkAt: null, lastError: null, degraded: null });
  assert.match(n, /not measured yet on this boot/, 'the null case says so in words: ' + n);
  assert.doesNotMatch(n, /healthy/, 'and never reads as healthy');
  assert.match(n, /dbPrune\.runs/, 'and points at the field that says whether the timer fired at all');
}

/* a run with a snapshot in hand */
{
  const n = pruneNote({ runs: 1, failures: 0, lastOkAt: '2026-12-23T07:54:25.755Z', lastError: null, degraded: false });
  assert.match(n, /^healthy:/, 'a completed run with a snapshot is healthy: ' + n);
}

/* a run that counted without a copy */
{
  const n = pruneNote({ runs: 1, failures: 0, lastOkAt: '2026-12-23T07:54:25.755Z', lastError: null, degraded: true });
  assert.match(n, /^degraded:/, 'a run without a snapshot is degraded: ' + n);
  assert.match(n, /no snapshot of the day/);
}

/* an absent state is not a healthy one either */
{
  assert.match(pruneNote(undefined), /not measured yet on this boot/);
}

/* the wiring: the sentence is in the body both statuses are built from */
{
  const server = readFileSync(join(root, 'server.js'), 'utf8');
  assert.match(server, /dbPrune: await durablePath\('prune', pruneState\), dbPruneNote: pruneNote\(pruneState\),/, 'the note sits beside the number'); /* #1519 the number comes through durablePath now */
  const failing = server.slice(server.indexOf('if (!db.ok) {'), server.indexOf('if (!db.ok) {') + 400);
  assert.match(failing, /\.\.\.shared/, 'and the 503 body carries it too');
}

console.log('a null degraded says not measured: ok');
