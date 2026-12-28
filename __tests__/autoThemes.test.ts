import { formatClock, toHHMM, fromHHMM, searchCities, scheduleNow } from '../src/services/AutoThemes';

describe('Automatic Themes helpers (Dec 28)', () => {
  test('clock labels in 12-hour time', () => {
    expect(formatClock(0)).toBe('12:00 AM');
    expect(formatClock(7 * 60)).toBe('7:00 AM');
    expect(formatClock(12 * 60 + 15)).toBe('12:15 PM');
    expect(formatClock(19 * 60 + 45)).toBe('7:45 PM');
    expect(toHHMM(19 * 60 + 45)).toBe('19:45');
    expect(fromHHMM('07:30')).toBe(450);
  });

  test('city search: names that start with the query come first', () => {
    const r = searchCities('los');
    expect(r[0].name).toBe('Los Angeles');
    expect(r[0].tz).toBe('America/Los_Angeles');
    expect(searchCities('san fran')[0].name).toBe('San Francisco');
    expect(searchCities('zzzz')).toEqual([]);
  });

  test('scheduleNow: off, or no theme for this part of the day, leaves the main theme', () => {
    expect(scheduleNow(null)).toBe(null);
    expect(scheduleNow({ enabled: false, dayThemeColors: { background: '#fff' } })).toBe(null);
    const allDay = { enabled: true, mode: 'manual', dayStartTime: '00:00', nightStartTime: '23:59', dayTheme: 'light', dayThemeColors: { background: '#FFFFFF' }, nightThemeColors: null };
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const r = scheduleNow(allDay);
    if (mins < 23 * 60 + 59) {
      expect(r && r.themeId).toBe('light');
      expect(r && r.isDay).toBe(true);
      expect(r && r.until).toBe(23 * 60 + 59);
    } else {
      expect(r).toBe(null);
    }
  });
});
