/* #419 the share card refuses a test account. That guard reads the flag off the player row, and the row's projection did
   not include test_marker, so the guard was always false in production: a marked account published a card during the probe
   that was supposed to prove the refusal. This is a source check, not a runtime one - the suite has no HTTP harness for
   the share endpoint - and it exists to catch exactly that class of bug: a field the code reads but never selects. */
import { readFileSync } from 'fs';
let pass = 0, fail = 0;
const T = (name, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' | ' + extra : '')); };
const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

const getPlayer = src.slice(src.indexOf('async getPlayer(id) {'), src.indexOf('async getPlayer(id) {') + 900);
T('the player row selects test_marker', /test_marker/.test(getPlayer), getPlayer.match(/test_marker[^,`']*/)?.[0] || 'missing');
T('the player row aliases it to testMarker', /test_marker AS "testMarker"/.test(getPlayer));

const shareStart = src.indexOf("url.pathname === '/api/share'");
const guard = src.slice(shareStart, src.indexOf("url.pathname === '/api/presence'", shareStart));
T('the share guard refuses a marked account', /pl\.testMarker/.test(guard));
T('the guard still lets a dry run through', /if \(!dry &&/.test(guard));
T('a dry run stores nothing before it returns', guard.indexOf('if (dry) return send') > -1 && guard.indexOf('if (dry) return send') < guard.indexOf('putShareCard'));

console.log(pass + ' pass, ' + fail + ' fail');
if (fail) process.exitCode = 1;
