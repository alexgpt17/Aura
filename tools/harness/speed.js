#!/usr/bin/env node
// Speed round (Session 26, S22's method): Aura off and each engine on the
// same pages, interleaved rounds (the order rotates each round), iPhone 15
// Pro, dark scheme, P3, 4x CPU. Per load, to load + 5 s: Aura ms (every
// Aura task), the longest Aura task, FCP, the longest frame gap, and full
// passes (passes rooted at <html>; an extra one is the first suspect,
// Session 25). Live pages are view only.
//
//   node speed.js --sites nfl,cnn --engines off,s24b=<dir>,s25=<dir>,new
//                 [--theme dark] [--rounds 3] [--cpu 4] [--out dir]
//   node speed.js --table <out dir>
'use strict';

const fs = require('fs');
const path = require('path');
const pw = require('playwright');
const F = require('./flash.js');

const HERE = __dirname;
const RES = path.join(path.resolve(HERE, '../..'), 'ios/TintExtension Extension/Resources');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function engineScripts(dir) {
    process.env.AURA_EXT_DIR = dir;
    delete require.cache[require.resolve('./run.js')];
    const R = require('./run.js');
    return { R, scripts: R.auraScripts() };
}

async function runOne(browser, site, mode, opt) {
    const res = { site: site.id, mode: mode.label, round: opt.round, notes: [] };
    const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'], colorScheme: opt.scheme, ignoreHTTPSErrors: true });
    try {
        if (site.local) await F.routeLocal(ctx, site, { chunks: opt.chunks, gap: opt.gap });
        const themed = !mode.off;
        const R = mode.R;
        await ctx.addInitScript({ content: 'window.__AH_CONFIG = ' + JSON.stringify({ themed, themeData: themed ? R.themeData(R.THEMES[opt.theme]) : null }) + ';' });
        await ctx.addInitScript({ path: path.join(HERE, 'probe.js') });
        await ctx.addInitScript({ path: path.join(HERE, 'safari-cs.js') });
        if (themed) for (const s of mode.scripts) await ctx.addInitScript({ content: s });
        const page = await ctx.newPage();
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'color-gamut', value: 'p3' }, { name: 'prefers-color-scheme', value: opt.scheme }] });
        if (opt.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: opt.cpu });
        try { await page.goto(site.url, { waitUntil: 'load', timeout: 45000 }); } catch (e) { res.notes.push('goto: ' + String(e.message).split('\n')[0].slice(0, 80)); }
        await sleep(5000);
        Object.assign(res, await page.evaluate(() => {
            const AH = window.__AH;
            const nav = performance.getEntriesByType('navigation')[0];
            const end = (nav && nav.loadEventStart ? nav.loadEventStart : performance.now() - 5000) + 5000;
            const T = AH.tasks.filter(t => t[0] <= end);
            const fcp = performance.getEntriesByName('first-contentful-paint')[0];
            let gap = 0;
            const fr = AH.frames.filter(t => t <= end);
            for (let i = 1; i < fr.length; i++) gap = Math.max(gap, fr[i] - fr[i - 1]);
            return {
                auraMs: Math.round(T.reduce((s, t) => s + t[1], 0)),
                maxTask: Math.round(T.reduce((m, t) => Math.max(m, t[1]), 0)),
                fcp: fcp ? Math.round(fcp.startTime) : null,
                load: nav && nav.loadEventStart ? Math.round(nav.loadEventStart) : null,
                gap: Math.round(gap),
                full: AH.passes.filter(p => p.start <= end && /^html\b/.test(p.root)).length,
                passes: AH.passes.filter(p => p.start <= end).length,
                els: document.getElementsByTagName('*').length,
                title: document.title.slice(0, 60),
            };
        }));
    } catch (e) {
        res.notes.push('error: ' + String(e.message).split('\n')[0].slice(0, 120));
    } finally {
        await ctx.close().catch(() => {});
    }
    return res;
}

function table(dir) {
    const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => r.auraMs != null || r.mode === 'off');
    const sites = [...new Set(rows.map(r => r.site))];
    const modes = [...new Set(rows.map(r => r.mode))];
    const med = v => { v = v.filter(x => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };
    const L = ['| Site | Mode | Rounds | Aura ms (median; all) | Max task | FCP | Frame gap | Full passes | Elements |', '|---|---|---|---|---|---|---|---|---|'];
    for (const s of sites) for (const m of modes) {
        const rs = rows.filter(r => r.site === s && r.mode === m);
        if (!rs.length) continue;
        L.push(`| ${s} | ${m} | ${rs.length} | ${med(rs.map(r => r.auraMs))} (${rs.map(r => r.auraMs).join(' / ')}) | ${med(rs.map(r => r.maxTask))} | ${med(rs.map(r => r.fcp))} | ${med(rs.map(r => r.gap))} | ${rs.map(r => r.full).join('/')} | ${med(rs.map(r => r.els))} |`);
    }
    return L.join('\n');
}

async function main() {
    const argv = process.argv.slice(2);
    const opt = { engines: 'off,new', theme: 'dark', scheme: 'dark', rounds: 3, cpu: 4, chunks: 1, gap: 0 };
    for (let i = 0; i < argv.length; i++) {
        const k = argv[i];
        if (k === '--sites') opt.sites = argv[++i].split(',');
        else if (k === '--engines') opt.engines = argv[++i];
        else if (k === '--theme') opt.theme = argv[++i];
        else if (k === '--scheme') opt.scheme = argv[++i];
        else if (k === '--rounds') opt.rounds = +argv[++i];
        else if (k === '--cpu') opt.cpu = +argv[++i];
        else if (k === '--chunks') opt.chunks = +argv[++i];
        else if (k === '--gap') opt.gap = +argv[++i];
        else if (k === '--out') opt.out = argv[++i];
        else if (k === '--table') opt.table = argv[++i];
        else throw new Error('unknown arg ' + k);
    }
    if (opt.table) { console.log(table(opt.table)); return; }
    const modes = opt.engines.split(',').map(e => {
        if (e === 'off') return { label: 'off', dir: RES, off: true };
        const [label, dir] = e.split('=');
        return { label, dir: dir ? path.resolve(dir) : RES };
    });
    for (const m of modes) { const x = engineScripts(m.dir); m.R = x.R; m.scripts = x.scripts; }
    const sites = F.siteList(opt.sites);
    opt.out = opt.out || path.join(HERE, 'out', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-speed');
    fs.mkdirSync(opt.out, { recursive: true });
    const file = path.join(opt.out, 'results.jsonl');
    const done = new Set(fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return [r.site, r.mode, r.round].join('|'); }) : []);
    const launch = { headless: true };
    if (process.env.AURA_HARNESS_BROWSER_PATH) launch.executablePath = process.env.AURA_HARNESS_BROWSER_PATH;
    let browser = await pw.chromium.launch(launch);
    for (let round = 1; round <= opt.rounds; round++) {
        for (const site of sites) {
            const order = modes.map((m, i) => modes[(i + round - 1) % modes.length]);
            for (const m of order) {
                if (done.has([site.id, m.label, round].join('|'))) continue;
                if (!browser.isConnected()) browser = await pw.chromium.launch(launch);
                const r = await runOne(browser, site, m, { ...opt, round });
                fs.appendFileSync(file, JSON.stringify(r) + '\n');
                console.log(`r${round} ${site.id} ${m.label} aura ${r.auraMs} max ${r.maxTask} full ${r.full} ${r.notes.join(' ')}`);
            }
        }
    }
    await browser.close();
    F.stopStreamServer();
    console.log(table(opt.out));
    console.log('Output: ' + opt.out);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
