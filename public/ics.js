/* Add to calendar: a small .ics (iCalendar) text for one stage show. Pure functions, built in the browser, nothing is sent anywhere.
   Times are written in UTC ("Z"), so a calendar app shows them in the person's local time. */
export const SHOW_MINUTES = 30; // matches the stage show length when a show has no end time

export const icsEscape = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');

export function icsUtc(ms) {
  const d = new Date(ms); if (!isFinite(d.getTime())) throw new RangeError('bad time');
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return p(d.getUTCFullYear(), 4) + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + 'T' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + 'Z';
}

// RFC 5545 line folding: at most 75 octets per line, continuation lines start with one space. Never split a UTF-8 character.
export function icsFold(line) {
  const enc = new TextEncoder(), out = []; let cur = '', n = 0, limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > limit) { out.push(cur); cur = ' '; n = 1; limit = 75; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

export function buildIcs({ id, title, city, startsAt, endsAt, now }) {
  const s = typeof startsAt === 'number' ? startsAt : Date.parse(startsAt);
  if (!isFinite(s)) throw new RangeError('bad start time');
  let e = endsAt === undefined || endsAt === null ? NaN : (typeof endsAt === 'number' ? endsAt : Date.parse(endsAt));
  if (!isFinite(e) || e <= s) e = s + SHOW_MINUTES * 60000;
  const stamp = now === undefined ? Date.now() : now;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vagro//Stage events//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + icsEscape(String(id || icsUtc(s)) + '@vagro'),
    'DTSTAMP:' + icsUtc(stamp), 'DTSTART:' + icsUtc(s), 'DTEND:' + icsUtc(e),
    'SUMMARY:' + icsEscape(title),
    'LOCATION:' + icsEscape(city),
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

export const icsFileName = (city, title) => 'vagro-' + String(city || 'show').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + String(title || 'show').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.ics';
