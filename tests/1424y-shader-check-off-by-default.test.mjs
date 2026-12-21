/* #1424y the shader check is a debug feature and it costs seconds on a phone.

   Measured on the live build at 4x CPU: getProgramInfoLog held 2,992 ms and 2,157 ms of self time, blocks of up to 2,985 ms landed
   after the join card had painted, and a real click on the name field waited 3,014 ms for its next frame (two of three clicks landed
   in 4-6 ms, the third arrived during a compile). The cause is inside three.js: WebGLProgram calls getProgramInfoLog on EVERY program
   when debug.checkShaderErrors is true, which is the default, and that call forces the link to complete synchronously on the main thread.

   The log only diagnoses a failure, so it is off unless asked for by name - and the query parameter is what makes it findable again on
   the day a shader actually breaks, rather than a flag someone has to remember exists. Fails on a28932fb, where the default stands. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

assert.match(app, /renderer\.debug\.checkShaderErrors = new URLSearchParams\(location\.search\)\.has\('shadercheck'\)/,
  'the shader check is off by default and back with ?shadercheck');
const at = app.indexOf("renderer.debug.checkShaderErrors");
assert.ok(at > 0, 'and the line is in the renderer setup');
const line = app.slice(app.lastIndexOf('\n', at) + 1, app.indexOf('\n', at));
assert.ok(!/=\s*true/.test(line), 'it is never unconditionally on');

/* the reason lives next to it, because the next person to read this will be looking at a shader error and wondering why nothing printed */
const before = app.slice(Math.max(0, at - 900), at);
assert.match(before, /getProgramInfoLog/, 'the comment names the call that costs the time');
assert.match(before, /forces the link to complete synchronously/, 'and says why it costs it');
assert.match(before, /2,992 ms|2,992ms/, 'with the measurement that justified the change');

console.log('shader check: off by default, on with ?shadercheck, and the reason is written next to it');
