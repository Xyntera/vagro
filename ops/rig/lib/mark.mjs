/* #1424y MARK THE ACCOUNT, in one place.

   Two rigs leaked into production as unmarked accounts: SFcwtk on 18 Dec and TwoAwpj/TwoBwpj on 21 Dec, both because the rig sent
   only the session header and never the marking headers. A convention each rig implements is not a convention, it is two mistakes
   waiting to be repeated - so the stamping lives here and every rig calls it.

   A rig that joins without a marker is a FAILURE, not a default: markHeaders throws rather than returning something that silently
   produces an unmarked row, and the caller has no way to join without going through it. The rig key is the proof the server needs;
   without it the funnel cannot tell a rig from a player, and the cleanup refuses to delete in production for exactly that reason.

   HOW TO USE, in every rig that opens a page:
     import { markHeaders } from './lib/mark.mjs';
     await page.setExtraHTTPHeaders(markHeaders('two'));            // x-vagro-session is added by the rig itself
     await page.setExtraHTTPHeaders({ ...markHeaders('two'), 'x-vagro-session': sid });

   AND A CDP DRIVER IS A RIG: a page driven over the devtools protocol sends no headers unless it is told to, and on 23 Dec seven
   such sessions joined production unmarked. Use lib/cdp.mjs (markTarget) from any CDP driver before the first navigation.

   WHAT THIS CANNOT SEE: whether the server records the marker for a given route. It stamps what the rig sends; the row is the
   proof, and the check for it is "does this account have test_marker set" after a run. */
import fs from 'node:fs';

const KEY_PATH = '/home/sandbox/.rig-key';

export function markHeaders(tag) {
  if (!tag || typeof tag !== 'string' || !/^[a-z0-9-]{2,24}$/i.test(tag)) {
    throw new Error('markHeaders: a rig must name itself (2-24 letters, digits or dashes) so its accounts are marked, never joined as a human');
  }
  let key;
  try { key = fs.readFileSync(KEY_PATH, 'utf8').trim(); }
  catch (e) { throw new Error('markHeaders: no rig key at ' + KEY_PATH + ' - refusing to join unmarked, because an unmarked join reaches the funnel as a player'); }
  if (!key) throw new Error('markHeaders: the rig key at ' + KEY_PATH + ' is empty - refusing to join unmarked');
  return { 'x-vagro-test': 'rig-' + tag, 'x-vagro-rig-key': key };
}
