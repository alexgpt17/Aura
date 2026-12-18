// In-page probe for the Aura WebKit harness. Injected as the first init
// script in every frame (themed and unthemed runs alike, so its own overhead
// cancels out in comparisons). It:
//   - stubs the extension APIs the content scripts use (storage, runtime)
//   - provides timed setTimeout/setInterval/requestAnimationFrame/
//     MutationObserver wrappers that run.js passes into the Aura scripts as
//     shadowing parameters, so every task Aura schedules is timed, including
//     ones scheduled after an `await`
//   - implements the AuraDebug hook interface content.js calls (DBG?.x())
//   - records frames, keystroke→frame latency and mutation counts
// Everything lands in window.__AH, which run.js reads with page.evaluate.
// Config arrives as window.__AH_CONFIG (an earlier init script).
(function () {
    'use strict';
    if (window.__AH) return;
    var cfg = window.__AH_CONFIG || {};
    var isTop = window.top === window;
    var perf = performance;
    var now = function () { return perf.now(); };
    var origSetTimeout = window.setTimeout.bind(window);
    var origSetInterval = window.setInterval.bind(window);
    var origRaf = window.requestAnimationFrame.bind(window);
    var OrigMO = window.MutationObserver;

    var AH = {
        top: isTop,
        tasks: [],          // [start, dur, kind] — every Aura-scheduled task
        passes: [],         // {start, sync, end, root, elements}
        subPasses: {},      // name -> {n, ms, max}
        frames: [],         // rAF timestamps (top frame only)
        keys: [],           // {key, sendWall, handlerWall, evWall, frameWall}
        mutations: [],      // [t, siteCount, ownCount]
        marks: {},          // storageResolved, cssApplied, ...
        scrollPasses: 0,
        storageChanges: 0,
        errors: [],
        sets: null,
        depth: 0,
    };
    Object.defineProperty(window, '__AH', { value: AH, enumerable: false });

    // ---- timing wrappers -------------------------------------------------

    function timed(kind, fn) {
        if (typeof fn !== 'function') return fn;
        return function () {
            var t0 = now();
            AH.depth++;
            try {
                return fn.apply(this, arguments);
            } catch (e) {
                AH.errors.push(String(e && e.stack || e).slice(0, 400));
                throw e;
            } finally {
                AH.depth--;
                AH.tasks.push([t0, now() - t0, kind]);
            }
        };
    }

    AH.wrap = {
        setTimeout: function (fn, ms) {
            var rest = Array.prototype.slice.call(arguments, 2);
            return origSetTimeout.apply(null, [timed('timeout', fn), ms].concat(rest));
        },
        setInterval: function (fn, ms) {
            return origSetInterval(timed('interval', fn), ms);
        },
        requestAnimationFrame: function (fn) {
            return origRaf(timed('raf', fn));
        },
        MutationObserver: (function () {
            function AuraMO(cb) { return new OrigMO(timed('mutation', cb)); }
            AuraMO.prototype = OrigMO.prototype;
            return AuraMO;
        })(),
    };

    // Event listeners Aura registers (scroll/change/visibilitychange/...).
    // They're registered from code that ran after an await, so tag by stack:
    // Aura scripts carry a //# sourceURL=aura/<file>.
    var origAdd = EventTarget.prototype.addEventListener;
    var origRemove = EventTarget.prototype.removeEventListener;
    var listenerMap = new WeakMap();
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
        if (typeof fn === 'function' && cfg.themed) {
            var stack = '';
            try { stack = new Error().stack || ''; } catch (e) {}
            if (stack.indexOf('aura/') >= 0 && stack.indexOf('aura/probe') < 0) {
                var w = listenerMap.get(fn);
                if (!w) { w = timed('event:' + type, fn); listenerMap.set(fn, w); }
                return origAdd.call(this, type, w, opts);
            }
        }
        return origAdd.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
        var w = (typeof fn === 'function') && listenerMap.get(fn);
        return origRemove.call(this, type, w || fn, opts);
    };

    // ---- extension API stub --------------------------------------------

    // The switch scenario reloads with different storage: run.js leaves the
    // replacement theme data in sessionStorage (survives the reload, per tab).
    var tdOverride = null;
    try { tdOverride = sessionStorage.getItem('__AH_TD'); } catch (e) {}
    var startTd = tdOverride ? JSON.parse(tdOverride) : cfg.themeData;
    var storageData = startTd ? { tintThemeData: startTd } : {};
    var changeListeners = [];
    var STORAGE_DELAY_MS = typeof cfg.storageDelayMs === 'number' ? cfg.storageDelayMs : 5;
    AH.browser = {
        storage: {
            local: {
                get: function (key) {
                    return new Promise(function (resolve) {
                        origSetTimeout(function () {
                            var out = {};
                            if (typeof key === 'string') { if (key in storageData) out[key] = storageData[key]; }
                            else out = Object.assign({}, storageData);
                            resolve(JSON.parse(JSON.stringify(out)));
                        }, STORAGE_DELAY_MS);
                    });
                },
                set: function (obj) {
                    var changes = {};
                    Object.keys(obj).forEach(function (k) {
                        changes[k] = { oldValue: storageData[k], newValue: obj[k] };
                        storageData[k] = obj[k];
                    });
                    origSetTimeout(function () {
                        changeListeners.forEach(function (l) { try { l(changes, 'local'); } catch (e) {} });
                    }, 0);
                    return Promise.resolve();
                },
            },
            onChanged: { addListener: function (l) { changeListeners.push(l); } },
        },
        runtime: {
            lastError: null,
            sendMessage: function () { return Promise.resolve({ success: false }); },
            sendNativeMessage: function (app, msg, cb) {
                origSetTimeout(function () { if (cb) cb(null); }, 0);
            },
            onMessage: { addListener: function () {} },
        },
    };
    // Harness-only: swap theme data live (used for the theme-switch check).
    AH.setThemeData = function (td) { return AH.browser.storage.local.set({ tintThemeData: td }); };

    // Every surface that can carry a theme color (theme-switch check).
    // Sheet copies are identified by the --aura-bg they were built with.
    AH.surfaces = function () {
        var de = document.documentElement, b = document.body;
        var sheetBg = function (s) { var m = s && /--aura-bg:\s*([^;]+);/.exec(s.textContent || ''); return m ? m[1].trim() : (s ? '(no --aura-bg)' : null); };
        var tally = function (list) { var o = {}; list.forEach(function (v) { o[v] = (o[v] || 0) + 1; }); return o; };
        var shadowCopies = [];
        var walk = function (root) {
            var all = root.querySelectorAll('*');
            for (var i = 0; i < all.length; i++) {
                var sr = all[i].shadowRoot;
                if (!sr) continue;
                var s = sr.querySelector('style[data-aura-shadow]');
                shadowCopies.push(s ? sheetBg(s) : 'none');
                walk(sr);
            }
        };
        walk(document);
        var iframeCopies = [];
        Array.prototype.forEach.call(document.querySelectorAll('iframe'), function (f) {
            try { var d = f.contentDocument; iframeCopies.push(d ? sheetBg(d.querySelector('style[data-aura-iframe]')) || 'none' : 'x-origin'); } catch (e) { iframeCopies.push('x-origin'); }
        });
        var cs = getComputedStyle(de), before = getComputedStyle(de, '::before');
        var shield = document.getElementById('aura-early-shield');
        return {
            htmlBg: cs.backgroundColor,
            htmlBgImage: cs.backgroundImage === 'none' ? '' : cs.backgroundImage.slice(0, 60),
            colorScheme: cs.colorScheme,
            htmlInline: de.style.cssText.slice(0, 160),
            bodyBg: b ? getComputedStyle(b).backgroundColor : null,
            bodyInline: b ? b.style.cssText.slice(0, 160) : null,
            htmlBefore: before.content === 'none' ? '' : before.backgroundColor + ' ' + before.backgroundImage.slice(0, 40),
            themeColorMetas: Array.prototype.map.call(document.querySelectorAll('meta[name="theme-color"]'), function (m) {
                return (m.getAttribute('media') ? '[' + m.getAttribute('media') + '] ' : '') + m.getAttribute('content');
            }),
            shield: shield ? shield.textContent.slice(0, 120) : null,
            coreSheet: sheetBg(document.getElementById('aura-core-engine')),
            splitLayer: !!document.getElementById('aura-split-bg'),
            pseudoSheet: !!document.getElementById('aura-pseudo-overrides'),
            shadowCopies: tally(shadowCopies),
            iframeCopies: tally(iframeCopies),
            cache: (function () { try { return localStorage.getItem('__aura'); } catch (e) { return 'throws'; } })(),
            colorMode: de.getAttribute('data-color-mode'),
            // Elements carrying an Aura inline paint (light DOM).
            auraInline: document.querySelectorAll('[style*="--aura"]').length,
        };
    };

    // What Safari can tint its status bar / toolbar from: the theme-color
    // metas, the html/body (canvas) background, and every visible
    // fixed/sticky box touching the top or bottom edge of the viewport
    // (with its ::before/::after), each with its computed background.
    // Which of these Safari actually samples is phone-only.
    AH.tint = function () {
        var vh = window.innerHeight, out = { metas: [], html: '', body: '', top: [], bottom: [] };
        Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (m) {
            out.metas.push((m.id ? '#' + m.id + ' ' : '') + (m.getAttribute('media') ? '[' + m.getAttribute('media') + '] ' : '') + m.getAttribute('content'));
        });
        out.html = getComputedStyle(document.documentElement).backgroundColor;
        out.body = document.body ? getComputedStyle(document.body).backgroundColor : '';
        var paint = function (cs) { return cs.backgroundColor + (cs.backgroundImage !== 'none' ? ' ' + cs.backgroundImage.slice(0, 40) : ''); };
        var walk = function (root, prefix) {
            var all = root.querySelectorAll('*');
            for (var i = 0; i < all.length; i++) {
                var el = all[i], cs = getComputedStyle(el);
                if (el.shadowRoot) walk(el.shadowRoot, prefix + '›');
                if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
                if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                var r = el.getBoundingClientRect();
                if (r.width < 1 || r.height < 1) continue;
                var row = prefix + AH.describeNode(el) + ' ' + Math.round(r.top) + '..' + Math.round(r.bottom) + ': ' + paint(cs);
                ['::before', '::after'].forEach(function (p) {
                    var ps = getComputedStyle(el, p);
                    if (ps.content !== 'none' && ps.content !== 'normal') row += ' ' + p + ' ' + paint(ps);
                });
                if (r.top <= 1 && r.bottom > 0) out.top.push(row);
                if (r.bottom >= vh - 1 && r.top < vh) out.bottom.push(row);
            }
        };
        walk(document, '');
        return out;
    };

    // Mean color of the bottom strip of a screenshot (PNG as base64).
    AH.meanColor = function (b64) {
        return new Promise(function (resolve) {
            var img = new Image();
            img.onload = function () {
                var c = document.createElement('canvas');
                c.width = img.width; c.height = img.height;
                var g = c.getContext('2d');
                g.drawImage(img, 0, 0);
                var d = g.getImageData(0, 0, c.width, c.height).data, r = 0, gg = 0, bb = 0, n = d.length / 4;
                for (var i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; }
                resolve('rgb(' + Math.round(r / n) + ', ' + Math.round(gg / n) + ', ' + Math.round(bb / n) + ')');
            };
            img.onerror = function () { resolve(null); };
            img.src = 'data:image/png;base64,' + b64;
        });
    };

    // ---- AuraDebug-compatible hooks (content.js calls DBG?.x()) ----------

    function describeNode(el) {
        if (!el) return '-';
        if (el.nodeType === 11) return '#shadow-root(' + describeNode(el.host) + ')';
        if (el === document.documentElement) return 'html';
        if (el.nodeType !== 1) return String(el.nodeName || '?');
        var out = el.tagName.toLowerCase();
        if (el.id) out += '#' + el.id;
        var cls = typeof el.className === 'string' ? el.className.trim() : '';
        if (cls) out += '.' + cls.split(/\s+/).slice(0, 2).join('.');
        return out.length > 60 ? out.slice(0, 59) + '…' : out;
    }
    AH.describeNode = describeNode;

    function inAnySet(el) {
        var sets = AH.sets;
        if (!sets) return false;
        for (var name in sets) { var s = sets[name]; if (s && s.has && s.has(el)) return true; }
        return false;
    }
    function isOwnElement(el) {
        if (!el || el.nodeType !== 1) return false;
        if ((el.id || '').indexOf('aura-') === 0) return true;
        return !!(el.hasAttribute && (el.hasAttribute('data-aura-shadow') || el.hasAttribute('data-aura-iframe')));
    }
    function isOwnRecord(r) {
        if (r.type === 'attributes') {
            if (isOwnElement(r.target)) return true;
            return r.attributeName === 'style' && inAnySet(r.target);
        }
        if (r.type === 'childList') {
            var n = 0, own = 0, i;
            for (i = 0; i < r.addedNodes.length; i++) { n++; if (isOwnElement(r.addedNodes[i])) own++; }
            for (i = 0; i < r.removedNodes.length; i++) { n++; if (isOwnElement(r.removedNodes[i])) own++; }
            return n > 0 && own === n;
        }
        return false;
    }

    var curPass = null;
    window.AuraDebug = !isTop ? { enabled: false } : {
        enabled: true,
        registerEngine: function (opts) { AH.sets = (opts && opts.sets) || null; AH.explain = (opts && opts.explain) || null; },
        storageResolved: function () { if (AH.marks.storageResolved == null) AH.marks.storageResolved = now(); },
        cssApplied: function () { if (AH.marks.cssApplied == null) AH.marks.cssApplied = now(); },
        passStart: function (root) {
            curPass = { start: now(), sync: null, end: null, root: describeNode(root), elements: 0 };
            AH.passes.push(curPass);
        },
        passElements: function (n) { if (curPass) curPass.elements = n; },
        passSync: function () { if (curPass) curPass.sync = now() - curPass.start; },
        passEnd: function () { if (curPass) curPass.end = now(); },
        mutations: function (records) {
            var own = 0;
            for (var i = 0; i < records.length; i++) if (isOwnRecord(records[i])) own++;
            AH.mutations.push([now(), records.length - own, own]);
        },
        scrollPass: function () { AH.scrollPasses++; },
        storageChanged: function () { AH.storageChanges++; },
    };
    // run.js patches content.js's safePass to call this per sub-pass.
    AH.subPass = function (fn) {
        var name = AH.subPassName(fn);
        var t0 = now();
        try { return fn(); } finally {
            var d = now() - t0;
            var s = AH.subPasses[name] || (AH.subPasses[name] = { n: 0, ms: 0, max: 0, early: 0 });
            s.n++; s.ms += d; if (d > s.max) s.max = d;
        }
    };
    var nameCache = new Map();
    AH.subPassName = function (fn) {
        var src = String(fn);
        var hit = nameCache.get(src);
        if (hit) return hit;
        var m = /=>\s*([A-Za-z_$][\w$]*)/.exec(src);
        hit = m ? m[1] : '(inline step) ' + src.replace(/\s+/g, ' ').slice(6, 46);
        nameCache.set(src, hit);
        return hit;
    };
    AH.timeVisit = function (name, fn) {
        var t0 = now();
        try { return fn(); } finally {
            var d = now() - t0;
            var s = AH.subPasses['  · ' + name] || (AH.subPasses['  · ' + name] = { n: 0, ms: 0, max: 0, early: 0 });
            s.n++; s.ms += d; if (d > s.max) s.max = d;
        }
    };
    // Item steps ({ items, visit }) are timed per visit call, named
    // "items: <visit>" (Session 8c).
    AH.itemVisit = function (visit, el) {
        var name = 'items: ' + AH.subPassName(visit);
        var t0 = now();
        try { visit(el); } catch (e) {} finally {
            var d = now() - t0;
            var s = AH.subPasses[name] || (AH.subPasses[name] = { n: 0, ms: 0, max: 0, early: 0 });
            s.n++; s.ms += d;
            if (d > s.max) { s.max = d; s.maxAt = Math.round(t0); if (d > 20) s.maxEl = el.localName + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' kids' + el.childElementCount + ' desc' + el.getElementsByTagName('*').length; }
        }
    };

    if (!isTop) return;

    // ---- color timeline (6-1, opt-in: cfg.timeline) ------------------------
    // Every Aura inline-style write (element, property, Aura call chain) plus
    // the viewport's computed color/background sampled every 100 ms for the
    // first 6 s. run.js matches each late visible change to the write that
    // caused it. Stack capture per write is slow, so timing runs leave it off.
    if (cfg.timeline && cfg.themed) {
        AH.writes = [];
        AH.colorChanges = [];
        var declOwner = new WeakMap();
        [HTMLElement.prototype, SVGElement.prototype].forEach(function (proto) {
            var d = Object.getOwnPropertyDescriptor(proto, 'style') || Object.getOwnPropertyDescriptor(Element.prototype, 'style');
            if (!d || !d.get) return;
            Object.defineProperty(proto, 'style', {
                configurable: true, enumerable: d.enumerable, set: d.set,
                get: function () { var s = d.get.call(this); try { declOwner.set(s, this); } catch (e) {} return s; },
            });
        });
        var auraChain = function () {
            var st = '';
            try { st = new Error().stack || ''; } catch (e) {}
            var out = [];
            var re = /at (?:Object\.)?([\w$.]+) \(aura\/(?!probe)[\w.]+:\d+/g, m;
            while ((m = re.exec(st)) && out.length < 4) {
                if (/^(safePass|safeVisit|slice|runSteps|setProperty|removeProperty)$/.test(m[1])) continue;
                out.push(m[1]);
            }
            return out.length ? out.join('<') : null;
        };
        var CSD = CSSStyleDeclaration.prototype;
        ['setProperty', 'removeProperty'].forEach(function (name) {
            var orig = CSD[name];
            CSD[name] = function (prop) {
                var el = declOwner.get(this);
                if (el && AH.writes.length < 200000 && /color|background/.test(String(prop))) {
                    var chain = auraChain();
                    if (chain) AH.writes.push({ t: now(), el: el, prop: String(prop), chain: chain });
                }
                return orig.apply(this, arguments);
            };
        });
        var last = new Map();
        // What's on screen, from a 12 x 24 grid of points (elementsFromPoint
        // returns every element stacked at a point, so text, its card and
        // the bars above it are all sampled); open shadow roots are
        // pierced. A full-document scan every 100 ms delayed Aura's own
        // passes by seconds on big fixtures.
        var onScreen = function () {
            var set = new Set(), vh = innerHeight, vw = innerWidth;
            var add = function (root, x, y, depth) {
                var list = root.elementsFromPoint(x, y);
                for (var i = 0; i < list.length; i++) {
                    var el = list[i];
                    if (set.has(el)) continue;
                    set.add(el);
                    if (el.shadowRoot && depth < 4) add(el.shadowRoot, x, y, depth + 1);
                }
            };
            for (var gy = 0; gy < 24; gy++) for (var gx = 0; gx < 12; gx++) {
                try { add(document, (gx + 0.5) * vw / 12, (gy + 0.5) * vh / 24, 0); } catch (e) {}
            }
            return set;
        };
        var last = new Map();
        var sampleVisible = function () {
            var t = now();
            try {
                onScreen().forEach(function (el) {
                    if (el === document.documentElement) return;
                    var cs = getComputedStyle(el);
                    var v = cs.color + '|' + cs.backgroundColor;
                    var prev = last.get(el);
                    if (prev !== undefined && prev !== v) {
                        var root = el.getRootNode();
                        AH.colorChanges.push({ t: t, el: el, desc: (root !== document ? '›' : '') + describeNode(el), from: prev, to: v });
                    }
                    last.set(el, v);
                });
            } catch (e) {}
            if (t < 6000) origSetTimeout(sampleVisible, 100);
        };
        origSetTimeout(sampleVisible, 0);
        // Serializable summary for run.js: each change with the latest Aura
        // write on that element (or, for text color, an ancestor within 4
        // levels) at or before the sample that saw it.
        // Writes per Aura call chain (Session 8c: each write followed by a
        // read costs a style recalc).
        AH.writeCounts = function () {
            var o = {};
            AH.writes.forEach(function (w) { var k = w.chain.split('<').slice(0, 3).join('<') + ' ' + w.prop; o[k] = (o[k] || 0) + 1; });
            return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 25);
        };
        AH.timelineSummary = function () {
            var byEl = new Map();
            AH.writes.forEach(function (w) { var a = byEl.get(w.el); if (!a) byEl.set(w.el, a = []); a.push(w); });
            var cause = function (el, t, prop) {
                var hops = 0;
                for (var n = el; n && hops <= 4; n = n.parentElement || (n.parentNode && n.parentNode.host), hops++) {
                    var list = byEl.get(n);
                    if (list) for (var i = list.length - 1; i >= 0; i--) {
                        if (list[i].t <= t && (hops === 0 || list[i].prop === prop)) return { chain: list[i].chain, prop: list[i].prop, at: Math.round(list[i].t), hops: hops };
                    }
                    if (prop !== 'color') break;
                }
                return null;
            };
            return AH.colorChanges.map(function (c) {
                var colorChanged = c.from.split('|')[0] !== c.to.split('|')[0];
                return { t: Math.round(c.t), el: c.desc, from: c.from, to: c.to, cause: cause(c.el, c.t, colorChanged ? 'color' : 'background-color') };
            });
        };
    }

    // ---- bright flashes (Session 8b, Load-5; opt-in: cfg.flash) -----------
    // Every frame (rAF) from document start: a 9 x 18 grid of points
    // (elementsFromPoint, every stacked element, open shadow roots
    // pierced); an element whose own fill is bright (alpha >= .5, relative
    // luminance >= .6) is counted per frame. Transient = bright in at least
    // one frame and not bright in the last frame it was seen: on a dark
    // theme that's a white flash. Media is skipped. Slow (a few ms per
    // frame), so timing runs leave it off.
    if (cfg.flash && cfg.themed) {
        var lum = function (c) {
            var m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c) || /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?/.exec(c);
            if (!m) return null;
        var srgb = /^color/.test(c);
        var ch = [1, 2, 3].map(function (i) { var v = parseFloat(m[i]) / (srgb ? 1 : 255); return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return { a: m[4] == null ? 1 : parseFloat(m[4]), l: 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2] };
        };
        var SKIP = { IMG: 1, VIDEO: 1, CANVAS: 1, PICTURE: 1, SVG: 1, IFRAME: 1, HTML: 1 };
        var seen = new Map(); // el -> { frames, first, last, lastSeen, brightNow }
        AH.flashFrames = 0;
        AH.flashUntil = 30000;
        var flashFrame = function () {
            var t = now();
            var vh = innerHeight, vw = innerWidth, set = new Set();
            var add = function (root, x, y, depth) {
                var list = root.elementsFromPoint(x, y);
                for (var i = 0; i < list.length; i++) {
                    var el = list[i];
                    if (set.has(el)) continue;
                    set.add(el);
                    if (el.shadowRoot && depth < 4) add(el.shadowRoot, x, y, depth + 1);
                }
            };
            try {
                for (var gy = 0; gy < 18; gy++) for (var gx = 0; gx < 9; gx++) add(document, (gx + 0.5) * vw / 9, (gy + 0.5) * vh / 18, 0);
                set.forEach(function (el) {
                    if (SKIP[el.tagName] || el === document.body) return;
                    var cs = getComputedStyle(el);
                    if (cs.visibility === 'hidden' || cs.opacity === '0') return;
                    var c = lum(cs.backgroundColor);
                    var bright = !!(c && c.a >= 0.5 && c.l >= 0.6);
                    var rec = seen.get(el);
                    if (!rec) { if (!bright) { seen.set(el, { frames: 0, lastSeen: t, brightNow: false }); return; } rec = { frames: 0 }; seen.set(el, rec); }
                    if (bright) { rec.frames++; if (rec.first == null) rec.first = t; rec.last = t; }
                    rec.lastSeen = t;
                    rec.brightNow = bright;
                });
            } catch (e) {}
            AH.flashFrames++;
            if (t < AH.flashUntil) origRaf(afterFrame);
        };
        // Sampled right after each frame (rAF, then a message: it runs once
        // that frame's rAF callbacks, Aura's included, style and paint are
        // done), so it reads what the frame showed.
        var afterFrame = function () {
            var ch = new MessageChannel();
            ch.port1.onmessage = flashFrame;
            ch.port2.postMessage(0);
        };
        origRaf(afterFrame);
        AH.marks = [];
        AH.mark = function (name) { AH.marks.push([name, Math.round(now())]); };
        AH.flashSummary = function () {
            var out = [];
            seen.forEach(function (rec, el) {
                if (!rec.frames || rec.brightNow) return;
                var cs = getComputedStyle(el);
                var root = el.getRootNode();
                out.push({
                    el: (root !== document ? '›' : '') + describeNode(el),
                    first: Math.round(rec.first), last: Math.round(rec.last), frames: rec.frames,
                    transition: /background|all/.test(cs.transitionProperty) && parseFloat(cs.transitionDuration) > 0 ? cs.transitionProperty + ' ' + cs.transitionDuration : '',
                    auraInline: /background-color[^;]*!important/.test(el.getAttribute('style') || ''),
                    endBg: cs.backgroundColor,
                });
            });
            out.sort(function (a, b) { return a.first - b.first; });
            return { frames: AH.flashFrames, marks: AH.marks, transient: out.length, items: out.slice(0, 60) };
        };
    }

    // ---- text color helpers (text settle, late-insert sampler) -----------
    // Shared with the late-insert sampler below. Session 14: oklch()/lab()
    // and color(display-p3 …) (P3 emulation) go through a 1x1 canvas.
    var tCanvas = null;
    var tCanvasColor = function (c) {
        try {
            if (!tCanvas) { var cv = document.createElement('canvas'); cv.width = cv.height = 1; tCanvas = cv.getContext('2d', { willReadFrequently: true }); }
            tCanvas.clearRect(0, 0, 1, 1); tCanvas.fillStyle = '#000'; tCanvas.fillStyle = c; tCanvas.fillRect(0, 0, 1, 1);
            var d = tCanvas.getImageData(0, 0, 1, 1).data;
            return 'rgba(' + d[0] + ', ' + d[1] + ', ' + d[2] + ', ' + (d[3] / 255) + ')';
        } catch (e) { return null; }
    };
    var tLum = function (c) {
        if (c && /^(oklch|oklab|lab|lch|color\((?!srgb ))/.test(c)) c = tCanvasColor(c);
        var m = c && (/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c) || /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?/.exec(c));
        if (!m) return null;
        var srgb = /^color/.test(c);
        var ch = [1, 2, 3].map(function (i) { var v = parseFloat(m[i]) / (srgb ? 1 : 255); return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return { a: m[4] == null ? 1 : parseFloat(m[4]), l: 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2] };
    };
    var ownText = function (el) {
        for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.data)) return true;
        return false;
    };
    var fillBehind = function (el) {
        for (var n = el, d = 0; n && d < 40; d++) {
            if (n.nodeType === 1 && !/^url|gradient/.test(getComputedStyle(n).backgroundImage)) {
                var c = tLum(getComputedStyle(n).backgroundColor);
                if (c && c.a >= 0.5) return c.l;
            } else if (n.nodeType === 1) return null; // an image or gradient: unknown, skip
            n = n.parentElement || (n.parentNode && n.parentNode.host) || null;
        }
        var root = tLum(getComputedStyle(document.documentElement).backgroundColor);
        return root && root.a >= 0.5 ? root.l : 1;
    };
    var describeShort = function (el, cs) {
        return el.localName + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' ' + cs.color + ' "' + el.textContent.trim().slice(0, 24) + '"';
    };
    // ---- text settle (Session 8c, Load-6; opt-in: cfg.textSettle) ---------
    // "Some text stays black for 2-3 s on a dark theme": every 100 ms until
    // 8 s, the same 9 x 18 grid's topmost elements that hold their own text
    // are checked against the first opaque fill behind them (ancestors,
    // crossing shadow hosts). Low = contrast under 3:1. settledMs = the last
    // sample with more low elements than the final sample has (what's still
    // low at the end is the page's steady state, counted separately).
    // Session 18 (AMZ-7): cfg.readable samples the same grid after every
    // frame instead (time to readable first screen: readableMs, the last
    // frame with more low text than the end state). Same cost on every
    // engine compared.
    if ((cfg.textSettle || cfg.readable) && cfg.themed) {
        var samples = [];
        AH.textSettleSample = function () {
            var t = now(), low = 0, checked = 0, seenEls = new Set(), vw = innerWidth, vh = innerHeight, lowDesc = null;
            try {
                for (var gy = 0; gy < 18; gy++) for (var gx = 0; gx < 9; gx++) {
                    var el = document.elementFromPoint((gx + 0.5) * vw / 9, (gy + 0.5) * vh / 18);
                    while (el && el.shadowRoot) { var inner = el.shadowRoot.elementFromPoint((gx + 0.5) * vw / 9, (gy + 0.5) * vh / 18); if (!inner || inner === el) break; el = inner; }
                    if (!el || seenEls.has(el) || !ownText(el)) continue;
                    seenEls.add(el);
                    var cs = getComputedStyle(el);
                    if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.3) continue;
                    var fg = tLum(cs.color), bg = fillBehind(el);
                    if (!fg || bg == null) continue;
                    checked++;
                    var hi = Math.max(fg.l, bg), lo = Math.min(fg.l, bg);
                    if ((hi + 0.05) / (lo + 0.05) < 3) { low++; if (!lowDesc) lowDesc = el.localName + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + ' ' + cs.color + ' "' + el.textContent.trim().slice(0, 24) + '"'; }
                }
            } catch (e) {}
            samples.push(lowDesc ? [Math.round(t), low, checked, lowDesc] : [Math.round(t), low, checked]);
        };
        var textStopped = false;
        var textTick = function () { if (textStopped) return; AH.textSettleSample(); if (now() < 8000) origSetTimeout(textTick, 100); };
        if (cfg.readable) {
            // After the frame paints: a message task queued from rAF runs
            // after every rAF callback of that frame (Aura's included).
            var rch = new MessageChannel();
            var frameTick = function () { if (textStopped) return; AH.textSettleSample(); if (now() < 8000) origRaf(afterTextFrame); };
            var afterTextFrame = function () { rch.port2.postMessage(0); };
            rch.port1.onmessage = frameTick;
            origRaf(afterTextFrame);
        } else origSetTimeout(textTick, 100);
        AH.textSettleSummary = function () {
            textStopped = true;
            if (!samples.length) return null;
            var fin = samples[samples.length - 1][1], settled = 0, peak = 0;
            // lowMs: low elements x time (100 ms per sample), the exposure
            // to unreadable text, comparable even when the end state differs.
            var lowMs = 0;
            samples.forEach(function (s, i) { if (s[1] > fin) settled = s[0]; if (s[1] > peak) peak = s[1]; lowMs += s[1] * (cfg.readable ? (i ? s[0] - samples[i - 1][0] : s[0]) : 100); });
            return { settledMs: settled, readableMs: cfg.readable ? settled : undefined, finalLow: fin, peakLow: peak, lowMs: lowMs, samples: samples.length, trace: samples.filter(function (x, i) { return i === 0 || x[1] !== samples[i - 1][1]; }).slice(0, 30) };
        };
    }

    // ---- late-insert text (Session 14, LT-1; themed visual runs) --------
    // "New result cards show the site's dark text for 1-2 s while
    // scrolling." After the load event, every batch of added nodes that
    // holds text is followed: its text elements (own text, up to 200 per
    // batch, 80 batches per page) are checked against the first opaque fill
    // behind them in each of the next 12 animation frames and at 500, 1000
    // and 2000 ms. Low = rendered and under 3:1, counted on screen and
    // anywhere (cards inserted below the fold scroll in next). rAF runs
    // after the observer
    // callbacks of the inserting task, so frame 1 is the frame the insert
    // first paints in.
    if (cfg.themed && cfg.insertText) {
        var ins = [];
        var INS_FRAMES = 12, INS_TIMERS = [500, 1000, 2000];
        var insLow = function (els) {
            var low = 0, lowVis = 0, desc = null, vh = innerHeight;
            for (var i = 0; i < els.length; i++) {
                var el = els[i];
                if (!el.isConnected) continue;
                var r = el.getBoundingClientRect();
                if (!r.width || !r.height) continue;
                var cs = getComputedStyle(el);
                if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.3) continue;
                var fg = tLum(cs.color);
                if (!fg || fg.a < 0.3) continue; // invisible text (a shimmer label, a fade-in)
                var bg = fillBehind(el);
                if (bg == null) continue;
                var hi = Math.max(fg.l, bg), lo = Math.min(fg.l, bg);
                if ((hi + 0.05) / (lo + 0.05) >= 3) continue;
                low++;
                if (r.bottom > 0 && r.top < vh) lowVis++;
                if (!desc) desc = describeShort(el, cs);
            }
            return [low, lowVis, desc];
        };
        var insStart = function () {
            new OrigMO(function (recs) {
                if (ins.length >= 80) return;
                var els = [], seen = new Set(), tot = 0;
                for (var i = 0; i < recs.length; i++) {
                    var added = recs[i].addedNodes;
                    for (var k = 0; k < added.length; k++) {
                        var n = added[k];
                        if (n.nodeType === 1) tot += 1 + n.getElementsByTagName('*').length;
                        if (els.length >= 200) continue;
                        if (n.nodeType === 3) n = n.parentElement;
                        if (!n || n.nodeType !== 1 || /^(SCRIPT|STYLE|LINK|META|svg)$/.test(n.tagName) || (n.id || '').indexOf('aura-') === 0) continue;
                        var list = [n].concat(Array.prototype.slice.call(n.getElementsByTagName('*')));
                        for (var j = 0; j < list.length && els.length < 200; j++) {
                            var e = list[j];
                            if (seen.has(e) || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|OPTION)$/.test(e.tagName) || !ownText(e)) continue;
                            seen.add(e); els.push(e);
                        }
                    }
                }
                if (!els.length) return;
                var rec = { t: now(), n: els.length, tot: tot, frames: [], seen: [], timers: [], desc: null };
                ins.push(rec);
                var f = 0;
                var tick = function () {
                    var s = insLow(els);
                    rec.frames.push(s[0]);
                    rec.seen.push(s[1]);
                    if (s[0] && !rec.desc) rec.desc = s[2];
                    if (s[0]) rec.lastLow = now() - rec.t;
                    if (++f < INS_FRAMES) origRaf(tick);
                };
                origRaf(tick);
                INS_TIMERS.forEach(function (ms) {
                    origSetTimeout(function () { var s = insLow(els); rec.timers.push(s[0]); if (s[0]) { rec.lastLow = now() - rec.t; if (!rec.desc) rec.desc = s[2]; } }, ms);
                });
            }).observe(document.documentElement, { childList: true, subtree: true });
        };
        if (document.readyState === 'complete') insStart();
        else origAdd.call(window, 'load', insStart, { once: true });
        AH.insertTextPending = function () { return ins.length ? Math.max(0, 2100 - (now() - ins[ins.length - 1].t)) : 0; };
        AH.insertTextSummary = function () {
            // lowFrames: frames with low text on screen (what the insert
            // paints); offFrames: low text anywhere from frame 3 on (below
            // the fold, it must be done before it can be scrolled to).
            var lowFrames = 0, lowElFrames = 0, offFrames = 0, firstFrameLow = 0, lateLow = 0, settle = 0, worst = [];
            ins.forEach(function (r) {
                r.seen.forEach(function (v) { if (v) lowFrames++; lowElFrames += v; });
                r.frames.forEach(function (v, i) { if (v && i >= 2) offFrames++; });
                if (r.seen[0]) firstFrameLow++;
                if (r.timers.some(function (v) { return v; })) lateLow++;
                if (r.lastLow > settle) settle = r.lastLow;
                if (r.desc && worst.length < 6) worst.push(Math.round(r.t) + 'ms n' + r.n + '/' + r.tot + ' [' + r.seen.join(',') + ' / ' + r.frames.join(',') + '|' + r.timers.join(',') + '] ' + r.desc);
            });
            AH.insertTextRaw = ins.map(function (r) { return [Math.round(r.t), r.n, r.tot, r.seen.join(','), r.frames.join(','), r.timers.join(','), r.desc]; });
            return { inserts: ins.length, elements: ins.reduce(function (a, r) { return a + r.n; }, 0), lowFrames: lowFrames, lowElFrames: lowElFrames, offFrames: offFrames, firstFrameLow: firstFrameLow, lateLow: lateLow, settleMs: Math.round(settle), worst: worst };
        };
    }

    // ---- fast scroll (Session 19, SCR-1; AURA_HARNESS_FASTSCROLL) ------
    // "A fast flick leaves new content partly unthemed for ~2 s." While
    // run.js flicks ~3 screens per 150 ms, the 9 x 18 grid is read after
    // every frame: low = own text under 3:1 on the fill behind it; light =
    // on a dark theme, a point whose first opaque fill is light (L > 0.4;
    // images and gradients skipped). A frame with either is unthemed.
    if (cfg.fastScroll && cfg.themed) {
        var fsOn = false, fsRows = [], fsDark = false;
        var fsSample = function () {
            var low = 0, light = 0, seenEls = new Set(), seenFill = new Set(), vw = innerWidth, vh = innerHeight, desc = null;
            try {
                for (var gy = 0; gy < 18; gy++) for (var gx = 0; gx < 9; gx++) {
                    var x = (gx + 0.5) * vw / 9, y = (gy + 0.5) * vh / 18;
                    var el = document.elementFromPoint(x, y);
                    while (el && el.shadowRoot) { var inner = el.shadowRoot.elementFromPoint(x, y); if (!inner || inner === el) break; el = inner; }
                    if (!el || seenEls.has(el)) continue;
                    seenEls.add(el);
                    if (fsDark && !/^(IMG|VIDEO|CANVAS|PICTURE|svg|IFRAME)$/.test(el.tagName)) {
                        for (var n = el, d = 0; n && n.nodeType === 1 && d < 40; d++, n = n.parentElement) {
                            var ncs = getComputedStyle(n);
                            if (ncs.backgroundImage !== 'none') break;
                            var c = tLum(ncs.backgroundColor);
                            if (c && c.a >= 0.5) { var ch = /(\d+),\s*(\d+),\s*(\d+)/.exec(ncs.backgroundColor), neutral = ch && Math.max(+ch[1], +ch[2], +ch[3]) - Math.min(+ch[1], +ch[2], +ch[3]) < 24; if (c.l > 0.4 && neutral && !seenFill.has(n)) { seenFill.add(n); light++; if (!desc) desc = 'fill ' + describeShort(n, ncs); } break; }
                        }
                    }
                    if (!ownText(el)) continue;
                    var cs = getComputedStyle(el);
                    if (cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.3) continue;
                    var fg = tLum(cs.color), bg = fillBehind(el);
                    if (!fg || bg == null) continue;
                    var hi = Math.max(fg.l, bg), lo = Math.min(fg.l, bg);
                    if ((hi + 0.05) / (lo + 0.05) < 3) { low++; if (!desc || desc.indexOf('fill') === 0) desc = describeShort(el, cs); }
                }
            } catch (e) {}
            fsRows.push([Math.round(now()), low, light, desc]);
        };
        var fsCh = new MessageChannel();
        var fsAfter = function () { fsCh.port2.postMessage(0); };
        fsCh.port1.onmessage = function () { if (!fsOn) return; fsSample(); origRaf(fsAfter); };
        AH.fastScrollStart = function () {
            var bg = tLum(getComputedStyle(document.body || document.documentElement).backgroundColor) || tLum(getComputedStyle(document.documentElement).backgroundColor);
            fsDark = !!(bg && bg.a >= 0.5 && bg.l < 0.2);
            fsOn = true; fsRows = []; origRaf(fsAfter);
        };
        AH.fastScrollSummary = function (scrollEndMs) {
            fsOn = false;
            var bad = 0, low = 0, light = 0, after = 0, worst = [];
            fsRows.forEach(function (r) {
                if (r[1] || r[2]) { bad++; if (r[0] > scrollEndMs) after++; if (r[3] && worst.length < 6 && worst.indexOf(r[3]) < 0) worst.push(r[3]); }
                low += r[1]; light += r[2];
            });
            var last = fsRows[fsRows.length - 1];
            return { frames: fsRows.length, badFrames: bad, afterScrollBad: after, lowPts: low, lightPts: light, finalLow: last ? last[1] : 0, finalLight: last ? last[2] : 0, worst: worst };
        };
    }

    // ---- element watch (debug; AURA_HARNESS_WATCH=<exact text>) ----------
    // Logs [ms, color, nearest ancestor fill, inline style] for the first
    // element whose trimmed text is the given text, every 100 ms to 8 s and
    // on each change of its style attribute.
    if (cfg.watchText) {
        AH.watchLog = [];
        var watched = null, lastW = '';
        var findWatched = function () {
            if (watched && watched.isConnected) return watched;
            var all = document.getElementsByTagName('*');
            for (var i = 0; i < all.length; i++) if (all[i].children.length === 0 && all[i].textContent.trim() === cfg.watchText) return (watched = all[i]);
            return null;
        };
        var watchTick = function () {
            var el = findWatched();
            if (el) {
                var cs = getComputedStyle(el), fill = '';
                for (var n = el; n; n = n.parentElement) { var b = getComputedStyle(n).backgroundColor; if (b !== 'rgba(0, 0, 0, 0)') { fill = n.localName + ' ' + b; break; } }
                var r = el.getBoundingClientRect();
                var line = cs.color + ' | ' + fill + ' | y' + Math.round(r.top) + ' | ' + (el.getAttribute('style') || '');
                if (line !== lastW) { AH.watchLog.push([Math.round(now()), line]); lastW = line; }
            }
            if (now() < 8000) origSetTimeout(watchTick, 100);
        };
        origSetTimeout(watchTick, 100);
    }

    // ---- site mutation counter (independent of Aura, also when unthemed) --
    // Counts all records so unthemed runs have a site-churn baseline.
    AH.allMutations = [];
    function startSiteObserver() {
        var mo = new OrigMO(function (recs) { AH.allMutations.push([now(), recs.length]); });
        mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    }
    if (document.documentElement) startSiteObserver();
    else document.addEventListener('readystatechange', startSiteObserver, { once: true });

    // ---- frames ------------------------------------------------------------
    function frame(t) { AH.frames.push(t); origRaf(frame); }
    origRaf(frame);

    // ---- keystroke → next frame -------------------------------------------
    // run.js sets __AH.nextSendWall right before each key press.
    var wall = function () { return perf.timeOrigin + perf.now(); };
    origAdd.call(window, 'keydown', function (e) {
        var rec = {
            key: e.key,
            sendWall: AH.nextSendWall || null,
            evWall: perf.timeOrigin + e.timeStamp,
            handlerWall: wall(),
            frameWall: null,
        };
        AH.nextSendWall = null;
        AH.keys.push(rec);
        // rAF fires at the start of the next frame; a message posted from it
        // runs after that frame's style/layout/paint.
        origRaf(function () {
            var ch = new MessageChannel();
            ch.port1.onmessage = function () { rec.frameWall = wall(); };
            ch.port2.postMessage(0);
        });
    }, true);
})();
