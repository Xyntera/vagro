/* #1697 THE JOIN CARRIED A CONSTANT WHERE IT SHOULD CARRY THE PLAYER'S ANSWER.

   `join()` posted `adult: true` no matter what the card showed, and the server gates on exactly that value (`body.adult !== true`
   is a 400). So the consent line was decoration on both sides: the client decided the answer and the gate could never fire. The
   fix is one value - the box the player ticked - and the point of it is the day a blocker bug lets a tap through: the server
   then refuses with its own sentence on the card rather than recording a confirmation nobody gave.

   The recovery join is the one place that still says true, and it is a different case: a recovered account has no consent box on
   its card, and the player confirmed when the account was made. It is named here so the difference is a decision in the file and
   not an oversight. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('the card join sends what the player ticked', () => {
  const join = bodyOf(app, 'async function join(name, districtId) {');
  assert.ok(join.length > 200, 'the join function is still where this reads it');
  /* the comments in this file quote the old value, and a pin that reads its own explanation as code is the same defect as a pin
     on a sentence: strip both comment forms before asking what the code sends. */
  const code = join.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/adult:\s*true/.test(code), 'the card join no longer posts a constant confirmation');
  assert.match(code, /adult:\s*!!\(document\.getElementById\('ob-adult'\) \|\| \{\}\)\.checked/,
    'it posts the state of the box the player ticked');
});

test('the server still refuses a join that carries no confirmation', () => {
  assert.match(server, /if \(body\.adult !== true\) return send\(res, 400, \{ error: 'adult confirmation required' \}\);/,
    'the gate is real, which is what makes sending the box worth anything');
  /* #1700 THE MUTATION THIS PIN MISSED. Quoting the gate proves the line exists, not that it can fire: inserting
     `body.adult = true;` before it left the pin green and the gate dead. Found by mutating, not by reading. */
  assert.ok(!/body\.adult\s*=\s*true/.test(server), 'nothing forces the consent value before the gate reads it');
});

test('the recovery join says true for its own reason, not by copying the card path', () => {
  const line = app.split('\n').find(l => l.includes("api('/join'") && l.includes('acc.name'));
  assert.ok(line, 'the recovery join is still in the file');
  assert.match(line, /adult: true/, 'a recovered account has no box on its card: it confirmed when the account was made');
  assert.ok(line.includes('#516'), 'and the line still carries the invite code it was added for');
});
