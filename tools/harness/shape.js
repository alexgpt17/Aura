// Controls that lost their shape (Session 24, BL-3), read from screenshot
// pixels: what the user sees, whichever element, sheet or inline style
// paints the control.
//
// Each visible control on screen (a button, a link with a box, a
// [role=button], a submit input, or a clickable rounded box with a fill;
// since Session 25 also each text field, select and textarea) is sampled
// in three rings: just inside its edges (`inner`, away from
// its label), on its edge (`edge`, a border) and just outside it
// (`outer`, what it sits on). Each ring's color is the mode of its
// samples. A control has a shape when its inner ring stands apart from
// the outer (CIE76 ΔE >= FILL_DE) or its edge does (>= EDGE_DE).
//
// The detector itself only records; corpus.js compares the same control
// (by tag, id, classes, label and order) with theming off and on, in the
// same state:
//   lost        theming off its fill stood apart from what was around it,
//               theming on it has no shape (no fill apart, no border);
//   outline     theming off it had only a border, theming on none shows;
//   neutralized theming off its fill was chromatic (C* >= CHROMA_MIN),
//               theming on it's neutral (C* < NEUTRAL_MAX), ranked by the
//               chroma lost. Some are by design (neutral states, Aura's
//               state shade), so these are listed, not gated.
const FILL_DE = 5;
const EDGE_DE = 8;
const CHROMA_MIN = 30;
const NEUTRAL_MAX = 10;
const MAX_CONTROLS = 160;

// shot: a screenshot (base64 PNG, CSS scale) already taken in this state.
async function controlShapes(page, shot) {
    const t0 = Date.now();
    if (!shot) shot = (await page.screenshot({ scale: 'css', type: 'png' })).toString('base64');
    const shotMs = Date.now() - t0;
    const res = await page.evaluate(async ([b64, P]) => {
        const T = { start: performance.now() };
        const why = {};
        const skip = k => { why[k] = (why[k] || 0) + 1; };
        const u = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
        const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
        const cv = new OffscreenCanvas(bmp.width, bmp.height);
        const cx = cv.getContext('2d');
        cx.drawImage(bmp, 0, 0);
        const W = bmp.width, Hh = bmp.height, d = cx.getImageData(0, 0, W, Hh).data;
        const px = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= Hh) return null; const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
        const mode = list => {
            const bins = new Map();
            for (const c of list) { if (!c) continue; const k = (c[0] >> 3) + ',' + (c[1] >> 3) + ',' + (c[2] >> 3); const b = bins.get(k); if (b) { b.n++; b.s[0] += c[0]; b.s[1] += c[1]; b.s[2] += c[2]; } else bins.set(k, { n: 1, s: [c[0], c[1], c[2]] }); }
            let best = null;
            for (const b of bins.values()) if (!best || b.n > best.n) best = b;
            return best ? { c: best.s.map(v => Math.round(v / best.n)), share: best.n / list.filter(Boolean).length } : null;
        };
        const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        const lab = c => {
            const R = lin(c[0]), G = lin(c[1]), B = lin(c[2]);
            const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
            const f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
            return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
        };
        const dE = (a, b) => { const x = lab(a), y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
        const chroma = c => { const l = lab(c); return Math.hypot(l[1], l[2]); };
        // Samples along a rectangle's four sides at `off` px outside (> 0)
        // or inside (< 0) its edges, kept clear of rounded corners.
        // sides: 'tb' only the top and bottom sides (a wide control's
        // surround: its ends can touch the edge of its sheet).
        const ring = (r, off, rad, sides) => {
            const out = [];
            const x0 = r.left - off, x1 = r.right - 1 + off, y0 = r.top - off, y1 = r.bottom - 1 + off;
            const ix = Math.max(0, Math.min(rad, r.width / 2)), iy = Math.max(0, Math.min(rad, r.height / 2));
            const n = 10;
            for (let i = 0; i <= n; i++) {
                const x = r.left + ix + (r.width - 1 - 2 * ix) * i / n;
                const y = r.top + iy + (r.height - 1 - 2 * iy) * i / n;
                out.push(px(x, y0), px(x, y1));
                if (sides !== 'tb') out.push(px(x0, y), px(x1, y));
            }
            return out;
        };
        // The three rings of a box, and whether its fill or its edge (a
        // border inside, a ring outside: box-shadow 0 0 0 1px) stands apart
        // from what's around it. A wide box's surround and outside ring are
        // read on its top and bottom.
        const shapeOf = (r, rad) => {
            const wide = r.width >= 2.5 * r.height ? 'tb' : '';
            const inner = mode(ring(r, -3 - rad * 0.3, rad)), outer = mode(ring(r, 4, 0, wide)), edge = mode(ring(r, -0.4, rad));
            const ringOut = mode(ring(r, 0.6, rad, wide));
            if (!inner || !outer || !edge) return null;
            const fillDE = dE(inner.c, outer.c);
            const edged = (dE(edge.c, outer.c) >= P.EDGE_DE && edge.share >= 0.4) || (!!ringOut && ringOut.share >= 0.4 && dE(ringOut.c, outer.c) >= P.EDGE_DE);
            return { inner, outer, edge, ringOut, fillDE, edged };
        };
        const vw = innerWidth, vh = innerHeight;
        const seen = new Set();
        const cands = [];
        // Session 25: text fields too (Walmart's white search pill in its
        // blue header, shaped by its fill alone).
        const ctrlSel = 'button, a[href], [role="button"], input[type="submit"], input[type="button"], summary, textarea, select, input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="tel"], input[type="url"], input[type="number"], input[type="password"], input[type="date"]';
        const walk = root => {
            root.querySelectorAll(ctrlSel).forEach(e => { if (!seen.has(e)) { seen.add(e); cands.push(e); } });
            // A clickable rounded box with a fill (no control markup).
            root.querySelectorAll('div, span, li').forEach(e => {
                if (seen.has(e) || cands.length > 4 * P.MAX_CONTROLS) return;
                const r = e.getBoundingClientRect();
                if (r.height < 16 || r.height > 96 || r.width < 24 || r.bottom <= 0 || r.top >= vh) return;
                const cs = getComputedStyle(e);
                if (cs.cursor !== 'pointer' || !(parseFloat(cs.borderTopLeftRadius) > 0)) return;
                const m = String(cs.backgroundColor).match(/rgba?\(([^)]+)\)/);
                const a = m ? (m[1].split(/[ ,/]+/).filter(Boolean).map(Number)[3] ?? 1) : 0;
                if (a < 0.9) return;
                if (e.parentElement && e.parentElement.closest(ctrlSel)) return;
                seen.add(e); cands.push(e);
            });
            root.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walk(e.shadowRoot); });
        };
        walk(document);
        T.walk = performance.now() - T.start;
        const label = e => ((e.innerText || e.value || e.getAttribute('aria-label') || '') + '').replace(/\s+/g, ' ').trim().slice(0, 24);
        const keyCount = new Map();
        const items = [];
        for (const e of cands) {
            if (items.length >= P.MAX_CONTROLS) break;
            let r;
            try { r = e.getBoundingClientRect(); } catch (err) { continue; }
            if (r.width < 24 || r.height < 16 || r.height > 96 || r.width > vw + 1) { skip('size'); continue; }
            if (r.left < 2 || r.top < 6 || r.right > vw - 2 || r.bottom > vh - 6) { skip('edge'); continue; }
            const cs = getComputedStyle(e);
            if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.5) { skip('hidden'); continue; }
            // An inline link in running text has no box of its own.
            if (e.tagName === 'A' && cs.display === 'inline' && !e.querySelector('div, span[class], img, svg')) { skip('inline'); continue; }
            // On top at its center (not under a sheet or a popup).
            const root = e.getRootNode();
            const hit = (root.elementFromPoint ? root : document).elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (!hit || !(hit === e || e.contains(hit) || (hit.closest && hit.closest(ctrlSel) === e))) { skip('covered'); continue; }
            // Media faces (a photo, a logo tile) aren't fills.
            let media = /url\(/.test(cs.backgroundImage);
            if (!media) for (const m of e.querySelectorAll('img, video, canvas, picture, svg')) { const mr = m.getBoundingClientRect(); if (mr.width * mr.height >= 0.3 * r.width * r.height) { media = true; break; } }
            if (media) { skip('media'); continue; }
            // A pill's radius is often 9999px: what shows is half its height.
            const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2);
            const sh = shapeOf(r, rad);
            if (!sh) continue;
            const { inner, outer, edge, ringOut, fillDE, edged } = sh;
            // The surround must be one color (not a photo, not a crowd).
            if (outer.share < 0.5) { skip('busy'); continue; }
            // Session 25: a clear control inside a face that has the shape
            // (an icon button at the end of a search shell, Best Buy's;
            // Google's microphone in its pill; a link in a same-size
            // rounded div, Wells Fargo's "Sign On") has the face's shape.
            let inFace = false;
            if (!(fillDE >= P.FILL_DE && inner.share >= 0.6) && !edged) {
                for (let a = e.parentElement, d = 0; a && d < 4 && !inFace; a = a.parentElement, d++) {
                    const ar = a.getBoundingClientRect();
                    if (ar.left > r.left + 1 || ar.top > r.top + 1 || ar.right < r.right - 1 || ar.bottom < r.bottom - 1) continue;
                    // About as tall as the control and not a bar across the
                    // screen (a header around its buttons isn't their face).
                    if (ar.height > r.height * 1.5 + 4 || ar.width >= vw - 4) break;
                    // One control's face (a field and its button at most):
                    // a floating tab bar of several (Coolmath's) is a
                    // surface, the layer rule's.
                    if (a.querySelectorAll('a[href], button, [role="button"], input, textarea').length > 2) break;
                    // A face paints: a fill, a border or a shadow of its own.
                    const acs = getComputedStyle(a);
                    const am = String(acs.backgroundColor).match(/rgba?\(([^)]+)\)/);
                    const aa = am ? (am[1].split(/[ ,/]+/).filter(Boolean).map(Number)[3] ?? 1) : 0;
                    if (!(aa >= 0.5) && acs.boxShadow === 'none' && !(parseFloat(acs.borderTopWidth) >= 1 && acs.borderTopStyle !== 'none')) continue;
                    const s2 = shapeOf(ar, Math.min(parseFloat(acs.borderTopLeftRadius) || 0, ar.height / 2));
                    inFace = !!s2 && s2.outer.share >= 0.5 && ((s2.fillDE >= P.FILL_DE && s2.inner.share >= 0.6) || s2.edged);
                }
            }
            // Session 25: whether the control paints a face of its own (its
            // fill, a pseudo fill, a border or shadow, a child covering
            // half of it, or a wrapper its size). A clear link on a bar
            // (GameFAQs' tabs on its masthead) "stands apart" only from
            // the bar's next stripe: that's the bar's, not a control face.
            const paints = n => {
                const ncs = n === e ? cs : getComputedStyle(n);
                const m = String(ncs.backgroundColor).match(/rgba?\(([^)]+)\)/) || String(ncs.backgroundColor).match(/color\(\S+ ([^)]+)\)/);
                const al = m ? (m[1].split(/[ ,/]+/).filter(Boolean).map(Number)[3] ?? 1) : 0;
                return al >= 0.04 || ncs.backgroundImage !== 'none' || ncs.boxShadow !== 'none' || (parseFloat(ncs.borderTopWidth) >= 1 && ncs.borderTopStyle !== 'none');
            };
            let own = paints(e);
            for (const p of ['::before', '::after']) {
                if (own) break;
                const ps = getComputedStyle(e, p);
                if (ps.content !== 'none' && ps.content !== 'normal' && ps.position === 'absolute' && (ps.backgroundColor !== 'rgba(0, 0, 0, 0)' || ps.backgroundImage !== 'none')) own = true;
            }
            if (!own) for (const c of e.querySelectorAll(':scope > *, :scope > * > *')) {
                const cr = c.getBoundingClientRect();
                if (cr.width * cr.height >= 0.5 * r.width * r.height && paints(c)) { own = true; break; }
            }
            if (!own) for (let a = e.parentElement, d = 0; a && d < 3; a = a.parentElement, d++) {
                const ar = a.getBoundingClientRect();
                if (ar.height > r.height * 1.5 + 4 || ar.width >= vw - 4) break;
                if (paints(a)) { own = true; break; }
            }
            const base = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' "' + label(e) + '"';
            const k = keyCount.get(base) || 0;
            keyCount.set(base, k + 1);
            items.push({
                key: base + '#' + k,
                at: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
                inner: inner.c, outer: outer.c, edge: edge.c, ringOut: ringOut && [ringOut.c, Math.round(ringOut.share * 100) / 100],
                fillApart: fillDE >= P.FILL_DE && inner.share >= 0.6,
                own,
                shape: (fillDE >= P.FILL_DE && inner.share >= 0.6) || edged || inFace,
                inFace,
                // Session 25: for triage, a control with no shape carries
                // its chain (fill, inline fill, Aura's marks).
                chain: (fillDE >= P.FILL_DE && inner.share >= 0.6) || edged || inFace ? undefined : (() => {
                    const out = [];
                    for (let n = e, d = 0; n && n.nodeType === 1 && d < 5; n = n.parentElement, d++) {
                        const ncs = getComputedStyle(n);
                        const marks = Array.from(n.attributes).filter(x => /^data-aura/.test(x.name)).map(x => x.name.slice(10)).join(',');
                        out.push(n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className.trim() ? '.' + n.className.trim().split(/\s+/)[0].slice(0, 24) : '') + ' ' + ncs.backgroundColor + ' ' + ncs.position + (n.style.backgroundColor ? ' inline:' + n.style.backgroundColor.slice(0, 24) : '') + (marks ? ' [' + marks + ']' : ''));
                    }
                    return out;
                })(),
                chroma: Math.round(chroma(inner.c)),
            });
        }
        T.all = performance.now() - T.start;
        return { n: items.length, items, cands: cands.length, why, ms: { walk: Math.round(T.walk), all: Math.round(T.all) } };
    }, [shot, { FILL_DE, EDGE_DE, MAX_CONTROLS }]);
    res.ms.shot = shotMs;
    return res;
}

// off / on: controlShapes() results for the same state of the same site.
function compareShapes(off, on) {
    const lost = [], outline = [], neutralized = [];
    if (!off || !on || !off.items || !on.items) return { lost, outline, neutralized, matched: 0 };
    const byKey = new Map(off.items.map(it => [it.key, it]));
    let matched = 0;
    for (const it of on.items) {
        const o = byKey.get(it.key);
        if (!o) continue;
        matched++;
        // A control with no face of its own theming off had nothing to lose.
        if (o.own === false) continue;
        if (!o.fillApart && o.shape && !it.shape) outline.push(it.key + ' edge ' + o.edge.join(',') + ' on ' + o.outer.join(',') + ' -> ' + it.edge.join(',') + ' on ' + it.outer.join(','));
        if (o.fillApart && !it.shape) lost.push(it.key + ' ' + o.inner.join(',') + ' on ' + o.outer.join(',') + ' -> ' + it.inner.join(',') + ' on ' + it.outer.join(','));
        if (o.fillApart && o.chroma >= CHROMA_MIN && it.chroma < NEUTRAL_MAX) neutralized.push([o.chroma - it.chroma, it.key + ' ' + o.inner.join(',') + ' -> ' + it.inner.join(',')]);
    }
    neutralized.sort((a, b) => b[0] - a[0]);
    return { lost, outline, neutralized: neutralized.map(x => x[1]), matched };
}

module.exports = { controlShapes, compareShapes };
