'use strict';
/* Why a join looks automated, recorded rather than acted on.

   Main, 6:22pm: "Mark, do not block. A join that looks automated still joins and still gets a session; it gets a marker saying
   why, and the marker records which rule matched. If a rule is wrong you will want to find every account it touched and unmark
   them, and that is only possible if the reason was stored."

   This is deliberately NOT test_marker. A marked account is exempt from the join rate limit (#396), and exempting a script from
   the limit is the opposite of what this is for. test_marker keeps its narrow meaning - a request that proved itself with the
   server's rig key - and join_suspect carries the weaker claim: this looked automated, and here is which rule said so.

   Measured before this existed: four joins with user agent "node", names Tdfir/Twd77/Tgl5g/T9fxh, no load sample, no first
   move, all inside thirty seconds, none marked, so all four joined the set that was standing in for "people". */

const UA_RULES = [
  [/^node\b|node\.js|undici|axios|node-fetch/i, 'ua:node'],
  [/^curl\//i, 'ua:curl'],
  [/^wget\//i, 'ua:wget'],
  [/^python-requests|^python\//i, 'ua:python'],
  [/^go-http-client/i, 'ua:go'],
  [/headlesschrome|puppeteer|playwright/i, 'ua:headless'],
  [/^$/, 'ua:empty']
];

function suspectReason(headers, userAgent) {
  const h = headers || {};
  const ua = String(userAgent == null ? (h['user-agent'] || '') : userAgent);
  for (const [re, why] of UA_RULES) if (re.test(ua)) return why;
  /* a browser sends these; a script does not. Only used when the UA itself looked innocent, so the rule is additive rather
     than a second way to accuse a phone. */
  if (!h['accept-language'] && !h['sec-fetch-mode']) return 'no-browser-headers';
  return null;
}

module.exports = { suspectReason, UA_RULES };
