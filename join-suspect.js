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

/* #598 the three signals the 2026-12-16 read actually saw on the Dec 8 burst - 32 accounts that joined, earned nothing and
   were never heard from again: a user agent that is not a browser, a zero timezone, and an auto-generated name. Each reason is
   recorded by name so a wrong rule can be found and every account it touched can be unmarked, and the reasons are joined
   because one account can match more than one of them. A zero timezone alone is a UK or UTC player, so it only counts when the
   browser headers are missing too. */
function automationReason(headers, info) {
  const h = headers || {}, o = info || {};
  const out = [];
  const base = suspectReason(h, o.ua);
  if (base) out.push(base);
  const tz = Number(o.tz);
  if (tz === 0 && !h['accept-language'] && !h['sec-fetch-mode']) out.push('tz:zero');
  if (/^explorer\d{4}$/i.test(String(o.name || ''))) out.push('name:auto');
  return out.join('+') || null;
}

module.exports = { suspectReason, automationReason, UA_RULES };
