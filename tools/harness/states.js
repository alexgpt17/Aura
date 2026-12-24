// States a site styles (Session 23, BL-1): fields and controls whose fill
// or text changes only in a state, checked in that state.
//
// 1. Rules: every readable stylesheet rule (document, open shadow roots,
//    adopted sheets) whose selector depends on a state (:focus,
//    :focus-within, :focus-visible, :active, :hover, :checked, autofill,
//    :invalid, :disabled, :placeholder-shown, [aria-expanded],
//    [aria-selected], [open]) and sets a fill, text color, text fill,
//    border, box-shadow or outline. Counted; the elements that the
//    forceable part (:hover, :active, :focus-within, :focus-visible) of
//    such a selector names are targets.
// 2. Forced states: those targets plus the visible controls (buttons,
//    role=button/tab/option, summary, labels; cross-origin sheets can't
//    be read) get :hover, :active, :focus-within and :focus-visible at once
//    through CDP CSS.forcePseudoState. No event reaches the page.
// 3. Focus: every visible text field gets a real focus() (the site's and
//    Aura's focus handlers run, as on a tap), one at a time. Never typed in.
// After transitions end (the probes' wait), each target, its text-bearing
// descendants and its neighbors (`:focus + label`, `:focus ~ span`) are
// checked: the fill under its text (an inset spread shadow counts as a
// fill) against its ink, under 3:1; on a dark theme, a light fill under
// light text; a field whose own fill covers its floating label's text.
// A forced target, or a field's chain, that already fails at rest (before
// the focus) isn't counted (restFails).
// Theming off runs the same checks: what fails there is the site's own.
const FORCED = ['hover', 'active', 'focus-within', 'focus-visible'];
const MAX_TARGETS = 40;
const MAX_FIELDS = 8;
const SETTLE_MS = 450;

function collectInPage(P) {
    const STATE_RE = /:(focus|focus-within|focus-visible|active|hover|checked|autofill|-webkit-autofill|invalid|user-invalid|disabled|placeholder-shown)\b|\[(aria-expanded|aria-selected|open)\b/;
    const FORCE_RE = /:(hover|active|focus-within|focus-visible)\b/;
    const PROPS = ['background-color', 'background', 'background-image', 'color', '-webkit-text-fill-color', 'border-color', 'border', 'box-shadow', 'outline', 'outline-color'];
    const sheets = [];
    const roots = [document];
    const addRoot = r => { for (const s of r.styleSheets || []) sheets.push(s); for (const s of r.adoptedStyleSheets || []) sheets.push(s); };
    addRoot(document);
    document.querySelectorAll('*').forEach(e => { if (e.shadowRoot) { roots.push(e.shadowRoot); addRoot(e.shadowRoot); } });
    let rules = 0, unreadable = 0;
    const bases = new Set();
    const walk = list => { for (const r of list) {
        if (r.cssRules && r.cssRules.length && !r.style) { walk(r.cssRules); continue; }
        if (!r.selectorText || !r.style || !STATE_RE.test(r.selectorText)) continue;
        if (!PROPS.some(p => r.style.getPropertyValue(p))) continue;
        rules++;
        for (const part of r.selectorText.split(/,(?![^(]*\))/)) {
            const m = part.match(FORCE_RE);
            if (!m) continue;
            // the selector up to the compound that carries the state, the state removed
            const upto = part.slice(0, m.index + m[0].length);
            const rest = part.slice(m.index + m[0].length).match(/^[^\s>+~]*/);
            const base = (upto + (rest ? rest[0] : '')).replace(/:(hover|active|focus-within|focus-visible|focus)\b/g, '').replace(/::?(before|after|placeholder)$/, '').trim();
            if (base && bases.size < 200) bases.add(base);
        }
    } };
    for (const s of sheets) {
        const o = s.ownerNode;
        if (o && o.nodeType === 1 && ((o.id && o.id.indexOf('aura-') === 0) || o.hasAttribute('data-aura-shadow'))) continue;
        let rs; try { rs = s.cssRules; } catch (e) { unreadable++; continue; } try { walk(rs); } catch (e) {}
    }
    // Rendered (anywhere on the page: a tap scrolls it in); a field may be
    // 0 px tall until focused (Toast's), so only its box's existence counts.
    const vis = (e, field) => { const r = e.getBoundingClientRect(); if (!field && (r.width < 4 || r.height < 4)) return false; if (!e.getClientRects().length) return false; const cs = getComputedStyle(e); return cs.visibility === 'visible' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05; };
    const targets = [];
    const take = e => { if (targets.length < P.MAX_TARGETS && targets.indexOf(e) < 0 && vis(e)) targets.push(e); };
    for (const b of bases) { let found; try { found = document.querySelectorAll(b); } catch (e) { continue; } for (const e of found) { take(e); if (targets.length >= P.MAX_TARGETS / 2) break; } }
    document.querySelectorAll('button, [role="button"], [role="tab"], [role="option"], summary, label, a[class*="btn" i], a[class*="button" i]').forEach(take);
    targets.forEach((e, i) => e.setAttribute('data-s23-st', String(i)));
    const fields = [];
    const FIELD = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=image]):not([type=range]):not([type=file]):not([type=color]), textarea, select';
    for (const r of roots) for (const e of r.querySelectorAll(FIELD)) { if (fields.length < P.MAX_FIELDS && !e.disabled && !e.readOnly && vis(e, true)) fields.push(e); }
    window.__s23fields = fields;
    return { rules, unreadable, bases: bases.size, targets: targets.length, fields: fields.length };
}

// The checks. `scope`: 'forced' (the tagged targets) or a field index.
function checkInPage(scope) {
    // Other color functions (a state rule's `color-mix(in oklch, …)`
    // computes to oklch()) are resolved through a canvas (Session 24).
    const cv2 = document.createElement('canvas').getContext('2d');
    const viaCanvas = str => { try { cv2.clearRect(0, 0, 1, 1); cv2.fillStyle = '#000'; cv2.fillStyle = str; cv2.fillRect(0, 0, 1, 1); const d = cv2.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; } catch (e) { return null; } };
    const parse = s => { const str = String(s); const m = str.match(/rgba?\(([^)]+)\)/); if (!m) { const f = str.match(/(oklch|oklab|lab|lch|color)\([^)]*\)/); return f ? viaCanvas(f[0]) : null; } const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const insetFill = cs => { const sh = cs.boxShadow; if (!sh || sh === 'none') return null; for (const part of sh.split(/,(?![^(]*\))/)) { if (!/inset/.test(part)) continue; const c = parse(part); const nums = part.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g) || []; if (c && c[3] >= 0.5 && nums.length >= 4 && parseFloat(nums[3]) >= 6) return c; } return null; };
    const stop = img => { if (!img || img === 'none' || img.indexOf('url(') >= 0) return null; const c = parse(img); return c && c[3] >= 0.5 ? c : null; };
    const up = n => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
    let fillBy = null;
    const fillOf = el => { fillBy = null; for (let n = el; n; n = up(n)) { if (n.nodeType !== 1) continue; const cs = getComputedStyle(n); fillBy = n; const i = insetFill(cs); if (i && n.getBoundingClientRect().height >= 2) return i; const c = parse(cs.backgroundColor); if (c && c[3] >= 0.5) return c; const g = stop(cs.backgroundImage); if (g) return g; } fillBy = null; return parse(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1]; };
    const rootBg = parse(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1];
    const themed = !!(window.__AH_CONFIG && window.__AH_CONFIG.themed);
    const darkTheme = themed && lum(rootBg) < 0.2;
    const FIELD_RE = /^(INPUT|TEXTAREA|SELECT)$/;
    const describe = e => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; const cl = typeof e.className === 'string' ? e.className : ''; if (cl) s += '.' + cl.trim().split(/\s+/).slice(0, 2).join('.'); return s; };
    const bad = [];
    const textEls = root => { const out = []; if (FIELD_RE.test(root.tagName)) { out.push(root); return out; } const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let t; while ((t = tw.nextNode()) && out.length < 10) { if (!t.data.trim()) continue; const p = t.parentElement; if (p && out.indexOf(p) < 0 && !/^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(p.tagName)) out.push(p); } return out; };
    const check = (el, why) => {
        if (!el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        const cs = getComputedStyle(el);
        if (cs.visibility !== 'visible' || parseFloat(cs.opacity) < 0.1) return;
        // The text fill shows over `color` unless it's transparent (black
        // is rgb(0, 0, 0), not transparent: a regex on ", 0)" misread it).
        const fill = parse(cs.webkitTextFillColor);
        let ink = fill && fill[3] >= 0.3 ? fill : parse(cs.color);
        if (!ink || ink[3] < 0.3) return;
        const f = fillOf(el);
        const lowC = contrast(ink, f);
        if ((darkTheme && lum(f) > 0.5 && lum(ink) > 0.5) || lowC < 3) {
            // Diagnosis: Aura's inline text color on the text (`inl`), and
            // the element painting the fill with whether its fill is inline.
            const inkBy = []; for (let n = el, d = 0; n && d < 6; n = up(n), d++) { if (n.nodeType === 1 && n.style && n.style.getPropertyPriority('color') === 'important') { inkBy.push(d); break; } }
            bad.push({ el: describe(el), why, fill: 'rgb(' + f.slice(0, 3).join(', ') + ')', ink: 'rgb(' + ink.slice(0, 3).join(', ') + ')', cr: Math.round(lowC * 10) / 10,
                inl: inkBy.length ? inkBy[0] : -1, by: fillBy ? describe(fillBy) + (fillBy.style && fillBy.style.getPropertyValue('background-color') ? ' [inline]' : '') : 'root' });
        }
    };
    const covered = (field) => {
        const cs = getComputedStyle(field);
        const f = insetFill(cs) || parse(cs.backgroundColor);
        if (!f || f[3] < 0.5 || !themed || contrast(f, rootBg) < 1.5) return;
        const a = field.getBoundingClientRect();
        const labels = Array.from(field.labels || []).concat(Array.from(field.parentElement ? field.parentElement.children : []).filter(x => x !== field));
        for (const l of labels) for (const t of textEls(l)) { const b = t.getBoundingClientRect(); if (a.top < b.bottom - 2 && a.bottom > b.top + 2 && a.left < b.right && a.right > b.left) { bad.push({ el: describe(field), why: 'label covered', fill: 'rgb(' + f.slice(0, 3).join(', ') + ')' }); return; } }
    };
    const around = e => [e, e.previousElementSibling, e.nextElementSibling].filter(Boolean);
    if (scope === 'forced') {
        document.querySelectorAll('[data-s23-st]').forEach(t => around(t).forEach(n => textEls(n).forEach(x => check(x, 'forced'))));
    } else {
        const f = (window.__s23fields || [])[scope];
        if (f) {
            check(f, 'focus');
            covered(f);
            const chain = [];
            for (let n = up(f), d = 0; n && d < 3 && n !== document.body; n = up(n), d++) chain.push(n);
            chain.concat(Array.from(f.labels || [])).forEach(n => textEls(n).forEach(x => { if (x !== f) check(x, 'focus-within'); }));
        }
    }
    return bad;
}

async function stateFailures(page, cdp) {
    const P = { MAX_TARGETS, MAX_FIELDS };
    const info = await page.evaluate(collectInPage, P);
    const bad = [];
    let forced = 0, restFails = 0;
    if (cdp && info.targets) {
        try {
            await cdp.send('DOM.enable');
            await cdp.send('CSS.enable');
            const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
            const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-s23-st]' });
            // What already fails at rest is the page's readability (the
            // READABLE and text-over-text checks), not a state's.
            const rest = new Set((await page.evaluate(checkInPage, 'forced')).map(b => b.el));
            for (const id of nodeIds) { await cdp.send('CSS.forcePseudoState', { nodeId: id, forcedPseudoClasses: FORCED }).catch(() => {}); forced++; }
            await page.waitForTimeout(SETTLE_MS);
            const inState = await page.evaluate(checkInPage, 'forced');
            restFails = inState.filter(b => rest.has(b.el)).length;
            bad.push(...inState.filter(b => !rest.has(b.el)));
            for (const id of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId: id, forcedPseudoClasses: [] }).catch(() => {});
        } catch (e) { info.cdpError = String(e.message).slice(0, 80); }
    }
    for (let i = 0; i < info.fields; i++) {
        // As for forced states: what fails before the focus is the page's
        // (Polygon's newsletter text, white on its image backdrop).
        await page.evaluate(i => { const f = window.__s23fields[i]; f.scrollIntoView({ block: 'center' }); }, i).catch(() => {});
        await page.waitForTimeout(150);
        const before = new Set((await page.evaluate(checkInPage, i).catch(() => [])).map(b => b.el));
        await page.evaluate(i => { const f = window.__s23fields[i]; f.focus(); }, i).catch(() => {});
        await page.waitForTimeout(SETTLE_MS);
        const inFocus = await page.evaluate(checkInPage, i).catch(() => []);
        restFails += inFocus.filter(b => before.has(b.el)).length;
        bad.push(...inFocus.filter(b => !before.has(b.el)));
        await page.evaluate(i => { const f = window.__s23fields[i]; if (f) f.blur(); }, i).catch(() => {});
    }
    await page.evaluate(() => { document.querySelectorAll('[data-s23-st]').forEach(e => e.removeAttribute('data-s23-st')); }).catch(() => {});
    // one finding per element and reason
    const uniq = [];
    bad.forEach(b => { if (!uniq.some(u => u.el === b.el && u.why === b.why)) uniq.push(b); });
    return { n: uniq.length, items: uniq.slice(0, 10), rules: info.rules, unreadable: info.unreadable, targets: info.targets, forced, restFails, fields: info.fields, cdpError: info.cdpError };
}

module.exports = { stateFailures };
