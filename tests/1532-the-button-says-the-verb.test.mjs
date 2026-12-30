/* #1532 THE BUTTON SAYS THE VERB, AND THE ROW BREATHES.

   Two things the star screenshot showed, both in the same row. A hollow star beside the word "Friend" reads as a status - as if that
   person were already a friend - when it is an action nobody has taken; the button was saying the noun while it meant the verb. And
   five controls laid flat pushed "Nadia - in the room" onto two lines and Report onto a third at phone width.

   The rules this pins: three states, three sentences, and no state may look like another ("Add friend" while it can be tapped,
   "Requested" while it is pending, the filled star with "Friend" only when the SERVER says the relationship exists); and the row
   keeps the name on one line with the action at the right and the secondary controls behind one disclosure, with nothing shrunk to
   fit - a player in a voice room is tapping fast. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* 1. the label is the verb until the server answers */
assert.match(app, /fb\.textContent = 'Add friend'/, 'the star starts as the action');
assert.ok(!/\\u2606 Friend/.test(app), 'a hollow star beside the word Friend is gone: it read as a status');
assert.match(app, /r\.status === 'requested'\) \{ fb\.textContent = 'Requested'/, 'pending says Requested');
assert.ok(/r\.status === 'friends' \|\| r\.status === 'already friends'\)[^\n]{0,80}fb\.textContent = '\\u2605 Friend'/.test(app), 'and only the server can make it Friend');

/* 2. and the labels are corrected from the server's own lists, so a friend is not offered "Add friend" */
assert.match(app, /api\('\/players\/' \+ state\.account\.playerId \+ '\/friends'\)/, 'the roster reads the server lists');
assert.match(app, /for \(const p of \(d && d\.outgoing\) \|\| \[\]\) map\.set\(p\.id, 'requested'\)/, 'outgoing requests show as pending');
assert.match(app, /if \(st === 'friend'\) b\.textContent = '\\u2605 Friend'/, 'and accepted ones as friends');

/* 3. the row: name on one line, action at the right, secondary controls behind one disclosure */
assert.match(app, /const more = document\.createElement\('button'\); more\.type = 'button'; more\.className = 'lk-mini lk-vm-more'/, 'the disclosure exists');
assert.match(app, /more\.setAttribute\('aria-expanded', 'false'\)/, 'and says whether it is open');
assert.match(app, /extra\.append\(vb, rb\)/, 'the secondary controls live inside it');
/* #1541 mute is the control a player reaches for in a hurry, so it holds the open slot and the star moved behind the disclosure.
   The property this line guards - one visible control, then the disclosure, then the panel - is unchanged. */
assert.match(app, /li\.append\(mb, more, extra\)/, 'and the row is mute, disclosure, panel - in that order');
assert.match(app, /extra\.append\(fb\)/, 'with the star inside the disclosure, after the message button');
assert.ok(!/li\.appendChild\(mb\); li\.appendChild\(vb\); li\.appendChild\(fb\)/.test(app), 'the flat five-control row is gone');
assert.match(css, /\.lk-voice-list li\.lk-vm\{display:grid;grid-template-columns:auto minmax\(0,1fr\) auto auto/, 'the row is a grid with the name taking the slack');
assert.match(css, /\.lk-vm-name\{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/, 'the name cannot wrap to a second line');
assert.match(css, /\.lk-vm-act\{min-height:40px/, 'the action keeps a real target');
assert.match(css, /\.lk-vm-more\{min-width:40px;min-height:40px/, 'and so does the disclosure');

console.log('1532 the button says the verb: three states that look different, and a row that fits on a phone');
