/* #509 DIAGNOSTIC, temporary: the #296 fallback never fires in the hub, so this pins that the counters that will name the
   branch are wired where the branch is. It comes out with the fix. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
assert.match(app, /^function _fgCount\(k\) \{/m, 'one counter helper');
assert.match(app, /function syncFirstGoal\(dist\) \{\n  _fgCount\('entry'\);/, 'every entry is counted');
assert.match(app, /const el = \$\('first-goal'\); if \(!el\) \{ _fgCount\('noEl'\); return; \}/, 'and the first early return names itself');
for (const k of ['dead', 'tickStart', 'tickRun', 'early', 'noSpeak', 'fired', 'block', 'callSite']) assert.match(app, new RegExp("_fgCount\\('" + k + "'\\)"), 'counted: ' + k);
assert.match(app, /window\.__fg = window\.__fg \|\| \{ entry: 0, noEl: 0/, 'the counters live on one window object a rig can read');
assert.match(app, /#509 DIAGNOSTIC, temporary/, 'and the block says it is temporary');
