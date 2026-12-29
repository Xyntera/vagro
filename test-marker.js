'use strict';
/* #449 who counts as a test account, and under what label.
   A QA run that forgets to mark itself is a person to every count in the game, which has now cost us two audits. The
   header therefore carries a name as well as a yes: "x-vagro-test: qa-vesper" marks the row qa-vesper at creation, and
   the bare "1" keeps its old meaning of rig. Anything that does not match the pattern still counts as a test (the caller
   said so), but is stored as plain rig rather than being echoed into a database column. */
/* at most three segments in total (prefix plus two), each 1-16 of [a-z0-9], and 32 characters overall: qa-vesper, qa-probe-e2e and
   rig-cluster all pass, while anything with a quote, a space, a slash or a capital falls back to plain rig. The first
   version allowed only one segment, and a name like qa-probe-e2e silently became rig - found by running the probe. */
const crypto = require('node:crypto');
const MARKER_RE = /^(qa|rig)(-[a-z0-9]{1,16}){0,2}$/;
/* Known quiet edge, Dec 14: the user-agent rule can mark a REAL player if their browser ever sends one of these strings. That
   hides them (no Founder number, invisible to unmarked players, cards refused) rather than exposing anyone, and no phone
   browser sends them. Left as is on purpose, so it is a known edge and not an unknown one. */
const AUTOMATION_UA = /headlesschrome|puppeteer|playwright/i;

/* #396 the exemption needs a secret the client cannot claim for itself. As written, `x-vagro-test: 1` was public - it is in
   the shipped client - and the automation user-agent rule exempted exactly the tooling an abuser reaches for first, so the
   limit bound a naive abuser with an ordinary user agent and nobody else. The marker now only counts when the request also
   carries the rig key, which lives in the server's environment and never in the browser. Fail closed: with no key set on
   the server, nothing is exempt, so a deploy that forgets the key loses the exemption rather than handing it to everyone. */
function keyMatches(provided, expected) {
  const a = Buffer.from(String(provided == null ? '' : provided));
  const b = Buffer.from(String(expected == null ? '' : expected));
  if (!b.length || a.length !== b.length) return false;
  try { return crypto.timingSafeEqual(a, b); } catch (_) { return false; }
}

function markerFor(headerValue, userAgent, providedKey, expectedKey) {
  const header = String(headerValue == null ? '' : headerValue).trim();
  const keyed = keyMatches(providedKey, expectedKey);
  const isTest = keyed && (header !== '' || AUTOMATION_UA.test(String(userAgent || '')));
  const marker = MARKER_RE.test(header) && header.length <= 32 ? header : 'rig';
  return { isTest, marker, keyed };
}

module.exports = { markerFor, MARKER_RE, AUTOMATION_UA };
