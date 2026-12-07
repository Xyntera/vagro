/* Local time for a city card. Fixed IANA zones, formatted in the browser with Intl.
   No network, no storage, no clock sync. Elysium Hub is not a real place and has no zone. */

export const CITY_ZONES = Object.freeze({
  amsterdam: 'Europe/Amsterdam',
  athens: 'Europe/Athens',
  auckland: 'Pacific/Auckland',
  bangkok: 'Asia/Bangkok',
  beijing: 'Asia/Shanghai',
  berlin: 'Europe/Berlin',
  bogota: 'America/Bogota',
  buenosaires: 'America/Argentina/Buenos_Aires',
  cairo: 'Africa/Cairo',
  capetown: 'Africa/Johannesburg',
  delhi: 'Asia/Kolkata',
  dubai: 'Asia/Dubai',
  hongkong: 'Asia/Hong_Kong',
  istanbul: 'Europe/Istanbul',
  jakarta: 'Asia/Jakarta',
  kualalumpur: 'Asia/Kuala_Lumpur',
  lagos: 'Africa/Lagos',
  lima: 'America/Lima',
  lisbon: 'Europe/Lisbon',
  london: 'Europe/London',
  losangeles: 'America/Los_Angeles',
  madrid: 'Europe/Madrid',
  marrakesh: 'Africa/Casablanca',
  mexicocity: 'America/Mexico_City',
  moscow: 'Europe/Moscow',
  mumbai: 'Asia/Kolkata',
  nairobi: 'Africa/Nairobi',
  newyork: 'America/New_York',
  paris: 'Europe/Paris',
  rio: 'America/Sao_Paulo',
  rome: 'Europe/Rome',
  seoul: 'Asia/Seoul',
  singapore: 'Asia/Singapore',
  stockholm: 'Europe/Stockholm',
  sydney: 'Australia/Sydney',
  tokyo: 'Asia/Tokyo',
  toronto: 'America/Toronto',
});

/* Picker rows that are not extra cities: Kerala shares India time, and each district shares its parent. */
const SAME_ZONE = Object.freeze({
  kerala: 'Asia/Kolkata',
  bogotadowntown: 'America/Bogota',
  lagosisland: 'Africa/Lagos',
});

export function zoneForCity(id) {
  return CITY_ZONES[id] || SAME_ZONE[id] || '';
}

/* "6:30 PM". en-US keeps the card in English; a normal space replaces the narrow space some engines insert. */
export function formatCityTime(id, date = new Date()) {
  const zone = zoneForCity(id);
  if (!zone) return '';
  const when = date instanceof Date ? date : new Date(date);
  if (!isFinite(when.getTime())) return '';
  let text;
  try {
    text = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: zone,
    }).format(when);
  } catch {
    return '';
  }
  return text.replace(/[\u202f\u00a0]/g, ' ');
}
