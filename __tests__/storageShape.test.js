'use strict';

jest.mock('react-native-shared-group-preferences', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

const { validateThemeData, getDefaultThemeData } = require('../src/storage.js');

describe('validateThemeData / defaults', () => {
  test('defaults include timeBasedRule and favorites, no content blocker', () => {
    const d = getDefaultThemeData();
    expect(d.timeBasedRule).toMatchObject({
      enabled: false,
      mode: 'manual',
      dayStartTime: '07:00',
      nightStartTime: '19:00',
    });
    expect(d.contentBlockerSettings).toBeUndefined();
    expect(Array.isArray(d.favoriteThemes)).toBe(true);
    expect(d.favoriteThemes).toEqual([]);
    expect(d.hasCompletedOnboarding).toBe(false);
    expect(d.nativeDarkModeEnabled).toBe(false);
  });

  test('accepts valid shape', () => {
    expect(validateThemeData(getDefaultThemeData())).toBe(true);
    expect(validateThemeData({
      globalTheme: { background: '#000', text: '#fff', link: '#0af' },
      siteThemes: {},
      favoriteThemes: ['dark'],
      timeBasedRule: { enabled: false },
    })).toBe(true);
  });

  test('rejects arrays, empty junk, oversized customThemes', () => {
    expect(validateThemeData(null)).toBe(false);
    expect(validateThemeData([])).toBe(false);
    expect(validateThemeData({ foo: 1 })).toBe(false);
    // Up to 20 of the user's own themes (Dec 28; was 5).
    expect(validateThemeData({
      globalTheme: { background: '#000' },
      customThemes: Array.from({ length: 20 }, (_, i) => i),
    })).toBe(true);
    expect(validateThemeData({
      globalTheme: { background: '#000' },
      customThemes: Array.from({ length: 21 }, (_, i) => i),
    })).toBe(false);
    expect(validateThemeData({
      globalTheme: 'not-an-object',
    })).toBe(false);
  });
});
