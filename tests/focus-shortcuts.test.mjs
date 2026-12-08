// Vesper: after Menu > Back to game, focus stays on a button and R/C/B/E/F did nothing until a canvas click.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
test('world shortcut letters pass through when a button has focus, but never from a text field', () => {
  const at = app.indexOf("QA #20: after using a menu button, focus stays on it");
  assert.ok(at > 0, 'focus-on-button branch moved');
  const seg = app.slice(at, at + 1600);
  assert.match(seg, /\[efcxvbnmr\]/, 'shortcut letters must be allowed through');
  assert.match(seg, /input,select,textarea,\[contenteditable\]/, 'text fields must keep every key');
});
