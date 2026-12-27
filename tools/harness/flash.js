#!/usr/bin/env node
// Flash detector (Session 26). The user, Dec 26: "On default Safari, when
// something takes long to load, it doesn't flash, it just stays one color."
// With theming off a slow page holds one color per region until its content
// paints; this counts how often a region changes color with Aura.
//
// Every frame the compositor produces is captured from the navigation on
// (CDP screencast: a frame per paint that changed something), decoded in a
// separate analysis page and cut into a grid of cells. Each cell's color is
// the mode of its pixels (its fill; text and icons are a minority), and its
// history is a list of segments: a new segment starts when the color moves
// more than SEG_DE (CIE76) from the segment's own color. Per cell:
//   changes   segments - 1. Theming off: blank -> content is 1.
//   interim   segments between the first and the last (a color the region
//             showed that is neither where it started nor where it ended),
//             with their time on screen (cell-ms).
//   flipBack  a segment that returns to a color an earlier, non-adjacent
//             segment had.
//   unthemed  (themed runs) the first segment is neither the theme's page
//             color nor the cell's final color: the site's own colors
//             (usually white) before the theme.
// Per page: the sums, the time the last cell reached its final color, and
// the cells to look at (the themed run's interim cells whose theming-off
// run, same round, had none), with their color sequences.
//
// Slow loads are where the user sees it: --net fast3g (CDP network
// emulation, a 3G-like profile) and --cpu 4.
//
//   node flash.js --sites cnn,nfl --engines off,s25=<Resources>,new
//                 [--themes dark,light,purple] [--scheme dark] [--net fast3g|none]
//                 [--cpu 4] [--navs load,reload,nav,back] [--rounds 1] [--secs 20]
//                 [--url https://…] [--out dir] [--keep-frames]
//                 [--chunks 3 --gap 1500]   (fixtures and snapshots: streamed)
//   node flash.js --table <out dir>
// Live loads are view only (no clicks except the same-site link for nav).
'use strict';

const fs = require('fs');
const path = require('path');
const pw = require('playwright');

const HERE = __dirname;
const REPO = path.resolve(HERE, '../..');
const RES = path.join(REPO, 'ios/TintExtension Extension/Resources');
const CELL = 32;
const SEG_DE = 8;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const NETS = {
    none: null,
    // Chrome DevTools' "Fast 3G" (latency in ms, throughput in bytes/s).
    fast3g: { offline: false, latency: 562, downloadThroughput: 1.44e6 / 8, uploadThroughput: 675e3 / 8 },
    slow3g: { offline: false, latency: 2000, downloadThroughput: 400e3 / 8, uploadThroughput: 400e3 / 8 },
};

function engineScripts(dir) {
    process.env.AURA_EXT_DIR = dir;
    delete require.cache[require.resolve('./run.js')];
    const R = require('./run.js');
    return { R, scripts: R.auraScripts() };
}

function siteList(ids, url) {
    const { CORPUS } = require('./corpus.js');
    const SITES = require('./sites.js');
    if (url) return [{ id: new URL(url).hostname.replace(/^www\./, ''), url }];
    return ids.map(id => {
        const c = CORPUS.find(s => s.id === id);
        if (c) return { id, url: c.url };
        const s = SITES.find(x => x.id === id);
        // Fixtures and snapshots: served from their own origin, streamed
        // from the local server (--chunks).
        if (s && s.snapshot) return { id, url: s.origin + (s.path || '/'), local: s.snapshot, snapshot: true };
        if (s && s.fixture) return { id, url: (s.origin || 'https://fixture.aura.test') + '/' + id, local: path.join(HERE, 'fixtures', id + '.html'), headers: s.headers };
        if (s && s.url) return { id, url: s.url };
        throw new Error('unknown site ' + id);
    });
}

// ---- streamed local pages ------------------------------------------------------
// The document in `chunks` parts, `gap` ms apart, cut after a tag end at
// equal byte fractions: the parser stalls mid-page as on a slow network
// (S24b's two-chunk stream: serving the file at once hides parse-end
// timing). HTTPS, self-signed (the context ignores certificate errors), so
// the page keeps its real origin through route.continue({ url }).
let streamServer = null;
async function startStreamServer() {
    if (streamServer) return streamServer;
    const https = require('https');
    const { execSync } = require('child_process');
    const dir = path.join(HERE, 'out', '.stream-cert');
    fs.mkdirSync(dir, { recursive: true });
    const key = path.join(dir, 'key.pem'), cert = path.join(dir, 'cert.pem');
    if (!fs.existsSync(key)) execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout "${key}" -out "${cert}" -days 365 -subj "/CN=localhost"`, { stdio: 'ignore' });
    const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, async (req, res) => {
        const q = new URL(req.url, 'https://x');
        const file = q.searchParams.get('f');
        const n = Math.max(1, +q.searchParams.get('n') || 1), gap = +q.searchParams.get('g') || 0;
        let body;
        try { body = fs.readFileSync(file); } catch (e) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        // A fixture marks its own cuts with <!--aura-chunk-->.
        const marks = [];
        for (let m = body.indexOf('<!--aura-chunk-->'); m >= 0; m = body.indexOf('<!--aura-chunk-->', m + 1)) marks.push(m);
        if (marks.length) {
            let from = 0;
            for (const m of marks.concat([body.length])) { res.write(body.subarray(from, m)); from = m; if (m < body.length) await sleep(gap); }
            res.end();
            return;
        }
        let at = 0;
        for (let i = 1; i <= n; i++) {
            let end = i === n ? body.length : Math.floor(body.length * i / n);
            if (i < n) { const gt = body.indexOf(62, end); end = gt < 0 ? body.length : gt + 1; }
            if (end > at) res.write(body.subarray(at, end));
            at = end;
            if (i < n && at < body.length) await sleep(gap);
        }
        res.end();
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    streamServer = { srv, port: srv.address().port };
    return streamServer;
}

async function routeLocal(ctx, site, opt) {
    const { port } = await startStreamServer();
    const doc = site.url;
    await ctx.route('**/*', route => {
        const req = route.request();
        const u = req.url();
        if (u === doc || (req.isNavigationRequest() && u.split('#')[0] === doc)) {
            return route.continue({ url: `https://127.0.0.1:${port}/doc?f=${encodeURIComponent(site.local)}&n=${opt.chunks}&g=${opt.gap}` });
        }
        if (u.startsWith(`https://127.0.0.1:${port}/`)) return route.continue();
        if (!site.snapshot) {
            // A fixture's own images and sheets (fixtures/…).
            const name = path.basename(new URL(u).pathname);
            const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', css: 'text/css' };
            const ext = (name.match(/\.(\w+)$/) || [])[1];
            const f1 = path.join(HERE, 'fixtures', 'img', name), f2 = path.join(HERE, 'fixtures', name);
            const f = fs.existsSync(f1) ? f1 : fs.existsSync(f2) ? f2 : null;
            if (f && types[ext]) return route.fulfill({ status: 200, contentType: types[ext], body: fs.readFileSync(f) });
        }
        return route.abort();
    });
}

// ---- capture ----------------------------------------------------------------

async function record(page, cdp, secs, action) {
    const frames = [];
    const onFrame = f => {
        frames.push({ ts: f.metadata.timestamp * 1000, data: f.data });
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    };
    cdp.on('Page.screencastFrame', onFrame);
    const vp = page.viewportSize();
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: vp.width, maxHeight: vp.height, everyNthFrame: 1 });
    const t0 = Date.now();
    let note = null;
    try { await action(); } catch (e) { note = String(e.message).split('\n')[0].slice(0, 100); }
    // At least `secs`; while the document is still parsing, on until it
    // isn't (plus 4 s), up to 2.5 x secs.
    const left = secs * 1000 - (Date.now() - t0);
    if (left > 0) await sleep(left);
    let parsing = true;
    while (Date.now() - t0 < secs * 2500) {
        parsing = await page.evaluate(() => document.readyState === 'loading').catch(() => false);
        if (!parsing) break;
        await sleep(1000);
    }
    if (Date.now() - t0 > secs * 1000 + 500) await sleep(4000);
    await cdp.send('Page.stopScreencast').catch(() => {});
    cdp.off('Page.screencastFrame', onFrame);
    return { t0, frames, note };
}

async function pageTimes(page) {
    return page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const fcp = performance.getEntriesByName('first-contentful-paint')[0];
        const AH = window.__AH;
        return {
            origin: performance.timeOrigin, fcp: fcp ? Math.round(fcp.startTime) : null,
            load: nav && nav.loadEventStart ? Math.round(nav.loadEventStart) : null,
            dcl: nav && nav.domContentLoadedEventStart ? Math.round(nav.domContentLoadedEventStart) : null,
            cssApplied: AH && AH.marks && AH.marks.cssApplied != null ? Math.round(AH.marks.cssApplied) : null,
            auraMs: AH ? Math.round(AH.tasks.reduce((s, t) => s + t[1], 0)) : null,
            passes: AH ? AH.passes.length : null,
            kinds: AH ? AH.tasks.reduce((m, t) => { m[t[2]] = Math.round((m[t[2]] || 0) + t[1]); return m; }, {}) : null,
            top: AH ? AH.tasks.slice().sort((a, b) => b[1] - a[1]).slice(0, 6).map(t => [Math.round(t[0]), Math.round(t[1]), t[2]]) : null,
            sub: AH && AH.subPasses ? Object.entries(AH.subPasses).sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([k, v]) => [k, Math.round(v.ms), v.n]) : null,
            els: document.getElementsByTagName('*').length,
        };
    }).catch(() => null);
}

// ---- analysis (in a blank page of the same browser) --------------------------

function cellsInPage([batch, P]) {
    return (async () => {
        const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        const out = [];
        for (const b64 of batch) {
            const u = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
            const bmp = await createImageBitmap(new Blob([u], { type: 'image/jpeg' }));
            const W = bmp.width, H = bmp.height;
            if (!self.__cv || self.__cv.width !== W || self.__cv.height !== H) { self.__cv = new OffscreenCanvas(W, H); self.__cx = self.__cv.getContext('2d', { willReadFrequently: true }); }
            self.__cx.drawImage(bmp, 0, 0);
            const d = self.__cx.getImageData(0, 0, W, H).data;
            const cols = Math.floor(W / P.cell), rows = Math.floor(H / P.cell);
            const cells = [];
            for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
                const bins = new Map();
                let best = null;
                for (let y = r * P.cell + 1; y < (r + 1) * P.cell; y += 2) for (let x = c * P.cell + 1; x < (c + 1) * P.cell; x += 2) {
                    const i = (y * W + x) * 4;
                    const k = (d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3);
                    let e = bins.get(k);
                    if (!e) { e = [0, 0, 0, 0]; bins.set(k, e); }
                    e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2];
                    if (!best || e[0] > best[0]) best = e;
                }
                const R = best[1] / best[0], G = best[2] / best[0], B = best[3] / best[0];
                // Lab, so the node side only does distances.
                const X = (0.4124 * lin(R) + 0.3576 * lin(G) + 0.1805 * lin(B)) / 0.95047, Y = 0.2126 * lin(R) + 0.7152 * lin(G) + 0.0722 * lin(B), Z = (0.0193 * lin(R) + 0.1192 * lin(G) + 0.9505 * lin(B)) / 1.08883;
                const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
                cells.push([Math.round(116 * f(Y) - 16), Math.round(500 * (f(X) - f(Y))), Math.round(200 * (f(Y) - f(Z))), (Math.round(R) << 16) | (Math.round(G) << 8) | Math.round(B)]);
            }
            out.push({ cols, rows, cells });
        }
        return out;
    })();
}

function labOfHex(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    const R = n >> 16 & 255, G = n >> 8 & 255, B = n & 255;
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const X = (0.4124 * lin(R) + 0.3576 * lin(G) + 0.1805 * lin(B)) / 0.95047, Y = 0.2126 * lin(R) + 0.7152 * lin(G) + 0.0722 * lin(B), Z = (0.0193 * lin(R) + 0.1192 * lin(G) + 0.9505 * lin(B)) / 1.08883;
    const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
    return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = n => '#' + n.toString(16).padStart(6, '0');

async function analyze(ana, rec, startMs, themeBg) {
    // Frames from the first paint of the new document on.
    const frames = rec.frames.filter(f => f.ts >= startMs).sort((a, b) => a.ts - b.ts);
    if (!frames.length) return { frames: 0 };
    const decoded = [];
    for (let i = 0; i < frames.length; i += 40) {
        const part = await ana.evaluate(cellsInPage, [frames.slice(i, i + 40).map(f => f.data), { cell: CELL }]);
        decoded.push(...part);
    }
    const { cols, rows } = decoded[0];
    const nCells = cols * rows;
    const endTs = Math.max(frames[frames.length - 1].ts, rec.t0 + 1);
    const bg = themeBg ? labOfHex(themeBg) : null;
    const per = [];
    for (let k = 0; k < nCells; k++) {
        const segs = [];
        for (let i = 0; i < decoded.length; i++) {
            const c = decoded[i].cells[k];
            if (!c) continue;
            const t = frames[i].ts - startMs;
            const last = segs[segs.length - 1];
            if (!last || dE(last.lab, c) > SEG_DE) segs.push({ lab: [c[0], c[1], c[2]], rgb: c[3], t, frames: 1, i0: i });
            else last.frames++;
        }
        for (let i = 0; i < segs.length; i++) segs[i].ms = Math.round((i + 1 < segs.length ? segs[i + 1].t : endTs - startMs) - segs[i].t);
        per.push(segs);
    }
    let changes = 0, interimCells = 0, interimSegs = 0, interimMs = 0, flipBack = 0, unthemed = 0, unthemedMs = 0, tFinal = 0;
    // Frames in which some cell shows an interim color (a fade through
    // the site's transition is one cell-segment per frame).
    const interimFrame = new Uint8Array(decoded.length);
    const finals = [];
    const cellsOut = [];
    per.forEach((segs, k) => {
        const n = segs.length;
        changes += n - 1;
        const fin = segs[n - 1];
        finals.push(fin.t);
        let im = 0, ims = 0;
        for (let i = 1; i < n - 1; i++) { im++; ims += segs[i].ms; for (let f = segs[i].i0; f < segs[i + 1].i0; f++) interimFrame[f] = 1; }
        if (im) { interimCells++; interimSegs += im; interimMs += ims; }
        let back = false;
        for (let i = 2; i < n && !back; i++) for (let j = 0; j < i - 1; j++) if (dE(segs[i].lab, segs[j].lab) <= SEG_DE && dE(segs[i].lab, segs[i - 1].lab) > SEG_DE) { back = true; break; }
        if (back) flipBack++;
        let un = false;
        if (bg && n > 1 && dE(segs[0].lab, bg) > SEG_DE && dE(segs[0].lab, fin.lab) > SEG_DE) { un = true; unthemed++; unthemedMs += segs[0].ms; }
        if (im || back || un) cellsOut.push({ k, x: (k % cols) * CELL, y: Math.floor(k / cols) * CELL, seq: segs.map(s => [hex(s.rgb), Math.round(s.t), s.ms]) });
    });
    finals.sort((a, b) => a - b);
    tFinal = finals[finals.length - 1];
    const t95 = finals[Math.floor(finals.length * 0.95)];
    return { frames: frames.length, interimFrames: interimFrame.reduce((a, b) => a + b, 0), cols, rows, changes, interimCells, interimSegs, interimMs, flipBack, unthemed, unthemedMs, tFinal: Math.round(tFinal), t95: Math.round(t95), cells: cellsOut };
}

// ---- one site, one engine -----------------------------------------------------

async function runOne(browser, ana, site, mode, opt) {
    const res = { site: site.id, url: site.url, mode: mode.label, theme: mode.theme, scheme: opt.scheme, net: opt.net, cpu: opt.cpu, round: opt.round, navs: {}, notes: [] };
    const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'], colorScheme: opt.scheme, ignoreHTTPSErrors: true });
    try {
        if (site.local) await routeLocal(ctx, site, opt);
        const themed = mode.theme !== 'none';
        const R = mode.R;
        // --storage-ms: a slow storage.local read (a cold extension
        // process); a site's first visit then paints before the theme.
        await ctx.addInitScript({ content: 'window.__AH_CONFIG = ' + JSON.stringify({ themed, themeData: themed ? R.themeData(R.THEMES[mode.theme]) : null, storageDelayMs: opt.storageMs }) + ';' });
        await ctx.addInitScript({ path: path.join(HERE, 'probe.js') });
        await ctx.addInitScript({ path: path.join(HERE, 'safari-cs.js') });
        if (themed) for (const s of mode.scripts) await ctx.addInitScript({ content: s });
        // --watch <selector>: that element's computed fill on each change
        // (sampled in rAF), beside the pixels, in the same load.
        if (opt.watch) await ctx.addInitScript({ content: `(() => { if (window.top !== window) return; const sel = ${JSON.stringify(opt.watch)}; window.__FW = []; let last = '';
            const tick = () => { const el = document.querySelector(sel); const k = el ? getComputedStyle(el).backgroundColor + ' ' + (el.getAttribute('style') || '').slice(0, 60) : 'absent';
                if (k !== last) { last = k; window.__FW.push([Math.round(performance.timeOrigin + performance.now()), k, document.readyState]); } requestAnimationFrame(tick); };
            requestAnimationFrame(tick); })();` });
        const page = await ctx.newPage();
        page.setDefaultTimeout(15000);
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'color-gamut', value: 'p3' }, { name: 'prefers-color-scheme', value: opt.scheme }] });
        if (opt.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: opt.cpu });
        if (NETS[opt.net]) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', NETS[opt.net]); }
        const themeBg = themed ? R.THEMES[mode.theme].background : null;
        // First paint of the new document: the screencast keeps the old
        // page's frame until then, so frames from the navigation's commit on.
        let commitWall = null;
        const onNav = f => { if (f.frame && !f.frame.parentId) commitWall = Date.now(); };
        cdp.on('Page.frameNavigated', onNav);
        await cdp.send('Page.enable');
        const doNav = async (name, action, secs) => {
            commitWall = null;
            const rec = await record(page, cdp, secs, action);
            const times = await pageTimes(page);
            // Frame timestamps are wall-clock; the navigation's timeOrigin
            // (same clock) marks where the new document starts.
            const start = commitWall ? commitWall - 30 : (times && times.origin ? times.origin : rec.t0);
            const a = await analyze(ana, rec, start, themeBg);
            if (opt.keepFrames) {
                const dir = path.join(opt.out, 'frames', `${site.id}-${mode.label}-${mode.theme}-${name}-r${opt.round}`);
                fs.mkdirSync(dir, { recursive: true });
                rec.frames.filter(f => f.ts >= start).forEach((f, i) => fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '-' + Math.round(f.ts - start) + '.jpg'), Buffer.from(f.data, 'base64')));
            }
            res.navs[name] = { ...a, times, note: rec.note };
            if (opt.watch) res.navs[name].pfd = await page.evaluate(() => self.__pfd || null).catch(() => null); res.navs[name].watch = await page.evaluate(() => window.__FW || null).then(w => w && w.map(x => [x[0] - start, x[1], x[2]])).catch(() => null);
        };
        await doNav('load', () => page.goto(site.url, { waitUntil: 'commit', timeout: 30000 }), opt.secs);
        const title = await page.title().catch(() => '');
        if (/captcha|are you a robot|access denied|verify you are human|unusual traffic|blocked|pardon our interruption/i.test(title)) { res.wall = true; res.notes.push('bot wall: ' + title.slice(0, 60)); return res; }
        if (opt.navs.includes('reload')) await doNav('reload', () => page.reload({ waitUntil: 'commit', timeout: 30000 }), Math.ceil(opt.secs * 0.7));
        if (opt.navs.includes('nav') || opt.navs.includes('back')) {
            // A same-site link from the first screen (view only).
            const href = await page.evaluate(() => {
                const host = location.hostname;
                const bad = /login|signin|sign-in|signup|register|account|cart|checkout|subscribe|privacy|terms|cookie|help|about|contact|download|logout|settings/i;
                for (const a of document.querySelectorAll('a[href]')) {
                    let u; try { u = new URL(a.href); } catch (e) { continue; }
                    if (u.hostname !== host || u.hash && u.pathname === location.pathname || bad.test(u.href)) continue;
                    const r = a.getBoundingClientRect();
                    if (r.width < 40 || r.height < 12 || r.top < 0 || r.bottom > innerHeight * 3) continue;
                    if (u.pathname.length < 8) continue;
                    return u.href;
                }
                return null;
            }).catch(() => null);
            res.navHref = href;
            if (href) {
                await doNav('nav', () => page.goto(href, { waitUntil: 'commit', timeout: 30000 }), Math.ceil(opt.secs * 0.7));
                if (opt.navs.includes('back')) await doNav('back', () => page.goBack({ waitUntil: 'commit', timeout: 30000 }), Math.ceil(opt.secs * 0.5));
            } else res.notes.push('no same-site link');
        }
    } catch (e) {
        res.notes.push('error: ' + String(e.message).split('\n')[0].slice(0, 120));
    } finally {
        await ctx.close().catch(() => {});
    }
    return res;
}

// ---- table ------------------------------------------------------------------

function table(dir) {
    const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
    const L = ['| Site | Nav | Mode | Rounds | Frames | Interim frames | Changes | Interim cells | Interim cell-ms | Flip back | Unthemed first | t final (p95) | Aura ms | Aura-only interim cells |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
    const key = r => r.site + '|' + r.theme;
    const sites = [...new Set(rows.map(r => r.site))];
    for (const s of sites) {
        const navs = [...new Set(rows.filter(r => r.site === s).flatMap(r => Object.keys(r.navs)))];
        for (const nv of navs) {
            const modes = [...new Set(rows.filter(r => r.site === s).map(r => r.mode + ':' + r.theme))];
            for (const m of modes) {
                const rs = rows.filter(r => r.site === s && r.mode + ':' + r.theme === m && r.navs[nv] && r.navs[nv].frames);
                if (!rs.length) continue;
                const med = f => { const v = rs.map(r => f(r.navs[nv])).filter(x => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : '–'; };
                // Aura-only: interim cells absent from theming off in the same round.
                const only = rs.map(r => {
                    const off = rows.find(o => o.site === s && o.mode === 'off' && o.round === r.round && o.navs[nv]);
                    if (!off || r.mode === 'off') return null;
                    const offK = new Set(off.navs[nv].cells.filter(c => c.seq.length > 2).map(c => c.k));
                    return r.navs[nv].cells.filter(c => c.seq.length > 2 && !offK.has(c.k)).length;
                }).filter(x => x != null).sort((a, b) => a - b);
                L.push(`| ${s} | ${nv} | ${m} | ${rs.length} | ${med(n => n.frames)} | ${med(n => n.interimFrames)} | ${med(n => n.changes)} | ${med(n => n.interimCells)} | ${med(n => n.interimMs)} | ${med(n => n.flipBack)} | ${med(n => n.unthemed)} | ${med(n => n.tFinal)} (${med(n => n.t95)}) | ${med(n => n.times && n.times.auraMs)} | ${only.length ? only.join('/') : ''} |`);
            }
        }
    }
    return L.join('\n');
}

// Cell sequences for one site/nav/mode (triage).
function cellsReport(dir, site, nav, mode, round) {
    const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
    const r = rows.find(x => x.site === site && x.mode + ':' + x.theme === mode && (round == null || x.round === +round));
    if (!r || !r.navs[nav]) return 'none';
    const off = rows.find(o => o.site === site && o.mode === 'off' && o.round === r.round && o.navs[nav]);
    const offK = new Set(off ? off.navs[nav].cells.filter(c => c.seq.length > 2).map(c => c.k) : []);
    return r.navs[nav].cells.filter(c => !offK.has(c.k)).map(c => `(${c.x},${c.y}) ` + c.seq.map(s => `${s[0]}@${s[1]}+${s[2]}`).join(' → ')).join('\n');
}

// ---- driver -----------------------------------------------------------------

async function main() {
    const argv = process.argv.slice(2);
    const opt = { engines: 'off,new', themes: ['dark'], scheme: 'dark', net: 'fast3g', cpu: 4, navs: ['load'], rounds: 1, secs: 20, chunks: 1, gap: 0 };
    for (let i = 0; i < argv.length; i++) {
        const k = argv[i];
        if (k === '--sites') opt.sites = argv[++i].split(',');
        else if (k === '--url') opt.url = argv[++i];
        else if (k === '--engines') opt.engines = argv[++i];
        else if (k === '--themes') opt.themes = argv[++i].split(',');
        else if (k === '--scheme') opt.scheme = argv[++i];
        else if (k === '--net') opt.net = argv[++i];
        else if (k === '--cpu') opt.cpu = +argv[++i];
        else if (k === '--navs') opt.navs = argv[++i].split(',');
        else if (k === '--rounds') opt.rounds = +argv[++i];
        else if (k === '--secs') opt.secs = +argv[++i];
        else if (k === '--out') opt.out = argv[++i];
        else if (k === '--keep-frames') opt.keepFrames = true;
        else if (k === '--chunks') opt.chunks = +argv[++i];
        else if (k === '--watch') opt.watch = argv[++i];
        else if (k === '--storage-ms') opt.storageMs = +argv[++i];
        else if (k === '--gap') opt.gap = +argv[++i];
        else if (k === '--table') opt.table = argv[++i];
        else if (k === '--cells') opt.cells = argv[++i].split(':');
        else throw new Error('unknown arg ' + k);
    }
    if (opt.table) { console.log(table(opt.table)); return; }
    if (opt.cells) { const [d, s, n, m, t, r] = opt.cells; console.log(cellsReport(d, s, n, m + ':' + t, r)); return; }
    // Engines: off | label=<Resources dir> | new (this tree). Each themed
    // engine runs every theme.
    const engines = opt.engines.split(',').map(e => {
        if (e === 'off') return { label: 'off', dir: RES, off: true };
        const [label, dir] = e.split('=');
        return { label, dir: dir ? path.resolve(dir) : RES };
    });
    for (const e of engines) { const x = engineScripts(e.dir); e.R = x.R; e.scripts = x.scripts; }
    const modes = [];
    for (const e of engines) {
        if (e.off) modes.push({ label: 'off', theme: 'none', R: e.R, scripts: e.scripts });
        else for (const t of opt.themes) modes.push({ label: e.label, theme: t, R: e.R, scripts: e.scripts });
    }
    const sites = siteList(opt.sites || [], opt.url);
    opt.out = opt.out || path.join(HERE, 'out', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-flash');
    fs.mkdirSync(opt.out, { recursive: true });
    const launch = { headless: true };
    if (process.env.AURA_HARNESS_BROWSER_PATH) launch.executablePath = process.env.AURA_HARNESS_BROWSER_PATH;
    const browser = await pw.chromium.launch(launch);
    const anaCtx = await browser.newContext();
    const ana = await anaCtx.newPage();
    const file = path.join(opt.out, 'results.jsonl');
    const done = new Set(fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return [r.site, r.mode, r.theme, r.round].join('|'); }) : []);
    let n = 0;
    const total = opt.rounds * sites.length * modes.length;
    for (let round = 1; round <= opt.rounds; round++) {
        for (const site of sites) {
            // Interleaved: each round runs the modes in a rotated order.
            const order = modes.map((m, i) => modes[(i + round - 1) % modes.length]);
            for (const m of order) {
                n++;
                if (done.has([site.id, m.label, m.theme, round].join('|'))) continue;
                console.log(`[${n}/${total}] ${site.id} ${m.label}:${m.theme} r${round}`);
                const r = await runOne(browser, ana, site, m, { ...opt, round });
                for (const nv of Object.values(r.navs)) if (nv.cells && nv.cells.length > 400) nv.cells = nv.cells.slice(0, 400);
                fs.appendFileSync(file, JSON.stringify(r) + '\n');
            }
        }
    }
    await browser.close();
    if (streamServer) streamServer.srv.close();
    console.log(table(opt.out));
    console.log('Output: ' + opt.out);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
else module.exports = { table, analyze, cellsInPage, routeLocal, siteList, startStreamServer, stopStreamServer: () => streamServer && streamServer.srv.close() };
