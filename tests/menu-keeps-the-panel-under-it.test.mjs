/* #1583u The Menu is a layer, not a panel. Opening it reset state.panel to 'none', so a player with chat open who opened the Menu
   came back to a closed chat - and the Menu is the only route back to chat, which reads as the chat input "disappearing from the
   HUD" and having to be reopened through the Menu. Measured with ops/rig/chat-panel-trace.mjs: chat open -> Menu open -> Menu
   close used to end at panel 'none'; it now ends with chat back.
   Structural pin: the stash on open, the restore on close, and the rule that a panel the player closed himself is not reopened. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const at = app.indexOf('const setMobileMenu = open => {');
assert.ok(at > 0, 'the menu setter exists');
const body = app.slice(at, app.indexOf('\n  };', at));

assert.match(body, /state\._panelUnderMenu = state\.panel/, 'opening the menu remembers the panel underneath');
assert.match(body, /if \(!open && state\._panelUnderMenu\)/, 'closing the menu restores it');
assert.match(body, /if \(!state\.panel \|\| state\.panel === 'none'\) setPanel\(back\)/, 'and only when the player has not opened something else in the meantime');
console.log('menu keeps the panel under it: ok');
