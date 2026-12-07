import { createRequire } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
const { badWords, contactInfo } = createRequire(import.meta.url)('../safety.js');
test('safety: friendly text passes, abuse and contact details do not', () => {
  for (const ok of ['Dickson', 'Scunthorpe', 'class', 'Explorer4093', 'hello world', 'see you at the stage']) { assert.equal(badWords(ok), false, ok); assert.equal(contactInfo(ok), false, ok); }
  for (const bad of ['sh1t', 'nice bitch', 'F.U.C.K you'.replace(/\./g, '')]) assert.equal(badWords(bad), true, bad);
  for (const c of ['visit www.example.com', 'mail me a@b.com', 'call 555 123 4567', 'https://x.io']) assert.equal(contactInfo(c), true, c);
});
