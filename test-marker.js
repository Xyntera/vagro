'use strict';
/* #449 who counts as a test account, and under what label.
   A QA run that forgets to mark itself is a person to every count in the game, which has now cost us two audits. The
   header therefore carries a name as well as a yes: "x-vagro-test: qa-vesper" marks the row qa-vesper at creation, and
   the bare "1" keeps its old meaning of rig. Anything that does not match the pattern still counts as a test (the caller
   said so), but is stored as plain rig rather than being echoed into a database column. */
const MARKER_RE = /^(qa|rig)(-[a-z0-9]{1,16})?$/;
const AUTOMATION_UA = /headlesschrome|puppeteer|playwright/i;

function markerFor(headerValue, userAgent) {
  const header = String(headerValue == null ? '' : headerValue).trim();
  const isTest = header !== '' || AUTOMATION_UA.test(String(userAgent || ''));
  const marker = MARKER_RE.test(header) ? header : 'rig';
  return { isTest, marker };
}

module.exports = { markerFor, MARKER_RE };
