/* #1462L A CDP-DRIVEN SESSION MUST JOIN MARKED, like every other rig.

   On 23 Dec seven HeadlessChrome players joined production from this sandbox between 12:44 and 13:01 UTC: the voice run, two
   in-world render runs and a probe. Every one had `test_marker IS NULL`, so `test_marker IS NULL` counted them as people. The
   documented human filter in ops/FUNNEL.md already drops `%HeadlessChrome%`, which is why the numbers were still readable - but
   the cohort query does not, and the watch that fired on them did not either. A convention each driver implements is not a
   convention; it is the same mistake the rigs made twice before (#1424y), one layer out.

   USE, in any CDP driver before the first navigation:

     import { markTarget } from './lib/cdp.mjs';
     await markTarget(send, sessionId, 'render');   // tag: 2-24 letters, digits or dashes

   `markHeaders` throws without a rig key rather than returning something that produces an unmarked row, and this wrapper keeps
   that: there is no way to call it and end up unmarked. */
import { markHeaders } from './mark.mjs';

export async function markTarget(send, sessionId, tag) {
  const headers = markHeaders(tag); /* throws rather than joining unmarked */
  await send('Network.enable', {}, sessionId);
  await send('Network.setExtraHTTPHeaders', { headers }, sessionId);
  return headers;
}
