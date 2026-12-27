#!/usr/bin/env node
// Fixture A/B summary (Session 26): two run.js outputs of the same sites and
// themes, side by side on the quality gates: fixture checks (failures, 0
// passes), layout Δ (must be 0), low-contrast text, control text, icons and
// bright slabs at +5 s. "detail" checks (strings) are skipped.
//
//   node abcheck.js out/A out/B [--all]   (--all: every row, not only changes)
'use strict';
const fs = require('fs');
const path = require('path');

const [dirA, dirB] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const all = process.argv.includes('--all');
const load = d => JSON.parse(fs.readFileSync(path.join(d, 'results.json'), 'utf8')).results.filter(r => r.scenario === 'visual' || !r.scenario);
const A = load(dirA), B = load(dirB);
const key = r => r.site + '|' + r.theme;
const mB = new Map(B.map(r => [key(r), r]));
const num = v => typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : null;
const metrics = r => {
    const m = {};
    if (r.checks) for (const [k, v] of Object.entries(r.checks)) { const n = num(v); if (n != null && !/^detail/.test(k)) m['check: ' + k] = n; else if (typeof v === 'string' && /^error/.test(v)) m['check: ' + k] = 999; }
    if (r.layout && !r.layout.error) m['layout Δ'] = r.layout.changed;
    const lc = r.lowContrast;
    if (lc && !lc.error) { m['low text'] = lc.low; m['low control'] = lc.lowControl; m['low icon'] = lc.lowIcon; m['slab'] = lc.slab; m['text over text'] = lc.overlap; }
    return m;
};
let better = 0, worse = 0, same = 0, layoutBad = 0, missing = 0;
const rows = [];
for (const a of A) {
    const b = mB.get(key(a));
    if (!b) { missing++; continue; }
    const ma = metrics(a), mb = metrics(b);
    for (const k of new Set([...Object.keys(ma), ...Object.keys(mb)])) {
        const va = ma[k], vb = mb[k];
        if (k === 'layout Δ' && vb) layoutBad++;
        if (va == null || vb == null) continue;
        if (vb < va) better++; else if (vb > va) worse++; else same++;
        if (all || va !== vb) rows.push(`| ${a.site} | ${a.theme} | ${k} | ${va} | ${vb} | ${vb < va ? 'better' : vb > va ? '**worse**' : ''} |`);
    }
}
console.log(`A: ${dirA}\nB: ${dirB}\n\nbetter ${better}, worse ${worse}, same ${same}; layout Δ ≠ 0 in B: ${layoutBad}; rows only in A: ${missing}\n`);
console.log('| Site | Theme | Metric | A | B | |\n|---|---|---|---|---|---|');
console.log(rows.join('\n'));
