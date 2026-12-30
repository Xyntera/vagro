/* #1338 made the goals a player can see, can complete, and the day counts one set, computed in one place, so a solo player who
   finished the four they were shown got the day to close.

   #1524 CHANGED WHICH SET THAT IS, and this file now pins the current rule. #1338's own lesson was "one set, one place"; the
   set it chose was the client's filtered four, which is smaller than the five the server counts (#1521), so "the day closed"
   and "the server kept the day" were two different facts. The set is now the server's five, and the filter answers yes for all
   of them. The consumers below still read it through one function, which is the part of #1338 that survives. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const GOALS = [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['chat', 'Say hello in chat', 1], ['route', 'Travel 400 m on a vehicle', 400]]; /* #1526 the city goal left the set */

function offeredWith(online) {
  const a = app.slice(app.indexOf('function goalOffered('));
  const b = app.slice(app.indexOf('function goalsOffered('), app.indexOf('function goalsOffered(') + 120);
  const src = a.slice(0, a.indexOf('\n}') + 2) + '\n' + b.slice(0, b.indexOf('}') + 1);
  return new Function('GOALS', 'state', src + '\nreturn goalsOffered();')(GOALS, { _online: online });
}

/* the same five, alone and with company: company is not a filter on the set any more */
const alone = offeredWith(1).map(g => g[0]);
assert.deepEqual(alone, ['collect', 'stamp', 'chat', 'route'], 'a solo player is offered every goal in the set');
const withCompany = offeredWith(2).map(g => g[0]);
assert.deepEqual(withCompany, alone, 'and company changes nothing about the set');

/* the day counts the set, not the list */
const bump = app.slice(app.indexOf('function bumpGoal('), app.indexOf('function goalsLeft('));
assert.ok(/goalsOffered\(\)\.every\(/.test(bump), 'the all-done check counts the set');

/* the welcome-back line counts the same set */
const left = app.slice(app.indexOf('function goalsLeft('), app.indexOf('function fgWelcome('));
assert.ok(/for \(const g of goalsOffered\(\)\)/.test(left), 'goalsLeft counts the same set');

/* one place, not copies: the company question is now copy, and it lives in goalAloneNote only */
assert.equal((app.match(/state\._online \|\| 1/g) || []).length, 1, 'the company test lives in goalAloneNote only');
