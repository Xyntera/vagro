/* #299 the line a first session ends on. It is built on what the code actually does: a stamp is one row per player per
   city, never deleted, so the mark persists forever and nothing new is added each day. The only daily thing is the
   streak, which is what the day number counts. One place for the words, so a test can pin them and nothing can drift. */
export function rememberLine(streak) {
  const n = Math.max(1, Math.floor(Number(streak) || 0));
  return 'Day ' + n + '. The spire remembers you.';
}
