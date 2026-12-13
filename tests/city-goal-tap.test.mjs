/* #338 "City goal 120/500" sits on screen for the whole first session and its meaning lived only in a desktop `title`
   attribute - on a phone there is no hover, so the number was unreadable. Measured on the live domain: the bar is visible from
   the first collect onward and nothing on screen or in a tap explained it.
   This test fails on the shipped build: the bar has no role, no tabindex and no handler. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* a phone can tap it and a keyboard can reach it, the same shape as the other HUD pills */
assert.ok(html.includes('class="lk-goal" style="display:none" role="button" tabindex="0"'),
  'the city goal bar is a real control, not a hover title');
assert.ok(html.includes('aria-label="City goal: everyone here collects together. Tap to read what it counts"'),
  'and a screen reader is told what tapping does');
/* the words say what it counts, which is what #250 and #397 already implement */
assert.ok(app.includes("const say = () => pushToast('Everyone collecting in this city adds to it. At 500 the round closes and a new one starts.', 'citygoal', true);"),
  'one line, in the words of what the bar actually counts');
assert.ok(app.includes("cg.addEventListener('click', say);"), 'a tap says it');
assert.ok(app.includes("cg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); say(); } });"),
  'and so does the keyboard');
/* the number on the bar keeps its own meaning: points toward the target, or the round when a round has closed */
assert.ok(app.includes("$('goal-num').textContent = r.goal.points > 0 ? (r.goal.points + '/' + r.goal.target)"),
  'the bar still reads points/target while a round is open');
console.log('city goal tap: ok');
