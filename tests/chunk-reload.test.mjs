/* #252 a lazy chunk can be gone when a tab outlives a deploy. Every dynamic import must go through loadChunk so the
   player sees "the world updated, one tap reloads" instead of a dead panel, and the import must stay a literal so the
   bundler still splits it into its own chunk. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

const imports = app.match(/import\('\/[^']+'\)/g) || [];
const wrapped = app.match(/loadChunk\(import\('\/[^']+'\)\)/g) || [];
assert.ok(imports.length >= 5, 'the app has lazy imports: ' + imports.length);
assert.equal(wrapped.length, imports.length, 'every dynamic import is wrapped: ' + wrapped.length + ' of ' + imports.length);

/* the helper: one card, one sentence, one reload, and it never stacks */
assert.ok(/function worldUpdated\(\)/.test(app), 'the reload prompt exists');
assert.ok(/if \(_updateShown\) return; _updateShown = true;/.test(app), 'the prompt shows once, not once per failed chunk');
assert.ok(/btn\.onclick = \(\) => location\.reload\(\)/.test(app), 'the prompt reloads');
assert.ok(/function loadChunk\(promise\) \{ return promise\.catch\(err => \{ worldUpdated\(\); throw err; \}\); \}/.test(app),
  'the wrapper reports the failure and keeps the rejection so the caller still cleans up');

/* the card is styled before the first #41 marker, like every other new rule */
const rule = css.indexOf('#update-card {');
assert.ok(rule > -1, 'the card has a rule');
assert.ok(rule < css.indexOf('/* #41 '), 'new CSS stays before the first #41 marker');
assert.ok(/min-height: 44px/.test(css.slice(rule, rule + 1400)), 'the reload tap is at least 44px');
assert.ok(/z-index: 60/.test(css.slice(rule, rule + 300)), 'the card sits above the HUD');
console.log('chunk reload: ok');
