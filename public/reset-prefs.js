/* Reset local settings: remove only the game's own UI preference keys from this device's storage.
   Never touches the account, points, login, wallet, friends, goals or any other key. */
export const PREF_PREFIX = 'vagro.pref.';
// Names used with prefGet/prefSet in app.js (Settings screen). Stored as 'vagro.pref.<name>'.
export const PREF_NAMES = ['quality', 'muted', 'music', 'engine', 'steps', 'lefty', 'shake', 'speedo', 'speedunit', 'dragspeed', 'text', 'hints', 'goalpill', 'clippreview', 'clipstyle', 'cliplen', 'lowdata', 'mapzoom', 'ambience', 'seenmove', 'fgoal', 'city', 'fgstampcity', 'fgoalnext', 'starkey', 'seenplay', 'vol'];
// Other UI-only keys: the Freeze game sound switch.
export const EXTRA_KEYS = ['lk_freeze_sound'];
export const RESET_KEYS = [...PREF_NAMES.map(n => PREF_PREFIX + n), ...EXTRA_KEYS];

// Removes the keys above from the given storage (a Storage-like object). Returns the keys that were actually removed.
export function resetLocalSettings(storage) {
  const removed = [];
  for (const k of RESET_KEYS) {
    try { if (storage.getItem(k) !== null) { storage.removeItem(k); removed.push(k); } } catch { /* storage blocked: nothing to clear */ }
  }
  return removed;
}
