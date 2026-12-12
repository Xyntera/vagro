/* #198 sound volume: one master level for the world's sound, in three steps.
   Pure helpers only, so the preference value, the gain and the labels are testable without a browser.
   The gain is applied to one output node that every game sound already runs through (the #99 master bus),
   so nothing has to know about the setting except that node. */
export const VOL_DEFAULT = '1';
export const VOL_STEPS = ['0.3', '0.6', '1']; /* Low, Mid, Full: the order the row draws them in */
export const VOL_LABELS = { '0.3': 'Low', '0.6': 'Mid', '1': 'Full' };

/* A stored preference to a gain between 0 and 1. A missing, empty or unreadable value is Full, never silence:
   a broken preference must not take the game's sound away. */
export function volGain(pref) {
  const v = typeof pref === 'number' ? pref : parseFloat(pref);
  if (!isFinite(v)) return 1;
  return Math.max(0, Math.min(1, v));
}

export function volLabel(pref) {
  return VOL_LABELS[String(pref)] || VOL_LABELS[VOL_DEFAULT];
}
