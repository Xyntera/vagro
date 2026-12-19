/* #395 the city-data chunk is the failure a phone on a train actually meets, and it was the one case with no catch at all:
   `await cityLoadPaint(true)` and `await loadCities()` sat above the try that wraps the build, and loadCities rethrows when
   its dynamic import fails. So a chunk that never arrived threw straight out of loadCityBody: loader left up, _cityBusy
   stuck true so a second attempt did nothing, no message, no fallback. It is not the same case as a failed build - the
   previous world has not been torn down yet at that point - so the recovery keeps the player where they are. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const bodyAt = app.indexOf('async function loadCityBody');
const body = app.slice(bodyAt, app.indexOf("recordBuildFailure(err, id, 'loadCityBody')"));
assert.ok(body.length > 2000, 'loadCityBody was found');

const paintAt = body.indexOf('await cityLoadPaint(true)');
const citiesAt = body.indexOf('await loadCities()');
assert.ok(paintAt > 0 && citiesAt > paintAt, 'both awaits are still in the load');
/* both awaits are inside the new try: the nearest try above each must be the data one */
const dataTryAt = body.lastIndexOf('try {', paintAt);
const dataCatchAt = body.indexOf("'loadCityData'");
assert.ok(dataTryAt > 0 && dataTryAt < paintAt, 'cityLoadPaint runs inside a try');
assert.ok(dataCatchAt > citiesAt, 'and that try has its own catch, tagged loadCityData');
assert.ok(/catch \(err\) \{[\s\S]{0,200}recordBuildFailure\(err, id, 'loadCityData'\)/.test(body), 'the data failure is recorded as its own kind');

/* the recovery: no stuck busy flag, no loader left up, and a sentence that says where the player still is */
const dataCatch = body.slice(dataCatchAt, body.indexOf('if (!alive()) return false;', dataCatchAt));
assert.ok(/state\._cityBusy = false/.test(dataCatch), 'the busy flag is cleared, so a second attempt can run');
assert.ok(/hideCityLoad\(\)/.test(dataCatch), 'the loader is taken down');
assert.ok(/refuse\(/.test(dataCatch), 'the player is told, and told audibly: a failed city load is a refusal (#1347)');
assert.ok(/You are still in/.test(dataCatch), 'and told where they still are, because the old world is still standing');
assert.ok(/return false;/.test(dataCatch), 'and the load stops there');

/* the build's own catch is untouched */
assert.ok(/recordBuildFailure\(err, id, 'loadCityBody'\)/.test(app), 'a failed build still records itself as loadCityBody');
/* the data failure happens before the previous world is torn down - that is why it needs its own recovery */
assert.ok(dataCatchAt < app.indexOf('scene.remove(worldData.group)'), 'the data catch sits above the teardown');
