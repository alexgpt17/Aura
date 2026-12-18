// See-through covering layers (Session 22, SEE-1), read from screenshot
// pixels because computed styles can't say what shows behind a layer (a
// frosted fill, a blend, a stripped backdrop-filter all read differently on
// screen than in getComputedStyle).
//
// Layers: fixed and sticky boxes, open ARIA overlays and covering absolute
// sheets (z-index, a quarter of the screen), outermost only, with visible
// text. Shot A is the page as it is. Shot B hides everything outside the
// layers (`visibility: hidden`: no layout change; the root background
// stays). Inside the line boxes of each layer's own text, A and B differ
// only where page content (text, images) shows through the layer. A layer
// is see-through when over SEE_MIN_FRAC of those pixels (and at least
// SEE_MIN_PX) have an edge in A at least SEE_DIFF stronger than in B: page
// detail. A frosted layer blurs the page's edges away, and a translucent
// tint over the plain root has none.
//
// The style goes in through adoptedStyleSheets and the marks are an
// attribute the engine doesn't observe, so the engine sees no mutation
// between the two shots.
const SEE_DIFF = 48;
const SEE_MIN_PX = 40;
const SEE_MIN_FRAC = 0.03;

function prepareInPage() {
    const vw = innerWidth, vh = innerHeight;
    const cands = [];
    const body = document.body;
    if (!body) return [];
    const all = body.getElementsByTagName('*');
    const OVERLAY = 'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"]';
    for (let i = 0; i < all.length && cands.length < 24; i++) {
        const el = all[i];
        if (cands.some(c => c.contains(el))) continue;
        const cs = getComputedStyle(el);
        const pos = cs.position;
        let take = pos === 'fixed' || pos === 'sticky';
        let r = null;
        if (!take && (pos === 'absolute' || el.matches(OVERLAY))) {
            r = el.getBoundingClientRect();
            const area = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
            take = el.matches(OVERLAY) ? area >= 4000 : (parseInt(cs.zIndex, 10) >= 1 && area >= vw * vh * 0.25);
        }
        if (!take || cs.display === 'none' || cs.visibility !== 'visible' || parseFloat(cs.opacity) === 0) continue;
        r = r || el.getBoundingClientRect();
        if (r.width * r.height < 1500 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
        cands.push(el);
    }
    const out = [];
    cands.forEach((el, idx) => {
        const rects = [];
        const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let t;
        while ((t = tw.nextNode()) && rects.length < 60) {
            if (!t.data.trim()) continue;
            const p = t.parentElement;
            if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(p.tagName)) continue;
            const pcs = getComputedStyle(p);
            if (pcs.visibility !== 'visible') continue;
            // Ink: transparent text (a full-card link's) isn't an item.
            const ink = (pcs.webkitTextFillColor || pcs.color).match(/[\d.]+/g);
            if (ink && ink.length > 3 && parseFloat(ink[3]) < 0.2) continue;
            // Opacity, and the boxes that clip it (a closed menu's items
            // past its overflow: hidden edge aren't drawn).
            let op = 1;
            let clip = [0, 0, vw, vh];
            for (let n = p; n && n !== el.parentElement; n = n.parentElement) {
                const ncs = getComputedStyle(n);
                op *= parseFloat(ncs.opacity);
                if (ncs.overflowX !== 'visible' || ncs.overflowY !== 'visible' || ncs.clipPath !== 'none') {
                    const b = n.getBoundingClientRect();
                    clip = [Math.max(clip[0], b.left), Math.max(clip[1], b.top), Math.min(clip[2], b.right), Math.min(clip[3], b.bottom)];
                }
            }
            if (op < 0.2) continue;
            const rg = document.createRange();
            rg.selectNodeContents(t);
            for (const q of rg.getClientRects()) {
                const x0 = Math.max(clip[0], Math.floor(q.left - 3)), y0 = Math.max(clip[1], Math.floor(q.top - 2));
                const x1 = Math.min(clip[2], Math.ceil(q.right + 3)), y1 = Math.min(clip[3], Math.ceil(q.bottom + 2));
                if (x1 - x0 < 4 || y1 - y0 < 4) continue;
                // Something stacked over the layer here (MUI's cookie card
                // over the bottom of its suggestions) isn't seen through
                // it: a box whose top element is outside the layer at any
                // of three points along its middle isn't counted.
                const my = (y0 + y1) / 2;
                let covered = false;
                for (const fx of [0.2, 0.5, 0.8]) {
                    const top = document.elementFromPoint(x0 + (x1 - x0) * fx, my);
                    if (top && !el.contains(top)) { covered = true; break; }
                }
                if (!covered) rects.push([x0, y0, x1, y1]);
            }
        }
        if (!rects.length) return;
        el.setAttribute('data-harness-xray', String(idx));
        out.push({ idx, el: window.__AH && window.__AH.describeNode ? window.__AH.describeNode(el) : el.tagName.toLowerCase(), rects });
    });
    if (out.length) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('body *:not([data-harness-xray]):not([data-harness-xray] *) { visibility: hidden !important; transition-duration: 0s !important; transition-delay: 0s !important; } [data-harness-xray], :focus { visibility: visible !important; }');
        window.__harnessXraySheet = sheet;
    }
    return out;
}

async function compareInPage([a, b, layers, diff, a2]) {
    const decode = async s => {
        const bin = atob(s);
        const u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const bmp = await createImageBitmap(new Blob([u], { type: 'image/png' }));
        const c = new OffscreenCanvas(bmp.width, bmp.height);
        const cx = c.getContext('2d');
        cx.drawImage(bmp, 0, 0);
        return { w: bmp.width, h: bmp.height, d: cx.getImageData(0, 0, bmp.width, bmp.height).data };
    };
    const A = await decode(a), B = await decode(b), A2 = await decode(a2);
    const edge = (I, x, y) => {
        const i = (y * I.w + x) * 4, r = i + 4, d = i + I.w * 4;
        let m = 0;
        for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(I.d[i + c] - I.d[r + c]), Math.abs(I.d[i + c] - I.d[d + c]));
        return m;
    };
    const sx = A.w / innerWidth;
    return layers.map(L => {
        let px = 0, n = 0;
        const seen = new Set();
        for (const [x0, y0, x1, y1] of L.rects) {
            for (let y = Math.floor(y0 * sx); y < Math.min(A.h, Math.ceil(y1 * sx)); y++) {
                for (let x = Math.floor(x0 * sx); x < Math.min(A.w, Math.ceil(x1 * sx)); x++) {
                    const k = y * A.w + x;
                    if (seen.has(k)) continue;
                    seen.add(k);
                    n++;
                    if (x + 1 >= A.w || y + 1 >= A.h) continue;
                    // Detail in A that B doesn't have: the page's edges
                    // (text, photo detail) through the layer. A blur
                    // removes them; a tint or a flat fill has none.
                    const i = k * 4;
                    if (Math.abs(A.d[i] - A2.d[i]) + Math.abs(A.d[i + 1] - A2.d[i + 1]) + Math.abs(A.d[i + 2] - A2.d[i + 2]) > 24) continue;
                    if (edge(A, x, y) - edge(B, x, y) > diff) px++;
                }
            }
        }
        return { el: L.el, px, n, frac: n ? Math.round(px / n * 1000) / 1000 : 0 };
    });
}

async function seeThroughLayers(page) {
    let layers = await page.evaluate(prepareInPage);
    if (!layers.length) return { seeThrough: 0, seeThroughItems: [], layers: 0 };
    const raf2 = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    let a, b;
    try {
        a = (await page.screenshot({ scale: 'css', type: 'png' })).toString('base64');
        await page.evaluate(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.concat([window.__harnessXraySheet]); });
        await raf2();
        b = (await page.screenshot({ scale: 'css', type: 'png' })).toString('base64');
        // A layer gone in B isn't measured: hiding the page closed it (a
        // suggestions list that closes when its field is hidden, Session
        // 22: MUI's; the focused field now stays visible too).
        const kept = await page.evaluate(() => Array.from(document.querySelectorAll('[data-harness-xray]')).filter(e => e.getClientRects().length && getComputedStyle(e).visibility === 'visible').map(e => +e.getAttribute('data-harness-xray')));
        layers = layers.filter(L => kept.includes(L.idx));
    } finally {
        await page.evaluate(() => {
            const s = window.__harnessXraySheet;
            if (s) document.adoptedStyleSheets = document.adoptedStyleSheets.filter(x => x !== s);
            document.querySelectorAll('[data-harness-xray]').forEach(e => e.removeAttribute('data-harness-xray'));
        }).catch(() => {});
    }
    // A2: the page again after B. Only pixels that A and A2 agree on count
    // (a carousel or video moving between the shots isn't the layer's).
    await raf2();
    const a2 = (await page.screenshot({ scale: 'css', type: 'png' })).toString('base64');
    const res = await page.evaluate(compareInPage, [a, b, layers, SEE_DIFF, a2]);
    const items = res.filter(r => r.px >= SEE_MIN_PX && r.frac >= SEE_MIN_FRAC);
    return { seeThrough: items.length, seeThroughItems: items.slice(0, 8), layers: layers.length, all: res.slice(0, 12) };
}

module.exports = { seeThroughLayers };
