/* #573 a returning player who has stamped here and finished the local steps used to get a hidden pill and an empty corner:
   the only way to learn there are other cities was the menu. The "Visit another city" offer now stands when nothing local is
   left, not only during the first session. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

test('the other-cities offer survives the end of the first session', () => {
  assert.match(app, /const nowhereLocal = \(state\.stage === 'play' && !state\.transit && missionStep\(\) == null && !!state\._fgStamp\);/, 'the condition exists and cannot fire mid-load or mid-crossing');
  assert.match(app, /if \(\(state\._fgNext && fgNextActive\(\)\) \|\| nowhereLocal\)/, 'and the pill branch uses it');
  assert.match(app, /if \(el\.dataset\.next !== '1'\) \{ el\.dataset\.next = '1'; el\.setAttribute\('aria-label', 'Visit another city\. Opens the world map\.'\); \}/, 'tapping it still opens travel');
});
