'use strict';
/* #449 who counts as a test account, and under what label.
   A QA run that forgets to mark itself is a person to every count in the game, which has now cost us two audits. The
   header therefore carries a name as well as a yes: "x-vagro-test: qa-vesper" marks the row qa-vesper at creation, and
   the bare "1" keeps its old meaning of rig. Anything that does not match the pattern still counts as a test (the caller
   said so), but is stored as plain rig rather than being echoed into a database column. */
/* at most three segments in total (prefix plus two), each 1-16 of [a-z0-9], and 32 characters overall: qa-vesper, qa-probe-e2e and
   rig-cluster all pass, while anything with a quote, a space, a slash or a capital falls back to plain rig. The first
   version allowed only one segment, and a name like qa-probe-e2e silently became rig - found by running the probe. */
const MARKER_RE = /^(qa|rig)(-[a-z0-9]{1,16}){0,2}$/;
/* Known quiet edge, Dec 14: the user-agent rule can mark a REAL player if their browser ever sends one of these strings. That
   hides them (no Founder number, invisible to unmarked players, cards refused) rather than exposing anyone, and no phone
   browser sends them. Left as is on purpose, so it is a known edge and not an unknown one. */
const AUTOMATION_UA = /headlesschrome|puppeteer|playwright/i;

function markerFor(headerValue, userAgent) {
  const header = String(headerValue == null ? '' : headerValue).trim();
  const isTest = header !== '' || AUTOMATION_UA.test(String(userAgent || ''));
  const marker = MARKER_RE.test(header) && header.length <= 32 ? header : 'rig';
  return { isTest, marker };
}

module.exports = { markerFor, MARKER_RE };
