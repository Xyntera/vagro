/* #1458 A NULL IN A FIELD NAMED `degraded` READS AS FINE TO ANYONE SCANNING A DASHBOARD AT 3AM.
   `dbPrune.degraded` is null until a prune has completed on this boot - the field rule working, because the alternative is a `false`
   that was never measured. But the field rule is only worth having if it survives being read quickly, and a bare null does not: it
   looks like "nothing to report". So the sentence sits beside the number, and each of the three states gets its own words.
   A note that said "ok" for both null and false would put the ambiguity straight back. */
function pruneNote(state) {
  const degraded = state && state.degraded;
  if (degraded === null || degraded === undefined) {
    return 'not measured yet on this boot: no prune has completed, so degraded is null rather than false - read dbPrune.runs for whether the timer has fired at all';
  }
  return degraded
    ? 'degraded: the last prune counted but deleted nothing because there was no snapshot of the day'
    : 'healthy: the last prune completed with a snapshot in hand';
}

module.exports = { pruneNote };
