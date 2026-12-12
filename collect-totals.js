'use strict';
/* #240 a collect that has already paid must never answer 500 because a total failed to write.
   The player's points are credited before these three writes run, so a throw here turned a collect that happened into an
   error on the player's screen - and the pickup was already consumed, so retrying paid nothing. Each write now fails on
   its own and is logged, the way the funnel and arrival writes in the same handler already behaved. */
async function recordCollectTotals(store, player, cityId, value, week, log) {
  const failed = [];
  const write = async (name, fn) => { try { await fn(); } catch { failed.push(name); } };
  await write('district', async () => { if (player && player.district && player.district !== 'none') await store.bumpDistrict(player.district, 0, value); });
  await write('city', async () => { await store.bumpCity(cityId, value); });
  await write('cityWeek', async () => { await store.bumpCityWeek(week, cityId, value); });
  if (failed.length && typeof log === 'function') log('[collect] total write failed: ' + failed.join(', '));
  return failed;
}
module.exports = { recordCollectTotals };
