// Fills in the site's own colors left on a themed page (Session 23, RD-2
// and R-6), read from screenshot pixels: what the user sees, whatever
// element, pseudo-element or shadow root paints it.
//
// The screenshot is cut into CELL x CELL cells; a cell is a fill when its
// pixels are near-uniform. A fill is the theme's when it lies on the line
// from the theme's background to its text (every shade Aura paints:
// surfaces, neutral state shades, borders). Cells under media (img, video,
// canvas, iframe, picture, url() backgrounds), logos and avatars are
// dropped. The rest are grouped into regions of one color: a neutral
// region of MIN_NEUTRAL_CELLS or more (Reddit's ⊕ mask in its page
// color: 2 x 3 cells), or a chromatic one shaped like a bar, a tall column
// or a panel (a community or brand color on a large surface; small
// chromatic regions are buttons, badges and meaning hues, which keep
// their color). Each region is mapped to what paints it at its center:
// the topmost element (or its ::before / ::after) whose computed fill is
// the region's color. A region whose painter can't be found (a gradient,
// a blend) is reported as unmapped and not counted.
//
// Theming off there is no theme: the detector returns 0 (the page is the
// site's own).
const CELL = 2;
const UNIFORM_MAX = 10;       // max channel spread inside a cell
const SAME_MAX = 12;          // max channel distance between cells of a region
const THEME_LINE_MAX = 6;     // max distance from the theme's bg-text line
const MIN_NEUTRAL_CELLS = 6;
const MIN_CHROMA = 24;
const PAINT_MAX = 8;          // painter's computed color vs the pixels

// shot: a screenshot (base64 PNG, CSS scale) already taken in this state.
async function siteColorFills(page, shot) {
    if (!shot) shot = (await page.screenshot({ scale: 'css', type: 'png' })).toString('base64');
    return page.evaluate(async ([b64, P]) => {
        const parse = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
        const root = document.documentElement;
        const theme = window.__AH_CONFIG && window.__AH_CONFIG.themeData && window.__AH_CONFIG.themeData.globalTheme;
        if (!window.__AH_CONFIG || !window.__AH_CONFIG.themed || !theme) return { n: 0, items: [], off: true };
        const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
        const bg = hex(theme.background), tx = hex(theme.text), link = hex(theme.link || theme.text);
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const dir = sub(tx, bg), dd = dot(dir, dir) || 1;
        const lightTheme = (0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2]) > 128;
        const onThemeLine = c => {
            const t = Math.max(0, Math.min(1, dot(sub(c, bg), dir) / dd));
            const p = [bg[0] + dir[0] * t, bg[1] + dir[1] * t, bg[2] + dir[2] * t];
            const d = Math.max(Math.abs(c[0] - p[0]), Math.abs(c[1] - p[1]), Math.abs(c[2] - p[2]));
            if (d <= P.THEME_LINE_MAX) return true;
            // A light theme's elevated surfaces: near-neutral and lighter
            // than its page (white cards on #f2f2f7).
            if (lightTheme && Math.max(...c) - Math.min(...c) <= 8 && c.every((v, i) => v >= bg[i] - 2)) return true;
            // the theme's link color and its tints (links as buttons)
            const dl = sub(link, bg), tl = Math.max(0, Math.min(1, dot(sub(c, bg), dl) / (dot(dl, dl) || 1)));
            return Math.max(...[0, 1, 2].map(i => Math.abs(c[i] - (bg[i] + dl[i] * tl)))) <= P.THEME_LINE_MAX;
        };
        const u = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
        const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
        const cv = new OffscreenCanvas(bmp.width, bmp.height);
        const cx = cv.getContext('2d');
        cx.drawImage(bmp, 0, 0);
        const W = bmp.width, Hh = bmp.height, d = cx.getImageData(0, 0, W, Hh).data;
        const cols = Math.floor(W / P.CELL), rows = Math.floor(Hh / P.CELL);
        // Media, logos, avatars: their cells are out.
        const masked = new Uint8Array(cols * rows);
        const mark = r => { for (let y = Math.max(0, Math.floor(r.top / P.CELL)); y <= Math.min(rows - 1, Math.floor((r.bottom - 1) / P.CELL)); y++) for (let x = Math.max(0, Math.floor(r.left / P.CELL)); x <= Math.min(cols - 1, Math.floor((r.right - 1) / P.CELL)); x++) masked[y * cols + x] = 1; };
        const walkMedia = (scope) => {
            scope.querySelectorAll('img, video, canvas, iframe, picture, object, embed, svg image, [class*="logo" i], [class*="avatar" i], [id*="logo" i], [aria-label*="logo" i]').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.height) mark(r); });
            scope.querySelectorAll('*').forEach(e => { if (e.shadowRoot) walkMedia(e.shadowRoot); });
        };
        walkMedia(document);
        // url() backgrounds: only elements on screen with one.
        document.querySelectorAll('body *').forEach(e => { const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight || r.width < 4) return; const bi = getComputedStyle(e).backgroundImage; if (bi && bi.indexOf('url(') >= 0) mark(r); });
        const cell = new Array(cols * rows);
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            if (masked[y * cols + x]) continue;
            let mn = [255, 255, 255], mx = [0, 0, 0], sum = [0, 0, 0], n = 0;
            for (let yy = 0; yy < P.CELL; yy++) for (let xx = 0; xx < P.CELL; xx++) {
                const i = ((y * P.CELL + yy) * W + (x * P.CELL + xx)) * 4;
                for (let k = 0; k < 3; k++) { const v = d[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; sum[k] += v; }
                n++;
            }
            if (Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) > P.UNIFORM_MAX) continue;
            const c = sum.map(v => Math.round(v / n));
            if (onThemeLine(c)) continue;
            cell[y * cols + x] = c;
        }
        // Regions of one color (4-connected).
        const seen = new Uint8Array(cols * rows);
        const regions = [];
        for (let i = 0; i < cell.length; i++) {
            if (!cell[i] || seen[i]) continue;
            const c0 = cell[i], q = [i], members = [];
            seen[i] = 1;
            while (q.length) {
                const j = q.pop(); members.push(j);
                const x = j % cols, y = (j - x) / cols;
                for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
                    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
                    const k = ny * cols + nx;
                    if (seen[k] || !cell[k]) continue;
                    const c = cell[k];
                    if (Math.max(Math.abs(c[0] - c0[0]), Math.abs(c[1] - c0[1]), Math.abs(c[2] - c0[2])) > P.SAME_MAX) continue;
                    seen[k] = 1; q.push(k);
                }
            }
            let x0 = cols, y0 = rows, x1 = 0, y1 = 0;
            members.forEach(j => { const x = j % cols, y = (j - x) / cols; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
            const w = (x1 - x0 + 1) * P.CELL, h = (y1 - y0 + 1) * P.CELL;
            const chroma = Math.max(...c0) - Math.min(...c0);
            const chromatic = chroma >= P.MIN_CHROMA;
            const big = (w >= innerWidth * 0.85 && h >= 24) || (h >= 120 && h >= w * 3) || members.length * P.CELL * P.CELL >= 60000;
            if (chromatic ? !big : members.length < P.MIN_NEUTRAL_CELLS) continue;
            // a member near the region's middle, for the painter lookup
            const mid = members[Math.floor(members.length / 2)];
            const mx = (mid % cols) * P.CELL + P.CELL / 2, my = Math.floor(mid / cols) * P.CELL + P.CELL / 2;
            regions.push({ c: c0, cells: members.length, box: [x0 * P.CELL, y0 * P.CELL, w, h], at: [mx, my], chromatic });
        }
        // What paints each region: the topmost element (shadow roots
        // pierced) or pseudo-element whose computed fill is its color.
        const CONTROL = 'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="link"], [role="switch"], [role="option"], [role="checkbox"], [role="radio"], [role="menuitem"]';
        const near = (a, b, t) => a && b && Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) <= t;
        const stackAt = (x, y) => { let els = document.elementsFromPoint(x, y); const out = []; for (const e of els) { out.push(e); if (e.shadowRoot && e.shadowRoot.elementsFromPoint) for (const s of e.shadowRoot.elementsFromPoint(x, y)) if (s !== e && out.indexOf(s) < 0) out.unshift(s); } return out; };
        const describe = (e, p) => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; const cl = typeof e.className === 'string' ? e.className : (e.getAttribute && e.getAttribute('class')) || ''; if (cl) s += '.' + cl.trim().split(/\s+/).slice(0, 2).join('.'); if (e.getRootNode() !== document) s = '›' + s; return s + (p || ''); };
        const items = [];
        let unmapped = 0;
        for (const r of regions) {
            let painter = null;
            for (const e of stackAt(r.at[0], r.at[1]).slice(0, 12)) {
                if (e === document.documentElement || e === document.body) break;
                const cs = getComputedStyle(e);
                // The painter's own computed color must be the pixels' (a
                // theme fill seen through a scrim is the theme's) and not a
                // theme shade itself. Opaque only: a translucent black over
                // the theme is a scrim (a sheet's backdrop), not a surface.
                const match = c => c && c[3] >= 0.95 && near(c, r.c, P.PAINT_MAX) && !onThemeLine(c);
                const own = parse(cs.backgroundColor);
                // Controls keep their own colors (a colored button, an
                // active tab): they're not surfaces in the site's color.
                if (e.matches && e.matches(CONTROL) && (match(own) || r.chromatic)) { painter = 'control'; break; }
                if (match(own)) { painter = describe(e); break; }
                const ins = (cs.boxShadow || '').match(/rgba?\([^)]*\)(?=[^,]*inset)/);
                if (ins && match(parse(ins[0]))) { painter = describe(e) + ' (inset)'; break; }
                for (const p of ['::before', '::after']) { const ps = getComputedStyle(e, p); if (ps.content === 'none') continue; if (match(parse(ps.backgroundColor))) { painter = describe(e, p); break; } }
                if (painter) break;
                const bc = parse(cs.borderTopColor);
                if (!r.chromatic && parseFloat(cs.borderTopWidth) >= 2 && match(bc)) { painter = describe(e) + ' (border)'; break; }
                // An opaque fill of another color on top: nothing under it shows.
                if (own && own[3] >= 0.95) break;
            }
            // Hit tests skip `pointer-events: none` (Reddit's ⊖ svg): any
            // element whose box holds the point, the last in tree order.
            if (!painter) {
                const x = r.at[0], y = r.at[1];
                let found = null;
                const scan = scope => { for (const e of scope.querySelectorAll('*')) {
                    if (e.shadowRoot) scan(e.shadowRoot);
                    const b = e.getBoundingClientRect();
                    if (x < b.left || x >= b.right || y < b.top || y >= b.bottom) continue;
                    const cs = getComputedStyle(e);
                    if (cs.visibility !== 'visible') continue;
                    const own = parse(cs.backgroundColor);
                    if (own && own[3] >= 0.95 && near(own, r.c, P.PAINT_MAX) && !onThemeLine(own)) found = describe(e);
                    else if (own && own[3] >= 0.95 && found) found = null;
                } };
                scan(document);
                painter = found;
            }
            if (painter === 'control') continue;
            if (!painter) { unmapped++; continue; }
            items.push({ el: painter, color: 'rgb(' + r.c.join(', ') + ')', box: r.box, cells: r.cells, kind: r.chromatic ? 'surface' : 'neutral' });
        }
        // One painter, one finding (a glyph splits a mask into regions).
        const uniq = [];
        items.forEach(it => { if (!uniq.some(u => u.el === it.el)) uniq.push(it); });
        return { n: uniq.length, items: uniq.slice(0, 12), unmapped, regions: regions.length };
    }, [shot, { CELL, UNIFORM_MAX, SAME_MAX, THEME_LINE_MAX, MIN_NEUTRAL_CELLS, MIN_CHROMA, PAINT_MAX }]);
}

module.exports = { siteColorFills };
