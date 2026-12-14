/* #394 a refused join has to be shown, and the card has to stay usable. The server answers 429 with one plain sentence
   when its own join guard turns a player away, and join() used to swallow every error the same way: it wrote a local
   account with no playerId, set apiDown (which stops the ping, so nothing later corrects it) and fell straight through
   to the play stage and the welcome toast. The player got a full session that could never save and no message. A refusal
   now stops at the card with the sentence visible and the button live; a network failure still gets the local session. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

const joinAt = app.indexOf('async function join(name, districtId)');
assert.ok(joinAt > 0, 'join() was found');
const joinEnd = app.indexOf("document.addEventListener('click'", joinAt);
const joinBody = app.slice(joinAt, joinEnd > joinAt ? joinEnd : joinAt + 4500);
assert.ok(joinBody.length > 1500, 'the join body was found');

assert.ok(/catch \(err\) \{/.test(joinBody), 'join() keeps the error it caught');
/* #405 the status that identifies a refusal is now the class (any 4xx), not 429 alone: /join answers 400 for a missing
   name, a rejected name, an unknown district and a missing adult tick, and those were still falling into the silent local
   session. This test keeps its own job - a refusal is shown, and nothing fake is written - and the class itself is covered
   by tests/405-join-refusal.test.mjs. */
const refusalAt = joinBody.indexOf("isJoinRefusal(err && err.status)");
assert.ok(refusalAt > 0, 'a refusal is recognised by its status, not swallowed with everything else');
assert.ok(/showJoinRefusal\(err\.message\)/.test(joinBody), 'the refusal puts the server sentence on the card');
assert.ok(/return false;/.test(joinBody.slice(refusalAt)), 'and stops there instead of falling through to play');

/* the refusal branch must come before anything that makes a fake session or marks the api down */
const localAccountAt = joinBody.indexOf('playerId: null');
const apiDownAt = joinBody.indexOf('state.apiDown = true');
assert.ok(refusalAt < localAccountAt, 'a refusal never writes the no-playerId local account');
assert.ok(refusalAt < apiDownAt, 'a refusal never sets apiDown, which would stop the ping that could recover it');
assert.ok(localAccountAt > refusalAt && apiDownAt > refusalAt, 'the local session is still there for a real network failure');

/* the card has somewhere to say it, and the button is not left dead */
assert.ok(/id="ob-note"/.test(html), 'the card carries a line for the refusal');
assert.ok(/role="status"/.test(html.slice(html.indexOf('id="ob-note"') - 80, html.indexOf('id="ob-note"') + 80)), 'and announces it');
assert.ok(/n\.hidden = false/.test(app), 'the line is unhidden when a refusal arrives');
assert.ok(/textContent = 'Try again'/.test(app), 'the button says what to do next');
const handler = app.slice(app.indexOf("$('ob-join').onclick"), app.indexOf("$('ob-join').onclick") + 2400);
assert.ok(/finally \{ joining = false; refreshJoinBtn\(\); \}/.test(handler), 'the button is re-enabled in a finally, so a refusal leaves it live');
