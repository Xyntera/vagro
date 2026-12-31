/* #1583k He reported: the destination banner overlaps the Menu button and the Menu is unclickable until the banner clears.
   Measured at 390x844: the Menu occupies x 313-378, y 60-104; the banner spanned the full row from x 12 to x 378 at y 66-120,
   so it sat on top of the button. A banner that blocks a control is a control you do not have.
   This pins the geometry, not a screenshot: the banner stops short of the Menu's column, and the Menu is stacked above every
   canvas overlay so no future banner can cover it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* the narrow-screen rule that puts the banner in the top lane */
const rule = css.match(/#map-marker\{top:66px;bottom:auto;left:12px;right:([0-9]+)px;transform:none;width:auto;max-width:none;min-height:48px\}/);
assert.ok(rule, 'the top-lane banner rule exists');
const rightInset = Number(rule[1]);
assert.ok(rightInset >= 90, 'the banner stops short of the Menu column (inset ' + rightInset + 'px, the Menu is 65px wide plus its 12px edge)');

/* and the Menu outranks the banner's stacking level */
const menu = css.match(/#btn-menu \{ margin-left: auto; position:relative; z-index:([0-9]+); \}/);
assert.ok(menu, 'the Menu carries its own stacking level');
assert.ok(Number(menu[1]) > 14, 'the Menu sits above the destination banner (z ' + menu[1] + ' vs 14)');
console.log('destination banner clears the menu: ok');
