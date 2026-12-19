/* #1373 the invite placement lives in one function, and that function turns the camera.

   #1370 fixed the "land beside your friend facing a wall" bug on the join link (?join=) by editing that path's own copy of
   the placement. The meet-invite accept path has its own copy in inviteTeleport, and it was never touched - so a player who
   accepted an invite still arrived facing whatever the tab loaded with. Two copies, one fixed: the same shape as the
   bearing formula #1372 collapsed.

   This test holds that there is one placement, that it sets the camera, and that both arrival paths go through it. It fails
   on #1372, where inviteTeleport places the player and leaves cam.yaw alone and inviteJoin has a second copy. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

const braceAt = (from) => {
  const open = code.indexOf('{', from);
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return [open, i];
};

const at = code.indexOf('async function inviteTeleport(');
assert.ok(at > 0, 'inviteTeleport exists');
const [open, close] = braceAt(at);
const body = code.slice(open, close + 1);

assert.ok(/player\.x = r\.x \+ 2\.5; player\.z = r\.z \+ 2;/.test(body), 'it still places the player beside the person');
assert.ok(/cam\.target\.set\(player\.x, 1\.6, player\.z\)/.test(body), 'and the camera target follows the player');
assert.ok(/cam\.yaw = bearingTo\(r\.x, r\.z\);/.test(body), 'and the camera turns to face them, through the one bearing helper');
assert.ok(/return true;/.test(body), 'and it reports that the placement happened');

/* the placement itself exists once: every copy of it is inside inviteTeleport */
const placements = [];
let idx = code.indexOf('player.x = r.x + 2.5');
while (idx >= 0) { placements.push(idx); idx = code.indexOf('player.x = r.x + 2.5', idx + 1); }
assert.ok(placements.length > 0, 'the placement is still in the file');
for (const p of placements) assert.ok(p > open && p < close, 'a second copy of the invite placement is outside inviteTeleport');

/* both arrival paths use it */
/* inviteJoin's own body, brace-matched: a fixed window before the toast stopped reaching the call as soon as the guard
   above it grew (#1374), which is the same slice-the-window mistake this file was written to avoid */
const joinAt = code.indexOf('async function inviteJoin(');
assert.ok(joinAt > 0, 'the join link still exists');
const joinBody = code.slice(...(() => { const [o, c] = braceAt(joinAt); return [o, c + 1]; })());
assert.ok(/await inviteTeleport\(r\)/.test(joinBody), 'the join link places the player through inviteTeleport');
assert.ok(/pushToast\('You joined your friend here\.'/.test(joinBody), 'and still speaks when it lands');

const acceptAt = code.indexOf("'/meet-invite?accept=1&code='");
assert.ok(acceptAt > 0, 'the accept path still exists');
assert.ok(/inviteTeleport\(r\)/.test(code.slice(acceptAt, acceptAt + 400)), 'and the accept path places the player through inviteTeleport too');

console.log('1373 invite placement: one function, one camera turn, both paths through it');
