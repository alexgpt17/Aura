// Read-only phone-shaped DOM dump (Session 12).
//
// Paste into Claude in Chrome's JS tool, or run through Playwright:
//   await page.addScriptTag({ path: 'phone-dump.js' })   // or page.evaluate(src)
//   await page.evaluate(() => __auraDump.subtree('#suggestions2', { depth: 4 }))
//   await page.evaluate(() => __auraDump.timeline(['#a', '.b'], { ms: 3000 }))
//
// subtree(target, opts) → array of rows, one per element (depth-first, shadow
//   roots entered): tag/id/classes, role + ARIA state, inline style,
//   data-aura-* marks, rect, computed paint (bg, color, bg-image, mask,
//   border colors, position, z-index, opacity, visibility, display,
//   backdrop-filter) and the same for ::before / ::after when they render.
//   opts: depth (default 6), max (rows, default 400), all (include
//   elements with no paint, default false), text (N chars of own text, 0 =
//   off, the default, so it never records message content).
// timeline(targets, opts) → Promise of { muts, frames }: a MutationObserver
//   on the targets' common root (attributes, childList, subtree) plus one paint
//   sample of each target per animation frame, for opts.ms (default 3000).
//   Only changes are kept. Start it, then do the action (tap, focus, type).
//   targets: selectors (re-queried every frame, so re-mounted nodes count) or
//   elements.
// path(el) → the ancestor chain with the same paint fields (why a fill shows).
//
// Never writes to the page. URLs inside values are cut at '?' (Claude in Chrome
// refuses results with query strings) and long values are trimmed.
(function () {
    const PROPS = ['background-color', 'color', 'background-image', 'mask-image', '-webkit-mask-image',
        'position', 'z-index', 'opacity', 'visibility', 'display', 'backdrop-filter', '-webkit-backdrop-filter',
        'border-top-color', 'border-left-color', 'border-top-width', 'border-radius', 'box-shadow',
        'fill', 'transition-property', 'transform', 'overflow', 'clip-path', 'mix-blend-mode', 'filter'];
    const DEFAULTS = {
        'background-color': 'rgba(0, 0, 0, 0)', 'background-image': 'none', 'mask-image': 'none',
        '-webkit-mask-image': 'none', 'position': 'static', 'z-index': 'auto', 'opacity': '1',
        'visibility': 'visible', 'backdrop-filter': 'none', '-webkit-backdrop-filter': 'none',
        'border-top-width': '0px', 'border-radius': '0px', 'box-shadow': 'none', 'transition-property': 'all',
        'transform': 'none', 'overflow': 'visible', 'clip-path': 'none', 'mix-blend-mode': 'normal', 'filter': 'none',
    };
    const clean = (v, n = 140) => {
        if (v == null) return v;
        v = String(v).replace(/url\((['"]?)([^'")]*)\1\)/g, (m, q, u) => 'url(' + u.split('?')[0].slice(-60) + ')')
            .replace(/https?:\/\/[^\s"')]+/g, u => u.split('?')[0]);
        return v.length > n ? v.slice(0, n) + '…' : v;
    };
    const ARIA = ['role', 'aria-expanded', 'aria-selected', 'aria-current', 'aria-pressed', 'aria-checked',
        'aria-hidden', 'aria-modal', 'aria-disabled', 'disabled', 'hidden', 'inert', 'open', 'data-state', 'popover'];
    function paint(cs, isPseudo) {
        const o = {};
        for (const p of PROPS) {
            const v = cs.getPropertyValue(p);
            if (!v) continue;
            if (DEFAULTS[p] === v) continue;
            if (p === 'display' && !isPseudo && (v === 'block' || v === 'inline')) continue;
            if ((p === 'border-top-color' || p === 'border-left-color') && cs.getPropertyValue('border-top-width') === '0px' && cs.getPropertyValue('border-left-width') === '0px') continue;
            if (p === 'fill' && v === 'rgb(0, 0, 0)') continue;
            o[p] = clean(v);
        }
        return o;
    }
    function label(el) {
        let s = el.tagName.toLowerCase();
        if (el.id) s += '#' + el.id;
        const c = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
        if (c.trim()) s += '.' + c.trim().split(/\s+/).slice(0, 6).join('.');
        return clean(s, 120);
    }
    function hasPaint(p) {
        return ('background-color' in p) || ('background-image' in p) || ('mask-image' in p) || ('-webkit-mask-image' in p)
            || ('backdrop-filter' in p) || ('-webkit-backdrop-filter' in p) || ('box-shadow' in p) || ('border-top-color' in p);
    }
    function row(el, depth, opts) {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const o = { d: depth, el: label(el), rect: [r.x, r.y, r.width, r.height].map(Math.round).join(',') };
        const attrs = {};
        for (const a of ARIA) if (el.hasAttribute(a)) attrs[a] = clean(el.getAttribute(a), 30);
        for (const a of el.attributes) if (a.name.startsWith('data-aura')) attrs[a.name] = clean(a.value, 40);
        if (Object.keys(attrs).length) o.attrs = attrs;
        const inl = el.getAttribute('style');
        if (inl) o.inline = clean(inl, 220);
        o.cs = paint(cs, false);
        for (const pe of ['::before', '::after']) {
            const ps = getComputedStyle(el, pe);
            const content = ps.getPropertyValue('content');
            if (!content || content === 'none' || content === 'normal' || ps.getPropertyValue('display') === 'none') continue;
            const pp = paint(ps, true);
            if (hasPaint(pp)) o[pe] = Object.assign({ content: clean(content, 20) }, pp);
        }
        if (opts.text) {
            const t = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim();
            if (t) o.text = t.slice(0, opts.text);
        }
        if (el.shadowRoot) o.shadow = true;
        return o;
    }
    function resolve(target) {
        if (!target) return document.documentElement;
        if (typeof target !== 'string') return target;
        return deepQuery(target);
    }
    function deepQuery(sel, root = document) {
        const hit = root.querySelector(sel);
        if (hit) return hit;
        for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { const h = deepQuery(sel, el.shadowRoot); if (h) return h; }
        return null;
    }
    function subtree(target, opts = {}) {
        opts = Object.assign({ depth: 6, max: 400, all: false, text: 0 }, opts);
        const root = resolve(target);
        if (!root) return { error: 'no match: ' + target };
        const out = [];
        (function walk(el, d) {
            if (out.length >= opts.max) return;
            const o = row(el, d, opts);
            const keep = opts.all || d === 0 || hasPaint(o.cs) || o['::before'] || o['::after'] || o.attrs || o.inline
                || o.cs.position || o.cs.opacity || o.cs.visibility || o.cs.display === 'none';
            if (keep) out.push(o);
            if (d >= opts.depth || o.cs.display === 'none') return;
            const kids = [...(el.shadowRoot ? el.shadowRoot.children : []), ...el.children];
            for (const k of kids) if (k.tagName !== 'SCRIPT' && k.tagName !== 'STYLE' && k.tagName !== 'LINK') walk(k, d + 1);
        })(root, 0);
        return out;
    }
    function path(target) {
        let el = resolve(target);
        const out = [];
        while (el && el.nodeType === 1) {
            out.push(row(el, out.length, {}));
            el = el.parentElement || (el.getRootNode() && el.getRootNode().host) || null;
        }
        return out;
    }
    function sample(el) {
        if (!el) return null;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const marks = [...el.attributes].filter(a => a.name.startsWith('data-aura')).map(a => a.name.slice(10) + '=' + a.value).join(' ');
        return [cs.backgroundColor, clean(cs.backgroundImage, 60), cs.color, cs.opacity, cs.visibility, cs.display,
            [r.x, r.y, r.width, r.height].map(Math.round).join(','), marks, clean(el.getAttribute('style') || '', 120)].join(' | ');
    }
    function timeline(targets, opts = {}) {
        opts = Object.assign({ ms: 3000, root: null }, opts);
        targets = [].concat(targets);
        const t0 = performance.now();
        const muts = [];
        const frames = [];
        const last = {};
        const rootEl = resolve(opts.root) || document.documentElement;
        const mo = new MutationObserver(list => {
            const t = Math.round(performance.now() - t0);
            for (const m of list) {
                if (muts.length > 600) break;
                const tgt = m.target.nodeType === 1 ? label(m.target) : '#text';
                if (m.type === 'attributes') muts.push([t, 'attr', tgt, m.attributeName, clean(m.target.getAttribute && m.target.getAttribute(m.attributeName), 100)]);
                else if (m.type === 'childList') {
                    const add = [...m.addedNodes].filter(n => n.nodeType === 1).map(label);
                    const rem = [...m.removedNodes].filter(n => n.nodeType === 1).map(label);
                    if (add.length || rem.length) muts.push([t, 'child', tgt, add.slice(0, 5), rem.slice(0, 5)]);
                }
            }
        });
        mo.observe(rootEl, { attributes: true, childList: true, subtree: true });
        return new Promise(done => {
            (function tick() {
                const t = Math.round(performance.now() - t0);
                targets.forEach((tg, i) => {
                    const el = resolve(tg);
                    const s = el ? sample(el) : 'absent';
                    const key = typeof tg === 'string' ? tg : 'el' + i;
                    if (last[key] !== s) { frames.push([t, key, s]); last[key] = s; }
                });
                if (t < opts.ms) requestAnimationFrame(tick);
                else { mo.disconnect(); done({ muts, frames }); }
            })();
        });
    }
    window.__auraDump = { subtree, timeline, path, sample: t => sample(resolve(t)) };
    return 'ok';
})();
