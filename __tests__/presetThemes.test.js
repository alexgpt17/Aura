/**
 * Session 24: every preset reads, and the Swift copies match the app's list.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const H = require(path.join(__dirname, '../ios/TintExtension Extension/Resources/themeHeuristics.js'));
const { PRESET_THEME_DATA, THEME_SECTIONS, RETIRED_PRESET_IDS, resolvePresetId } = require('../src/constants/presetThemes.js');
const gen = require('../tools/gen-presets-swift.js');

const lum = c => H.relativeLuminance(c.r, c.g, c.b);
const ratio = (a, b) => H.contrastRatio(lum(a), lum(b));
const over = (c, a, u) => ({ r: c.r * a + u.r * (1 - a), g: c.g * a + u.g * (1 - a), b: c.b * a + u.b * (1 - a) });
// LCh chroma and hue (D65).
function lch(c) {
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const R = lin(c.r), G = lin(c.g), B = lin(c.b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const a = 500 * (f(X) - f(Y)), b = 200 * (f(Y) - f(Z));
  return { c: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 };
}
// What the engine shows for a theme (content.js getFullStyleSheet).
function shown(t) {
  const bg = H.parseHexColor(t.background), text = H.parseHexColor(t.text);
  const link = H.parseHexColor(H.readableLinkColor(t.link, t.background));
  const visited = t.visited ? H.parseHexColor(H.readableLinkColor(t.visited, t.background)) : link;
  const muted = t.muted ? H.parseHexColor(t.muted) : over(text, 0.65, bg);
  const border = over(H.isThemeBackgroundLight(t.background) ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 }, 0.15, bg);
  return { bg, text, link, visited, muted, border };
}
// A link reads apart from the text: 1.5:1 between them, or a clear hue
// difference (a colored link on near-neutral text, or hues 45° apart).
function apart(link, text) {
  if (ratio(link, text) >= 1.5) return true;
  const l = lch(link), t = lch(text);
  if (l.c < 30) return false;
  if (t.c < 12) return true;
  const dh = Math.min(Math.abs(l.h - t.h), 360 - Math.abs(l.h - t.h));
  return dh >= 45;
}

describe('preset themes (Session 24)', () => {
  test.each(PRESET_THEME_DATA.map(t => [t.id, t]))('%s reads', (id, t) => {
    const s = shown(t);
    expect(ratio(s.text, s.bg)).toBeGreaterThanOrEqual(7);
    expect(ratio(s.link, s.bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(s.visited, s.bg)).toBeGreaterThanOrEqual(4.5);
    expect(apart(s.link, s.text)).toBe(true);
    expect(apart(s.visited, s.text)).toBe(true);
    expect(ratio(s.muted, s.bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(s.border, s.bg)).toBeGreaterThanOrEqual(1.3);
  });

  test('ids are unique, saved ids still exist, every preset has a section, no brand names', () => {
    const ids = PRESET_THEME_DATA.map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Ids saved before a cull still resolve (Dec 26: retired ids alias to a kept one).
    for (const id of ['dark', 'light', 'black', 'gray', 'sepia', 'purple', 'monochrome', 'forest', 'ocean', 'paper']) expect(ids).toContain(resolvePresetId(id));
    for (const [from, to] of Object.entries(RETIRED_PRESET_IDS)) {
      expect(ids).not.toContain(from);
      expect(ids).toContain(to);
    }
    const sections = new Set(THEME_SECTIONS.map(s => s.id));
    for (const t of PRESET_THEME_DATA) {
      expect(sections.has(t.category)).toBe(true);
      for (const k of ['background', 'text', 'link', 'visited', 'muted']) if (t[k] !== undefined) expect(t[k]).toMatch(/^#[0-9A-F]{6}$/);
      expect(t.name).not.toMatch(/\b(google|apple|ios|android|material|github|safari|chrome)\b/i);
    }
  });

  test('Dark Mode and Light Mode are Google\'s dark and light themes', () => {
    const d = PRESET_THEME_DATA.find(t => t.id === 'dark'), l = PRESET_THEME_DATA.find(t => t.id === 'light');
    expect([d.background, d.text, d.link, d.visited, d.muted]).toEqual(['#1F1F1F', '#E3E3E3', '#99C3FF', '#C58AF9', '#C4C7C5']);
    expect([l.background, l.text, l.link, l.visited, l.muted]).toEqual(['#FFFFFF', '#1F1F1F', '#1A0DAB', '#681DA8', '#4D5156']);
    // the engine shows them as set (readableLinkColor leaves a readable link alone)
    expect(H.readableLinkColor(d.link, d.background).toUpperCase()).toBe('#99C3FF');
    expect(H.readableLinkColor(l.link, l.background).toUpperCase()).toBe('#1A0DAB');
  });

  test('the Swift copies are the generated list', () => {
    for (const f of gen.FILES) {
      const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
      expect(gen.generate(src)).toBe(src);
    }
    const parsed = fs.readFileSync(path.join(__dirname, '..', gen.FILES[0]), 'utf8')
      .match(/ThemeDefinition\(id: "[^"]+"/g).map(m => m.slice(21, -1));
    expect(parsed).toEqual(PRESET_THEME_DATA.map(t => t.id));
  });

  test('the engine reads the optional tokens', () => {
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/--aura-visited: \$\{resolvedVisited \|\| 'var\(--aura-link\)'\}/);
    expect(src).toMatch(/--aura-muted: \$\{resolvedMuted \|\| 'color-mix\(in srgb, var\(--aura-text\) 65%, transparent\)'\}/);
    expect(src).toMatch(/theme\.background, theme\.text, theme\.link, theme\.visited \|\| '', theme\.muted \|\| ''/);
  });
});
