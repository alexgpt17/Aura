// The app's preset themes: one source for the theme screens, the Swift
// copies (tools/gen-presets-swift.js writes ios/*/AuraPresetDefinitions.swift)
// and the readability test (__tests__/presetThemes.test.js). Session 24.
//
// A theme is background, text and link. Optional: visited (a visited link's
// color; absent, the link color) and muted (secondary text; absent, the
// text at 65 %). Dark Mode and Light Mode match Google's own dark and light
// themes (RELEASE_PLAN, Session 24). No product or brand names.
//
// Dec 26: culled to looks that are clearly apart (background, text and
// link color distance) and new distinct ones added; retired ids resolve
// through RETIRED_PRESET_IDS.
//
// Dec 28: Neutrals became the Dark Mode family (Dark Mode's colors with
// other accents); its four looks moved to Moods and Soft Tints.
//
// Every preset passes the readability test: text >= 7:1 on the
// background, the link (and visited) >= 4.5:1 after the engine's
// readableLinkColor and apart from the text (>= 1.5:1 or a clear hue
// difference), muted >= 4.5:1, the border >= 1.3:1.
'use strict';

const THEME_SECTIONS = [
  { id: 'essentials', title: 'ESSENTIALS' },
  { id: 'darkmode', title: 'DARK MODE' },
  { id: 'nature', title: 'NATURE' },
  { id: 'moods', title: 'MOODS' },
  { id: 'vivid', title: 'VIVID' },
  { id: 'tints', title: 'SOFT TINTS' },
];

const PRESET_THEME_DATA = [
  // —— Essentials ——
  { id: 'dark', name: 'Dark Mode', category: 'essentials', background: '#1F1F1F', text: '#E3E3E3', link: '#99C3FF', visited: '#C58AF9', muted: '#C4C7C5' },
  { id: 'dim', name: 'Dim', category: 'essentials', background: '#2A2C30', text: '#E2E4E8', link: '#8AB4F8' },
  { id: 'true-black', name: 'True Black', category: 'essentials', background: '#000000', text: '#E3E3E3', link: '#99C3FF', visited: '#C58AF9', muted: '#C4C7C5' },
  { id: 'light', name: 'Light Mode', category: 'essentials', background: '#FFFFFF', text: '#1F1F1F', link: '#1A0DAB', visited: '#681DA8', muted: '#4D5156' },
  { id: 'high-contrast-dark', name: 'High Contrast Dark', category: 'essentials', background: '#000000', text: '#FFFFFF', link: '#FFE066', visited: '#FFB3FF', muted: '#E6E6E6' },
  { id: 'high-contrast-light', name: 'High Contrast Light', category: 'essentials', background: '#FFFFFF', text: '#000000', link: '#0000EE', visited: '#551A8B', muted: '#262626' },
  // —— Neutrals ——
  // —— Dark Mode: Dark Mode's background, text and secondary text with other accents (Dec 28) ——
  { id: 'dark-mint', name: 'Dark Mode · Mint', category: 'darkmode', background: '#1F1F1F', text: '#E3E3E3', link: '#8FD6A8', visited: '#C58AF9', muted: '#C4C7C5' },
  { id: 'dark-amber', name: 'Dark Mode · Amber', category: 'darkmode', background: '#1F1F1F', text: '#E3E3E3', link: '#F2C46D', visited: '#D9A0F5', muted: '#C4C7C5' },
  { id: 'dark-rose', name: 'Dark Mode · Rose', category: 'darkmode', background: '#1F1F1F', text: '#E3E3E3', link: '#F4A3B8', visited: '#C9A8FF', muted: '#C4C7C5' },
  { id: 'dark-violet', name: 'Dark Mode · Violet', category: 'darkmode', background: '#1F1F1F', text: '#E3E3E3', link: '#C9A8FF', visited: '#F4A3B8', muted: '#C4C7C5' },
  { id: 'dark-teal', name: 'Dark Mode · Teal', category: 'darkmode', background: '#1F1F1F', text: '#E3E3E3', link: '#4FD1C5', visited: '#C58AF9', muted: '#C4C7C5' },
  { id: 'dark-warm', name: 'Dark Mode · Warm', category: 'darkmode', background: '#1F1F1F', text: '#EDE3D6', link: '#E9B27A', visited: '#D9A0F5', muted: '#CFC6BA' },

  { id: 'forest', name: 'Forest', category: 'nature', background: '#1A3D1A', text: '#C8E6C9', link: '#6FBF73' },
  { id: 'ocean', name: 'Ocean', category: 'nature', background: '#001F3F', text: '#B3D9FF', link: '#4DA6FF' },
  { id: 'lagoon', name: 'Lagoon', category: 'nature', background: '#062A2A', text: '#D6F5F2', link: '#4FE3D3' },
  { id: 'aurora', name: 'Aurora', category: 'nature', background: '#0B1A2A', text: '#E0FFF8', link: '#5EF0C0' },
  { id: 'moss', name: 'Moss', category: 'nature', background: '#1A2E1A', text: '#DCE8C8', link: '#8BC34A' },
  { id: 'desert', name: 'Desert', category: 'nature', background: '#3E2A14', text: '#F5E6D3', link: '#E8A87C' },
  { id: 'coral', name: 'Coral', category: 'nature', background: '#3A1520', text: '#FFE8E0', link: '#FF6F61' },
  { id: 'sunset', name: 'Sunset', category: 'nature', background: '#2A1030', text: '#FFE4C4', link: '#FF8C42' },
  // —— Moods ——
  { id: 'slate', name: 'Slate', category: 'moods', background: '#222831', text: '#E2E6EC', link: '#7CC4FA' },
  { id: 'warm-dark', name: 'Warm Dark', category: 'moods', background: '#1E1B18', text: '#EDE6DD', link: '#E3A86B' },
  { id: 'midnight', name: 'Midnight', category: 'moods', background: '#0A0E27', text: '#E8E6FF', link: '#6C5CE7' },
  { id: 'lavender', name: 'Lavender', category: 'moods', background: '#1E1630', text: '#F3EEFF', link: '#C9B6FF' },
  { id: 'ultraviolet', name: 'Ultraviolet', category: 'moods', background: '#22075A', text: '#EFE6FF', link: '#4CF2B6' },
  { id: 'orchid', name: 'Orchid', category: 'moods', background: '#2C0B30', text: '#FBE6FF', link: '#7FE7C4' },
  { id: 'wine', name: 'Wine', category: 'moods', background: '#1E060D', text: '#F9E3E8', link: '#FF8FA8' },
  { id: 'chroma', name: 'Chroma', category: 'moods', background: '#1A1A2E', text: '#F0F0F0', link: '#FF6B6B' },
  // —— Vivid ——
  { id: 'neon', name: 'Neon', category: 'vivid', background: '#12081F', text: '#F4E8FF', link: '#FF5CDB' },
  { id: 'cobalt', name: 'Cobalt', category: 'vivid', background: '#0B2A6B', text: '#EEF3FF', link: '#FFD166' },
  { id: 'amber', name: 'Amber', category: 'vivid', background: '#140E02', text: '#FFB54D', link: '#7CC7FF' },
  { id: 'phosphor', name: 'Phosphor', category: 'vivid', background: '#030A04', text: '#8CFF9E', link: '#FFE36E' },
  { id: 'magma', name: 'Magma', category: 'vivid', background: '#120404', text: '#FF9C7A', link: '#FFE27A' },
  // —— Soft tints ——
  { id: 'sepia', name: 'Sepia', category: 'tints', background: '#EADBC0', text: '#33261A', link: '#8A2F0C', muted: '#5A4530' },
  { id: 'butter', name: 'Butter', category: 'tints', background: '#FAF0C2', text: '#2B2610', link: '#1F4FB0' },
  { id: 'peach', name: 'Peach', category: 'tints', background: '#FFE3D1', text: '#3A1C0C', link: '#0E6B5E' },
  { id: 'clay', name: 'Clay', category: 'tints', background: '#E9C9B4', text: '#2E150A', link: '#1F4E8C', muted: '#4F2A18' },
  { id: 'blossom', name: 'Blossom', category: 'tints', background: '#FBE3EA', text: '#3A1622', link: '#A3124A' },
  { id: 'warm-light', name: 'Warm Light', category: 'tints', background: '#FBF8F3', text: '#2B2520', link: '#9A3E1C' },
  { id: 'cool-light', name: 'Cool Light', category: 'tints', background: '#F4F7FB', text: '#1A2230', link: '#1458C8' },
  { id: 'lilac', name: 'Lilac', category: 'tints', background: '#ECE4FB', text: '#26193F', link: '#5A2FC2' },
  { id: 'sky', name: 'Sky', category: 'tints', background: '#D6E6F7', text: '#10233A', link: '#8A1F6B' },
  { id: 'sage', name: 'Sage', category: 'tints', background: '#E1EBDD', text: '#1D2B1C', link: '#1F5FA8', muted: '#384737' },
];

// Retired preset ids -> the kept preset that looks closest.
const RETIRED_PRESET_IDS = {
  'soft-light': 'cool-light',
  'cool-dark': 'slate',
  graphite: 'dark',
  black: 'true-black',
  gray: 'dim',
  green: 'forest',
  red: 'wine',
  orange: 'desert',
  yellow: 'amber',
  blue: 'ocean',
  purple: 'lavender',
  pink: 'blossom',
  teal: 'lagoon',
  monochrome: 'high-contrast-dark',
  navy: 'ocean',
  indigo: 'midnight',
  plum: 'orchid',
  olive: 'moss',
  mint: 'sage',
  blush: 'blossom',
  meadow: 'forest',
  pine: 'moss',
  'deep-sea': 'lagoon',
  autumn: 'desert',
  stone: 'warm-dark',
  sand: 'warm-light',
  espresso: 'warm-dark',
  ice: 'slate',
  paper: 'warm-light',
  nord: 'slate',
  dracula: 'dim',
  rose: 'coral',
  dusk: 'lavender',
  'night-sky': 'midnight',
  ember: 'coral',
  parchment: 'sepia',
};

/** A preset id, following a retired one to its replacement. */
function resolvePresetId(id) {
  return RETIRED_PRESET_IDS[id] || id;
}

module.exports = { THEME_SECTIONS, PRESET_THEME_DATA, RETIRED_PRESET_IDS, resolvePresetId };
