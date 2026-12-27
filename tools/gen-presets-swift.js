#!/usr/bin/env node
// Writes the preset list into the Swift copies (Session 24): the Focus
// Filter extension and the app's Focus mode bridge run outside React
// Native and keep their own list. Only the block between the markers is
// generated; __tests__/presetThemes.test.js fails if a copy differs.
//   node tools/gen-presets-swift.js
'use strict';
const fs = require('fs');
const path = require('path');
const { PRESET_THEME_DATA, RETIRED_PRESET_IDS } = require('../src/constants/presetThemes.js');

const REPO = path.resolve(__dirname, '..');
const FILES = ['ios/TintApp/AuraPresetDefinitions.swift', 'ios/FocusFilterExtension/AuraPresetDefinitions.swift'];
const BEGIN = '    // BEGIN GENERATED PRESETS (tools/gen-presets-swift.js; edit src/constants/presetThemes.js)';
const END = '    // END GENERATED PRESETS';

function swiftBlock() {
    const q = s => JSON.stringify(s);
    const rows = PRESET_THEME_DATA.map(t => {
        const args = [`background: ${q(t.background)}`, `text: ${q(t.text)}`, `link: ${q(t.link)}`];
        if (t.visited) args.push(`visited: ${q(t.visited)}`);
        if (t.muted) args.push(`muted: ${q(t.muted)}`);
        return `        ThemeDefinition(id: ${q(t.id)}, name: ${q(t.name)}, theme: SafariTheme(${args.join(', ')})),`;
    });
    // Retired ids (Dec 26 cull): a saved Focus filter keeps resolving.
    const retired = Object.entries(RETIRED_PRESET_IDS || {}).map(([a, b]) => `        ${q(a)}: ${q(b)},`);
    return [BEGIN, '    static let themes: [ThemeDefinition] = [', ...rows, '    ]', '    static let retiredIDs: [String: String] = [', ...retired, '    ]', END].join('\n');
}

function generate(src) {
    const a = src.indexOf(BEGIN), b = src.indexOf(END);
    if (a < 0 || b < 0) throw new Error('markers not found');
    return src.slice(0, a) + swiftBlock() + src.slice(b + END.length);
}

if (require.main === module) {
    for (const f of FILES) {
        const p = path.join(REPO, f);
        fs.writeFileSync(p, generate(fs.readFileSync(p, 'utf8')));
        console.log('wrote ' + f);
    }
}
module.exports = { swiftBlock, generate, FILES, BEGIN, END };
