// Automatic Themes: the place used for sunrise and sunset, and clock labels.
// The engine decides day or night (themeResolve.js, the same file Safari
// runs), so the app shows exactly the times it will use.
import { TIME_ZONE_CITIES } from '../constants/timeZoneCities';

const Resolve = require('../../ios/TintExtension Extension/Resources/themeResolve.js');

export type City = { tz: string; name: string; country: string; latitude: number; longitude: number };

const toCity = (r: any[]): City => ({ tz: r[0], name: r[1], country: r[2], latitude: r[3], longitude: r[4] });

/** The phone's time zone, e.g. "America/Los_Angeles", or "". */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

/** The main city of the phone's time zone (Los Angeles for America/Los_Angeles), or null. */
export function cityForDevice(): City | null {
  const tz = deviceTimeZone();
  if (!tz) return null;
  const main = tz.split('/').pop()!.replace(/_/g, ' ');
  const rows = (TIME_ZONE_CITIES as any[]).filter(r => r[0] === tz);
  const row = rows.find(r => r[1] === main) || rows[0];
  return row ? toCity(row) : null;
}

/** Cities whose name starts with (then contains) the query; the phone's time zone first. */
export function searchCities(query: string, limit = 40): City[] {
  const q = query.trim().toLowerCase();
  const tz = deviceTimeZone();
  const all = (TIME_ZONE_CITIES as any[]).map(toCity);
  if (!q) return all.filter(c => c.tz === tz).concat(all.filter(c => c.tz !== tz)).slice(0, limit);
  const starts = all.filter(c => c.name.toLowerCase().startsWith(q));
  const contains = all.filter(c => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q));
  return starts.concat(contains).slice(0, limit);
}

/** Today's sunrise and sunset at a place, in minutes since midnight, or null (polar day or night). */
export function sunTimesToday(latitude: number, longitude: number): { sunrise: number; sunset: number } | null {
  return Resolve.sunTimes(new Date(), latitude, longitude);
}

/**
 * What the schedule shows in Safari now: the day or night theme, its id,
 * and when it changes. Null when the schedule is off or this part of the
 * day has no theme (the main theme shows).
 */
export function scheduleNow(rule: any): { colors: any; themeId: string | null; isDay: boolean; until: number } | null {
  if (!rule || rule.enabled !== true) return null;
  const colors = Resolve.resolveTimeBasedTheme(rule);
  if (!colors) return null;
  const now = new Date();
  let dayStart = Resolve.parseHHMM(rule.dayStartTime || '07:00');
  let nightStart = Resolve.parseHHMM(rule.nightStartTime || '19:00');
  if (rule.mode === 'sunset') {
    const lat = rule.latitude ?? rule.locationLat;
    const lon = rule.longitude ?? rule.locationLon;
    const sun = lat != null && lon != null ? Resolve.sunTimes(now, Number(lat), Number(lon)) : null;
    if (sun) {
      dayStart = sun.sunrise;
      nightStart = sun.sunset;
    }
  }
  const isDay = colors === rule.dayThemeColors;
  return { colors, themeId: isDay ? rule.dayTheme : rule.nightTheme, isDay, until: isDay ? nightStart : dayStart };
}

/** "7:00 AM" from minutes since midnight. */
export function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "07:00" (how the rule stores times) ↔ minutes. */
export const toHHMM = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
export const fromHHMM = (v: string) => Resolve.parseHHMM(v || '0:0');
