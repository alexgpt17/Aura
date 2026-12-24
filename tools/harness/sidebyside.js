#!/usr/bin/env node
// Dark Mode and Light Mode next to Google's own themes (Session 24): a
// Google page in its native dark / light theme, then three sites without a
// dark mode under Aura's preset, on the matching scheme. Writes
// <out>/sidebyside.html and the screenshots. Live pages, view only.
//
//   node sidebyside.js [--out dir]
'use strict';

const fs = require('fs');
const path = require('path');
const pw = require('playwright');
const { PRESET_THEME_DATA } = require('../../src/constants/presetThemes.js');

const HERE = __dirname;
// Google Search answers automated browsers with a captcha; its sign-in page
// is served, in Google's own dark and light themes (Material 3).
const GOOGLE = { id: 'google-signin', url: 'https://accounts.google.com/' };
const SITES = [
    { id: 'wikipedia', url: 'https://en.m.wikipedia.org/wiki/Eiffel_Tower' },
    { id: 'news', url: 'https://www.npr.org/' },
    { id: 'shop', url: 'https://www.ikea.com/us/en/' },
];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
    const argv = process.argv.slice(2);
    const out = argv[0] === '--out' ? argv[1] : path.join(HERE, 'out', 'sidebyside');
    fs.mkdirSync(out, { recursive: true });
    const R = require('./run.js');
    const scripts = R.auraScripts();
    const launch = { headless: true };
    if (process.env.AURA_HARNESS_BROWSER_PATH) launch.executablePath = process.env.AURA_HARNESS_BROWSER_PATH;
    const browser = await pw.chromium.launch(launch);
    const rows = [];
    for (const [scheme, id] of [['dark', 'dark'], ['light', 'light']]) {
        const t = PRESET_THEME_DATA.find(p => p.id === id);
        const theme = { enabled: true, id, background: t.background, text: t.text, link: t.link, visited: t.visited, muted: t.muted, backgroundType: 'color', backgroundImage: null, backgroundGradient: null };
        const row = { scheme, preset: t, shots: [] };
        for (const site of [GOOGLE].concat(SITES)) {
            const themed = site !== GOOGLE;
            const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'], colorScheme: scheme });
            try {
                await ctx.addInitScript({ content: 'window.__AH_CONFIG = ' + JSON.stringify({ themed, themeData: themed ? R.themeData(theme) : null }) + ';' });
                await ctx.addInitScript({ path: path.join(HERE, 'probe.js') });
                if (themed) for (const s of scripts) await ctx.addInitScript({ content: s });
                const page = await ctx.newPage();
                await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
                await sleep(6000);
                const file = `${scheme}-${site.id}.png`;
                await page.screenshot({ path: path.join(out, file), scale: 'css', clip: { x: 0, y: 0, width: 393, height: 700 } });
                // What each page shows: page, text, link and secondary text.
                const colors = await page.evaluate(() => {
                    const count = new Map();
                    const add = (k, v) => count.set(k + '|' + v, (count.get(k + '|' + v) || 0) + 1);
                    for (const el of document.querySelectorAll('body *')) {
                        const r = el.getBoundingClientRect();
                        if (!r.width || r.top > innerHeight || r.bottom < 0) continue;
                        if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
                        const cs = getComputedStyle(el);
                        add(el.closest('a') ? 'link' : 'text', cs.color);
                    }
                    const top = k => [...count].filter(([key]) => key.startsWith(k + '|')).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key, n]) => key.split('|')[1] + ' ×' + n);
                    return { page: getComputedStyle(document.body).backgroundColor, text: top('text'), link: top('link') };
                }).catch(() => null);
                row.shots.push({ site: site.id, themed, file, colors });
            } finally {
                await ctx.close().catch(() => {});
            }
        }
        rows.push(row);
    }
    await browser.close();
    const html = `<!doctype html><meta charset="utf-8"><title>Side by side</title><style>body{font:12px -apple-system,sans-serif;margin:12px;background:#888}td{vertical-align:top;padding:6px;background:#fff}img{width:262px;border:1px solid #444}</style>
${rows.map(r => `<h2>${r.preset.name} (${r.preset.background} / ${r.preset.text} / ${r.preset.link}${r.preset.visited ? ' / visited ' + r.preset.visited : ''}${r.preset.muted ? ' / muted ' + r.preset.muted : ''}), ${r.scheme} scheme</h2>
<table><tr>${r.shots.map(s => `<td><b>${s.site}</b> ${s.themed ? 'under Aura' : '(native)'}<br><img src="${s.file}"><br>${s.colors ? `page ${s.colors.page}<br>text ${s.colors.text.join(', ')}<br>link ${s.colors.link.join(', ')}` : ''}</td>`).join('')}</tr></table>`).join('\n')}`;
    fs.writeFileSync(path.join(out, 'sidebyside.html'), html);
    console.log('Output: ' + out);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
