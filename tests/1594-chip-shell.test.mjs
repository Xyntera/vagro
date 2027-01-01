/* #1594 THE CHIP'S BOX STANDS DOWN ON EVERY TRIGGER ITS WORDS DO.
   #226 hides #landmark-hint-text when the goal pill is up; #327 hides it when the daily line is up. The shell rule that strips
   #landmark-hint's background and padding was keyed on the goal pill only, so in the daily-line state the chip painted an empty
   26x12 dark lozenge on the sky: words gone, box kept.
   This pin reads the stylesheet and asserts the RULE, not a literal: every selector that hides the chip's words must have a
   matching selector that strips the chip's box. Add a third text trigger without its box rule and this fails, which is exactly
   how the lozenge got in. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* every rule block: selector { body } - the file is one flat sheet with no nesting in these rules */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));

/* #1599 THE HARVEST HAS TO SEE EVERY FORM THE SHEET USES TO STAND THE CHIP DOWN. The first version collected only
   body:has(...) conditions, so a stand-down written as a body class - `body.lk-test-state #landmark-hint-text { display: none }`,
   a form already in this sheet at style.css:652 and 1728 for other HUD stand-downs - would have walked straight past the pin and
   left the box painted. It also only recognised `background: none`, so a correct fix written as `background: transparent` would
   have gone red for the wrong reason. Both forms and both spellings are harvested now, and the assertion is the same rule:
   whatever condition hides the words must also strip the box. */
const triggers = kind => {
  const out = new Set();
  for (const r of rules) {
    const isText = kind === 'text';
    if (isText && !/#landmark-hint-text/.test(r.sel)) continue;
    if (!isText && (!/#landmark-hint(?!-text)/.test(r.sel) || /#landmark-hint-text/.test(r.sel))) continue;
    if (isText && !/display\s*:\s*none/.test(r.body)) continue;
    if (!isText && !/background\s*:\s*(none|transparent)/.test(r.body)) continue;
    for (const sel of r.sel.split(',')) {
      for (const c of sel.matchAll(/body:has\(([^)]*)\)/g)) out.add('has:' + c[1].trim());
      for (const c of sel.matchAll(/body\.([A-Za-z0-9_-]+)/g)) out.add('class:' + c[1]);
    }
  }
  return out;
};

const textTriggers = triggers('text');
const boxTriggers = triggers('box');

test('the sheet still has both kinds of rule', () => {
  assert.ok(textTriggers.size >= 2, 'the chip words stand down on at least two triggers, got: ' + [...textTriggers].join(' | '));
  assert.ok(boxTriggers.size >= 2, 'the chip box stands down on the same triggers, got: ' + [...boxTriggers].join(' | '));
});

test('every trigger that hides the words also strips the box', () => {
  const missing = [...textTriggers].filter(t => !boxTriggers.has(t));
  assert.deepEqual(missing, [], 'these triggers hide the chip words but leave its box painted: ' + missing.join(' | '));
});
