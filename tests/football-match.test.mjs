import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, clockText, fullTimeText, botFullTimeText, MATCH_SECONDS } from '../public/football-match.js';
test('clock counts down and ends once', () => {
  const m = createMatch(); assert.equal(m.state.running, false); m.start();
  assert.equal(m.state.left, MATCH_SECONDS); assert.equal(m.tick(60), false); assert.equal(clockText(m.state.left), '1:00');
  assert.equal(m.tick(60), true); assert.equal(m.state.over, true); assert.equal(m.state.left, 0);
});
test('score counts only while running', () => {
  const m = createMatch(10); m.goal(); assert.equal(m.state.goals, 0);
  m.start(); m.goal(); m.goal(); m.save(); assert.deepEqual([m.state.goals, m.state.saves], [2, 1]);
  m.tick(11); m.goal(); assert.equal(m.state.goals, 2);
});
test('restart resets and negative dt is ignored', () => {
  const m = createMatch(5); m.start(); m.goal(); m.tick(-3); assert.equal(m.state.left, 5); m.start(); assert.equal(m.state.goals, 0);
});
test('clock text and result text', () => {
  assert.equal(clockText(119.2), '2:00'); assert.equal(clockText(0), '0:00'); assert.equal(clockText(9), '0:09');
  assert.match(fullTimeText(2, 1), /You win/); assert.match(fullTimeText(1, 2), /keeper wins/); assert.match(fullTimeText(1, 1), /draw/);
});
test('module has no DOM, network or storage', async () => {
  const fs = await import('node:fs'); const src = fs.readFileSync(new URL('../public/football-match.js', import.meta.url), 'utf8');
  assert.ok(!/document|window|fetch|localStorage|XMLHttp|WebSocket/.test(src.replace(/\/\/.*$/gm, '')));
});
test('bot result text', () => {
  assert.match(botFullTimeText(3, 1), /You win/); assert.match(botFullTimeText(0, 2), /bot wins/); assert.match(botFullTimeText(2, 2), /draw/);
});
