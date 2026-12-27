// The app's preset themes: one source for the theme screens, the Swift
// copies (tools/gen-presets-swift.js writes ios/*/AuraPresetDefinitions.swift)
// and the readability test (__tests__/presetThemes.test.js). Session 24.
//
// A theme is background, text and link. Optional: visited (a visited link's
// color; absent, the link color) and muted (secondary text; absent, the
// text at 65 %). Dark Mode and Light Mode match Google's own dark and light
// themes (RELEASE_PLAN, Session 24). No product or brand names.
//
// Every preset passes the readability test: text >= 7:1 on the
// background, the link (and visited) >= 4.5:1 after the engine's
// readableLinkColor and apart from the text (>= 1.5:1 or a clear hue
// difference), muted >= 4.5:1, the border >= 1.3:1.
'use strict';

const THEME_SECTIONS = [
  { id: 'basics', title: 'BASICS' },
  { id: 'neutrals', title: 'NEUTRALS' },
  { id: 'colors', title: 'COLORS' },
  { id: 'nature', title: 'NATURE' },
  { id: 'atmosphere', title: 'ATMOSPHERE' },
];

const PRESET_THEME_DATA = [
  // —— Basics ——
  { id: 'light', name: 'Light Mode', category: 'basics', background: '#FFFFFF', text: '#1F1F1F', link: '#1A0DAB', visited: '#681DA8', muted: '#4D5156' },
  { id: 'dark', name: 'Dark Mode', category: 'basics', background: '#1F1F1F', text: '#E3E3E3', link: '#99C3FF', visited: '#C58AF9', muted: '#C4C7C5' },
  { id: 'dim', name: 'Dim', category: 'basics', background: '#2A2C30', text: '#E2E4E8', link: '#8AB4F8' },
  { id: 'true-black', name: 'True Black', category: 'basics', background: '#000000', text: '#E3E3E3', link: '#99C3FF', visited: '#C58AF9', muted: '#C4C7C5' },
  { id: 'high-contrast-dark', name: 'High Contrast Dark', category: 'basics', background: '#000000', text: '#FFFFFF', link: '#FFE066', visited: '#FFB3FF', muted: '#E6E6E6' },
  { id: 'high-contrast-light', name: 'High Contrast Light', category: 'basics', background: '#FFFFFF', text: '#000000', link: '#0000EE', visited: '#551A8B', muted: '#262626' },
  { id: 'soft-light', name: 'Soft Light', category: 'basics', background: '#ECEDEF', text: '#222326', link: '#2F5DB8' },
  // —— Neutrals ——
  { id: 'warm-dark', name: 'Warm Dark', category: 'neutrals', background: '#1E1B18', text: '#EDE6DD', link: '#E3A86B' },
  { id: 'cool-dark', name: 'Cool Dark', category: 'neutrals', background: '#171C24', text: '#E4EAF1', link: '#6CB0FF' },
  { id: 'graphite', name: 'Graphite', category: 'neutrals', background: '#232323', text: '#E0E0E0', link: '#9AC1FF' },
  { id: 'slate', name: 'Slate', category: 'neutrals', background: '#222831', text: '#E2E6EC', link: '#7CC4FA' },
  { id: 'warm-light', name: 'Warm Light', category: 'neutrals', background: '#FBF8F3', text: '#2B2520', link: '#9A3E1C' },
  { id: 'cool-light', name: 'Cool Light', category: 'neutrals', background: '#F4F7FB', text: '#1A2230', link: '#1458C8' },
  // —— Colors ——
  { id: 'black', name: 'Black', category: 'colors', background: '#000000', text: '#FFFFFF', link: '#0A84FF' },
  { id: 'gray', name: 'Gray', category: 'colors', background: '#3A3A3C', text: '#F2F2F7', link: '#64D2FF' },
  { id: 'sepia', name: 'Sepia', category: 'colors', background: '#F1EADF', text: '#4A3F35', link: '#006A71', muted: '#6B5D4F' },
  { id: 'green', name: 'Green', category: 'colors', background: '#0B3D0B', text: '#D4F5D4', link: '#30D158' },
  { id: 'red', name: 'Red', category: 'colors', background: '#3B0A0A', text: '#FFE5E5', link: '#FF453A' },
  { id: 'orange', name: 'Orange', category: 'colors', background: '#3B1D05', text: '#FFE8D1', link: '#FF9F0A' },
  { id: 'yellow', name: 'Yellow', category: 'colors', background: '#2C2500', text: '#FFF6C2', link: '#E8B800' },
  { id: 'blue', name: 'Blue', category: 'colors', background: '#001F3F', text: '#D6EBFF', link: '#4FC3F7' },
  { id: 'purple', name: 'Purple', category: 'colors', background: '#1C0A2E', text: '#F0E6FF', link: '#BF5AF2' },
  { id: 'pink', name: 'Pink', category: 'colors', background: '#2E0A1C', text: '#FFE5F0', link: '#FF375F' },
  { id: 'teal', name: 'Teal', category: 'colors', background: '#003333', text: '#D4FFFA', link: '#64D2FF' },
  { id: 'monochrome', name: 'Monochrome', category: 'colors', background: '#000000', text: '#FFFFFF', link: '#007AFF' },
  { id: 'navy', name: 'Navy', category: 'colors', background: '#0F1A2E', text: '#DDE6F5', link: '#7FB2FF' },
  { id: 'indigo', name: 'Indigo', category: 'colors', background: '#15163A', text: '#E3E4FF', link: '#9EA8FF' },
  { id: 'plum', name: 'Plum', category: 'colors', background: '#2A1630', text: '#F3E4F7', link: '#E39CF5' },
  { id: 'olive', name: 'Olive', category: 'colors', background: '#262A14', text: '#EDEFD8', link: '#C5D86D' },
  { id: 'mint', name: 'Mint', category: 'colors', background: '#EAF7F1', text: '#123227', link: '#0B6E4F', muted: '#3A5A4E' },
  { id: 'sky', name: 'Sky', category: 'colors', background: '#EAF3FC', text: '#10233A', link: '#0B5CAD' },
  { id: 'blush', name: 'Blush', category: 'colors', background: '#FCEEF0', text: '#3A1820', link: '#B3264E' },
  { id: 'butter', name: 'Butter', category: 'colors', background: '#FDF8E1', text: '#2E2A12', link: '#7A5A00' },
  // —— Nature ——
  { id: 'forest', name: 'Forest', category: 'nature', background: '#1A3D1A', text: '#C8E6C9', link: '#6FBF73' },
  { id: 'ocean', name: 'Ocean', category: 'nature', background: '#001F3F', text: '#B3D9FF', link: '#4DA6FF' },
  { id: 'sunset', name: 'Sunset', category: 'nature', background: '#2A1030', text: '#FFE4C4', link: '#FF8C42' },
  { id: 'meadow', name: 'Meadow', category: 'nature', background: '#1E3A1E', text: '#E8F5E9', link: '#A5D6A7' },
  { id: 'desert', name: 'Desert', category: 'nature', background: '#3E2A14', text: '#F5E6D3', link: '#E8A87C' },
  { id: 'aurora', name: 'Aurora', category: 'nature', background: '#0B1A2A', text: '#E0FFF8', link: '#5EF0C0' },
  { id: 'coral', name: 'Coral', category: 'nature', background: '#3A1520', text: '#FFE8E0', link: '#FF6F61' },
  { id: 'moss', name: 'Moss', category: 'nature', background: '#1A2E1A', text: '#DCE8C8', link: '#8BC34A' },
  { id: 'pine', name: 'Pine', category: 'nature', background: '#0F2A22', text: '#DCEFE6', link: '#5FC99A' },
  { id: 'deep-sea', name: 'Deep Sea', category: 'nature', background: '#04202B', text: '#D3EEF5', link: '#3FC1D9' },
  { id: 'autumn', name: 'Autumn', category: 'nature', background: '#2B160C', text: '#F6E3D3', link: '#F29E5A' },
  { id: 'stone', name: 'Stone', category: 'nature', background: '#2B2926', text: '#E8E4DE', link: '#C9B48A' },
  { id: 'sand', name: 'Sand', category: 'nature', background: '#F3EBDD', text: '#3A2E20', link: '#8A4B12', muted: '#5E4E3C' },
  // —— Atmosphere ——
  { id: 'midnight', name: 'Midnight', category: 'atmosphere', background: '#0A0E27', text: '#E8E6FF', link: '#6C5CE7' },
  { id: 'chroma', name: 'Chroma', category: 'atmosphere', background: '#1A1A2E', text: '#F0F0F0', link: '#FF6B6B' },
  { id: 'espresso', name: 'Espresso', category: 'atmosphere', background: '#1A120C', text: '#F0E6DA', link: '#D4A574' },
  { id: 'lavender', name: 'Lavender', category: 'atmosphere', background: '#1E1630', text: '#F3EEFF', link: '#C9B6FF' },
  { id: 'ice', name: 'Ice', category: 'atmosphere', background: '#0E1A22', text: '#E8F4FA', link: '#7FDBFF' },
  { id: 'paper', name: 'Paper', category: 'atmosphere', background: '#FAF7F2', text: '#2C2C2C', link: '#1A5F7A', muted: '#5E5B57' },
  { id: 'nord', name: 'Polar', category: 'atmosphere', background: '#2E3440', text: '#ECEFF4', link: '#88C0D0' },
  { id: 'dracula', name: 'Nightshade', category: 'atmosphere', background: '#282A36', text: '#F8F8F2', link: '#BD93F9' },
  { id: 'rose', name: 'Rose', category: 'atmosphere', background: '#2A1218', text: '#FFE8EE', link: '#FF85A1' },
  { id: 'dusk', name: 'Dusk', category: 'atmosphere', background: '#1F1A2B', text: '#EAE4F5', link: '#F0A6CA' },
  { id: 'night-sky', name: 'Night Sky', category: 'atmosphere', background: '#0B1020', text: '#DDE3F3', link: '#8FB8FF' },
  { id: 'ember', name: 'Ember', category: 'atmosphere', background: '#1F0F0B', text: '#F5E1D8', link: '#FF8A65' },
  { id: 'parchment', name: 'Parchment', category: 'atmosphere', background: '#F4ECD8', text: '#3B2F1E', link: '#7A3E00', muted: '#5E4E38' },
];

module.exports = { THEME_SECTIONS, PRESET_THEME_DATA };
