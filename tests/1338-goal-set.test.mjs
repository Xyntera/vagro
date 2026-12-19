/* #1338 #1324 filtered the two pickers and stopped there. The day's counters still counted all five goals, so a solo player
   who finished the four they were actually offered never saw the day close, a returning solo player read "1 daily goal left"
   for a goal that was never in the slot, and chat could still be finished by typing.

   The property: the goals a player can see, the goals they can complete, and the goals the day counts are one set, computed
   in one place, and it reacts to company arriving as well as leaving. This tests the set itself by running it, then pins each
   consumer to it, because the defect was a consumer that had its own copy of the rule. Fails on 1337. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const GOALS = [['collect', 'Collect 5 items', 5], ['stamp', 'Stamp a landmark', 1], ['chat', 'Say hello in chat', 1], ['city', 'Visit 2 cities', 2], ['route', 'Travel 400 m on a vehicle', 400]];

function offeredWith(online) {
  const a = app.slice(app.indexOf('function goalOffered('));
  const b = app.slice(app.indexOf('function goalsOffered('), app.indexOf('function goalsOffered(') + 120);
  const src = a.slice(0, a.indexOf('\n}') + 2) + '\n' + b.slice(0, b.indexOf('}') + 1);
  return new Function('GOALS', 'state', src + '\nreturn goalsOffered();')(GOALS, { _online: online });
}

/* alone: four, and chat is not one of them */
const alone = offeredWith(1).map(g => g[0]);
assert.deepEqual(alone, ['collect', 'stamp', 'city', 'route'], 'a solo player is offered four goals');
/* company: five, chat included */
const withCompany = offeredWith(2).map(g => g[0]);
assert.deepEqual(withCompany, ['collect', 'stamp', 'chat', 'city', 'route'], 'company adds chat back');

/* the day counts the set, not the list */
const bump = app.slice(app.indexOf('function bumpGoal('), app.indexOf('function goalsLeft('));
assert.ok(/goalsOffered\(\)\.every\(/.test(bump), 'the all-done check counts the offered set');
assert.ok(/if \(!goalOffered\(g\)\) return false;/.test(bump), 'and an unoffered goal cannot be advanced, so typing in chat cannot finish one');

/* the welcome-back line counts the same set */
const left = app.slice(app.indexOf('function goalsLeft('), app.indexOf('function fgWelcome('));
assert.ok(/for \(const g of goalsOffered\(\)\)/.test(left), 'goalsLeft counts the offered set');

/* one place, not four copies of the chat test */
assert.equal((app.match(/state\._online \|\| 1/g) || []).length, 1, 'the company test lives in goalOffered only');

/* and the slot reacts to company arriving, not only leaving, without moving a goal the player has started */
assert.ok(/state\._offeredKey !== ok/.test(app), 'the slot notices the set changing');
assert.ok(/_offeredKey = ok;[\s\S]{0,220}=== 0\) state\._dailyKey = null;/.test(app), 'and releases only an untouched goal');
