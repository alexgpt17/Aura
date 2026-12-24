#!/usr/bin/env node
// Every preset on real pages (Session 24): each site under each preset, on
// the dark and the light scheme, with a small screenshot and the
// readability detectors (text under 3:1, controls under 4.5:1, see-through
// layers). Writes <out>/sheet.html (the screenshots side by side) and
// results.jsonl. Live pages, view only, nothing typed.
//
//   node presets.js [--ids dim,navy] [--sites a,b] [--schemes dark,light] [--out dir]
'use strict';

const fs = require('fs');
const path = require('path');
const pw = require('playwright');
const { PRESET_THEME_DATA } = require('../../src/constants/presetThemes.js');
const { seeThroughLayers } = require('./seethrough.js');

const HERE = __dirname;
const SITES = [
    { id: 'wikipedia', url: 'https://en.m.wikipedia.org/wiki/Eiffel_Tower' },
    { id: 'apnews', url: 'https://apnews.com/' },
    { id: 'craigslist', url: 'https://sfbay.craigslist.org/' },
    { id: 'toast', url: 'https://order.burgerlounge.com/' },
    { id: 'mdn', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/color' },
];
const sleep = ms => new Promise(r => setTimeout(r, ms));

function presetTheme(t) {
    const g = { enabled: true, id: t.id, background: t.background, text: t.text, link: t.link, backgroundType: 'color', backgroundImage: null, backgroundGradient: null };
    if (t.visited) g.visited = t.visited;
    if (t.muted) g.muted = t.muted;
    return g;
}

async function main() {
    const argv = process.argv.slice(2);
    const opt = { schemes: ['dark', 'light'] };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--ids') opt.ids = argv[++i].split(',');
        else if (argv[i] === '--sites') opt.sites = argv[++i].split(',');
        else if (argv[i] === '--schemes') opt.schemes = argv[++i].split(',');
        else if (argv[i] === '--out') opt.out = argv[++i];
        else throw new Error('unknown arg ' + argv[i]);
    }
    const R = require('./run.js');
    const scripts = R.auraScripts();
    const presets = PRESET_THEME_DATA.filter(t => !opt.ids || opt.ids.includes(t.id));
    const sites = SITES.filter(s => !opt.sites || opt.sites.includes(s.id));
    const out = opt.out || path.join(HERE, 'out', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-presets');
    fs.mkdirSync(out, { recursive: true });
    const launch = { headless: true };
    if (process.env.AURA_HARNESS_BROWSER_PATH) launch.executablePath = process.env.AURA_HARNESS_BROWSER_PATH;
    const browser = await pw.chromium.launch(launch);
    const file = path.join(out, 'results.jsonl');
    const rows = [];
    for (const scheme of opt.schemes) for (const site of sites) for (const t of presets) {
        const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'], colorScheme: scheme });
        const theme = presetTheme(t);
        const rec = { preset: t.id, site: site.id, scheme };
        try {
            await ctx.addInitScript({ content: 'window.__AH_CONFIG = ' + JSON.stringify({ themed: true, themeData: R.themeData(theme) }) + ';' });
            await ctx.addInitScript({ path: path.join(HERE, 'probe.js') });
            await ctx.addInitScript({ path: path.join(HERE, 'safari-cs.js') });
            for (const s of scripts) await ctx.addInitScript({ content: s });
            const page = await ctx.newPage();
            page.setDefaultTimeout(8000);
            await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(e => { rec.note = String(e.message).split('\n')[0].slice(0, 80); });
            await sleep(5000);
            const shot = `${scheme}-${site.id}-${t.id}.jpg`;
            await page.screenshot({ path: path.join(out, shot), type: 'jpeg', quality: 55, scale: 'css', clip: { x: 0, y: 0, width: 393, height: 600 } }).catch(() => {});
            rec.shot = shot;
            const read = await page.evaluate(R.lowContrastInPage).catch(e => ({ error: String(e.message).slice(0, 80) }));
            rec.low = read.low; rec.lowControl = read.lowControl; rec.lowIcon = read.lowIcon; rec.overlap = read.overlap;
            rec.items = (read.items || []).slice(0, 3).concat((read.controlItems || []).slice(0, 3));
            const see = await seeThroughLayers(page).catch(() => null);
            rec.see = see ? see.seeThrough : null;
        } catch (e) {
            rec.note = 'error: ' + String(e.message).slice(0, 80);
        } finally {
            await ctx.close().catch(() => {});
        }
        rows.push(rec);
        fs.appendFileSync(file, JSON.stringify(rec) + '\n');
        process.stdout.write(`${scheme} ${site.id} ${t.id} low ${rec.low} ctl ${rec.lowControl} see ${rec.see}\n`);
    }
    await browser.close();
    // The sheet: one row per preset, one column per site and scheme.
    const cols = [];
    for (const scheme of opt.schemes) for (const site of sites) cols.push([scheme, site.id]);
    const cell = (p, c) => { const r = rows.find(x => x.preset === p.id && x.scheme === c[0] && x.site === c[1]); if (!r) return '<td></td>'; const bad = (r.low || 0) + (r.lowControl || 0) + (r.see || 0); return `<td><img src="${r.shot}" width="131"><br><small${bad ? ' style="color:#c00"' : ''}>low ${r.low ?? '?'} · ctl ${r.lowControl ?? '?'} · see ${r.see ?? '?'}</small></td>`; };
    const html = `<!doctype html><meta charset="utf-8"><title>Presets on pages</title><style>body{font:12px -apple-system,sans-serif;margin:12px}td{vertical-align:top;padding:4px}th{position:sticky;top:0;background:#fff}</style>
<table><tr><th></th>${cols.map(c => `<th>${c[1]}<br>${c[0]} scheme</th>`).join('')}</tr>
${presets.map(p => `<tr><th>${p.name}<br><small>${p.background} ${p.text} ${p.link}</small></th>${cols.map(c => cell(p, c)).join('')}</tr>`).join('\n')}</table>`;
    fs.writeFileSync(path.join(out, 'sheet.html'), html);
    console.log('Output: ' + out);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
