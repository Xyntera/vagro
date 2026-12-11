/* #373 postcard cleanup: list, hide, unhide, or hide everything a player left. One command, any city.
   node ops/postcards.mjs --list [city]
   node ops/postcards.mjs --hide <id> | --unhide <id>
   node ops/postcards.mjs --hide-player <playerId> [city]
   node ops/postcards.mjs --hide-all <city>                                        */
import pg from 'pg';
const url = process.env.DATABASE_URL || process.env.POSTCARDS_DB;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(2); }
const a = process.argv.slice(2);
const has = (f) => a.includes(f);
const val = (f) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : ''; };
const client = new pg.Client({ connectionString: url, ssl: url.includes('localhost') ? undefined : { rejectUnauthorized: false } });
await client.connect();
try {
  if (has('--list')) {
    const city = val('--list');
    const r = city
      ? await client.query('SELECT id, city, from_city, from_country, hidden, text FROM postcards WHERE city=$1 ORDER BY at DESC', [city])
      : await client.query('SELECT id, city, from_city, from_country, hidden, text FROM postcards ORDER BY at DESC');
    for (const x of r.rows) console.log([x.id, x.city, x.from_city || '-', x.from_country || '-', x.hidden ? 'HIDDEN' : 'live', JSON.stringify(x.text)].join('  '));
    console.log(r.rowCount + ' row(s)');
  } else if (has('--hide') || has('--unhide')) {
    const id = Number(val(has('--hide') ? '--hide' : '--unhide'));
    if (!Number.isFinite(id)) { console.error('need a numeric id'); process.exit(2); }
    const r = await client.query('UPDATE postcards SET hidden=$2 WHERE id=$1', [id, has('--hide')]);
    console.log(r.rowCount + ' row(s) updated');
  } else if (has('--hide-player')) {
    const pid = val('--hide-player'), city = val('--hide-player') && a[a.indexOf('--hide-player') + 2] && !a[a.indexOf('--hide-player') + 2].startsWith('--') ? a[a.indexOf('--hide-player') + 2] : '';
    const r = city
      ? await client.query('UPDATE postcards SET hidden=true WHERE player_id=$1 AND city=$2', [pid, city])
      : await client.query('UPDATE postcards SET hidden=true WHERE player_id=$1', [pid]);
    console.log(r.rowCount + ' row(s) hidden');
  } else if (has('--hide-all')) {
    const city = val('--hide-all');
    const r = city ? await client.query('UPDATE postcards SET hidden=true WHERE city=$1', [city]) : await client.query('UPDATE postcards SET hidden=true');
    console.log(r.rowCount + ' row(s) hidden');
  } else {
    console.log('usage: --list [city] | --hide <id> | --unhide <id> | --hide-player <playerId> [city] | --hide-all [city]');
  }
} finally { await client.end(); }
