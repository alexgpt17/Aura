#!/usr/bin/env node
// Aura WebKit harness. Loads sites with Aura's content scripts injected the
// way Safari injects them (document_start, every frame, manifest order) on an
// iPhone profile, then records screenshots, engine timing, keystroke latency,
// time-to-themed and Aura-caused layout shifts. See README.md.
//
//   node run.js                          all sites, unthemed + dark + light
//   node run.js --sites reddit-post,google-aimode --themes none,dark
//   node run.js --har record             also save each load as a HAR snapshot
//   node run.js --har replay             replay saved snapshots (offline, stable)
//   node run.js --compare out/A out/B    before/after table of two runs
'use strict';

const fs = require('fs');
const path = require('path');
const pw = require('playwright');
const SITES = require('./sites');

const HERE = __dirname;
const REPO = path.resolve(HERE, '../..');
// AURA_EXT_DIR points at another copy of the Resources folder, e.g. a git
// worktree of an older commit, for A/B runs.
const EXT = process.env.AURA_EXT_DIR ? path.resolve(process.env.AURA_EXT_DIR) : path.join(REPO, 'ios/TintExtension Extension/Resources');
const FIXTURE_ORIGIN = 'https://fixture.aura.test';
const FIXTURE_SHEET_ORIGIN = 'https://cdn.fixture-sheets.test';

// ---- CLI -------------------------------------------------------------------

function parseArgs(argv) {
    const a = { themes: 'none,dark,light', browser: 'webkit', har: 'auto', shots: true, typing: true, scenarios: 'visual,typing' };
    for (let i = 2; i < argv.length; i++) {
        const k = argv[i];
        const next = () => argv[++i];
        if (k === '--sites') a.sites = next();
        else if (k === '--themes') a.themes = next();
        else if (k === '--gamut') a.gamut = next();
        else if (k === '--browser') a.browser = next();
        else if (k === '--har') a.har = next();
        else if (k === '--headed') a.headed = true;
        else if (k === '--out') a.out = next();
        else if (k === '--label') a.label = next();
        else if (k === '--no-shots') a.shots = false;
        else if (k === '--scenarios') a.scenarios = next();
        else if (k === '--repeat') a.repeat = parseInt(next(), 10);
        else if (k === '--keep-storage') a.keepStorage = true;
        // Session 8c: the phone runs iOS in dark mode, so sites with a dark
        // scheme serve their dark CSS; and its CPU is slower than the Mac's.
        else if (k === '--scheme') a.scheme = next();
        else if (k === '--cpu') a.cpu = parseFloat(next());
        else if (k === '--compare') { a.compare = [next(), next()]; }
        else if (k === '--help' || k === '-h') { a.help = true; }
        else throw new Error('Unknown arg ' + k);
    }
    return a;
}

const THEMES = {
    // Same shape ThemeSelectionScreen writes (globalTheme = completeTheme).
    // Session 24: Dark Mode and Light Mode as the app ships them (Google's
    // dark and light themes; src/constants/presetThemes.js).
    dark: { enabled: true, id: 'dark', background: '#1F1F1F', text: '#E3E3E3', link: '#99C3FF', visited: '#C58AF9', muted: '#C4C7C5', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
    light: { enabled: true, id: 'light', background: '#FFFFFF', text: '#1F1F1F', link: '#1A0DAB', visited: '#681DA8', muted: '#4D5156', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
    // High contrast dark (Session 24b, G-12: Google's light CSS gave two
    // link colors per result on it, IMG_1077).
    hcdark: { enabled: true, id: 'high-contrast-dark', background: '#000000', text: '#FFFFFF', link: '#FFE066', visited: '#FFB3FF', muted: '#E6E6E6', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
    blush: { enabled: true, id: 'blush', background: '#FCEEF0', text: '#3A1820', link: '#B3264E', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
    // The presets before Session 24, for A/B runs against older baselines.
    dark23: { enabled: true, id: 'dark', background: '#1C1C1E', text: '#FFFFFF', link: '#0A84FF', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
    light23: { enabled: true, id: 'light', background: '#F2F2F7', text: '#000000', link: '#007AFF', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
    // The app's "Gray" preset: a dark theme with a light link color, the
    // shape of X-9 (link-colored text on white pills). Session 8.
    gray: { enabled: true, id: 'gray', background: '#3A3A3C', text: '#F2F2F7', link: '#64D2FF', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
    // The app's "Purple" preset (Session 11): a colored dark theme, where a
    // site's own gray (ChatGPT's #212121, Google's #363840) stands out.
    purple: { enabled: true, id: 'purple', background: '#1C0A2E', text: '#F0E6FF', link: '#BF5AF2', backgroundType: 'color', backgroundImage: null, backgroundGradient: null },
};

function themeData(theme) {
    return {
        globalTheme: theme, siteThemes: {}, nativeDarkModeEnabled: false, customThemes: [],
        timeBasedRule: { enabled: false }, contentBlockerSettings: { enabled: false, categories: {} },
    };
}

// ---- Aura script injection ------------------------------------------------

function auraScripts() {
    const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
    const files = manifest.content_scripts[0].js.filter(f => f !== 'auraDebug.js'); // probe.js provides the hooks
    return files.map(f => {
        let src = fs.readFileSync(path.join(EXT, f), 'utf8');
        if (f === 'content.js') {
            // Per-sub-pass timing. Harness-only source patch; the shipped file
            // is untouched.
            const re = /function safePass\(fn\) \{\s*try \{ (return )?fn\(\); \} catch \(e\) \{\}\s*\}/;
            if (re.test(src)) src = src.replace(re, 'function safePass(fn) { try { return window.__AH ? window.__AH.subPass(fn) : fn(); } catch (e) {} }');
            else console.warn('[harness] safePass pattern not found; sub-pass timing disabled');
            const re2 = /if \(el && el\.nodeType === 1\) safeVisit\(step\.visit, el\);/;
            if (re2.test(src)) src = src.replace(re2, 'if (el && el.nodeType === 1) { if (window.__AH) window.__AH.itemVisit(step.visit, el); else safeVisit(step.visit, el); }');
            else console.warn('[harness] runSteps item pattern not found; item-step timing disabled');
            // The combined per-element visitor (the item step right before
            // ...smallSurfaceSteps): time each visitor inside it.
            const end = src.indexOf('...smallSurfaceSteps(iconCandidates');
            const start = end > 0 ? src.lastIndexOf('visit: function (el) {', end) : -1;
            if (start > 0) {
                const body = src.slice(start, end).replace(/^(\s*)(if \([^)]*\) )?(visit\w+)\((.*)\);$/gm, (l, ind, cond, fn, argsTxt) => `${ind}${cond || ''}(window.__AH ? window.__AH.timeVisit('${fn}', () => ${fn}(${argsTxt})) : ${fn}(${argsTxt}));`);
                src = src.slice(0, start) + body + src.slice(end);
            } else console.warn('[harness] combined visitor not found; per-visitor timing disabled');
        }
        // Safari runs content scripts in an isolated world. Approximate that
        // with a function scope, and shadow the scheduling APIs with timed
        // versions so every Aura task is attributed.
        return '(function (browser, chrome, module, setTimeout, setInterval, requestAnimationFrame, MutationObserver) {\n'
            + src
            + '\n}).call(window, window.__AH.browser, undefined, undefined, window.__AH.wrap.setTimeout, window.__AH.wrap.setInterval, window.__AH.wrap.requestAnimationFrame, window.__AH.wrap.MutationObserver);\n'
            + '//# sourceURL=aura/' + f;
    });
}

// ---- helpers ---------------------------------------------------------------

const sleep = ms => new Promise(r => setTimeout(r, ms));
const wallNow = () => performance.timeOrigin + performance.now();
const r1 = v => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10);

function pct(arr, p) {
    if (!arr.length) return null;
    const s = [...arr].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

async function firstVisible(page, selectors, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        for (const sel of selectors) {
            try {
                const loc = page.locator(sel).first();
                if (await loc.isVisible({ timeout: 50 })) return { loc, sel };
            } catch (e) {}
        }
        await sleep(50);
    }
    return null;
}

// ---- in-page measurements ------------------------------------------------

// Window summary over [from, to) in page time (ms since navigation start).
function summarizeInPage(args) {
    const AH = window.__AH;
    const { from, to } = args;
    const inWin = t => t >= from && t < to;
    const tasks = AH.tasks.filter(t => inWin(t[0]));
    const auraMs = tasks.reduce((s, t) => s + t[1], 0);
    const long = tasks.filter(t => t[1] >= 50);
    const passes = AH.passes.filter(p => inWin(p.start));
    const frames = AH.frames.filter(inWin);
    let maxGap = 0, gaps50 = 0;
    for (let i = 1; i < frames.length; i++) {
        const g = frames[i] - frames[i - 1];
        if (g > maxGap) maxGap = g;
        if (g >= 50) gaps50++;
    }
    const muts = AH.mutations.filter(m => inWin(m[0]));
    const all = (AH.allMutations || []).filter(m => inWin(m[0]));
    const byKind = {};
    tasks.forEach(t => { byKind[t[2]] = (byKind[t[2]] || 0) + t[1]; });
    return {
        auraMs, auraTasks: tasks.length, auraMaxTaskMs: tasks.reduce((m, t) => Math.max(m, t[1]), 0),
        auraLongTasks: long.length, auraByKind: byKind,
        passes: passes.length,
        passesFullDoc: passes.filter(p => p.root === 'html').length,
        passMaxSyncMs: passes.reduce((m, p) => Math.max(m, p.sync || 0), 0),
        passAvgElements: passes.length ? passes.reduce((s, p) => s + p.elements, 0) / passes.length : 0,
        frames: frames.length, frameGapsOver50: gaps50, frameMaxGapMs: maxGap,
        siteMutationRecords: all.reduce((s, m) => s + m[1], 0),
        auraSeenSite: muts.reduce((s, m) => s + m[1], 0), auraSeenOwn: muts.reduce((s, m) => s + m[2], 0),
    };
}

// Snapshot visible element rects, disable Aura's sheets (document + shadow
// copies), snapshot again, restore. Anything that moved/resized > 1px is an
// Aura-caused layout change.
function layoutDiffInPage() {
    const els = [];
    const collect = (root) => {
        const all = root.querySelectorAll('*');
        // The whole page (Session 8c: real pages run far past 6000 px).
        for (let i = 0; i < all.length && els.length < 20000; i++) {
            const el = all[i];
            if (el.shadowRoot) collect(el.shadowRoot);
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) els.push(el);
        }
    };
    collect(document);
    const sheets = [];
    const findSheets = (root) => {
        root.querySelectorAll('style[id^="aura-"], style[data-aura-shadow]').forEach(s => sheets.push(s));
        root.querySelectorAll('*').forEach(el => { if (el.shadowRoot) findSheets(el.shadowRoot); });
    };
    findSheets(document);
    const sx = scrollX, sy = scrollY;
    const on = els.map(el => el.getBoundingClientRect());
    let off;
    try {
        sheets.forEach(s => { s.disabled = true; });
        off = els.map(el => el.getBoundingClientRect());
    } finally {
        sheets.forEach(s => { s.disabled = false; });
        scrollTo(sx, sy);
    }
    const diffs = [], changedEls = new Set();
    els.forEach((el, i) => {
        const a = on[i], b = off[i];
        const d = [a.left - b.left, a.top - b.top, a.width - b.width, a.height - b.height];
        if (d.some(v => Math.abs(v) > 1)) { diffs.push({ el: window.__AH.describeNode(el), d: d.map(Math.round), node: el }); changedEls.add(el); }
    });
    // The outermost changes (a resized parent moves all its children), and
    // the innermost resized ones (no resized descendant): where a cause is.
    const inner = diffs.filter(x => (x.d[2] || x.d[3]) && !Array.from(x.node.querySelectorAll('*')).some(c => changedEls.has(c) && (on[els.indexOf(c)].width !== off[els.indexOf(c)].width || on[els.indexOf(c)].height !== off[els.indexOf(c)].height)));
    const strip = x => ({ el: x.el, d: x.d });
    return { checked: els.length, sheets: sheets.length, changed: diffs.length, top: diffs.slice(0, 12).map(strip), inner: inner.slice(0, 8).map(strip) };
}

// Computed paint of every element (light + open shadow DOM), in document
// order. Two runs of a deterministic page (fixture or HAR replay) should
// match element for element; compare() diffs them.
// First-interaction scenario (Session 11, C5): what shows on the first
// open of a menu/composer must match what shows on a later open. Paint of
// the visible elements only (in the viewport, not visibility:hidden), keyed
// by node description + occurrence, plus each visible ancestor's opacity
// (a layer fading in reads as its final paint, not its frame).
function visiblePaintInPage() {
    const out = {};
    const seen = {};
    const vh = innerHeight, vw = innerWidth;
    const walk = (root, prefix) => {
        const all = root.querySelectorAll('*');
        for (let i = 0; i < all.length; i++) {
            const el = all[i];
            if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
            if (el.shadowRoot) walk(el.shadowRoot, prefix + '›');
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
            const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden' || cs.display === 'none') continue;
            let img = cs.backgroundImage === 'none' ? '' : cs.backgroundImage.slice(0, 60);
            for (const p of ['::before', '::after']) {
                const ps = getComputedStyle(el, p);
                if (ps.content === 'none' || ps.content === 'normal') continue;
                if (ps.backgroundColor === 'rgba(0, 0, 0, 0)' && ps.backgroundImage === 'none') continue;
                img += ' ' + p + ' ' + ps.backgroundColor;
            }
            const d = prefix + window.__AH.describeNode(el);
            seen[d] = (seen[d] || 0) + 1;
            out[d + '#' + seen[d]] = [cs.backgroundColor, cs.color, cs.webkitTextFillColor || '', img.trim()].join(' | ');
        }
    };
    walk(document, '');
    return out;
}

function diffVisiblePaint(a, b) {
    const diffs = [];
    for (const k of Object.keys(a)) {
        if (!(k in b)) continue; // shown only once (a transient node): not a paint difference
        if (a[k] !== b[k]) diffs.push(`${k}: ${a[k]} → ${b[k]}`);
    }
    return diffs;
}

async function runActionList(page, acts, res) {
    for (const act of acts || []) {
        try {
            if (act.click) await page.locator(act.click).first().click({ timeout: 3000 });
            if (act.focus) await page.locator(act.focus).first().focus({ timeout: 3000 });
            if (act.blur) await page.evaluate(() => document.activeElement && document.activeElement.blur());
            if (act.type) await page.keyboard.type(act.type, { delay: 60 });
            if (act.eval) await page.evaluate(act.eval);
            // Session 12: the keyboard shrinking the viewport (AM-1), and a
            // fixture's own assertion (a count of failures; 0 passes).
            if (act.viewport) await page.setViewportSize(act.viewport);
            if (act.check) (res.checks = res.checks || {})[act.check.label] = await page.evaluate(act.check.js);
        } catch (e) { res.actionError = (res.actionError || '') + `${JSON.stringify(act).slice(0, 60)} failed: ${String(e.message).slice(0, 60)}; `; }
        if (act.wait) await sleep(act.wait);
    }
}

// open → dump at +early and +late → close → open → dump again. The two
// opens must paint the same, and Safari's tint candidates must match.
async function firstInteraction(page, fi, res, save) {
    const early = fi.early || 80, late = fi.late || 1200;
    if (fi.setup) await runActionList(page, fi.setup, res);
    const one = async (tag) => {
        await runActionList(page, fi.open, res);
        await sleep(early);
        const e = await page.evaluate(visiblePaintInPage).catch(() => ({}));
        await sleep(Math.max(0, late - early));
        const l = await page.evaluate(visiblePaintInPage).catch(() => ({}));
        const t = await page.evaluate(() => window.__AH.tint()).catch(() => null);
        await save(tag);
        await runActionList(page, fi.close, res);
        await sleep(fi.closeWait || 900);
        return { e, l, t };
    };
    const a = await one('first1');
    const b = await one('first2');
    const earlyDiffs = diffVisiblePaint(a.e, b.e), lateDiffs = diffVisiblePaint(a.l, b.l);
    // A flash: the first open shows one paint early and another once settled.
    const flashDiffs = diffVisiblePaint(a.e, a.l);
    const tintKey = t => t ? JSON.stringify({ metas: t.metas, top: t.top, bottom: t.bottom }) : '';
    return {
        elements: Object.keys(a.l).length,
        early: earlyDiffs.length, late: lateDiffs.length, flash: flashDiffs.length,
        tintMatch: tintKey(a.t) === tintKey(b.t),
        tintFirst: a.t ? { metas: a.t.metas, top: a.t.top.slice(0, 4), bottom: a.t.bottom.slice(0, 4) } : null,
        tintSecond: b.t ? { metas: b.t.metas, top: b.t.top.slice(0, 4), bottom: b.t.bottom.slice(0, 4) } : null,
        earlySample: earlyDiffs.slice(0, 12), lateSample: lateDiffs.slice(0, 12), flashSample: flashDiffs.slice(0, 12),
    };
}

function paintSignatureInPage() {
    const out = [];
    const walk = (root, prefix) => {
        const all = root.querySelectorAll('*');
        for (let i = 0; i < all.length && out.length < 12000; i++) {
            const el = all[i];
            if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
            const cs = getComputedStyle(el);
            // Last column: background-image, plus a non-normal blend mode,
            // an opacity below 1, and a painted ::before/::after (Session 8:
            // pill fills and edge fades live on pseudo-elements).
            let img = cs.backgroundImage === 'none' ? '' : cs.backgroundImage.slice(0, 60);
            if (cs.mixBlendMode !== 'normal') img += ' blend:' + cs.mixBlendMode;
            if (cs.opacity !== '1') img += ' op:' + cs.opacity;
            for (const p of ['::before', '::after']) {
                const ps = getComputedStyle(el, p);
                if (ps.content === 'none' || ps.content === 'normal') continue;
                if (ps.backgroundColor === 'rgba(0, 0, 0, 0)' && ps.backgroundImage === 'none') continue;
                img += ' ' + p + ' ' + ps.backgroundColor + (ps.backgroundImage !== 'none' ? ' ' + ps.backgroundImage.slice(0, 50) : '');
            }
            const row = [prefix + window.__AH.describeNode(el), cs.backgroundColor, cs.color, img.trim()];
            // Debug only: the element's inline style and data-aura-* marks.
            if (window.__AH_DUMP_INLINE) row.push(el.style.cssText.slice(0, 120) + ' ' + Array.from(el.attributes).filter(a => a.name.startsWith('data-aura')).map(a => a.name).join(' '));
            out.push(row);
            if (el.shadowRoot) walk(el.shadowRoot, prefix + '›');
        }
    };
    walk(document, '');
    return out;
}

// Visible text whose contrast against the fill it actually sits on is
// under 3:1 (Session 8, X-9). The fill is composited bottom to top from
// the canvas through every ancestor: its background color, its gradient
// (stops averaged) or image (pixels averaged), its ::before/::after when
// they cover the text and most of the element, and earlier positioned
// siblings that cover the text (Airbnb's chip fill is a pointer-events:none
// span next to the label, which elementsFromPoint can't see). Each layer
// is weighted by its own opacity. Viewport only; open shadow roots too.
async function lowContrastInPage() {
    const parse = s => {
        if (!s) return null;
        let m = s.match(/^rgba?\(([^)]+)\)$/);
        if (m) {
            const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
            return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
        }
        m = s.match(/^color\(srgb ([^)]+)\)$/);
        if (m) {
            const p = m[1].split(/[ /]+/).filter(Boolean).map(Number);
            return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 };
        }
        // Session 13: oklch()/lab()/color(display-p3 …) (P3 screens). The
        // canvas converts to sRGB.
        if (/^(oklch|oklab|lab|lch|color)\(/.test(s)) return canvasColor(s);
        return null;
    };
    const cvs = document.createElement('canvas');
    cvs.width = cvs.height = 1;
    const cx = cvs.getContext('2d', { willReadFrequently: true });
    const canvasColor = s => {
        cx.clearRect(0, 0, 1, 1);
        cx.fillStyle = '#000'; cx.fillStyle = s;
        cx.fillRect(0, 0, 1, 1);
        const d = cx.getImageData(0, 0, 1, 1).data;
        return d[3] ? { r: d[0], g: d[1], b: d[2], a: d[3] / 255 } : { r: 0, g: 0, b: 0, a: 0 };
    };
    const over = (top, under) => {
        const a = top.a + under.a * (1 - top.a);
        if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
        const ch = k => (top[k] * top.a + under[k] * under.a * (1 - top.a)) / a;
        return { r: ch('r'), g: ch('g'), b: ch('b'), a };
    };
    const lum = c => {
        const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const ratio = (x, y) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
    const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('') + (c.a < 1 ? '/' + c.a.toFixed(2) : '');
    const imgCache = new Map();
    const imageMean = async url => {
        if (imgCache.has(url)) return imgCache.get(url);
        let mean = null;
        try {
            const im = new Image();
            im.src = url;
            await im.decode();
            const cv = document.createElement('canvas');
            cv.width = cv.height = 16;
            const x = cv.getContext('2d');
            x.drawImage(im, 0, 0, 16, 16);
            const d = x.getImageData(0, 0, 16, 16).data;
            let r = 0, g = 0, b = 0, a = 0;
            for (let i = 0; i < d.length; i += 4) { const w = d[i + 3] / 255; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; a += w; }
            mean = a ? { r: r / a, g: g / a, b: b / a, a: a / 256 } : { r: 0, g: 0, b: 0, a: 0 };
        } catch (e) {}
        imgCache.set(url, mean);
        return mean;
    };
    // One element's own paint as a list of layers (bottom first).
    // A linear gradient's color at (x, y) in rect, for the four axis
    // directions (Session 23: AP News' "Read More" sits on its fade's
    // opaque end, `to right`; the stops' average read as see-through).
    // null: another shape.
    const gradientAt = (img, rect, y, x) => {
        const m = img.match(/^linear-gradient\((.*)\)$/);
        if (!m || !rect || !(rect.height > 0)) return null;
        const parts = m[1].split(/,(?![^(]*\))/).map(p => p.trim());
        let dir = 'to bottom';
        if (/^(to |-?[\d.]+(deg|turn))/.test(parts[0])) dir = parts.shift();
        const down = dir === 'to bottom' || dir === '180deg' || dir === '0.5turn';
        const up = dir === 'to top' || dir === '0deg';
        const right = dir === 'to right' || dir === '90deg' || dir === '0.25turn';
        const left = dir === 'to left' || dir === '270deg' || dir === '0.75turn';
        if (!down && !up && !right && !left) return null;
        if ((right || left) && (x == null || !(rect.width > 0))) return null;
        const stops = parts.map(p => { const c = parse(p); const pos = p.replace(/(rgba?|color)\([^)]*\)/, '').match(/(-?[\d.]+)%/); return c ? { c, pos: pos ? parseFloat(pos[1]) / 100 : null } : null; });
        if (!stops.length || stops.some(x => !x)) return null;
        stops.forEach((st, i) => { if (st.pos == null) st.pos = stops.length === 1 ? 0 : i / (stops.length - 1); });
        let t = right || left ? (x - rect.left) / rect.width : (y - rect.top) / rect.height;
        if (up || left) t = 1 - t;
        if (t <= stops[0].pos) return stops[0].c;
        for (let i = 1; i < stops.length; i++) {
            if (t <= stops[i].pos) {
                const a = stops[i - 1], b = stops[i], f = b.pos > a.pos ? (t - a.pos) / (b.pos - a.pos) : 1;
                const mix = k => a.c[k] + (b.c[k] - a.c[k]) * f;
                return { r: mix('r'), g: mix('g'), b: mix('b'), a: mix('a') };
            }
        }
        return stops[stops.length - 1].c;
    };
    const layersOf = async (cs, op, at) => {
        const out = [];
        const bg = parse(cs.backgroundColor);
        if (bg && bg.a > 0) out.push({ c: { ...bg, a: bg.a * op }, via: '' });
        const img = cs.backgroundImage;
        if (img && img !== 'none') {
            const url = img.match(/url\("?([^")]+)"?\)/);
            if (url) {
                const m = await imageMean(url[1]);
                if (m && m.a > 0) out.push({ c: { ...m, a: m.a * op }, via: 'image' });
            } else {
                const stops = (img.match(/(rgba?\([^)]+\)|color\(srgb [^)]+\))/g) || []).map(parse).filter(Boolean);
                const exact = at ? gradientAt(img, at.rect, at.y, at.x) : null;
                if (exact) out.push({ c: { ...exact, a: exact.a * op }, via: 'gradient' });
                else if (stops.length) {
                    let r = 0, g = 0, b = 0, a = 0;
                    stops.forEach(s => { r += s.r * s.a; g += s.g * s.a; b += s.b * s.a; a += s.a; });
                    if (a > 0) out.push({ c: { r: r / a, g: g / a, b: b / a, a: (a / stops.length) * op }, via: 'gradient' });
                }
            }
        }
        return out;
    };
    const covers = (r, x, y) => r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    const pseudoLayers = async (el, which, x, y) => {
        const ps = getComputedStyle(el, which);
        if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none' || ps.visibility === 'hidden') return [];
        if (ps.position !== 'absolute' && ps.position !== 'fixed') return [];
        const host = el.getBoundingClientRect();
        const w = parseFloat(ps.width), h = parseFloat(ps.height);
        if (!(w * h >= host.width * host.height * 0.5)) return [];
        const left = parseFloat(ps.left), top = parseFloat(ps.top);
        const r = { left: host.left + (isNaN(left) ? 0 : left), top: host.top + (isNaN(top) ? 0 : top) };
        r.right = r.left + w; r.bottom = r.top + h; r.width = w; r.height = h;
        if (!covers(r, x, y)) return [];
        return layersOf(ps, parseFloat(ps.opacity) || 0, { rect: r, y, x });
    };
    const chainOf = el => {
        const chain = [];
        for (let n = el; n; ) {
            chain.unshift(n);
            if (n.parentElement) n = n.parentElement;
            else { const r = n.getRootNode(); n = r && r.host ? r.host : null; }
        }
        return chain;
    };
    const parentOf = n => n.parentElement || (n.getRootNode() && n.getRootNode().host) || null;
    const els = [];
    const walk = root => {
        const all = root.querySelectorAll('*');
        for (let i = 0; i < all.length; i++) {
            const el = all[i];
            if (/^(SCRIPT|STYLE|NOSCRIPT|TITLE|OPTION|TEMPLATE|svg|SVG|TEXT)$/.test(el.tagName) || el.closest('svg')) { if (el.shadowRoot) walk(el.shadowRoot); continue; }
            for (const t of el.childNodes) {
                if (t.nodeType === 3 && t.data.trim()) { els.push([el, t]); break; }
            }
            if (el.shadowRoot) walk(el.shadowRoot);
        }
    };
    walk(document);
    const vw = innerWidth, vh = innerHeight;
    // html and body are in every chain, so the canvas under them is white.
    const canvas = { r: 255, g: 255, b: 255, a: 1 };
    const items = [];
    const controlItems = [];
    let checked = 0;
    // The fill at (x, y) under the last element of `chain`, composited
    // bottom to top (see the comment above lowContrastInPage).
    const fillUnder = async (chain, x, y) => {
        let fill = canvas;
        let via = '';
        for (let i = 0; i < chain.length; i++) {
            const n = chain[i];
            const ncs = getComputedStyle(n);
            const own = parseFloat(ncs.opacity);
            for (const L of await layersOf(ncs, own)) { fill = over(L.c, fill); via = L.c.a > 0.5 ? L.via : via; }
            for (const L of await pseudoLayers(n, '::before', x, y)) { fill = over(L.c, fill); via = L.c.a > 0.5 ? L.via + '::before' : via; }
            const next = chain[i + 1];
            if (next && next.parentElement === n) {
                for (let s = next.previousElementSibling; s; s = s.previousElementSibling) {
                    const scs = getComputedStyle(s);
                    if (scs.position !== 'absolute' && scs.position !== 'fixed') continue;
                    if (scs.visibility !== 'visible' || scs.display === 'none' || !covers(s.getBoundingClientRect(), x, y)) continue;
                    for (const L of await layersOf(scs, parseFloat(scs.opacity))) { fill = over(L.c, fill); via = L.c.a > 0.5 ? (L.via || 'sibling') : via; }
                }
            }
            for (const L of await pseudoLayers(n, '::after', x, y)) { fill = over(L.c, fill); via = L.c.a > 0.5 ? L.via + '::after' : via; }
        }
        return { fill, via };
    };
    for (const [el, t] of els) {
        const range = document.createRange();
        range.selectNodeContents(t);
        const rr = Array.from(range.getClientRects()).find(r => r.width >= 2 && r.height >= 4);
        if (!rr || rr.bottom <= 0 || rr.top >= vh || rr.right <= 0 || rr.left >= vw) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility !== 'visible' || parseFloat(cs.fontSize) < 6) continue;
        const chain = chainOf(el);
        let opacity = 1;
        chain.forEach(n => { opacity *= parseFloat(getComputedStyle(n).opacity); });
        if (opacity < 0.1) continue;
        const fg = parse(cs.webkitTextFillColor) || parse(cs.color);
        if (!fg || fg.a < 0.1) continue;
        // Clipped away (sr-only text, a collapsed box).
        let clipped = false;
        for (let n = parentOf(el); n && n !== document.documentElement && !clipped; n = parentOf(n)) {
            const ncs = getComputedStyle(n);
            if (ncs.overflow !== 'visible' || ncs.clipPath !== 'none') {
                const r = n.getBoundingClientRect();
                if (r.width < 2 || r.height < 2) clipped = true;
            }
        }
        if (clipped) continue;
        checked++;
        const x = Math.min(vw - 1, Math.max(0, rr.left + Math.min(rr.width, 40) / 2)), y = Math.min(vh - 1, Math.max(0, rr.top + rr.height / 2));
        const { fill, via } = await fillUnder(chain, x, y);
        const text = over({ ...fg, a: fg.a * opacity }, fill);
        const cr = ratio(text, fill);
        if (cr < 3) {
            items.push({
                el: (el.getRootNode() !== document ? '›' : '') + window.__AH.describeNode(el),
                text: t.data.trim().slice(0, 24), color: hex(fg), fill: hex(fill), ratio: Math.round(cr * 100) / 100, via,
            });
        }
        // C12: text inside a control is held to 4.5:1 (labels are small).
        else if (cr < 4.5 && el.closest('button, a, label, [role="button"], [role="tab"], [role="option"], [role="radio"]')) {
            controlItems.push({ el: window.__AH.describeNode(el), text: t.data.trim().slice(0, 24), color: hex(fg), fill: hex(fill), ratio: Math.round(cr * 100) / 100 });
        }
    }
    // Form fields (Session 14, C12b): a <select>'s shown option and an
    // input's or textarea's value are held to 4.5:1 like control text, a
    // placeholder (a hint, muted by design) to 3:1, against the fill the
    // field shows on (its own, a wrapper's, the page's). Reported with the
    // control text; `field ` marks them.
    const FIELD_SEL = 'select, textarea, input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], input[type="password"]';
    const fields = [];
    const walkF = root => { root.querySelectorAll(FIELD_SEL).forEach(e => fields.push(e)); root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walkF(e.shadowRoot); }); };
    walkF(document);
    for (const f of fields.slice(0, 200)) {
        const r = f.getBoundingClientRect();
        if (r.width < 16 || r.height < 12 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
        const cs = getComputedStyle(f);
        if (cs.visibility !== 'visible' || cs.display === 'none') continue;
        const chain = chainOf(f);
        let opacity = 1;
        chain.forEach(n => { opacity *= parseFloat(getComputedStyle(n).opacity); });
        if (opacity < 0.1) continue;
        let text = '', fg = null, min = 4.5;
        if (f.tagName === 'SELECT') {
            const o = f.options[f.selectedIndex];
            text = o ? o.textContent.trim() : '';
            fg = parse(cs.webkitTextFillColor) || parse(cs.color);
        } else if (f.value) {
            text = f.type === 'password' ? '•••' : f.value.slice(0, 24);
            fg = parse(cs.webkitTextFillColor) || parse(cs.color);
        } else if (f.placeholder) {
            const ps = getComputedStyle(f, '::placeholder');
            text = f.placeholder;
            fg = parse(ps.webkitTextFillColor) || parse(ps.color);
            if (fg) fg = { ...fg, a: fg.a * (parseFloat(ps.opacity) || 1) };
            min = 3;
        }
        if (!text || !fg || fg.a < 0.1) continue;
        checked++;
        const { fill } = await fillUnder(chain, Math.min(vw - 1, Math.max(0, r.left + Math.min(r.width, 40) / 2)), Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
        const cr = ratio(over({ ...fg, a: fg.a * opacity }, fill), fill);
        if (cr < min) controlItems.push({ el: 'field ' + (f.getRootNode() !== document ? '›' : '') + window.__AH.describeNode(f), text: text.slice(0, 24), color: hex(fg), fill: hex(fill), ratio: Math.round(cr * 100) / 100 });
    }
    // Icons (Session 13, C12): visible inline <svg> ≤ 48 px. The icon's
    // color is its computed fill, or its stroke when the fill is none
    // (currentColor resolves), weighted by the chain's opacity; under 3:1
    // against what it sits on is low.
    const iconItems = [];
    let iconsChecked = 0;
    const svgs = [];
    const walkSvg = root => { root.querySelectorAll('svg').forEach(e => svgs.push(e)); root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walkSvg(e.shadowRoot); }); };
    walkSvg(document);
    for (const svg of svgs) {
        if (iconsChecked >= 400) break;
        const r = svg.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || r.width > 48 || r.height > 48 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
        const shapes = Array.from(svg.querySelectorAll('path, circle, rect, polygon, polyline, line, ellipse, use')).slice(0, 12);
        if (!shapes.length) continue;
        const cols = new Set();
        let col = null;
        for (const sh of shapes) {
            const scs = getComputedStyle(sh);
            if (scs.visibility !== 'visible' || scs.display === 'none') continue;
            const f = parse(scs.fill) || null;
            const c = f && f.a > 0.1 ? f : parse(scs.stroke);
            if (!c || c.a <= 0.1 || scs.stroke === 'none' && !(f && f.a > 0.1)) continue;
            cols.add(hex(c));
            col = c;
        }
        // Multi-color marks (logos) are the site's art.
        if (!col || cols.size > 1) continue;
        const chain = chainOf(svg);
        let opacity = 1;
        chain.forEach(n => { opacity *= parseFloat(getComputedStyle(n).opacity); });
        if (opacity < 0.1 || getComputedStyle(svg).visibility !== 'visible') continue;
        iconsChecked++;
        const { fill } = await fillUnder(chain, Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
        const cr = ratio(over({ ...col, a: col.a * opacity }, fill), fill);
        if (cr < 3) iconItems.push({ el: (svg.getRootNode() !== document ? '›' : '') + window.__AH.describeNode(svg.parentElement || svg), color: hex(col), fill: hex(fill), ratio: Math.round(cr * 100) / 100 });
    }
    // Bright slabs (Session 13, C12): on a dark page, a control (or an
    // absolute fill layer inside one) whose own fill shows as a light
    // neutral box: opaque, chroma ≤ 40, luminance ≥ 0.45. Brand colors and
    // images don't count. Read with a dark theme.
    const slabItems = [];
    const pageBg = (await fillUnder([document.documentElement, document.body], 1, 1)).fill;
    if (lum(pageBg) < 0.2) {
        // Session 14 (C12b): fields too, and up to two wrappers above a
        // control (AmazonUI's `span.a-button > span.a-button-inner > a`),
        // each still tight around it (the area bound below).
        const ctrlSel = 'button, a, label, input[type="button"], input[type="submit"], [role="button"], [role="tab"], [role="option"], [role="radio"], [role="checkbox"], [role="switch"], ' + FIELD_SEL;
        const ctrls = [];
        const walkC = root => { root.querySelectorAll(ctrlSel).forEach(e => ctrls.push(e)); root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walkC(e.shadowRoot); }); };
        walkC(document);
        const seenSlab = new Set();
        for (const c of ctrls.slice(0, 1500)) {
            const cr = c.getBoundingClientRect();
            if (cr.width < 16 || cr.height < 16 || cr.height > 120 || cr.width > vw * 0.98 || cr.bottom <= 0 || cr.top >= vh || cr.right <= 0 || cr.left >= vw) continue;
            const cand = [c, c.parentElement, c.parentElement && c.parentElement.parentElement].concat(Array.from(c.querySelectorAll('*')).filter(e => !e.firstElementChild && !e.textContent.trim()).slice(0, 8));
            for (const e of cand) {
                if (!e || seenSlab.has(e)) continue;
                const er = e.getBoundingClientRect();
                if (er.width < 16 || er.height < 16 || er.height > 120 || er.width * er.height > 6 * cr.width * cr.height || er.width < 0.5 * cr.width) continue;
                const ecs = getComputedStyle(e);
                if (ecs.visibility !== 'visible' || ecs.display === 'none') continue;
                let op = 1;
                chainOf(e).forEach(n => { op *= parseFloat(getComputedStyle(n).opacity); });
                let top = canvas; top = { ...top, a: 0 };
                for (const L of await layersOf(ecs, op)) if (L.via !== 'image') top = over(L.c, top);
                if (top.a < 0.5) continue;
                const chroma = Math.max(top.r, top.g, top.b) - Math.min(top.r, top.g, top.b);
                if (chroma > 40 || lum(top) < 0.45) continue;
                seenSlab.add(e);
                slabItems.push({ el: (e.getRootNode() !== document ? '›' : '') + window.__AH.describeNode(e), fill: hex(top), size: Math.round(er.width) + 'x' + Math.round(er.height) });
                break;
            }
        }
    }
    // See-through layers (Session 16: SW-1, LH-1, LH-2): text drawn over
    // other text with no opaque fill between them. Each on-screen text's
    // first line is hit-tested at three points (shadow roots entered); a
    // text lower in the stack whose own glyphs are under the point, with
    // nothing opaque between the two (a fill ≥ 0.85 alpha, a photo, a
    // frosted fill, a covering ::before/::after, a replaced element), is a
    // see-through layer. Hit testing skips `pointer-events: none` boxes.
    const overlapItems = [];
    {
        const opCache = new Map();
        const opacityOf = e => {
            if (opCache.has(e)) return opCache.get(e);
            const p = parentOf(e);
            const cs = getComputedStyle(e);
            const v = (cs.visibility === 'visible' ? parseFloat(cs.opacity) : 0) * (p ? opacityOf(p) : 1);
            opCache.set(e, v);
            return v;
        };
        const glyphCache = new Map();
        const glyphAt = (e, x, y) => {
            let rects = glyphCache.get(e);
            if (!rects) {
                rects = [];
                for (const t of e.childNodes) {
                    if (t.nodeType !== 3 || !t.data.trim()) continue;
                    const rg = document.createRange();
                    rg.selectNodeContents(t);
                    for (const r of rg.getClientRects()) rects.push(r);
                }
                // Lines past an overflow clip aren't drawn (Session 22: MSN's
                // two-line clamped heading keeps a third line under its
                // card's social bar, clipped by its own overflow: hidden).
                let clip = null;
                for (let p = e; p && p !== document.documentElement; p = parentOf(p)) {
                    const pcs = getComputedStyle(p);
                    if (pcs.overflowX === 'visible' && pcs.overflowY === 'visible' && pcs.clipPath === 'none') continue;
                    const b = p.getBoundingClientRect();
                    clip = clip ? { left: Math.max(clip.left, b.left), top: Math.max(clip.top, b.top), right: Math.min(clip.right, b.right), bottom: Math.min(clip.bottom, b.bottom) } : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
                }
                if (clip) rects = rects.map(r => ({ left: Math.max(r.left, clip.left), top: Math.max(r.top, clip.top), right: Math.min(r.right, clip.right), bottom: Math.min(r.bottom, clip.bottom) })).filter(r => r.right > r.left && r.bottom > r.top);
                glyphCache.set(e, rects);
            }
            return rects.some(r => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1);
        };
        const inkOf = e => { const cs = getComputedStyle(e); const c = parse(cs.webkitTextFillColor) || parse(cs.color); return c ? c.a * opacityOf(e) : 0; };
        const opaqueCache = new Map();
        const opaqueAt = async (e, x, y) => {
            // Not cached where a gradient decides: its color varies by point.
            const key = /gradient/.test(getComputedStyle(e).backgroundImage) ? null : e;
            if (key && opaqueCache.has(key)) return opaqueCache.get(key);
            let v = false;
            if (/^(IMG|VIDEO|CANVAS|IFRAME|PICTURE|EMBED|OBJECT)$/.test(e.tagName)) v = true;
            else {
                const cs = getComputedStyle(e);
                const op = opacityOf(e);
                const blur = cs.backdropFilter && cs.backdropFilter !== 'none' || cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none';
                const layers = (await layersOf(cs, op, { rect: e.getBoundingClientRect(), y, x })).concat(await pseudoLayers(e, '::before', x, y), await pseudoLayers(e, '::after', x, y));
                let top = { r: 0, g: 0, b: 0, a: 0 };
                for (const L of layers) { if (L.via === 'image' && L.c.a > 0.5) { top = { ...L.c, a: 1 }; break; } top = over(L.c, top); }
                v = top.a >= 0.85 || (blur && top.a >= 0.3);
            }
            if (key) opaqueCache.set(key, v);
            return v;
        };
        const stackAt = (x, y) => {
            const out = [];
            const expand = list => {
                for (const e of list) {
                    if (e.shadowRoot && e.shadowRoot.elementsFromPoint) expand(e.shadowRoot.elementsFromPoint(x, y).filter(n => n.getRootNode() === e.shadowRoot));
                    out.push(e);
                }
            };
            expand(document.elementsFromPoint(x, y));
            return out;
        };
        // The layer a text belongs to: a dialog (ARIA or <dialog>) or a
        // fixed box covering half the screen, through shadow hosts. Its text
        // over the page's photo is see-through too (SW-1: the popup's form
        // over the hero photo).
        const layerCache = new Map();
        const layerOf = e => {
            if (layerCache.has(e)) return layerCache.get(e);
            let L = null;
            for (let p = e; p && !L; p = parentOf(p)) {
                if (p === document.body || p === document.documentElement) break;
                if (p.matches('dialog, [popover], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')) { const pr = p.getBoundingClientRect(); if (pr.width * pr.height > 0) L = p; }
                else if (getComputedStyle(p).position === 'fixed') { const pr = p.getBoundingClientRect(); if (pr.width * pr.height >= vw * vh * 0.5) L = p; }
            }
            layerCache.set(e, L);
            return L;
        };
        const composedContains = (a, b) => { for (let p = b; p; p = parentOf(p)) if (p === a) return true; return false; };
        const isPhoto = (e) => /^(IMG|VIDEO|CANVAS|PICTURE)$/.test(e.tagName) || /url\(/.test(getComputedStyle(e).backgroundImage);
        const flagged = new Set();
        let n = 0;
        for (const [el, t] of els) {
            if (n >= 800 || overlapItems.length >= 200) break;
            if (flagged.has(el) || inkOf(el) < 0.2) continue;
            const rg = document.createRange();
            rg.selectNodeContents(t);
            const r = Array.from(rg.getClientRects()).find(q => q.width >= 4 && q.height >= 4 && q.bottom > 0 && q.top < vh && q.right > 0 && q.left < vw);
            if (!r) continue;
            n++;
            const y = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
            for (const fx of [0.2, 0.5, 0.8]) {
                const x = Math.min(vw - 1, Math.max(0, r.left + r.width * fx));
                const stack = stackAt(x, y);
                const i = stack.indexOf(el);
                if (i < 0) continue;
                let hit = null;
                const layer = layerOf(el);
                for (let j = i + 1; j < stack.length && !hit; j++) {
                    const u = stack[j];
                    if (layer && !composedContains(layer, u) && !composedContains(u, layer) && isPhoto(u)) { hit = u; break; }
                    if (await opaqueAt(u, x, y)) break;
                    // An ancestor's fill counts; its own text is part of
                    // the same block, not a layer under it.
                    if (u.contains(el) || (el.getRootNode().host && u.contains(el.getRootNode().host))) continue;
                    if (glyphAt(u, x, y) && inkOf(u) >= 0.2) hit = u;
                }
                if (hit) {
                    flagged.add(el);
                    overlapItems.push({ el: (el.getRootNode() !== document ? '›' : '') + window.__AH.describeNode(el), under: (hit.getRootNode() !== document ? '›' : '') + window.__AH.describeNode(hit) });
                    break;
                }
            }
        }
        // Session 22 (SM-1): a form control's shown text isn't a text node
        // (a <select>'s option, an input's value), so the loop above never
        // reads it. AMC lays a transparent-text <select> over the label it
        // mirrors; Aura's select color revealed it over the label. A
        // control with visible ink and no fill of its own, over another
        // element's glyphs, is text over text.
        const controls = Array.from(document.querySelectorAll('select, input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], textarea'));
        for (const el of controls) {
            if (overlapItems.length >= 200 || flagged.has(el)) continue;
            const shown = el.tagName === 'SELECT' ? (el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].textContent.trim() : '') : String(el.value || '').trim();
            if (!shown || inkOf(el) < 0.2) continue;
            const r = el.getBoundingClientRect();
            if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
            if (await opaqueAt(el, r.left + 1, r.top + 1)) continue;
            const y = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
            let hit = null;
            for (const fx of [0.2, 0.5, 0.8]) {
                const x = Math.min(vw - 1, Math.max(0, r.left + r.width * fx));
                const stack = stackAt(x, y);
                const i = stack.indexOf(el);
                if (i < 0) continue;
                for (let j = i + 1; j < stack.length && !hit; j++) {
                    const u = stack[j];
                    if (u.contains(el)) { if (await opaqueAt(u, x, y)) break; }
                    if (glyphAt(u, x, y) && inkOf(u) >= 0.2) hit = u;
                    else if (await opaqueAt(u, x, y)) break;
                }
                if (hit) break;
            }
            if (hit) {
                flagged.add(el);
                overlapItems.push({ el: window.__AH.describeNode(el) + ' (control text)', under: window.__AH.describeNode(hit) });
            }
        }
    }
    return {
        overlap: overlapItems.length, overlapItems: overlapItems.slice(0, 20),
        checked, low: items.length, items: items.slice(0, 40),
        lowControl: controlItems.length, controlItems: controlItems.slice(0, 20),
        iconsChecked, lowIcon: iconItems.length, iconItems: iconItems.slice(0, 20),
        slab: slabItems.length, slabItems: slabItems.slice(0, 20),
    };
}

// ---- one load --------------------------------------------------------------

async function runLoad(browser, opts) {
    const { site, theme, scenario, outDir, args } = opts;
    const device = pw.devices['iPhone 15 Pro'];
    const ctxOpts = { ...device };
    if (args.scheme) ctxOpts.colorScheme = args.scheme;
    const harPath = path.join(HERE, 'har', site.id + '.har');
    const harMode = (site.fixture || site.snapshot) ? 'off' : args.har === 'auto' ? (fs.existsSync(harPath) ? 'replay' : 'live') : args.har;
    if (harMode === 'record') ctxOpts.recordHar = { path: harPath, mode: 'full', content: 'embed' };
    // --keep-storage: the page's localStorage (Aura's per-site theme cache)
    // carries over from the previous load of the same site and theme.
    const stateKey = `${site.id}|${theme}`;
    if (args.keepStorage && opts.storageStates && opts.storageStates[stateKey]) ctxOpts.storageState = opts.storageStates[stateKey];
    const ctx = await browser.newContext(ctxOpts);
    if (harMode === 'replay') await ctx.routeFromHAR(harPath, { notFound: 'abort' });
    // A snapshot (snapshot.js) is the page document only: everything else
    // it asks for (images, fonts, beacons) is aborted, offline.
    if (site.snapshot) {
        const docUrl = site.origin + site.path;
        await ctx.route('**/*', route => {
            const u = route.request().url();
            if (u === docUrl || (route.request().isNavigationRequest() && u.startsWith(site.origin))) route.fulfill({ status: 200, contentType: 'text/html', body: fs.readFileSync(site.snapshot) });
            else route.abort();
        });
    }
    // A fixture can be served from a real site's origin (`origin` in
    // sites.js) so host-gated engine code (SITE_FIXES, Google passes) runs.
    const fixtureOrigin = site.origin || FIXTURE_ORIGIN;
    if (site.fixture) {
        await ctx.route(fixtureOrigin + '/**', route => {
            const name = new URL(route.request().url()).pathname.replace(/^\//, '') || site.id;
            const file = path.join(HERE, 'fixtures', name.endsWith('.html') ? name : name + '.html');
            // Fixtures can reference their own images (fixtures/img/…).
            const file2 = /\.(png|jpe?g|svg)$/.test(name) ? path.join(HERE, 'fixtures', name) : file;
            const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' };
            const ext = (name.match(/\.(\w+)$/) || [])[1];
            if (file2 !== file && fs.existsSync(file2)) route.fulfill({ status: 200, contentType: types[ext], body: fs.readFileSync(file2) });
            // `headers` in sites.js: response headers for the page itself
            // (fixture-csp-tokens: a Content-Security-Policy header).
            else if (fs.existsSync(file)) route.fulfill({ status: 200, contentType: 'text/html', headers: site.headers, body: fs.readFileSync(file) });
            else route.fulfill({ status: 404, body: 'no fixture' });
        });
        // Session 24 (BL-3): a fixture's sheet served from a second origin
        // with no CORS header, so CSSOM can't read it (Toast's CloudFront).
        await ctx.route(FIXTURE_SHEET_ORIGIN + '/**', route => {
            const file = path.join(HERE, 'fixtures', path.basename(new URL(route.request().url()).pathname));
            if (/\.css$/.test(file) && fs.existsSync(file)) route.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(file) });
            // A logo from another origin (fixture-logo-cors): readable with
            // CORS, or, named nocors, allowed only for another origin (with
            // no header at all, Playwright's fulfill adds one); a name with
            // "slow" arrives after 1.5 s.
            else if (/\.svg$/.test(file) && fs.existsSync(file)) {
                const send = () => route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'Access-Control-Allow-Origin': /nocors/.test(file) ? 'https://elsewhere.fixture.test' : '*' }, body: fs.readFileSync(file) });
                if (/slow/.test(file)) setTimeout(send, 1500); else send();
            }
            else route.fulfill({ status: 404, body: 'no sheet' });
        });
    }
    const themed = theme !== 'none';
    // AURA_HARNESS_STORAGE_MS simulates a slow storage.local read (a cold
    // extension process); the default is 5 ms, a warm cache.
    const storageDelayMs = process.env.AURA_HARNESS_STORAGE_MS ? Number(process.env.AURA_HARNESS_STORAGE_MS) : undefined;
    await ctx.addInitScript({ content: 'window.__AH_CONFIG = ' + JSON.stringify({ themed, themeData: themed ? themeData(THEMES[theme]) : null, storageDelayMs, timeline: !!process.env.AURA_HARNESS_TIMELINE, flash: !!process.env.AURA_HARNESS_FLASH, textSettle: !!process.env.AURA_HARNESS_TEXT, readable: !!process.env.AURA_HARNESS_READABLE, fastScroll: !!process.env.AURA_HARNESS_FASTSCROLL, insertText: scenario === 'visual', watchText: process.env.AURA_HARNESS_WATCH || null }) + ';' });
    // Session 20: AURA_HARNESS_SAFARI_CS=1 runs the page under Safari's
    // computed style (custom properties not listed; safari-cs.js, CG-1b).
    if (process.env.AURA_HARNESS_SAFARI_CS) await ctx.addInitScript({ path: path.join(HERE, 'safari-cs.js') });
    await ctx.addInitScript({ path: path.join(HERE, 'probe.js') });
    if (themed) for (const s of auraScripts()) await ctx.addInitScript({ content: s });

    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e.message).slice(0, 200)));
    const res = { site: site.id, theme, scenario, har: harMode, url: null, errors, scheme: args.scheme || 'light', cpu: args.cpu || 1 };
    // Session 13: iPhones are P3 screens, so sites' `@media (color-gamut:
    // p3)` branches (oklch tokens: ChatGPT, CG-1b) apply on the phone and
    // never applied here. Emulated by default; --gamut srgb turns it off.
    if (args.gamut !== 'srgb') {
        try {
            const cdp = await ctx.newCDPSession(page);
            const features = [{ name: 'color-gamut', value: 'p3' }];
            if (args.scheme) features.push({ name: 'prefers-color-scheme', value: args.scheme });
            await cdp.send('Emulation.setEmulatedMedia', { features });
        } catch (e) { res.gamut = 'unsupported'; }
    }
    if (args.cpu > 1) {
        try { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: args.cpu }); }
        catch (e) { res.cpu = 'unsupported: ' + String(e.message).slice(0, 60); }
    }
    // Debug: a Chromium timeline trace of the first 6 s (style recalcs and
    // layouts with the JS stack that forced them), saved next to results.
    let tracing = false;
    if (process.env.AURA_HARNESS_TRACE && browser.startTracing) {
        try { await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.stack', 'v8.execute'] }); tracing = true; } catch (e) {}
        if (tracing) setTimeout(async () => {
            try { const buf = await browser.stopTracing(); fs.writeFileSync(path.join(outDir, `${site.id}--${theme}--trace.json`), buf); } catch (e) {}
        }, 6000);
    }
    const shot = async (name) => {
        if (!args.shots) return;
        try { await page.screenshot({ path: path.join(outDir, `${site.id}--${theme}--${name}.png`) }); } catch (e) {}
    };

    try {
        let url = site.snapshot ? site.origin + site.path : site.fixture ? `${fixtureOrigin}/${site.id}` : site.url;
        if (!url && site.resolve) url = opts.resolvedUrls[site.id];
        res.url = url;
        const navSentWall = wallNow();
        const resp = await page.goto(url, { waitUntil: 'commit', timeout: 45000 });
        res.status = resp ? resp.status() : null;
        try { await page.waitForLoadState('load', { timeout: 30000 }); } catch (e) { res.loadTimeout = true; }
        const nav = await page.evaluate(() => {
            const n = performance.getEntriesByType('navigation')[0] || {};
            return { timeOrigin: performance.timeOrigin, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd || performance.now(), title: document.title, elements: document.getElementsByTagName('*').length };
        });
        res.nav = { dcl: r1(nav.dcl), load: r1(nav.load), title: nav.title };
        const toPage = w => w - nav.timeOrigin;

        if (scenario === 'visual') {
            await shot('load');
            const target = nav.load + 5000;
            const nowPage = toPage(wallNow());
            if (target > nowPage) await sleep(target - nowPage);
            await shot('5s');
            // Read before actions and scroll (those change what's on screen).
            if (process.env.AURA_HARNESS_WATCH) res.watch = await page.evaluate(() => window.__AH.watchLog || null).catch(() => null);
            // AURA_HARNESS_EVAL=<expression> (debug): its JSON value at +5 s, in results.json → eval.
            if (process.env.AURA_HARNESS_EVAL) res.eval = await page.evaluate(src => { try { return JSON.parse(JSON.stringify((0, eval)(src))); } catch (e) { return { error: String(e.message) }; } }, process.env.AURA_HARNESS_EVAL).catch(e => ({ error: String(e.message).slice(0, 200) }));
            if (themed && (process.env.AURA_HARNESS_TEXT || process.env.AURA_HARNESS_READABLE)) res.textSettle = await page.evaluate(() => window.__AH.textSettleSummary ? window.__AH.textSettleSummary() : null).catch(e => ({ error: String(e.message).slice(0, 200) }));
            if (themed && process.env.AURA_HARNESS_TIMELINE) res.writeCounts = await page.evaluate(() => window.__AH.writeCounts ? window.__AH.writeCounts() : null).catch(() => null);
            if (themed && process.env.AURA_HARNESS_TIMELINE) res.timeline = await page.evaluate(() => window.__AH.timelineSummary ? window.__AH.timelineSummary() : null).catch(e => ({ error: String(e.message).slice(0, 200) }));
            if (themed) res.layout = await page.evaluate(layoutDiffInPage).catch(e => ({ error: String(e).slice(0, 200) }));
            try {
                if (process.env.AURA_HARNESS_DUMP_INLINE) await page.evaluate(() => { window.__AH_DUMP_INLINE = true; });
                const sig = await page.evaluate(paintSignatureInPage);
                fs.writeFileSync(path.join(outDir, `${site.id}--${theme}--paint${res.rep ? '-' + res.rep : ''}.json`), JSON.stringify(sig));
            } catch (e) {}
            res.tint = { '5s': await page.evaluate(() => window.__AH.tint()).catch(e => ({ error: String(e.message).slice(0, 120) })) };
            res.lowContrast = await page.evaluate(lowContrastInPage).catch(e => ({ error: String(e.message).slice(0, 200) }));
            // Session 8c: what one full-document style recalc costs with
            // Aura's sheets on vs off (median of 5 forced recalcs each).
            if (process.env.AURA_HARNESS_RECALC) res.recalc = await page.evaluate(() => {
                const sheets = Array.from(document.querySelectorAll('style[id^="aura-"]'));
                const html = document.documentElement;
                const one = () => { html.classList.toggle('aura-h-recalc'); const t0 = performance.now(); getComputedStyle(document.body).color; document.body.getBoundingClientRect(); return performance.now() - t0; };
                const med = (n) => { const a = []; for (let i = 0; i < n; i++) a.push(one()); a.sort((x, y) => x - y); return Math.round(a[n >> 1] * 10) / 10; };
                const on = med(5);
                sheets.forEach(s => { s.disabled = true; });
                const off = med(5);
                sheets.forEach(s => { s.disabled = false; });
                med(1);
                return { on, off, elements: document.getElementsByTagName('*').length, auraCssBytes: sheets.reduce((n, s) => n + (s.textContent || '').length, 0) };
            }).catch(e => ({ error: String(e.message).slice(0, 200) }));
            const urlBeforeActions = page.url();
            if (site.actions && site.actions.length) await page.evaluate(() => window.__AH.mark && window.__AH.mark('actions')).catch(() => {});
            const actionsStart = toPage(wallNow());
            for (const act of site.actions || []) {
                if (act.click) { try { await page.locator(act.click).first().click({ timeout: 3000 }); } catch (e) { res.actionError = (res.actionError || '') + `click ${act.click} failed; `; } }
                if (act.type) await page.keyboard.type(act.type, { delay: 60 }).catch(() => {});
                // Hover without focus: iOS keeps :hover on a tapped control but doesn't focus it.
                if (act.hover) { try { await page.locator(act.hover).first().hover({ timeout: 3000 }); } catch (e) { res.actionError = (res.actionError || '') + `hover ${act.hover} failed; `; } }
                // An eval's result is kept (res.evals): a probe for debugging.
                if (act.eval) { const v = await page.evaluate(act.eval).catch(e => { res.actionError = (res.actionError || '') + `eval failed: ${String(e.message).slice(0, 80)}; `; }); (res.evals = res.evals || []).push(v === undefined ? null : v); }
                if (act.viewport) await page.setViewportSize(act.viewport).catch(() => {});
                if (act.check) (res.checks = res.checks || {})[act.check.label] = await page.evaluate(act.check.js).catch(e => 'error: ' + String(e.message).slice(0, 80));
                if (act.wait) await sleep(act.wait);
                if (act.shot) {
                    await shot(act.shot);
                    res.tint[act.shot] = await page.evaluate(() => window.__AH.tint()).catch(e => ({ error: String(e.message).slice(0, 120) }));
                    // Paint after the action too (a focused field, an open menu).
                    try {
                        const sig = await page.evaluate(paintSignatureInPage);
                        fs.writeFileSync(path.join(outDir, `${site.id}--${theme}--paint-${act.shot}${res.rep ? '-' + res.rep : ''}.json`), JSON.stringify(sig));
                    } catch (e) {}
                    if (act.contrast) res['lowContrast_' + act.shot] = await page.evaluate(lowContrastInPage).catch(e => ({ error: String(e.message).slice(0, 200) }));
                }
            }
            if (site.firstInteraction) {
                res.firstInteraction = await firstInteraction(page, site.firstInteraction, res, async (tag) => {
                    await shot(tag);
                    try {
                        const sig = await page.evaluate(paintSignatureInPage);
                        fs.writeFileSync(path.join(outDir, `${site.id}--${theme}--paint-${tag}${res.rep ? '-' + res.rep : ''}.json`), JSON.stringify(sig));
                    } catch (e) {}
                });
            }
            // Back only if an action navigated: on a fixture (no history
            // but about:blank) goBack left the rest of the run, including
            // the load metrics, on a blank page (fixed Session 8).
            // Session 14: Aura work and frame gaps while the actions ran
            // (late inserts, menus); compared like the load window.
            if (site.actions && site.actions.length && page.url() === urlBeforeActions) res.actionsWindow = await page.evaluate(summarizeInPage, { from: actionsStart, to: toPage(wallNow()) }).catch(() => null);
            if (site.actions && site.actions.length && page.url() !== urlBeforeActions) { await page.goBack().catch(() => {}); }
            // Scroll three screens like a thumb flick, then settle.
            await page.evaluate(() => window.__AH.mark && window.__AH.mark('scroll')).catch(() => {});
            const scrollStart = toPage(wallNow());
            if (themed && process.env.AURA_HARNESS_FASTSCROLL) {
                // Session 19 (SCR-1): a fast flick, ~3 screens per 150 ms for
                // 3 s, the grid read after every frame, then 2 s to settle.
                await page.evaluate(() => window.__AH.fastScrollStart && window.__AH.fastScrollStart()).catch(() => {});
                const t0 = Date.now();
                while (Date.now() - t0 < 3000) { await page.evaluate(() => window.scrollBy(0, innerHeight * 3)).catch(() => {}); await sleep(150); }
                const fsEnd = await page.evaluate(() => performance.now()).catch(() => 0);
                await sleep(2000);
                res.fastScroll = await page.evaluate(e => window.__AH.fastScrollSummary ? window.__AH.fastScrollSummary(e) : null, fsEnd).catch(e => ({ error: String(e.message).slice(0, 200) }));
            } else {
                for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 200).catch(() => {}); await page.evaluate(() => window.scrollBy(0, 200)).catch(() => {}); await sleep(60); }
                await sleep(800);
            }
            await shot('scrolled');
            // Second paint dump after scrolling: layers must keep their
            // paint through scroll (compare diffs this one too).
            try {
                const sig = await page.evaluate(paintSignatureInPage);
                fs.writeFileSync(path.join(outDir, `${site.id}--${theme}--paint-scrolled${res.rep ? '-' + res.rep : ''}.json`), JSON.stringify(sig));
            } catch (e) {}
            const scrollEnd = toPage(wallNow());
            // Session 14 (LT-1): text in nodes added after load, per insert,
            // in its first 12 frames and at 0.5/1/2 s. Waits for the last
            // insert's 2 s sample when one is still pending.
            if (themed) {
                const pend = await page.evaluate(() => window.__AH.insertTextPending ? window.__AH.insertTextPending() : 0).catch(() => 0);
                if (pend > 0) await sleep(Math.min(pend, 2200));
                res.insertText = await page.evaluate(() => window.__AH.insertTextSummary ? window.__AH.insertTextSummary() : null).catch(e => ({ error: String(e.message).slice(0, 200) }));
            }
            if (themed && process.env.AURA_HARNESS_FLASH) res.flash = await page.evaluate(() => window.__AH.flashSummary ? window.__AH.flashSummary() : null).catch(e => ({ error: String(e.message).slice(0, 200) }));
            res.load = await page.evaluate(summarizeInPage, { from: 0, to: nav.load + 5000 });
            // The five longest Aura tasks [start ms, duration ms, kind]: which
            // task a "max task" regression is.
            res.passList = await page.evaluate(() => window.__AH.passes.map(p => [Math.round(p.start), p.root, p.elements, p.end == null ? null : Math.round(p.end)])).catch(() => null);
            res.topTasks = await page.evaluate(() => window.__AH.tasks.slice().sort((a, b) => b[1] - a[1]).slice(0, 5).map(t => [Math.round(t[0]), Math.round(t[1] * 10) / 10, t[2]])).catch(() => null);
            res.scroll = await page.evaluate(summarizeInPage, { from: scrollStart, to: scrollEnd });
            res.themeTiming = await page.evaluate(() => {
                const AH = window.__AH;
                const ends = AH.passes.filter(p => p.end != null).map(p => p.end);
                // Settled = end of the last pass that wasn't followed by
                // another pass within 1 s, among passes in the first 10 s.
                let settled = null;
                const early = AH.passes.filter(p => p.start < 10000);
                for (let i = 0; i < early.length; i++) {
                    const p = early[i], nx = early[i + 1];
                    if (p.end != null && (!nx || nx.start - p.end > 1000)) { settled = p.end; break; }
                }
                // First paint vs CSS applied: how long the page was on screen
                // before Aura's stylesheet landed (the load flash).
                const fp = performance.getEntriesByType('paint').find(e => e.name === 'first-paint');
                return { firstPaint: fp ? fp.startTime : null, storageResolved: AH.marks.storageResolved, cssApplied: AH.marks.cssApplied, firstPassEnd: ends.length ? ends[0] : null, settled };
            });
            Object.keys(res.themeTiming).forEach(k => { res.themeTiming[k] = r1(res.themeTiming[k]); });
        }

        if (scenario === 'switch' && themed) {
            // Theme change in the app, seen from an open tab: theme A loaded,
            // then storage switches to B (live onChanged), then a reload with
            // B in storage, then the theme turned off live. Every surface
            // that can carry a theme color is dumped at each step, plus the
            // mean color of the screen's bottom 60 px.
            const other = theme === 'dark' ? 'light' : 'dark';
            const tdB = themeData(THEMES[other]);
            const tdOff = themeData({ ...THEMES[other], enabled: false });
            res.switch = [];
            let t0 = wallNow();
            const snap = async (label) => {
                const s = await page.evaluate(() => window.__AH.surfaces()).catch(e => ({ error: String(e.message).slice(0, 120) }));
                s.tint = await page.evaluate(() => window.__AH.tint()).catch(() => null);
                const vp = page.viewportSize();
                try {
                    const buf = await page.screenshot({ clip: { x: 0, y: vp.height - 60, width: vp.width, height: 60 } });
                    s.bottomStrip = await page.evaluate(b => window.__AH.meanColor(b), buf.toString('base64'));
                } catch (e) { s.bottomStrip = null; }
                res.switch.push({ label, ms: Math.round(wallNow() - t0), ...s });
            };
            const at = async (ms) => { const d = t0 + ms - wallNow(); if (d > 0) await sleep(d); };
            const setAll = td => Promise.all(page.frames().map(f => f.evaluate(x => window.__AH && window.__AH.setThemeData(x), td).catch(() => {})));
            await sleep(2000);
            await snap(`${theme} settled`);
            t0 = wallNow();
            await setAll(tdB);
            for (const ms of [0, 100, 500, 2000]) { await at(ms); await snap(`live → ${other} +${ms}`); }
            await shot('switch-live');
            await page.evaluate(td => sessionStorage.setItem('__AH_TD', JSON.stringify(td)), tdB);
            t0 = wallNow();
            await page.reload({ waitUntil: 'commit' });
            await page.waitForLoadState('load').catch(() => {});
            await snap(`reload ${other} +load`);
            await at(2000);
            await snap(`reload ${other} +2s`);
            await shot('switch-reload');
            t0 = wallNow();
            await setAll(tdOff);
            for (const ms of [100, 2000]) { await at(ms); await snap(`live → off +${ms}`); }
            await shot('switch-off');
            await page.evaluate(td => sessionStorage.setItem('__AH_TD', JSON.stringify(td)), tdOff);
            t0 = wallNow();
            await page.reload({ waitUntil: 'load' }).catch(() => {});
            await snap('reload off +load');
            // Load-4: theme off → reload → theme on live (no reload), then a
            // reload with the theme on. Live and reload should leave the same
            // surfaces (Safari tints from them).
            await sleep(1500);
            const tdA = themeData(THEMES[theme]);
            t0 = wallNow();
            await setAll(tdA);
            for (const ms of [100, 2000]) { await at(ms); await snap(`off-reload → live ${theme} +${ms}`); }
            await shot('switch-on-live');
            await page.evaluate(td => sessionStorage.setItem('__AH_TD', JSON.stringify(td)), tdA);
            t0 = wallNow();
            await page.reload({ waitUntil: 'load' }).catch(() => {});
            await sleep(2000);
            await snap(`reload ${theme} +2s`);
            await shot('switch-on-reload');
        }

        if (scenario === 'settings' && themed) {
            // The app's per-site and native switches (X-4, X-5), seen from an
            // open tab: native Dark Mode on live, a site mutation, a reload,
            // native off live, then this site set to "Disabled" live and a
            // reload. Same surface dump as the switch scenario, plus the
            // page's data-color-mode and how many elements carry an Aura
            // inline paint.
            const host = new URL(page.url()).hostname;
            const base = themeData(THEMES[theme]);
            const native = { ...base, nativeDarkModeEnabled: true };
            const disabled = { ...base, siteThemes: { [host]: { ...THEMES[theme], enabled: false } } };
            res.switch = [];
            let t0 = wallNow();
            const snap = async (label) => {
                const s = await page.evaluate(() => window.__AH.surfaces()).catch(e => ({ error: String(e.message).slice(0, 120) }));
                res.switch.push({ label, ms: Math.round(wallNow() - t0), ...s });
            };
            const setAll = td => Promise.all(page.frames().map(f => f.evaluate(x => window.__AH && window.__AH.setThemeData(x), td).catch(() => {})));
            const reloadWith = async (td) => {
                await page.evaluate(x => sessionStorage.setItem('__AH_TD', JSON.stringify(x)), td);
                t0 = wallNow();
                await page.reload({ waitUntil: 'load' }).catch(() => {});
            };
            await sleep(2000);
            await snap(`${theme} settled`);
            t0 = wallNow();
            await setAll(native);
            await sleep(500);
            await snap('native on, live +500');
            await page.evaluate(() => { const d = document.createElement('div'); d.className = 'late'; d.style.cssText = 'position:fixed;top:0;left:0;right:0;height:48px;background:#fff'; d.textContent = 'late banner'; document.body.appendChild(d); });
            await sleep(1000);
            await snap('native on, site mutation +1s');
            await reloadWith(native);
            await snap('native on, reload +load');
            await sleep(2000);
            await snap('native on, reload +2s');
            await shot('native');
            t0 = wallNow();
            await setAll(base);
            await sleep(500);
            await snap('native off, live +500');
            t0 = wallNow();
            await setAll(disabled);
            await sleep(500);
            await snap('site Disabled, live +500');
            await reloadWith(disabled);
            await snap('site Disabled, reload +load');
            await sleep(1500);
            await snap('site Disabled, reload +1.5s');
            await shot('disabled');
        }

        if (scenario === 'typing' && site.type) {
            // Type as early as the box exists, until nav+5 s; idle to nav+9 s;
            // then one settled burst. 85 ms per key ≈ a fast phone typist.
            const KEY_MS = 85;
            const text = 'the quick brown fox jumps over the lazy dog and keeps typing ';
            if (site.type.open) {
                const o = await firstVisible(page, site.type.open, 4000);
                if (o) { try { await o.loc.click({ timeout: 2000 }); } catch (e) {} }
            }
            const found = await firstVisible(page, site.type.selectors, 8000);
            if (!found) { res.typingError = 'no typing target visible'; }
            else {
                res.typingTarget = found.sel;
                await found.loc.click({ timeout: 3000 }).catch(() => {});
                const sends = [];
                const typeUntil = async (endPage, max) => {
                    let i = 0;
                    while (toPage(wallNow()) < endPage && i < max) {
                        const ch = text[sends.length % text.length];
                        const t = wallNow();
                        sends.push(t);
                        await page.keyboard.press(ch === ' ' ? 'Space' : ch);
                        const next = t + KEY_MS;
                        const wait = next - wallNow();
                        if (wait > 0) await sleep(wait);
                        i++;
                    }
                };
                const earlyStart = toPage(wallNow());
                await typeUntil(5000, 200);
                const earlyEnd = toPage(wallNow());
                const idleTo = 9000 - toPage(wallNow());
                if (idleTo > 0) await sleep(idleTo);
                const lateStart = toPage(wallNow());
                const nEarly = sends.length;
                await typeUntil(Infinity, 30);
                const lateEnd = toPage(wallNow());
                await sleep(400);
                const keys = await page.evaluate(() => window.__AH.keys);
                const lat = keys.map((k, i) => ({
                    sendPage: sends[i] != null ? toPage(sends[i]) : null,
                    latency: (k.frameWall != null && sends[i] != null) ? k.frameWall - sends[i] : null,
                    queue: sends[i] != null ? k.handlerWall - sends[i] : null,
                }));
                const stats = (list) => {
                    const v = list.map(x => x.latency).filter(x => x != null);
                    const q = list.map(x => x.queue).filter(x => x != null);
                    return { keys: list.length, p50: r1(pct(v, 50)), p95: r1(pct(v, 95)), max: r1(v.length ? Math.max(...v) : null), over50: v.filter(x => x > 50).length, over100: v.filter(x => x > 100).length, queueP95: r1(pct(q, 95)) };
                };
                // Keys are matched to sends by order; a dropped or extra
                // keydown shifts every pair after it. Negative latency (or a
                // count mismatch) means the pairing is wrong: flag the run.
                const misaligned = keys.length !== sends.length || lat.some(x => x.latency != null && x.latency < 0);
                res.typing = {
                    invalid: misaligned ? `key/send pairing off (${keys.length} keydowns, ${sends.length} sends)` : null,
                    early: { from: r1(earlyStart), to: r1(earlyEnd), ...stats(lat.slice(0, nEarly)) },
                    first4s: stats(lat.slice(0, nEarly).filter(x => x.sendPage < 4000)),
                    settled: { from: r1(lateStart), to: r1(lateEnd), ...stats(lat.slice(nEarly)) },
                    perKey: lat.map(x => [r1(x.sendPage), r1(x.latency)]),
                };
                res.typingEngine = {
                    early: await page.evaluate(summarizeInPage, { from: earlyStart, to: earlyEnd }),
                    settled: await page.evaluate(summarizeInPage, { from: lateStart, to: lateEnd }),
                };
            }
        }

        // Sub-pass breakdown (whole load) and Aura errors.
        const extra = await page.evaluate(() => ({ sub: window.__AH.subPasses, errors: window.__AH.errors.slice(0, 5) }));
        res.subPasses = Object.fromEntries(Object.entries(extra.sub).sort((a, b) => b[1].ms - a[1].ms).slice(0, 30)
            .map(([k, v]) => [k, { n: v.n, ms: r1(v.ms), max: r1(v.max), maxAt: v.maxAt, maxEl: v.maxEl }]));
        res.auraErrors = extra.errors;
    } catch (e) {
        res.error = String(e.message || e).split('\n')[0];
    } finally {
        if (args.keepStorage && opts.storageStates) {
            try { opts.storageStates[stateKey] = await ctx.storageState(); } catch (e) {}
        }
        await ctx.close().catch(() => {});
    }
    return res;
}

// ---- report ------------------------------------------------------------------

// How long the page was on screen before Aura's stylesheet (0 when the
// sheet landed before the first paint).
function unthemedMs(t) { return t && t.cssApplied != null && t.firstPaint != null ? Math.max(0, t.cssApplied - t.firstPaint) : null; }

function fmt(v, d = 0) { return v == null ? '–' : (typeof v === 'number' ? v.toFixed(d) : String(v)); }

function report(results, meta) {
    const L = [];
    L.push(`# Aura harness run ${meta.label || ''}`.trim());
    L.push('');
    L.push(`- When: ${meta.when}  ·  commit \`${meta.commit}\`${meta.dirty ? ' (+ uncommitted changes)' : ''}  ·  browser: ${meta.browser}  ·  device: iPhone 15 Pro profile`);
    L.push(`- Times are ms since navigation start unless noted. "Aura ms" = time inside Aura-scheduled tasks. Frame gap = longest time between two rendered frames (any cause).`);
    L.push('');
    L.push('## Load (navigation → load + 5 s)');
    L.push('| Site | Theme | Snapshot | load | CSS applied | Unthemed ms | Settled | Aura ms | Max task | Tasks ≥50ms | Passes (full-doc) | Max sync | Frame gaps ≥50 | Max gap | Layout Δ |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const r of results.filter(x => x.scenario === 'visual')) {
        if (r.error) { L.push(`| ${r.site} | ${r.theme} | ${r.har} | ERROR: ${r.error} |||||||||||`); continue; }
        const l = r.load || {}, t = r.themeTiming || {};
        L.push(`| ${r.site} | ${r.theme} | ${r.har} | ${fmt(r.nav && r.nav.load)} | ${fmt(t.cssApplied)} | ${fmt(unthemedMs(t))} | ${fmt(t.settled)} | ${fmt(l.auraMs)} | ${fmt(l.auraMaxTaskMs)} | ${fmt(l.auraLongTasks)} | ${fmt(l.passes)} (${fmt(l.passesFullDoc)}) | ${fmt(l.passMaxSyncMs)} | ${fmt(l.frameGapsOver50)} | ${fmt(l.frameMaxGapMs)} | ${r.layout ? (r.layout.error ? 'err' : r.layout.changed + '/' + r.layout.checked) : '–'} |`);
    }
    L.push('');
    L.push('## Typing (keystroke → next frame, ms)');
    L.push('| Site | Theme | Target | First 4 s p50 / p95 / max | >100ms | Settled p50 / p95 / max | Aura ms while typing early | Passes early (full-doc) |');
    L.push('|---|---|---|---|---|---|---|---|');
    for (const r of results.filter(x => x.scenario === 'typing')) {
        if (r.typing && r.typing.invalid) { L.push(`| ${r.site} | ${r.theme} | INVALID: ${r.typing.invalid} ||||||`); continue; }
        if (r.error || r.typingError || !r.typing) { L.push(`| ${r.site} | ${r.theme} | ${r.error || r.typingError || 'no typing'} ||||||`); continue; }
        const a = r.typing.first4s, b = r.typing.settled, e = (r.typingEngine && r.typingEngine.early) || {};
        L.push(`| ${r.site} | ${r.theme} | \`${r.typingTarget}\` | ${fmt(a.p50)} / ${fmt(a.p95)} / ${fmt(a.max)} (${a.keys} keys) | ${a.over100} | ${fmt(b.p50)} / ${fmt(b.p95)} / ${fmt(b.max)} | ${fmt(e.auraMs)} | ${fmt(e.passes)} (${fmt(e.passesFullDoc)}) |`);
    }
    L.push('');
    const sw = results.filter(r => r.switch && r.switch.length);
    if (sw.length) {
        L.push('## Theme switch (surfaces per step)');
        for (const r of sw) {
            L.push(`### ${r.site} / starts ${r.theme}`);
            L.push('| Step | ms | html bg | body bg | scheme | theme-color metas | shield | core sheet | shadow copies | iframe copies | cache | bottom strip | color-mode | Aura inline | edge boxes (top / bottom) |');
            L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
            for (const s of r.switch) {
                if (s.error) { L.push(`| ${s.label} | ${s.ms} | ERROR ${s.error} ||||||||||||`); continue; }
                const j = o => Object.entries(o || {}).map(([k, v]) => `${k}×${v}`).join(' ') || '–';
                const edge = t => (t || []).map(x => String(x).replace(/^.*?: /, '')).join(', ') || '–';
                L.push(`| ${s.label} | ${s.ms} | ${s.htmlBg}${s.htmlBgImage ? ' + img' : ''} | ${s.bodyBg} | ${s.colorScheme} | ${(s.themeColorMetas || []).join(' · ') || '–'} | ${s.shield ? 'yes' : '–'} | ${s.coreSheet || '–'} | ${j(s.shadowCopies)} | ${j(s.iframeCopies)} | ${s.cache ? s.cache.slice(0, 40) : '–'} | ${s.bottomStrip || '–'} | ${s.colorMode || '–'} | ${s.auraInline} | ${edge(s.tint && s.tint.top)} / ${edge(s.tint && s.tint.bottom)} |`);
            }
        }
        L.push('');
    }
    const fl = results.filter(r => r.flash && Array.isArray(r.flash.items));
    if (fl.length) {
        L.push('## Bright flashes (AURA_HARNESS_FLASH: after every frame, 9 x 18 grid, own fill luminance >= .6)');
        L.push('Transient = bright in at least one frame, not bright at the end. Load = before the first action/scroll mark. Read with a dark theme.');
        L.push('');
        L.push('| Site | Theme | Frames | Transient (load / actions / scroll) | Elements (first–last ms, frames, transition, Aura paint at end) |');
        L.push('|---|---|---|---|---|');
        for (const r of fl) {
            const marks = Object.fromEntries((r.flash.marks || []).map(([n, t]) => [n, t]));
            const actAt = marks.actions != null ? marks.actions : Infinity;
            const scrollAt = marks.scroll != null ? marks.scroll : Infinity;
            const phase = it => it.first < Math.min(actAt, scrollAt) ? 0 : it.first < scrollAt ? 1 : 2;
            const n = [0, 0, 0];
            r.flash.items.forEach(it => n[phase(it)]++);
            const els = r.flash.items.slice(0, 8).map(it => `${it.el} ${it.first}–${it.last} (${it.frames}${it.transition ? ', ' + it.transition : ''}${it.auraInline ? ', aura' : ''})`).join('; ');
            L.push(`| ${r.site} | ${r.theme} | ${r.flash.frames} | ${r.flash.transient} (${n.join(' / ')}) | ${els} |`);
        }
        L.push('');
    }
    const tl = results.filter(r => Array.isArray(r.timeline));
    if (tl.length) {
        L.push('## Color timeline (viewport, sampled every 100 ms to 6 s)');
        L.push('Late = a visible color change after the first full pass ended. Cause = the Aura write on that element (or, for text color, an ancestor) that preceded it; "site" = no Aura write.');
        L.push('');
        L.push('| Site | Theme | CSS applied | First pass end | Last change | Last Aura-caused change | Late changes (Aura / site) |');
        L.push('|---|---|---|---|---|---|---|');
        for (const r of tl) {
            const t = r.themeTiming || {};
            const fp = t.firstPassEnd || 0;
            const ch = r.timeline;
            const last = ch.length ? ch[ch.length - 1].t : null;
            const aura = ch.filter(c => c.cause);
            const lastAura = aura.length ? aura[aura.length - 1].t : null;
            const late = ch.filter(c => c.t > fp);
            L.push(`| ${r.site} | ${r.theme} | ${fmt(t.cssApplied)} | ${fmt(fp)} | ${fmt(last)} | ${fmt(lastAura)} | ${late.filter(c => c.cause).length} / ${late.filter(c => !c.cause).length} |`);
        }
        for (const r of tl) {
            const fp = (r.themeTiming && r.themeTiming.firstPassEnd) || 0;
            const late = r.timeline.filter(c => c.t > fp && c.cause);
            if (!late.length) continue;
            const by = {};
            late.forEach(c => { const k = c.cause.chain; (by[k] = by[k] || []).push(c); });
            L.push(`- **${r.site} / ${r.theme}** late Aura-caused changes by writer: ` + Object.entries(by).map(([k, v]) => `\`${k}\` ×${v.length} (${v[0].t}–${v[v.length - 1].t} ms, e.g. ${v[0].el}: ${v[0].from} → ${v[0].to})`).join('; '));
        }
        L.push('');
    }
    const ckRows = results.filter(r => r.checks);
    if (ckRows.length) {
        L.push('## Fixture checks (each counts failures; 0 passes)');
        L.push('| Site | Theme | Check | Failures |');
        L.push('|---|---|---|---|');
        for (const r of ckRows) for (const [k, v] of Object.entries(r.checks)) L.push(`| ${r.site} | ${r.theme} | ${k} | ${v === 0 ? 0 : '**' + JSON.stringify(v) + '**'} |`);
        L.push('');
    }
    const rf = results.filter(r => r.textSettle && r.textSettle.readableMs != null);
    if (rf.length) {
        L.push('## Time to readable first screen (AURA_HARNESS_READABLE: 9 x 18 grid after every frame to 8 s; low = own text < 3:1 on the fill behind it)');
        L.push('');
        L.push('| Site | Theme | CPU | Readable ms | Low el×ms | Peak low | Low at end | First low item |');
        L.push('|---|---|---|---|---|---|---|---|');
        for (const r of rf) {
            const t = r.textSettle;
            const first = (t.trace || []).find(x => x[3]);
            L.push(`| ${r.site} | ${r.theme} | ${r.cpu} | ${t.readableMs} | ${Math.round(t.lowMs)} | ${t.peakLow} | ${t.finalLow} | ${first ? String(first[3]).replace(/\|/g, '/').slice(0, 60) : '–'} |`);
        }
        L.push('');
    }
    const fsRowsR = results.filter(r => r.fastScroll && !r.fastScroll.error);
    if (fsRowsR.length) {
        L.push('## Fast scroll (AURA_HARNESS_FASTSCROLL: 3 screens / 150 ms for 3 s, then 2 s; 9 x 18 grid after every frame; low = text < 3:1, light = light fill on a dark theme)');
        L.push('| Site | Theme | CPU | Frames | Unthemed frames | After scroll | Low pts | Light pts | Final low/light |');
        L.push('|---|---|---|---|---|---|---|---|---|');
        for (const r of fsRowsR) { const x = r.fastScroll; L.push(`| ${r.site} | ${r.theme} | ${r.cpu} | ${x.frames} | ${x.badFrames} | ${x.afterScrollBad} | ${x.lowPts} | ${x.lightPts} | ${x.finalLow}/${x.finalLight} |`); }
        for (const r of fsRowsR) if (r.fastScroll.worst.length) L.push(`- ${r.site}/${r.theme}: ` + r.fastScroll.worst.slice(0, 4).map(w => '`' + String(w).slice(0, 120) + '`').join('; '));
    }
    const itRows = results.filter(r => r.insertText && !r.insertText.error && r.insertText.inserts);
    if (itRows.length) {
        L.push('## Late inserts (LT-1): text in nodes added after load, first 12 frames and 0.5 / 1 / 2 s after each insert');
        L.push('Low = rendered text under 3:1 against the fill behind it. Low frames = (insert, frame) pairs with low text on screen; below the fold = low text anywhere from frame 3 on. 0 passes.');
        L.push('| Site | Theme | Inserts (text els) | Low frames on screen | Low el×frames | Inserts low in frame 1 | Below the fold, frame 3+ | Low after 0.5 s+ | Last low anywhere (ms after insert) |');
        L.push('|---|---|---|---|---|---|---|---|---|');
        for (const r of itRows) { const x = r.insertText; L.push(`| ${r.site} | ${r.theme} | ${x.inserts} (${x.elements}) | ${x.lowFrames ? '**' + x.lowFrames + '**' : 0} | ${x.lowElFrames} | ${x.firstFrameLow} | ${x.offFrames} | ${x.lateLow} | ${x.settleMs} |`); }
        for (const r of itRows) if (r.insertText.worst.length) L.push(`- ${r.site}/${r.theme}: ` + r.insertText.worst.slice(0, 4).map(w => '`' + w.slice(0, 160) + '`').join('; '));
        L.push('');
    }
    const fiRows = results.filter(r => r.firstInteraction);
    if (fiRows.length) {
        L.push('## First interaction (open → close → reopen; the two opens must match)');
        L.push('| Site | Theme | Visible elements | Early diffs | Late diffs | Flash (1st open, early → late) | Tint match |');
        L.push('|---|---|---|---|---|---|---|');
        for (const r of fiRows) { const f = r.firstInteraction; L.push(`| ${r.site} | ${r.theme} | ${f.elements} | ${f.early} | ${f.late} | ${f.flash} | ${f.tintMatch ? 'yes' : '**no**'} |`); }
        for (const r of fiRows) {
            const f = r.firstInteraction;
            [...f.earlySample.map(d => 'early ' + d), ...f.lateSample.map(d => 'late ' + d), ...f.flashSample.map(d => 'flash ' + d)].slice(0, 12).forEach(d => L.push(`- ${r.site}/${r.theme}: \`${d.slice(0, 220)}\``));
            if (!f.tintMatch) L.push(`- ${r.site}/${r.theme} tint: first ${JSON.stringify(f.tintFirst).slice(0, 300)} / second ${JSON.stringify(f.tintSecond).slice(0, 300)}`);
        }
        L.push('');
    }
    const lc = results.filter(r => r.lowContrast && !r.lowContrast.error);
    if (lc.length) {
        L.push('## Readability (C12): low-contrast text < 3:1, control text < 4.5:1, icons < 3:1, bright slabs (dark pages), text over text with no opaque fill between (see-through layers, Session 16); viewport at +5 s and each action shot');
        L.push('| Site | Theme | Shot | Text checked | Text < 3:1 | Control text < 4.5:1 | Icons checked | Icons < 3:1 | Bright slabs | Text over text |');
        L.push('|---|---|---|---|---|---|---|---|---|---|');
        const shotsOf = r => Object.keys(r).filter(k => k === 'lowContrast' || k.startsWith('lowContrast_')).filter(k => r[k] && !r[k].error);
        for (const r of lc) for (const k of shotsOf(r)) { const c = r[k]; L.push(`| ${r.site} | ${r.theme} | ${k === 'lowContrast' ? '5s' : k.slice(12)} | ${c.checked} | ${c.low} | ${c.lowControl || 0} | ${c.iconsChecked || 0} | ${c.lowIcon || 0} | ${c.slab || 0} | ${c.overlap || 0} |`); }
        for (const r of lc) for (const k of shotsOf(r)) {
            const c = r[k];
            const tag = `**${r.site} / ${r.theme} / ${k === 'lowContrast' ? '5s' : k.slice(12)}**`;
            if (c.low) L.push(`- ${tag} text: ` + c.items.slice(0, 12).map(i => `\`${i.el}\` "${i.text}" ${i.color} on ${i.fill}${i.via ? ' (' + i.via + ')' : ''} ${i.ratio}:1`).join('; '));
            if (c.lowControl) L.push(`- ${tag} control text: ` + c.controlItems.slice(0, 8).map(i => `\`${i.el}\` "${i.text}" ${i.color} on ${i.fill} ${i.ratio}:1`).join('; '));
            if (c.lowIcon) L.push(`- ${tag} icons: ` + c.iconItems.slice(0, 8).map(i => `\`${i.el}\` ${i.color} on ${i.fill} ${i.ratio}:1`).join('; '));
            if (c.slab) L.push(`- ${tag} slabs: ` + c.slabItems.slice(0, 8).map(i => `\`${i.el}\` ${i.fill} ${i.size}`).join('; '));
            if (c.overlap) L.push(`- ${tag} text over text: ` + c.overlapItems.slice(0, 8).map(i => `\`${i.el}\` over \`${i.under}\``).join('; '));
        }
        L.push('');
    }
    L.push('## Hottest sub-passes (whole load, themed runs)');
    for (const r of results.filter(x => x.theme !== 'none' && x.subPasses && Object.keys(x.subPasses).length)) {
        L.push(`- **${r.site} / ${r.theme} / ${r.scenario}**: ` + Object.entries(r.subPasses).slice(0, 6).map(([k, v]) => `${k} ${v.ms}ms/${v.n}×`).join(', '));
    }
    const lay = results.filter(r => r.layout && r.layout.changed);
    if (lay.length) {
        L.push('');
        L.push('## Layout changes caused by Aura (sheets on vs off)');
        for (const r of lay) L.push(`- **${r.site} / ${r.theme}** ${r.layout.changed} of ${r.layout.checked}: ` + r.layout.top.slice(0, 6).map(x => `\`${x.el}\` [dx ${x.d[0]} dy ${x.d[1]} dw ${x.d[2]} dh ${x.d[3]}]`).join(', '));
    }
    const errs = results.filter(r => (r.auraErrors && r.auraErrors.length) || (r.errors && r.errors.length));
    if (errs.length) {
        L.push('');
        L.push('## Errors');
        for (const r of errs) L.push(`- ${r.site}/${r.theme}/${r.scenario}: ${[...(r.auraErrors || []), ...(r.errors || []).slice(0, 2)].join(' | ').slice(0, 300)}`);
    }
    return L.join('\n') + '\n';
}

function compare(dirA, dirB) {
    const A = JSON.parse(fs.readFileSync(path.join(dirA, 'results.json'), 'utf8')).results;
    const B = JSON.parse(fs.readFileSync(path.join(dirB, 'results.json'), 'utf8')).results;
    const key = r => `${r.site}|${r.theme}|${r.scenario}`;
    const mapB = new Map(B.map(r => [key(r), r]));
    const L = [`# Compare ${path.basename(dirA)} → ${path.basename(dirB)}`, '',
        '| Site | Theme | Metric | Before | After |', '|---|---|---|---|---|'];
    for (const a of A) {
        const b = mapB.get(key(a));
        if (!b) continue;
        const rows = [];
        if (a.scenario === 'visual' && a.load && b.load) {
            rows.push(['Aura ms (load+5s)', a.load.auraMs, b.load.auraMs], ['Max Aura task', a.load.auraMaxTaskMs, b.load.auraMaxTaskMs],
                ['Max frame gap', a.load.frameMaxGapMs, b.load.frameMaxGapMs], ['Passes (full-doc)', `${a.load.passes} (${a.load.passesFullDoc})`, `${b.load.passes} (${b.load.passesFullDoc})`],
                ['Settled', a.themeTiming && a.themeTiming.settled, b.themeTiming && b.themeTiming.settled],
                ['Unthemed ms', unthemedMs(a.themeTiming), unthemedMs(b.themeTiming)],
                ['Layout Δ', a.layout && a.layout.changed, b.layout && b.layout.changed],
                ['Low-contrast text', a.lowContrast && a.lowContrast.low, b.lowContrast && b.lowContrast.low],
                ['Control text < 4.5:1', a.lowContrast && a.lowContrast.lowControl, b.lowContrast && b.lowContrast.lowControl],
                ['Icons < 3:1', a.lowContrast && a.lowContrast.lowIcon, b.lowContrast && b.lowContrast.lowIcon],
                ['Bright slabs', a.lowContrast && a.lowContrast.slab, b.lowContrast && b.lowContrast.slab],
                ['Text over text', a.lowContrast && a.lowContrast.overlap, b.lowContrast && b.lowContrast.overlap],
                ['Late inserts: low frames', a.insertText && a.insertText.lowFrames, b.insertText && b.insertText.lowFrames],
                ['Late inserts: low el×frames', a.insertText && a.insertText.lowElFrames, b.insertText && b.insertText.lowElFrames],
                ['Late inserts: below the fold frame 3+', a.insertText && a.insertText.offFrames, b.insertText && b.insertText.offFrames],
                ['Late inserts: last low ms', a.insertText && a.insertText.settleMs, b.insertText && b.insertText.settleMs]);
            if (a.textSettle && b.textSettle) rows.push(['Readable first screen ms', a.textSettle.settledMs, b.textSettle.settledMs],
                ['First screen: low el×ms', a.textSettle.lowMs, b.textSettle.lowMs], ['First screen: low at end', a.textSettle.finalLow, b.textSettle.finalLow]);
        }
        if (a.scenario === 'visual' && a.actionsWindow && b.actionsWindow) {
            rows.push(['Actions: Aura ms', a.actionsWindow.auraMs, b.actionsWindow.auraMs], ['Actions: max Aura task', a.actionsWindow.auraMaxTaskMs, b.actionsWindow.auraMaxTaskMs],
                ['Actions: max frame gap', a.actionsWindow.frameMaxGapMs, b.actionsWindow.frameMaxGapMs], ['Actions: frame gaps ≥50', a.actionsWindow.frameGapsOver50, b.actionsWindow.frameGapsOver50]);
        }
        if (a.scenario === 'typing' && a.typing && b.typing) {
            rows.push(['Type first 4 s p95', a.typing.first4s.p95, b.typing.first4s.p95], ['Type first 4 s max', a.typing.first4s.max, b.typing.first4s.max],
                ['Type settled p95', a.typing.settled.p95, b.typing.settled.p95]);
        }
        for (const [m, x, y] of rows) L.push(`| ${a.site} | ${a.theme} | ${m} | ${fmt(x)} | ${fmt(y)} |`);
    }
    // Paint diff (meaningful for fixtures and HAR replays).
    const paintFiles = fs.readdirSync(dirA).filter(f => /--paint(-[a-z]+)?\.json$/.test(f));
    const P = [];
    for (const f of paintFiles) {
        const fb = path.join(dirB, f);
        if (!fs.existsSync(fb)) continue;
        // Head-only elements never paint, and Aura's own theme-color meta
        // sits at a different position across engines: leave them out.
        const painted = e => !/^(meta|title|head|link|base|noscript)\b/.test(e[0]);
        const pa = JSON.parse(fs.readFileSync(path.join(dirA, f), 'utf8')).filter(painted);
        const pb = JSON.parse(fs.readFileSync(fb, 'utf8')).filter(painted);
        const n = Math.min(pa.length, pb.length);
        const diffs = [];
        let aligned = true;
        for (let i = 0; i < n; i++) {
            if (pa[i][0] !== pb[i][0]) { aligned = false; break; }
            if (pa[i][1] !== pb[i][1] || pa[i][2] !== pb[i][2] || pa[i][3] !== pb[i][3]) diffs.push(pa[i][0] + ': ' + pa[i].slice(1).join(' ') + '  →  ' + pb[i].slice(1).join(' '));
        }
        P.push(`- **${f.replace(/--paint(-[a-z]+)?\.json$/, (m, sc) => sc ? ` (${sc.slice(1)})` : '')}**: ` + (!aligned || pa.length !== pb.length ? `DOM differs (${pa.length} vs ${pb.length} elements), not comparable` : `${diffs.length} of ${n} elements paint differently`) + (diffs.length ? '\n' + diffs.slice(0, 60).map(d => '  - `' + d + '`').join('\n') : ''));
    }
    if (P.length) L.push('', '## Paint diff (computed bg / color / bg-image per element)', ...P);
    return L.join('\n') + '\n';
}

// ---- main --------------------------------------------------------------------

async function main() {
    const args = parseArgs(process.argv);
    if (args.help) { console.log(fs.readFileSync(path.join(HERE, 'README.md'), 'utf8')); return; }
    if (args.compare) { process.stdout.write(compare(args.compare[0], args.compare[1])); return; }

    const want = args.sites ? args.sites.split(',') : null;
    const sites = SITES.filter(s => (want ? want.includes(s.id) : !s.fixture && !s.snapshot));
    if (!sites.length) throw new Error('No sites matched ' + args.sites);
    const themes = args.themes.split(',');
    const scenarios = args.scenarios.split(',');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const outDir = args.out ? path.resolve(args.out) : path.join(HERE, 'out', stamp + (args.label ? '-' + args.label : ''));
    fs.mkdirSync(outDir, { recursive: true });
    fs.mkdirSync(path.join(HERE, 'har'), { recursive: true });

    const { execSync } = require('child_process');
    const git = cmd => { try { return execSync(cmd, { cwd: REPO }).toString().trim(); } catch (e) { return '?'; } };
    const meta = { when: new Date().toISOString(), commit: git('git rev-parse --short HEAD'), dirty: !!git('git status --porcelain -- "ios/TintExtension Extension/Resources"'), browser: args.browser, label: args.label };

    const launchOpts = { headless: !args.headed };
    if (process.env.AURA_HARNESS_BROWSER_PATH) launchOpts.executablePath = process.env.AURA_HARNESS_BROWSER_PATH;
    const browser = await pw[args.browser].launch(launchOpts);

    // Resolve dynamic URLs once per run (stored so HAR replays reuse them).
    const urlsFile = path.join(HERE, 'har', 'urls.json');
    const savedUrls = fs.existsSync(urlsFile) ? JSON.parse(fs.readFileSync(urlsFile, 'utf8')) : {};
    const resolvedUrls = {};
    for (const s of sites.filter(x => x.resolve)) {
        const harPath = path.join(HERE, 'har', s.id + '.har');
        const replaying = args.har === 'replay' || (args.har === 'auto' && fs.existsSync(harPath));
        if (replaying && savedUrls[s.id]) { resolvedUrls[s.id] = savedUrls[s.id]; continue; }
        const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'] });
        const page = await ctx.newPage();
        try { resolvedUrls[s.id] = await s.resolve(page); } catch (e) { console.warn(`[harness] ${s.id}: could not resolve URL (${String(e.message).split('\n')[0]})`); }
        await ctx.close();
    }
    Object.assign(savedUrls, resolvedUrls);
    fs.writeFileSync(urlsFile, JSON.stringify(savedUrls, null, 2));

    const results = [];
    const storageStates = {};
    const repeat = args.repeat || 1;
    for (const site of sites) {
        for (const theme of themes) {
            for (const scenario of scenarios) {
                if (scenario === 'typing' && !site.type) continue;
                if ((scenario === 'switch' || scenario === 'settings') && theme === 'none') continue;
                for (let k = 0; k < repeat; k++) {
                    const t = Date.now();
                    process.stdout.write(`${site.id} · ${theme} · ${scenario}${repeat > 1 ? ' #' + (k + 1) : ''} … `);
                    const res = await runLoad(browser, { site, theme, scenario, outDir, args, resolvedUrls, storageStates });
                    if (repeat > 1) res.rep = k;
                    results.push(res);
                    console.log(res.error ? 'ERROR ' + res.error : `${((Date.now() - t) / 1000).toFixed(1)}s`);
                }
            }
        }
    }
    await browser.close();

    fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify({ meta, results }, null, 2));
    const md = report(repeat > 1 ? mergeRepeats(results, args.keepStorage) : results, meta);
    fs.writeFileSync(path.join(outDir, 'report.md'), md);
    console.log('\n' + md);
    console.log('Output: ' + outDir);
}

// With --repeat N, report the median run per site/theme/scenario (by the
// metric the scenario is about) so one noisy load doesn't decide a verdict.
// With --keep-storage the first load of each group is the cold one (no
// cache yet), so the median is taken over the warm loads only.
function mergeRepeats(results, warmOnly) {
    const groups = new Map();
    for (const r of results) {
        if (warmOnly && r.rep === 0) continue;
        const k = `${r.site}|${r.theme}|${r.scenario}`;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(r);
    }
    const out = [];
    for (const list of groups.values()) {
        const score = r => r.scenario === 'typing' ? (r.typing ? r.typing.first4s.p95 || 0 : 0) : (r.load ? r.load.auraMs : 0);
        const sorted = list.filter(r => !r.error && !(r.typing && r.typing.invalid)).sort((a, b) => score(a) - score(b));
        out.push(sorted.length ? sorted[Math.floor(sorted.length / 2)] : list[0]);
    }
    return out;
}

// Phone-read scripts (Session 13) reuse the injection and the detectors.
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
else module.exports = { auraScripts, THEMES, themeData, lowContrastInPage, layoutDiffInPage, EXT };
