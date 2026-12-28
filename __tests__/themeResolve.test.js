'use strict';

const path = require('path');
const R = require(path.join(
  __dirname,
  '../ios/TintExtension Extension/Resources/themeResolve.js'
));

describe('hostMatches / getSiteFix', () => {
  test('exact and suffix host match (www.google.com → google.com)', () => {
    expect(R.hostMatches('google.com', ['google.com'])).toBe(true);
    expect(R.hostMatches('www.google.com', ['google.com'])).toBe(true);
    expect(R.hostMatches('news.google.com', ['google.com'])).toBe(true);
    expect(R.hostMatches('notgoogle.com', ['google.com'])).toBe(false);
    expect(R.hostMatches('en.wikipedia.org', ['wikipedia.org'])).toBe(true);
  });

  test('getSiteFix concatenates matching CSS only', () => {
    const fixes = [
      { match: ['google.com'], css: '/* google */' },
      { match: ['wikipedia.org'], css: '/* wiki */' },
      { match: ['example.com'], css: '/* example */' },
    ];
    expect(R.getSiteFix('www.google.com', fixes)).toBe('/* google */');
    expect(R.getSiteFix('en.wikipedia.org', fixes)).toContain('/* wiki */');
    expect(R.getSiteFix('other.test', fixes)).toBe('');
  });
});

describe('resolveTheme precedence', () => {
  const day = { background: '#fff', text: '#000', link: '#00f' };
  const night = { background: '#000', text: '#fff', link: '#0ff' };
  const global = { background: '#111', text: '#eee', link: '#8af' };
  const site = { background: '#222', text: '#ddd', link: '#f80', enabled: true };

  test('siteThemes wins over time-based and global', () => {
    const data = {
      globalTheme: global,
      siteThemes: { 'news.example.com': site },
      timeBasedRule: {
        enabled: true,
        dayStartTime: '07:00',
        nightStartTime: '19:00',
        dayThemeColors: day,
        nightThemeColors: night,
      },
    };
    expect(R.resolveTheme(data, 'news.example.com', 12 * 60)).toEqual(site);
  });

  test('disabled site theme turns Aura off on that site (X-4)', () => {
    const data = {
      globalTheme: global,
      siteThemes: { 'news.example.com': { ...site, enabled: false } },
      timeBasedRule: {
        enabled: true,
        dayStartTime: '07:00',
        nightStartTime: '19:00',
        dayThemeColors: day,
        nightThemeColors: night,
      },
    };
    const resolved = R.resolveTheme(data, 'news.example.com', 12 * 60);
    expect(resolved.enabled).toBe(false);
    // ...and is never cached, so the next load starts unthemed.
    expect(R.serializeThemeCache(resolved)).toBeNull();
    // Other sites still get the time-based theme.
    expect(R.resolveTheme(data, 'other.example.com', 12 * 60)).toEqual(day);
  });

  test('time-based day vs night window', () => {
    const data = {
      globalTheme: global,
      siteThemes: {},
      timeBasedRule: {
        enabled: true,
        dayStartTime: '07:00',
        nightStartTime: '19:00',
        dayThemeColors: day,
        nightThemeColors: night,
      },
    };
    expect(R.resolveTheme(data, 'example.com', 8 * 60)).toEqual(day);
    expect(R.resolveTheme(data, 'example.com', 20 * 60)).toEqual(night);
    expect(R.resolveTheme(data, 'example.com', 6 * 60)).toEqual(night);
  });

  test('global when time-based disabled', () => {
    const data = {
      globalTheme: global,
      siteThemes: {},
      timeBasedRule: { enabled: false, dayThemeColors: day, nightThemeColors: night },
    };
    expect(R.resolveTheme(data, 'example.com', 12 * 60)).toEqual(global);
  });

  // Sunrise and sunset (Dec 28): local minutes for the device's time zone;
  // compared in UTC so the test passes in any time zone.
  test('sunTimes: sunrise and sunset match published times', () => {
    const date = new Date(2026, 11, 28);
    const offset = -new Date(2026, 11, 28, 12).getTimezoneOffset();
    const utc = m => (((m - offset) % 1440) + 1440) % 1440;
    const near = (m, hh, mm) => Math.abs(utc(m) - (hh * 60 + mm)) <= 5;
    const la = R.sunTimes(date, 34.05, -118.24); // 06:58 / 16:53 PST = 14:58 / 00:53 UTC
    expect(near(la.sunrise, 14, 58)).toBe(true);
    expect(near(la.sunset, 0, 53)).toBe(true);
    const london = R.sunTimes(date, 51.51, -0.13); // 08:06 / 15:58 GMT
    expect(near(london.sunrise, 8, 6)).toBe(true);
    expect(near(london.sunset, 15, 58)).toBe(true);
    expect(R.sunTimes(date, 69.65, 18.96)).toBe(null); // polar night
  });

  test('sunset mode: day between today\'s sunrise and sunset; set times during polar night', () => {
    const date = new Date(2026, 11, 28);
    const sun = R.sunTimes(date, 51.51, -0.13);
    const rule = { enabled: true, mode: 'sunset', latitude: 51.51, longitude: -0.13, dayThemeColors: day, nightThemeColors: night };
    expect(R.resolveTimeBasedTheme(rule, sun.sunrise + 30, date)).toEqual(day);
    expect(R.resolveTimeBasedTheme(rule, sun.sunset + 30, date)).toEqual(night);
    // Saved before Dec 28 as locationLat / locationLon.
    const legacy = { enabled: true, mode: 'sunset', locationLat: 51.51, locationLon: -0.13, dayThemeColors: day, nightThemeColors: night };
    expect(R.resolveTimeBasedTheme(legacy, sun.sunrise + 30, date)).toEqual(day);
    const polar = { ...rule, latitude: 69.65, longitude: 18.96, dayStartTime: '09:00', nightStartTime: '15:00' };
    expect(R.resolveTimeBasedTheme(polar, 12 * 60, date)).toEqual(day);
    expect(R.resolveTimeBasedTheme(polar, 16 * 60, date)).toEqual(night);
  });

  test('parseHHMM', () => {
    expect(R.parseHHMM('07:30')).toBe(7 * 60 + 30);
    expect(R.parseHHMM('19:00')).toBe(19 * 60);
  });
});

describe('theme cache', () => {
  const dark = { enabled: true, id: 'dark', background: '#1C1C1E', text: '#FFFFFF', link: '#0A84FF', backgroundType: 'color', backgroundGradient: null };

  test('round-trips the fields applyTheme keys on', () => {
    const s = R.serializeThemeCache(dark);
    expect(R.parseThemeCache(s)).toEqual(dark);
  });

  test('gradient theme round-trips', () => {
    const g = { ...dark, backgroundType: 'gradient', backgroundGradient: 'linear-gradient(135deg, #0f2027 0%, #2c5364 100%)' };
    expect(R.parseThemeCache(R.serializeThemeCache(g))).toEqual(g);
  });

  test('never caches theme off or native dark mode', () => {
    expect(R.serializeThemeCache({ ...dark, enabled: false })).toBeNull();
    expect(R.serializeThemeCache({ ...dark, nativeDarkModeEnabled: true })).toBeNull();
    expect(R.serializeThemeCache(null)).toBeNull();
  });

  test('rejects junk, oversize, wrong version and unsafe values', () => {
    const ok = JSON.parse(R.serializeThemeCache(dark));
    expect(R.parseThemeCache(null)).toBeNull();
    expect(R.parseThemeCache('')).toBeNull();
    expect(R.parseThemeCache('{not json')).toBeNull();
    expect(R.parseThemeCache('[]')).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, v: 0 }))).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, background: 'red;}body{display:none' }))).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, text: 'url(x)' }))).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, backgroundGradient: 'linear-gradient(red, blue)}*{color:red' }))).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, backgroundType: 'video' }))).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, id: 'x'.repeat(65) }))).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, pad: 'x'.repeat(3000) }))).toBeNull();
    expect(R.parseThemeCache(JSON.stringify({ ...ok, background: 'rgb(28, 28, 30)' }))).not.toBeNull();
  });
});

describe('Google Search vs Google apps', () => {
  test('getSiteFix honors exclude', () => {
    const fixes = [{ match: ['google.com'], exclude: R.GOOGLE_APP_HOSTS, css: '/* g */' }];
    expect(R.getSiteFix('www.google.com', fixes)).toBe('/* g */');
    expect(R.getSiteFix('google.com', fixes)).toBe('/* g */');
    expect(R.getSiteFix('docs.google.com', fixes)).toBe('');
    expect(R.getSiteFix('mail.google.com', fixes)).toBe('');
  });
  test('isGoogleSearchHost', () => {
    expect(R.isGoogleSearchHost('www.google.com')).toBe(true);
    expect(R.isGoogleSearchHost('images.google.com')).toBe(true);
    expect(R.isGoogleSearchHost('docs.google.com')).toBe(false);
    expect(R.isGoogleSearchHost('notgoogle.com')).toBe(false);
  });
});

describe('siteThemeFor (Session 17 audit, A-2)', () => {
  const R = require('../ios/TintExtension Extension/Resources/themeResolve.js');
  const off = { enabled: false };
  const blue = { enabled: true, background: '#001' };
  test('a site saved without www applies on www and subdomains', () => {
    expect(R.siteThemeFor({ 'nytimes.com': off }, 'www.nytimes.com')).toBe(off);
    expect(R.siteThemeFor({ 'nytimes.com': off }, 'cooking.nytimes.com')).toBe(off);
    expect(R.siteThemeFor({ 'www.nytimes.com': off }, 'nytimes.com')).toBe(off);
  });
  test('exact and longest match win; no partial-label matches', () => {
    expect(R.siteThemeFor({ 'nytimes.com': off, 'cooking.nytimes.com': blue }, 'cooking.nytimes.com')).toBe(blue);
    expect(R.siteThemeFor({ 'times.com': off }, 'www.nytimes.com')).toBe(null);
    expect(R.resolveTheme({ siteThemes: { 'nytimes.com': off }, globalTheme: blue }, 'www.nytimes.com')).toBe(off);
  });
});
