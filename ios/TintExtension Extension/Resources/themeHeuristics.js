/**
 * Pure / DOM-light heuristics shared by the Aura theme engine and Jest tests.
 * Loaded as a classic script before content.js in the Safari extension.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AuraThemeHeuristics = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    // [role="tooltip"] included despite tooltips almost always being
    // position:absolute, not fixed: unlike an arbitrary absolute div (which
    // isLikelyModalCardInfo below deliberately never matches, since
    // "absolute" is too common a position for ordinary promo tiles/carousel
    // items to use position:fixed-only gating as the false-positive guard),
    // role="tooltip" is itself an unambiguous, intentional ARIA declaration
    // — no site sets it on something that isn't a tooltip — so there's no
    // equivalent risk to gate against. Matches the static CSS overlay rule
    // in content.js's getFullStyleSheet, which paints it unconditionally the
    // instant it appears (tooltips are often shown/hidden faster than this
    // engine's ~150ms mutation-debounce window, so the JS pass alone would
    // miss many of them); this JS-side copy is reopaqueOverlays' self-
    // healing backstop for the same elements, same as every other role here.
    var OVERLAY_SELECTOR =
        'dialog, [popover], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [aria-modal="true"]';

    var BRIGHT_SKIP_TAGS = {
        BUTTON: 1, INPUT: 1, SELECT: 1, TEXTAREA: 1, OPTION: 1,
        IMG: 1, SVG: 1, VIDEO: 1, CANVAS: 1, IFRAME: 1,
        SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, BR: 1, HR: 1,
        PATH: 1, USE: 1, CIRCLE: 1, RECT: 1, LINE: 1, POLYLINE: 1, POLYGON: 1, G: 1,
        // Syntax-highlighted code blocks (Rouge/Pygments/highlight.js/Prism/
        // Shiki all use different, mutually-incompatible token class-name
        // schemes — confirmed on dev.to, whose Rouge output uses bare
        // single/double-letter classes like "c1"/"k"/"nf"/"s2" that no
        // generic selector could target) carry background + token colors as
        // ONE co-designed pair. Clearing just the (often near-white)
        // background here strips the half of that pair token colors were
        // tuned against, risking illegible light-gray-on-dark-page text —
        // worse than leaving the site's own light code block intact.
        PRE: 1, CODE: 1,
    };

    // A MutationObserver batch this small/localized is treated as "typing/
    // streaming" — cheap, frequent, confined to a small subtree — and gets a
    // scoped repaint instead of a full-document walk. Anything larger (a
    // modal opening, a nav drawer, an SPA route swap) spikes past these
    // thresholds automatically and falls back to a full walk; ambiguous or
    // missing info also falls back to full, since a full walk is always
    // correct and a wrongly-scoped one is not.
    //
    // Raised from 40/60: a rich contenteditable composer (Google's "Ask
    // anything", Reddit's comment editor) can easily produce 40+ mutation
    // records in one 150ms debounce window from ordinary fast typing,
    // tipping every such batch into a full-document walk under the old
    // thresholds — a plausible source of reported typing lag on both.
    // Raising the ceiling only changes how often a batch is treated as
    // scoped vs full, which is a performance choice, not a correctness one
    // (see doc comment above): a batch that's genuinely scattered across
    // unrelated parts of the page still resolves to a large/full-equivalent
    // common ancestor via findCommonMutationAncestor regardless of this
    // threshold, so this can't under-scope a real page-wide change — it
    // only helps batches that are numerous but localized, i.e. typing.
    var MUTATION_BATCH_SMALL_MAX_RECORDS = 80;
    var MUTATION_BATCH_SMALL_MAX_NODES = 120;

    /**
     * @param {{ recordCount?: number, addedNodeCount?: number, removedNodeCount?: number }} info
     * @returns {'scoped'|'full'}
     */
    function classifyMutationBatchInfo(info) {
        if (!info || !info.recordCount) return 'full';
        if (info.recordCount > MUTATION_BATCH_SMALL_MAX_RECORDS) return 'full';
        if ((info.addedNodeCount || 0) + (info.removedNodeCount || 0) > MUTATION_BATCH_SMALL_MAX_NODES) {
            return 'full';
        }
        return 'scoped';
    }

    /**
     * Tightest common ancestor Element containing every mutation target.
     * `targets` may include text nodes (elementified via parentElement).
     * Falls back to `root` on anything ambiguous (empty input, a
     * disconnected node, or a resolved ancestor that turns out to BE root or
     * an ancestor of root) — callers must treat that as "no real narrowing",
     * not as an error condition.
     */
    function findCommonMutationAncestor(targets, root) {
        if (!targets || !targets.length || !root) return root;
        var elements = [];
        for (var i = 0; i < targets.length; i++) {
            var n = targets[i];
            if (!n) continue;
            var el = n.nodeType === 1 ? n : n.parentElement;
            if (el) elements.push(el);
        }
        if (!elements.length) return root;
        var candidate = elements[0];
        for (var j = 1; j < elements.length; j++) {
            var other = elements[j];
            var hops = 0;
            while (candidate && candidate !== other
                && !(candidate.contains && candidate.contains(other))
                && hops < 200) {
                candidate = candidate.parentElement;
                hops++;
            }
            if (!candidate) return root;
        }
        if (!candidate || candidate === root) return root;
        if (root.contains && !root.contains(candidate)) return root;
        return candidate;
    }

    /**
     * Session 14 (LT-1): every element in a mutation batch's added nodes,
     * each once. A container appended and then filled in the same task
     * shows up as its own record and again inside its parent's (a row of
     * cards appended one by one counted twice and went over the fast
     * path's cap). `skip(node)` leaves an added node out (disconnected,
     * Aura's own). Returns null past `max`: the batch is the pass's job.
     */
    function collectAddedElements(records, skip, max) {
        var els = [];
        var seen = new Set();
        for (var r = 0; r < records.length; r++) {
            var rec = records[r];
            if (rec.type !== 'childList') continue;
            for (var n = 0; n < rec.addedNodes.length; n++) {
                var node = rec.addedNodes[n];
                if (node.nodeType !== 1 || seen.has(node) || (skip && skip(node))) continue;
                seen.add(node);
                els.push(node);
                var inner = node.getElementsByTagName('*');
                if (els.length + inner.length > max) return null;
                for (var k = 0; k < inner.length; k++) {
                    if (seen.has(inner[k])) continue;
                    seen.add(inner[k]);
                    els.push(inner[k]);
                }
            }
        }
        return els;
    }

    /**
     * Session 14 (LT-1): a big added batch in the order it's decided: on
     * screen, then near it (half a screen above to `nearVh` screens down),
     * then the rest, each with the elements that hold their own text
     * first (`hasText(el)`): a decision costs the same for a wrapper, and
     * text is what shows the site's color. Unrendered elements (no box)
     * are left out; the contrast decision skips them too. `rectOf(el)` is
     * getBoundingClientRect. Returns { now, later, laterText }: `later`
     * holds its text elements first, `laterText` of them.
     */
    function splitAddedByViewport(els, rectOf, vh, nearVh, hasText) {
        var screenText = [], screenOther = [], nearText = [], nowOther = [], laterText = [], laterOther = [];
        for (var i = 0; i < els.length; i++) {
            var r = rectOf(els[i]);
            if (!r || (!r.width && !r.height)) continue;
            var text = hasText ? hasText(els[i]) : true;
            var onScreen = r.bottom > 0 && r.top < vh;
            var near = onScreen || (r.bottom > -vh * 0.5 && r.top < vh * nearVh);
            if (onScreen && text) screenText.push(els[i]);
            else if (onScreen) screenOther.push(els[i]);
            else if (near && text) nearText.push(els[i]);
            else if (near) nowOther.push(els[i]);
            else if (text) laterText.push(els[i]);
            else laterOther.push(els[i]);
        }
        return { now: screenText.concat(screenOther, nearText, nowOther), screen: screenText.length + screenOther.length, later: laterText.concat(laterOther), laterText: laterText.length };
    }


    var SPA_SHELL_IDS = {
        app: 1,
        'app-mount': 1,
        root: 1,
        __next: 1,
        __nuxt: 1,
    };

    var LIGHT_SURFACE_LUM = 0.55;
    var LIGHT_SURFACE_CHROMA = 40;
    var LIGHT_SURFACE_ALPHA = 0.4;
    // An <svg> root can carry its own opaque CSS background-color (a graphic
    // canvas / badge), distinct from the fill/stroke on its internal shapes.
    // Blanket-skipping every svg tag (BRIGHT_SKIP_TAGS) protects icon glyph
    // colors, but also leaves that class of surface permanently un-themed.
    // Only exempt icon-sized svgs from the bright-surface pass; a large one
    // still only has its own background-color cleared, never its internal
    // fill/stroke, so glyph artwork is untouched either way.
    var SVG_BACKGROUND_MIN_SIZE = 48;
    var MODAL_MIN_WIDTH = 160;
    var MODAL_MIN_HEIGHT = 80;
    var MODAL_MIN_TEXT = 8;
    var DIALOG_PANEL_MIN_TEXT = 40;
    var DIALOG_PANEL_MIN_LINKS = 2;
    var SEARCH_CHROME_MAX_HEIGHT = 180;
    var TOP_CHROME_MAX_VH = 0.32;
    // A literal <header>/<nav> tag (or role="banner") is a reliable "this is
    // real site chrome, not a curtain" signal — curtain-class artifacts
    // (consent walls, ad wrappers, notification banners) essentially never
    // use these semantics. Multi-row headers (branding bar + section bar,
    // common on university/publisher sites) can comfortably exceed the
    // generic 32vh cap without being a curtain risk, so give them more room.
    var TOP_CHROME_MAX_VH_SEMANTIC = 0.55;
    var TOP_CHROME_MIN_HEIGHT = 40;
    var TOP_CHROME_MIN_WIDTH_FRAC = 0.7;
    var COVERING_SHEET_MIN_VW = 0.75;
    var COVERING_SHEET_MIN_VH = 0.45;
    // A slide-in / full-screen nav drawer (hamburger menu) is real,
    // deliberately-opened UI, unlike the covering-sheet curtains the
    // isModalCardShape exclusion protects against. Absent a <nav> tag or
    // role="navigation", a real list of nav links is the signal that
    // distinguishes it from a CMP/notification surface with 2-4 buttons.
    var NAV_DRAWER_MIN_LINKS = 5;
    var NAV_DRAWER_MIN_VH_FRAC = 0.3;
    var NAV_DRAWER_MIN_VW_FRAC = 0.3;
    // Confidently-collapsed size ceiling for classifyNavDrawerStateInfo,
    // deliberately far below NAV_DRAWER_MIN_VH_FRAC/VW_FRAC (0.3) so there is
    // a real dead zone between "collapsed" and "expanded" — a size that's
    // merely mid-transition (or just under the expanded floor) must read as
    // ambiguous, not collapsed, or it could flap a stale history entry.
    var NAV_DRAWER_COLLAPSE_MAX_FRAC = 0.05;
    var STICKY_SKIP_TAGS = {
        IFRAME: 1, VIDEO: 1, CANVAS: 1,
        // Sticky table headers/cells (a very common pattern on wide data
        // tables — confirmed on coingecko's markets table: position:sticky
        // <thead>/<th>/<td>) have their own dedicated treatment (the
        // `:is(thead)` stylesheet rule giving them --aura-elevated). Letting
        // the generic nav/toolbar chrome-bar heuristic also reach them risks
        // an inline `--aura-bg` JS paint (which always wins over that
        // stylesheet rule, same-specificity-or-not) overriding the
        // purpose-built elevated shade with the plain page background.
        THEAD: 1, TR: 1, TH: 1,
    };

    /** Host suffixes for ad creatives (aligned with content-blocker ads list). */
    var AD_NETWORK_HOST_SUFFIXES = [
        'googlesyndication.com',
        'doubleclick.net',
        'googleadservices.com',
        'googletagservices.com',
        'amazon-adsystem.com',
        'adnxs.com',
        'criteo.com',
        'criteo.net',
        'taboola.com',
        'outbrain.com',
        'moatads.com',
        'adsrvr.org',
        '2mdn.net',
        'advertising.com',
        'pubmatic.com',
        'rubiconproject.com',
        'openx.net',
        'casalemedia.com',
        'media.net',
        'lijit.com',
        'sovrn.com',
        'yieldmo.com',
        'adsafeprotected.com',
        'scorecardresearch.com',
        'indexexchange.com',
        'smartadserver.com',
        'adform.net',
        'adroll.com',
        'freewheel.tv',
        'sonobi.com',
        'gumgum.com',
        '33across.com',
        'triplelift.com',
        'spotxchange.com',
        'sharethrough.com',
        'undertone.com',
        'contextweb.com',
        'bidswitch.net',
        'loopme.com',
    ];

    /**
     * Known ad-slot id/class tokens, used by JS-only matching
     * (AD_SURFACE_ID_CLASS_RE / isLikelyAdSurfaceInfo / isInsideAdSurface,
     * which feed the 6 JS safety-net passes' isAdThemingSkipped guard in
     * content.js). Avoid bare "ad" (false positives: header, badge, load,
     * reading).
     *
     * Over-matching here is SAFE: isAdThemingSkipped only ever causes a
     * pass to skip an ADDITIVE corrective touch (it can only cause more
     * skipping, never repaint an element that was otherwise protected).
     * This is NOT the list the CSS `:not()` ad-exclusion is built from —
     * see AD_SURFACE_CSS_SAFE_TOKENS below for why that must stay far more
     * conservative.
     */
    var AD_SURFACE_ID_CLASS_TOKENS = [
        'ad-unit', 'ad-unit__', 'adsbygoogle', 'google_ads_iframe',
        'acm-ad-tag', 'gpt-ad', 'dfp-ad', 'ad-slot', 'adslot',
        'ad-container', 'adhesion',
    ];
    var AD_SURFACE_ID_CLASS_RE = new RegExp(
        '(?:^|[\\s_-])(?:' + AD_SURFACE_ID_CLASS_TOKENS.join('|') + ')(?:$|[\\s_-])',
        'i'
    );
    var AD_SURFACE_ARIA_TOKENS = ['advertisement', 'sponsored'];
    var AD_SURFACE_ARIA_ATTRS = ['aria-label', 'aria-roledescription'];
    var AD_SURFACE_ARIA_RE = new RegExp(AD_SURFACE_ARIA_TOKENS.join('|'), 'i');

    /**
     * Strict subset of AD_SURFACE_ID_CLASS_TOKENS safe to feed the CSS
     * `:not()` ad-exclusion selector (buildAdSurfaceCssNotSelector).
     *
     * CSS-level exclusion is categorically more dangerous than JS-level:
     * it opts an element OUT of getFullStyleSheet's universal
     * `background-color: transparent !important` rule — the ONE rule that
     * guarantees a CMP/cookie-consent/curtain wrapper can never show a
     * solid background. `ad-slot` / `adslot` / `ad-container` / `adhesion`
     * are deliberately excluded here: generic, English-word-adjacent
     * tokens that collide with unrelated wrapper class names ("adhesion"
     * is a standard ad-industry term for sticky/full-width units, and
     * shares naming conventions with news-CMS cookie-consent curtains —
     * confirmed root cause of a fox5sandiego.com full-page curtain
     * regression when these were briefly included here). `gpt-ad` /
     * `dfp-ad` / `acm-ad-tag` are kept: vendor- or CMS-specific compound
     * tokens with no known collision risk.
     */
    var AD_SURFACE_CSS_SAFE_TOKENS = [
        'ad-unit', 'ad-unit__', 'adsbygoogle', 'google_ads_iframe',
        'acm-ad-tag', 'gpt-ad', 'dfp-ad',
    ];

    /**
     * Builds the CSS `:not(:is(...))` fragment content.js appends to every
     * ad-exclusion rule in the generated stylesheet. Derived from
     * AD_SURFACE_CSS_SAFE_TOKENS (NOT the broader AD_SURFACE_ID_CLASS_TOKENS
     * JS-matching list above) plus the aria advertisement/sponsored checks
     * (attribute-value matches, not generic substrings — no collision risk).
     */
    function buildAdSurfaceCssNotSelector() {
        var fragments = [];
        for (var i = 0; i < AD_SURFACE_CSS_SAFE_TOKENS.length; i++) {
            var token = AD_SURFACE_CSS_SAFE_TOKENS[i];
            fragments.push('[class*="' + token + '" i]');
            fragments.push('[class*="' + token + '" i] *');
            fragments.push('[id*="' + token + '" i]');
            fragments.push('[id*="' + token + '" i] *');
        }
        for (var a = 0; a < AD_SURFACE_ARIA_ATTRS.length; a++) {
            var attr = AD_SURFACE_ARIA_ATTRS[a];
            for (var w = 0; w < AD_SURFACE_ARIA_TOKENS.length; w++) {
                var word = AD_SURFACE_ARIA_TOKENS[w];
                fragments.push('[' + attr + '*="' + word + '" i]');
                fragments.push('[' + attr + '*="' + word + '" i] *');
            }
        }
        return ':not(:is(' + fragments.join(', ') + '))';
    }

    // Besides rgb()/rgba(), a computed color can serialize as
    // color(srgb r g b / a) (any color-mix() result, in Chromium and
    // Safari), and a gradient stop in Safari's computed background-image
    // can keep its authored hex (Session 8c, G-6: Google's dark fade
    // `#22242ae6`). Those read as "no color" before.
    function parseCssColorFunction(s) {
        var m = /color\(\s*srgb\s+([\d.e+-]+%?)\s+([\d.e+-]+%?)\s+([\d.e+-]+%?)(?:\s*\/\s*([\d.e+-]+%?))?\s*\)/i.exec(s);
        if (!m) return parseWideGamutColor(s);
        var ch = function (v) {
            var n = String(v).indexOf('%') >= 0 ? parseFloat(v) / 100 : parseFloat(v);
            return Math.max(0, Math.min(255, Math.round(n * 255)));
        };
        var a = m[4] == null ? 1 : (String(m[4]).indexOf('%') >= 0 ? parseFloat(m[4]) / 100 : parseFloat(m[4]));
        return { r: ch(m[1]), g: ch(m[2]), b: ch(m[3]), a: Math.max(0, Math.min(1, a)) };
    }

    // CSS Color 4 spaces (Session 13, CG-1b): an iPhone is a P3 screen, so
    // sites' `@media (color-gamut: p3)` branches apply there, and their
    // colors compute as oklch()/oklab()/lab()/lch() or
    // color(display-p3 …) (ChatGPT's drawer tokens: `oklch(0.2478 0 none)`).
    // Those read as "no color", so on the phone the drawer's grays were
    // never matched or decided. Converted to sRGB, clipped to its gamut.
    var WIDE_COLOR_RE = /^\s*(oklch|oklab|lab|lch|color)\(\s*(?:(display-p3|srgb-linear|xyz-d65|xyz-d50|xyz)\s+)?([^)]*)\)\s*$/i;
    function parseWideGamutColor(s) {
        var m = WIDE_COLOR_RE.exec(String(s));
        if (!m) return null;
        var fn = m[1].toLowerCase();
        var space = m[2] ? m[2].toLowerCase() : '';
        if (fn === 'color' && !space) return null;
        var parts = m[3].split('/');
        var ch = parts[0].trim().split(/\s+/);
        if (ch.length !== 3) return null;
        // `none` is 0; a percentage scales to the channel's reference range.
        var num = function (v, pctRef) {
            if (v === 'none') return 0;
            var n = parseFloat(v);
            if (isNaN(n)) return NaN;
            return v.indexOf('%') >= 0 ? n / 100 * pctRef : n;
        };
        var alpha = 1;
        if (parts[1] != null) {
            var av = parts[1].trim();
            alpha = av === 'none' ? 0 : (av.indexOf('%') >= 0 ? parseFloat(av) / 100 : parseFloat(av));
            if (isNaN(alpha)) return null;
        }
        var lin;   // linear sRGB
        if (fn === 'oklab' || fn === 'oklch') {
            var L = num(ch[0], 1);
            var A, B;
            if (fn === 'oklab') { A = num(ch[1], 0.4); B = num(ch[2], 0.4); } else {
                var C = num(ch[1], 0.4), h = num(ch[2], 360) * Math.PI / 180;
                A = C * Math.cos(h); B = C * Math.sin(h);
            }
            var l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
            var mm = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
            var s3 = Math.pow(L - 0.0894841775 * A - 1.2914855480 * B, 3);
            lin = [
                4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s3,
                -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s3,
                -0.0041960863 * l - 0.7034186147 * mm + 1.7076147010 * s3,
            ];
        } else if (fn === 'lab' || fn === 'lch' || space === 'xyz-d50') {
            var xyz50;
            if (space === 'xyz-d50') xyz50 = [num(ch[0], 1), num(ch[1], 1), num(ch[2], 1)];
            else {
                var Ll = num(ch[0], 100), a2, b2;
                if (fn === 'lab') { a2 = num(ch[1], 125); b2 = num(ch[2], 125); } else {
                    var C2 = num(ch[1], 150), h2 = num(ch[2], 360) * Math.PI / 180;
                    a2 = C2 * Math.cos(h2); b2 = C2 * Math.sin(h2);
                }
                var k = 24389 / 27, e = 216 / 24389;
                var fy = (Ll + 16) / 116, fx = fy + a2 / 500, fz = fy - b2 / 200;
                xyz50 = [
                    0.96422 * (fx * fx * fx > e ? fx * fx * fx : (116 * fx - 16) / k),
                    Ll > k * e ? fy * fy * fy : Ll / k,
                    0.82521 * (fz * fz * fz > e ? fz * fz * fz : (116 * fz - 16) / k),
                ];
            }
            lin = xyzD65ToLinearSrgb(mat3(BRADFORD_D50_TO_D65, xyz50));
        } else if (space === 'display-p3') {
            var p = [num(ch[0], 1), num(ch[1], 1), num(ch[2], 1)].map(srgbToLinear);
            lin = xyzD65ToLinearSrgb(mat3(P3_TO_XYZ_D65, p));
        } else if (space === 'srgb-linear') {
            lin = [num(ch[0], 1), num(ch[1], 1), num(ch[2], 1)];
        } else {
            lin = xyzD65ToLinearSrgb([num(ch[0], 1), num(ch[1], 1), num(ch[2], 1)]);
        }
        if (lin.some(isNaN)) return null;
        var to8 = function (v) {
            v = Math.max(0, Math.min(1, v));
            var g = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
            return Math.max(0, Math.min(255, Math.round(g * 255)));
        };
        return { r: to8(lin[0]), g: to8(lin[1]), b: to8(lin[2]), a: Math.max(0, Math.min(1, alpha)) };
    }
    var BRADFORD_D50_TO_D65 = [
        [0.955473421488075, -0.02309845494876471, 0.06325924320057072],
        [-0.0283697093338637, 1.0099953980813041, 0.021041441191917323],
        [0.012314014864481998, -0.020507649298898964, 1.330365926242124],
    ];
    var P3_TO_XYZ_D65 = [
        [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
        [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
        [0, 0.04511338185890264, 1.043944368900976],
    ];
    var XYZ_D65_TO_LINEAR_SRGB = [
        [3.2409699419045226, -1.537383177570094, -0.4986107602930034],
        [-0.9692436362808796, 1.8759675015077202, 0.04155505740717559],
        [0.05563007969699366, -0.20397695888897652, 1.0569715142428786],
    ];
    function mat3(M, v) {
        return [0, 1, 2].map(function (i) { return M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]; });
    }
    function xyzD65ToLinearSrgb(v) { return mat3(XYZ_D65_TO_LINEAR_SRGB, v); }
    function srgbToLinear(v) {
        var s = v < 0 ? -v : v;
        var o = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        return v < 0 ? -o : o;
    }
    function parseCssHex(s) {
        var m = /^\s*#([0-9a-f]{3,8})\s*$/i.exec(s);
        if (!m) return null;
        var h = m[1];
        if (h.length === 3 || h.length === 4) h = h.replace(/./g, function (d) { return d + d; });
        if (h.length !== 6 && h.length !== 8) return null;
        return {
            r: parseInt(h.slice(0, 2), 16),
            g: parseInt(h.slice(2, 4), 16),
            b: parseInt(h.slice(4, 6), 16),
            a: h.length === 8 ? Math.round(parseInt(h.slice(6, 8), 16) / 255 * 1000) / 1000 : 1,
        };
    }

    function parseCssRgb(color) {
        if (!color || color === 'transparent') return null;
        if (color.charCodeAt && color.charCodeAt(0) === 35) return parseCssHex(color); // '#'
        if (/^\s*color\(/i.test(color)) return parseCssColorFunction(color);
        if (/^\s*(oklch|oklab|lab|lch)\(/i.test(color)) return parseWideGamutColor(color);
        if (/^\s*hsla?\(/i.test(color)) return parseCssHsl(color);
        var m = String(color).match(
            /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i
        );
        if (!m) {
            m = String(color).match(
                /rgba?\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+%?))?\s*\)/i
            );
        }
        if (!m) return null;
        var alpha = 1;
        if (m[4] != null) {
            alpha = String(m[4]).indexOf('%') >= 0
                ? parseFloat(m[4]) / 100
                : parseFloat(m[4]);
        }
        return {
            r: parseInt(m[1], 10),
            g: parseInt(m[2], 10),
            b: parseInt(m[3], 10),
            a: alpha,
        };
    }

    function relativeLuminance(r, g, b) {
        function lin(c) {
            c = c / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        }
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    }

    /** Near-white opaque fill that the bright pass should clear. */
    function isNearWhiteSurface(parsed) {
        if (!parsed || parsed.a < 0.85) return false;
        return relativeLuminance(parsed.r, parsed.g, parsed.b) >= 0.9;
    }

    function isLowChroma(parsed) {
        if (!parsed) return false;
        return Math.max(parsed.r, parsed.g, parsed.b) - Math.min(parsed.r, parsed.g, parsed.b)
            <= LIGHT_SURFACE_CHROMA;
    }

    /**
     * Light gray / off-white content surfaces (Zillow cards, etc.).
     * Low-chroma guard leaves saturated brand fills and Wikipedia #B2C8FF alone.
     */
    function isLightContentSurface(parsed) {
        if (!parsed || parsed.a < LIGHT_SURFACE_ALPHA) return false;
        if (!isLowChroma(parsed)) return false;
        return relativeLuminance(parsed.r, parsed.g, parsed.b) >= LIGHT_SURFACE_LUM;
    }

    function isFullViewportRect(rect, vh, vw) {
        return (
            vh > 0 &&
            vw > 0 &&
            rect.height >= vh * 0.85 &&
            rect.width >= vw * 0.85
        );
    }

    /**
     * Visible intersection with the viewport is a wide, tall sheet — cookie
     * CMP wrappers, click-catchers, `top: header; bottom: 0` locks, iOS
     * 100dvh vs innerHeight mismatch. Not a chrome bar (typically < 180px).
     * Raw layout height is ignored so a tall sticky hero still counts when
     * it occupies the screen.
     */
    function isCoveringSheetRect(rect, vh, vw) {
        if (!rect || vh <= 0 || vw <= 0) return false;
        var width = rect.width || 0;
        var height = rect.height || 0;
        if (width < 1 || height < 1) return false;
        var top = typeof rect.top === 'number' ? rect.top : 0;
        var left = typeof rect.left === 'number' ? rect.left : 0;
        var interW = Math.min(left + width, vw) - Math.max(left, 0);
        var interH = Math.min(top + height, vh) - Math.max(top, 0);
        if (interW <= 0 || interH <= 0) return false;
        return interW >= vw * COVERING_SHEET_MIN_VW
            && interH >= vh * COVERING_SHEET_MIN_VH;
    }

    function isDialogOrPopover(el) {
        if (!el || el.nodeType !== 1) return false;
        var tag = el.tagName;
        if (tag === 'DIALOG') return true;
        if (el.hasAttribute && el.hasAttribute('popover')) return true;
        return false;
    }

    /** True for the dialog / alertdialog / aria-modal / popover root only. */
    function isOverlayRoot(el) {
        if (!el || el.nodeType !== 1 || !el.getAttribute) return false;
        if (isDialogOrPopover(el)) return true;
        var role = el.getAttribute('role');
        if (role === 'dialog' || role === 'alertdialog') return true;
        if (role === 'menu' || role === 'listbox') return true;
        if (el.getAttribute('aria-modal') === 'true') return true;
        return false;
    }

    /** True for overlay roots or anything inside them (menus included). */
    function isOverlayChrome(el) {
        if (!el || el.nodeType !== 1) return false;
        if (isOverlayRoot(el)) return true;
        var role = el.getAttribute ? el.getAttribute('role') : null;
        if (role === 'menu' || role === 'listbox') return true;
        if (typeof el.closest === 'function' && el.closest(OVERLAY_SELECTOR)) {
            return true;
        }
        return false;
    }

    function resolveViewport(viewport) {
        var vh = (viewport && viewport.vh) || 0;
        var vw = (viewport && viewport.vw) || 0;
        if ((!vh || !vw) && typeof window !== 'undefined') {
            vh = window.innerHeight || 0;
            vw = window.innerWidth || 0;
        }
        return { vh: vh, vw: vw };
    }

    // Session 17 audit (A-4): captcha and payment widgets are the vendor's
    // own UI inside someone else's page (a card-number field, a "verify
    // you are human" box). Aura ran the whole engine in their frames, the
    // early shield included (a dark box in a white checkout form). In a
    // frame (never as the top page) they're left alone, like ad frames.
    var PROTECTED_FRAME_HOST_SUFFIXES = [
        'recaptcha.net', 'hcaptcha.com', 'challenges.cloudflare.com', 'arkoselabs.com', 'funcaptcha.com',
        'js.stripe.com', 'stripe.network', 'hooks.stripe.com', 'paypal.com', 'paypalobjects.com',
        'braintreegateway.com', 'braintree-api.com', 'adyen.com', 'checkout.com', 'squareup.com',
        'pay.google.com', 'klarna.com', 'affirm.com', 'afterpay.com',
    ];
    function isProtectedFrame(hostname, pathname, isTop) {
        if (isTop || !hostname) return false;
        var host = String(hostname).toLowerCase();
        for (var i = 0; i < PROTECTED_FRAME_HOST_SUFFIXES.length; i++) {
            var sfx = PROTECTED_FRAME_HOST_SUFFIXES[i];
            if (host === sfx || host.slice(-(sfx.length + 1)) === '.' + sfx) return true;
        }
        // reCAPTCHA is served from google.com itself.
        return /(^|\.)google\.com$/.test(host) && /^\/recaptcha\//.test(String(pathname || ''));
    }

    /** True when hostname is an ad-network creative frame (safeframe, GPT, etc.). */
    function isAdNetworkHost(hostname) {
        if (!hostname) return false;
        var host = String(hostname).toLowerCase();
        if (host.indexOf(':') >= 0) {
            host = host.split(':')[0];
        }
        for (var i = 0; i < AD_NETWORK_HOST_SUFFIXES.length; i++) {
            var suffix = AD_NETWORK_HOST_SUFFIXES[i];
            if (host === suffix || host.slice(-(suffix.length + 1)) === '.' + suffix) {
                return true;
            }
        }
        return false;
    }

    /**
     * Known chat/support-widget vendors (Intercom, Zendesk, Drift, Crisp,
     * Tawk.to, HubSpot Conversations, Salesforce LiveAgent). Same spirit as
     * AD_NETWORK_HOST_SUFFIXES: these render a same-origin-reachable
     * launcher button/panel wrapper on the host page (the actual chat panel
     * is usually a same-origin iframe from one of these hosts), and both
     * are vendor-branded chrome that can break if a generic pass force-
     * clears or repaints it. Used to skip these iframes in the same-origin
     * iframe pass and to keep generic sticky/overlay repaint passes off
     * their host-page wrapper elements.
     */
    var CHAT_WIDGET_HOST_SUFFIXES = [
        'intercom.io',
        'intercomcdn.com',
        'zendesk.com',
        'zdassets.com',
        'zopim.com',
        'drift.com',
        'driftt.com',
        'crisp.chat',
        'tawk.to',
        'hubspot.com',
        'hs-scripts.com',
        'usemessages.com',
        'salesforceliveagent.com',
        'force.com',
    ];

    function isChatWidgetHost(hostname) {
        if (!hostname) return false;
        var host = String(hostname).toLowerCase();
        if (host.indexOf(':') >= 0) {
            host = host.split(':')[0];
        }
        for (var i = 0; i < CHAT_WIDGET_HOST_SUFFIXES.length; i++) {
            var suffix = CHAT_WIDGET_HOST_SUFFIXES[i];
            if (host === suffix || host.slice(-(suffix.length + 1)) === '.' + suffix) {
                return true;
            }
        }
        return false;
    }

    /**
     * AMP consent UIs load a full-viewport iframe from an amp-privacy.* host
     * (e.g. amp-privacy.fox5sandiego.com). With all_frames:true, Aura would
     * paint that iframe's html/body as an opaque theme curtain over the
     * article — the fox5 /amp/ failure mode. Never theme those frames.
     */
    function isAmpPrivacyFrameHost(hostname) {
        if (!hostname) return false;
        var host = String(hostname).toLowerCase();
        if (host.indexOf(':') >= 0) {
            host = host.split(':')[0];
        }
        return host === 'amp-privacy' || host.indexOf('amp-privacy.') === 0;
    }

    /** True when this document is an AMP page (html[amp] / html[⚡]). */
    function isAmpDocument(doc) {
        var d = doc || (typeof document !== 'undefined' ? document : null);
        if (!d || !d.documentElement) return false;
        try {
            var el = d.documentElement;
            return el.hasAttribute('amp') || el.hasAttribute('\u26A1') || el.hasAttribute('⚡');
        } catch (e) {
            return false;
        }
    }

    /**
     * AMP runtime / consent / sticky-ad chrome must never receive sticky
     * re-opaque (--aura-bg). Custom elements aren't covered by the universal
     * div transparency rule, so painting them is especially dangerous.
     */
    function isAmpOverlayChromeInfo(info) {
        if (!info) return false;
        var tag = (info.tag || '').toUpperCase();
        if (tag.indexOf('AMP-') === 0 || tag.indexOf('I-AMPHTML-') === 0) {
            return true;
        }
        var id = String(info.id || '');
        var cls = String(info.className || '');
        if (/popupOverlay|consentPopup|amp-sticky-ad|amp-consent|i-amphtml-consent/i.test(id + ' ' + cls)) {
            return true;
        }
        return false;
    }

    function isAmpOverlayChrome(el) {
        if (!el || el.nodeType !== 1) return false;
        return isAmpOverlayChromeInfo({
            tag: el.tagName,
            id: el.id,
            className: typeof el.className === 'string' ? el.className : '',
        });
    }

    /**
     * True when the current frame identifies itself as an ad creative via
     * an industry-standard runtime signal, regardless of what domain it's
     * hosted on. `$sf` is the IAB SafeFrames API object (a cross-vendor
     * spec many exchanges implement, not just Google); `inDapIF` is
     * Google Publisher Tag's own SafeFrame flag, kept as a redundant,
     * cheap-to-check fallback. This generalizes far better than
     * AD_NETWORK_HOST_SUFFIXES, which can only ever cover domains someone
     * happened to add — an ad served from any unlisted exchange/creative
     * CDN still identifies itself this way if it uses a SafeFrame.
     *
     * Caveat: these globals are set by the ad network's OWN bootstrap
     * script, which runs after document_start — so this is only useful in
     * an async recheck (after the frame has had a moment to load its own
     * script), never in the synchronous document_start bail-out.
     */
    function isAdSafeFrameContext(win) {
        var w = win || (typeof window !== 'undefined' ? window : null);
        if (!w) return false;
        try {
            return !!(w.$sf || w.inDapIF === true);
        } catch (e) {
            return false;
        }
    }

    /**
     * Parent-page ad slot / wrapper (not a bare "*ad*" class match).
     * @param {{ tag?: string, id?: string|null, className?: string,
     *   ariaLabel?: string|null, ariaRoledescription?: string|null }} info
     */
    function isLikelyAdSurfaceInfo(info) {
        if (!info) return false;
        var tag = (info.tag || '').toUpperCase();
        var id = String(info.id || '');
        var className = String(info.className || '');
        var aria = String(info.ariaLabel || '');
        var roleDesc = String(info.ariaRoledescription || '');
        if (AD_SURFACE_ARIA_RE.test(aria) || AD_SURFACE_ARIA_RE.test(roleDesc)) {
            return true;
        }
        if (id && (/^google_ads_iframe/i.test(id) || /acm-ad-tag/i.test(id)
            || AD_SURFACE_ID_CLASS_RE.test(id))) {
            return true;
        }
        if (className && AD_SURFACE_ID_CLASS_RE.test(className)) {
            return true;
        }
        // ClassList-style tokens without relying on word boundaries alone
        if (/\bad-unit\b/i.test(className) || /\badsbygoogle\b/i.test(className)
            || /\badhesion\b/i.test(className) || /\bgpt-ad\b/i.test(className)
            || /\bdfp-ad\b/i.test(className) || /\bad-slot\b/i.test(className)
            || /\badslot\b/i.test(className) || /\bad-container\b/i.test(className)) {
            return true;
        }
        if (tag === 'INS' && /\badsbygoogle\b/i.test(className)) return true;
        return false;
    }

    function adSurfaceInfoFromElement(el) {
        if (!el || el.nodeType !== 1) return null;
        var className = '';
        try {
            className = typeof el.className === 'string'
                ? el.className
                : (el.getAttribute && el.getAttribute('class')) || '';
        } catch (e) {
            className = '';
        }
        return {
            tag: el.tagName,
            id: el.id || null,
            className: className,
            ariaLabel: el.getAttribute ? el.getAttribute('aria-label') : null,
            ariaRoledescription: el.getAttribute
                ? el.getAttribute('aria-roledescription')
                : null,
        };
    }

    /** True when el is an ad slot or sits under one (ancestor walk capped). */
    function isInsideAdSurface(el) {
        if (!el || el.nodeType !== 1) return false;
        var node = el;
        var depth = 0;
        var root = (typeof document !== 'undefined') ? document.documentElement : null;
        while (
            node &&
            node.nodeType === 1 &&
            node !== root &&
            depth < 8
        ) {
            if (isLikelyAdSurfaceInfo(adSurfaceInfoFromElement(node))) {
                return true;
            }
            node = node.parentElement;
            depth += 1;
        }
        return false;
    }

    /**
     * True when any hostname in the given list is a known ad-network host.
     * Pure predicate over an already-resolved list of <iframe src>
     * hostnames — content.js owns the live DOM walk (resolving relative
     * URLs, data-src lazy-load attrs) and passes the resolved strings in
     * here. Used to mark a page's own ad-wrapper divs as ad surfaces
     * structurally (by what they contain) rather than only by their own
     * id/class naming convention.
     */
    function hasAdNetworkIframeAmong(hostnames) {
        if (!hostnames || !hostnames.length) return false;
        for (var i = 0; i < hostnames.length; i++) {
            if (isAdNetworkHost(hostnames[i])) return true;
        }
        return false;
    }

    function resolveStyleFn(getStyle) {
        return getStyle || (typeof getComputedStyle !== 'undefined' ? getComputedStyle : null);
    }

    /** True when el itself is a visible fixed/absolute z>=1 non-fullscreen shell. */
    function isFloatingBannerRoot(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        var vp = resolveViewport(viewport);
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;
        var style;
        try { style = styleFn(el); } catch (e) { return false; }
        var pos = style.position;
        if (pos !== 'fixed' && pos !== 'absolute') return false;
        if (style.visibility === 'hidden' || style.opacity === '0') return false;
        var z = parseInt(style.zIndex, 10);
        if (isNaN(z) || z < 1) return false;
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return false; }
        if (rect.width < 1 || rect.height < 1) return false;
        return !isFullViewportRect(rect, vp.vh, vp.vw);
    }

    /**
     * True when el sits under a visible fixed/absolute, z-index>=1 shell that
     * is not a full-viewport curtain (snackbars / signed-out banners).
     */
    function isInsideFloatingBanner(el, getStyle, viewport) {
        if (!el || !el.parentElement) return false;
        var vp = resolveViewport(viewport);
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;

        var node = el.parentElement;
        while (
            node &&
            node.nodeType === 1 &&
            node !== document.documentElement &&
            node !== document.body
        ) {
            var style;
            try {
                style = styleFn(node);
            } catch (e) {
                node = node.parentElement;
                continue;
            }
            var pos = style.position;
            if (pos === 'fixed' || pos === 'absolute') {
                if (style.visibility === 'hidden' || style.opacity === '0') {
                    node = node.parentElement;
                    continue;
                }
                var z = parseInt(style.zIndex, 10);
                if (!isNaN(z) && z >= 1) {
                    var rect;
                    try {
                        rect = node.getBoundingClientRect();
                    } catch (e2) {
                        node = node.parentElement;
                        continue;
                    }
                    if (
                        rect.width >= 1 &&
                        rect.height >= 1 &&
                        !isFullViewportRect(rect, vp.vh, vp.vw)
                    ) {
                        return true;
                    }
                }
            }
            node = node.parentElement;
        }
        return false;
    }

    /**
     * Search / AI-composer chrome must never be treated as a modal sheet.
     * @param {{ role?: string|null, searchChrome?: boolean,
     *   hasSearchField?: boolean, height?: number }} info
     */
    function isSearchChromeInfo(info) {
        if (!info) return false;
        if (info.searchChrome) return true;
        if ((info.role || '') === 'search') return true;
        if (info.hasSearchField && (info.height || 0) > 0 && (info.height || 0) < SEARCH_CHROME_MAX_HEIGHT) {
            return true;
        }
        return false;
    }

    function elementHasSearchField(el) {
        if (!el || typeof el.querySelector !== 'function') return false;
        var tag = (el.tagName || '').toUpperCase();
        if (tag === 'TEXTAREA' || tag === 'INPUT') return true;
        try {
            return !!el.querySelector(
                'textarea, input[type="search"], input[name="q"], input[role="combobox"],' +
                ' [role="combobox"], [role="searchbox"], input[aria-label*="Search" i], input[aria-label*="Ask" i],' +
                ' textarea[aria-label*="Ask" i], textarea[aria-label*="Search" i],' +
                // Placeholder-text fallback for search-shaped fields with no
                // distinguishing attribute at all — a plain text input with
                // "Search"/"Find" wording (e.g. Google Maps' "Find a place"
                // field, which carries none of the patterns above) is an
                // extremely common, general shape, not something specific to
                // one site.
                ' input[placeholder*="Search" i], input[placeholder*="Find" i]'
            );
        } catch (e) {
            return false;
        }
    }

    function isSearchChrome(el) {
        if (!el || el.nodeType !== 1) return false;
        if ((el.getAttribute('role') || '') === 'search') return true;
        try {
            if (typeof el.closest === 'function' && el.closest('[role="search"]')) return true;
        } catch (e) {}
        var height = 0;
        try { height = el.getBoundingClientRect().height; } catch (e2) { height = 0; }
        return isSearchChromeInfo({
            role: el.getAttribute('role'),
            hasSearchField: elementHasSearchField(el),
            height: height,
        });
    }

    /**
     * Shared size/content gates for a promo card (used for both document-level
     * fixed sheets and inner cards under a full-viewport scrim).
     */
    function isModalCardShape(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        if (isSearchChromeInfo(info)) return false;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < MODAL_MIN_WIDTH || height < MODAL_MIN_HEIGHT) return false;
        var sheetRect = {
            width: width,
            height: height,
            top: typeof info.top === 'number' ? info.top : 0,
            left: typeof info.left === 'number' ? info.left : 0,
        };
        if (isFullViewportRect(sheetRect, info.vh || 0, info.vw || 0)) {
            return false;
        }
        if (isCoveringSheetRect(sheetRect, info.vh || 0, info.vw || 0)) {
            return false;
        }
        if ((info.textLength || 0) < MODAL_MIN_TEXT) return false;
        return !!info.hasAction;
    }

    /**
     * Document-level promo / interstitial: position:fixed only.
     * Absolute is too common (Shopping carousels, result tiles) and must not
     * be painted as --aura-overlay.
     * @param {{ position?: string, zIndex?: number|string, visibility?: string,
     *   opacity?: string, width?: number, height?: number, vh?: number,
     *   vw?: number, textLength?: number, hasAction?: boolean,
     *   role?: string|null, searchChrome?: boolean, hasSearchField?: boolean }} info
     */
    function isLikelyModalCardInfo(info) {
        if (!isModalCardShape(info)) return false;
        if (info.position !== 'fixed') return false;
        var z = parseInt(info.zIndex, 10);
        if (isNaN(z) || z < 1) return false;
        return true;
    }

    /** Inner sheet under a scrim — any in-flow position is fine. */
    function isInnerModalCardInfo(info) {
        return isModalCardShape(info);
    }

    function elementHasAction(el) {
        if (!el || typeof el.querySelector !== 'function') return false;
        try {
            return !!el.querySelector(
                // role="option"/"menuitem"/"tab"/"treeitem" are the standard
                // ARIA APG roles for "the user can select/activate this" in a
                // listbox/menu/tablist/tree — semantically equivalent to a
                // button for "is this real interactive content" purposes,
                // just not implemented as a native <button>. Without these,
                // any custom dropdown/menu/tab built this way (Select2 is
                // one of the most widely-used examples — confirmed on
                // vagaro.com's service-picker panel, whose 117 rows are all
                // role="option" divs with zero real button/a/role="button"
                // anywhere) never registers as having real content, so it's
                // never painted opaque and stays permanently transparent.
                'button, a, [role="button"], input[type="submit"], input[type="button"],' +
                ' [role="option"], [role="menuitem"], [role="tab"], [role="treeitem"]'
            );
        } catch (e) {
            return false;
        }
    }

    function modalCardInfoFromElement(el, style, rect, viewport) {
        var vp = resolveViewport(viewport);
        var text = '';
        try { text = String(el.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) {}
        return {
            position: style.position,
            zIndex: style.zIndex,
            visibility: style.visibility,
            opacity: style.opacity,
            width: rect.width,
            height: rect.height,
            top: rect.top,
            left: rect.left,
            vh: vp.vh,
            vw: vp.vw,
            textLength: text.length,
            hasAction: elementHasAction(el),
            role: el.getAttribute ? el.getAttribute('role') : null,
            hasSearchField: elementHasSearchField(el),
        };
    }

    function isLikelyModalCard(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;
        var style;
        try { style = styleFn(el); } catch (e) { return false; }
        // (The position gate below runs before isSearchChrome since Session
        // 8c: that lookup ran for every element first.)
        if (style.position !== 'fixed') return false;
        if (isSearchChrome(el)) return false;
        // Cheap gate before the expensive textContent/querySelector work in
        // modalCardInfoFromElement below: isLikelyModalCardInfo can only
        // ever return true when position === 'fixed' (see its own doc
        // comment), so bailing here first changes no outcome — it only
        // skips that work for the overwhelming majority of elements, which
        // aren't position:fixed. Safe to do here (not inside
        // modalCardInfoFromElement itself) since that function's other
        // caller, isInnerModalCardInfo, allows any position.
        if (style.position !== 'fixed') return false;
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return false; }
        return isLikelyModalCardInfo(modalCardInfoFromElement(el, style, rect, viewport));
    }

    /**
     * Full-screen / near-full-screen slide-in nav drawer (hamburger menu).
     * isModalCardShape deliberately excludes covering-sheet sizes to protect
     * against curtain artifacts (consent walls, ad wrappers) — but a real,
     * deliberately-opened nav drawer is legitimately that size and still
     * needs an opaque background, or its menu text becomes unreadable
     * against the page content bleeding through. A semantic nav signal
     * (tag/role, or a real list of links) is what distinguishes it from a
     * curtain, which essentially never carries nav semantics.
     * @param {{ position?: string, visibility?: string, opacity?: string,
     *   width?: number, height?: number, vh?: number, vw?: number,
     *   isNavTagOrRole?: boolean, hasNavDescendant?: boolean,
     *   linkCount?: number }} info
     */
    function isLikelyNavDrawerInfo(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        if (info.position !== 'fixed' && info.position !== 'sticky') return false;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < 1 || height < 1) return false;
        var vh = info.vh || 0;
        var vw = info.vw || 0;
        if (vh > 0 && vw > 0
            && height < vh * NAV_DRAWER_MIN_VH_FRAC
            && width < vw * NAV_DRAWER_MIN_VW_FRAC) {
            return false;
        }
        return !!info.isNavTagOrRole || !!info.hasNavDescendant
            || (info.linkCount || 0) >= NAV_DRAWER_MIN_LINKS;
    }

    /** Shared nav-signal gathering for isLikelyNavDrawer / isLikelyNavMenu. */
    function navSignalsFromElement(el) {
        var tag = (el.tagName || '').toUpperCase();
        var role = el.getAttribute ? el.getAttribute('role') : null;
        var isNavTagOrRole = tag === 'NAV' || role === 'navigation';
        var hasNavDescendant = false;
        var linkCount = 0;
        try {
            hasNavDescendant = !isNavTagOrRole
                && !!el.querySelector('nav, [role="navigation"]');
        } catch (e3) {}
        try { linkCount = el.querySelectorAll('a[href]').length; } catch (e4) {}
        return {
            isNavTagOrRole: isNavTagOrRole,
            hasNavDescendant: hasNavDescendant,
            linkCount: linkCount,
        };
    }

    function isLikelyNavDrawer(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        // Never override genuine ARIA dialog/alertdialog/aria-modal
        // semantics — reopaqueOverlays already handles those correctly
        // (transparent when covering-sheet sized), and a CMP's preference
        // center (OneTrust et al.) commonly contains enough links/nav-like
        // structure to otherwise satisfy this check, which would repaint a
        // legitimately-transparent full-screen consent dialog into a
        // curtain — the exact bug isLikelyModalCard's covering-sheet
        // exclusion exists to prevent, just reached from this side instead.
        if (isOverlayChrome(el)) return false;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;
        var style;
        try { style = styleFn(el); } catch (e) { return false; }
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return false; }
        var vp = resolveViewport(viewport);
        var nav = navSignalsFromElement(el);
        return isLikelyNavDrawerInfo({
            position: style.position,
            visibility: style.visibility,
            opacity: style.opacity,
            width: rect.width,
            height: rect.height,
            vh: vp.vh,
            vw: vp.vw,
            isNavTagOrRole: nav.isNavTagOrRole,
            hasNavDescendant: nav.hasNavDescendant,
            linkCount: nav.linkCount,
        });
    }

    /**
     * True when info describes an element that is confidently NOT visible/
     * expanded — hidden outright, fully off-screen, or tiny relative to the
     * viewport. Deliberately stricter than "!isLikelyNavDrawerInfo(info)":
     * a size mid-transition (or just under the expanded floor) must be
     * neither collapsed nor expanded (see classifyNavDrawerStateInfo) so a
     * single ambiguous sample can't be mistaken for a fresh collapsed
     * baseline.
     * @param {{ visibility?: string, opacity?: string, display?: string,
     *   hiddenAttr?: boolean, ariaHidden?: boolean, offscreen?: boolean,
     *   width?: number, height?: number, vh?: number, vw?: number }} info
     */
    function isNavDrawerCollapsedInfo(info) {
        if (!info) return false;
        if (info.hiddenAttr || info.ariaHidden) return true;
        if (info.display === 'none') return true;
        if (info.visibility === 'hidden') return true;
        var opacity = parseFloat(info.opacity);
        if (!isNaN(opacity) && opacity <= 0.05) return true;
        if (info.offscreen) return true;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < 2 || height < 2) return true;
        var vh = info.vh || 0;
        var vw = info.vw || 0;
        if (vh > 0 && vw > 0
            && height < vh * NAV_DRAWER_COLLAPSE_MAX_FRAC
            && width < vw * NAV_DRAWER_COLLAPSE_MAX_FRAC) {
            return true;
        }
        return false;
    }

    /**
     * Tri-state classification used to gate the nav-drawer opaque paint on a
     * genuine collapsed -> expanded TRANSITION rather than "currently looks
     * like a drawer" alone (see isNavDrawerOpenTransition). 'expanded' reuses
     * isLikelyNavDrawerInfo verbatim; 'collapsed' is the separate, stricter
     * isNavDrawerCollapsedInfo; anything in between (or an element with no
     * nav signal at all) is 'ambiguous' and must never be treated as either.
     * @returns {'expanded'|'collapsed'|'ambiguous'}
     */
    function classifyNavDrawerStateInfo(info) {
        if (isLikelyNavDrawerInfo(info)) return 'expanded';
        if (isNavDrawerCollapsedInfo(info)) return 'collapsed';
        return 'ambiguous';
    }

    /**
     * DOM-facing wrapper for classifyNavDrawerStateInfo. Mirrors
     * isLikelyNavDrawer's isOverlayChrome exclusion (never touch CMP
     * dialogs) and short-circuits to null when there is no nav signal at
     * all, since such an element can never classify as 'expanded' regardless
     * of size — matching isLikelyNavDrawerInfo's own final check, just
     * evaluated first to skip the style/rect work entirely.
     * @returns {'expanded'|'collapsed'|'ambiguous'|null}
     */
    function classifyNavDrawerState(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return null;
        if (isOverlayChrome(el)) return null;
        var nav = navSignalsFromElement(el);
        var hasNavSignal = !!nav.isNavTagOrRole || !!nav.hasNavDescendant
            || (nav.linkCount || 0) >= NAV_DRAWER_MIN_LINKS;
        if (!hasNavSignal) return null;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return null;
        var style;
        try { style = styleFn(el); } catch (e) { return null; }
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return null; }
        var vp = resolveViewport(viewport);
        var offscreen = rect.right <= 0 || rect.bottom <= 0
            || rect.left >= vp.vw || rect.top >= vp.vh;
        var hiddenAttr = !!(el.hidden || (el.hasAttribute && el.hasAttribute('hidden')));
        var ariaHidden = !!(el.getAttribute && el.getAttribute('aria-hidden') === 'true');
        return classifyNavDrawerStateInfo({
            position: style.position,
            visibility: style.visibility,
            opacity: style.opacity,
            display: style.display,
            width: rect.width,
            height: rect.height,
            vh: vp.vh,
            vw: vp.vw,
            offscreen: offscreen,
            hiddenAttr: hiddenAttr,
            ariaHidden: ariaHidden,
            isNavTagOrRole: nav.isNavTagOrRole,
            hasNavDescendant: nav.hasNavDescendant,
            linkCount: nav.linkCount,
        });
    }

    /**
     * The one gate that decides whether to paint: true only for a confirmed
     * collapsed -> expanded transition. Deliberately trivial — all the real
     * semantics live in classifyNavDrawerStateInfo above. An 'ambiguous' (or
     * missing) prevState can never stand in for a confirmed collapsed
     * baseline, which is what stops an ambient sticky bar (never
     * confidently collapsed to begin with) from ever being treated as
     * "just opened."
     */
    function isNavDrawerOpenTransition(prevState, currState) {
        return prevState === 'collapsed' && currState === 'expanded';
    }

    /**
     * Relaxed nav/menu classifier with NO position requirement — unlike
     * isLikelyNavDrawer (which exists to safely override the covering-sheet
     * curtain guard for position:fixed drawers), this is meant to pair with
     * "does the site's own authored CSS give this an !important opaque
     * background we just defeated" (see content.js's
     * restoreAuthoredChromeOpacity). Many real menus — WordPress/Divi-style
     * dropdowns included — are position:static/relative/absolute, expanding
     * in place rather than floating as a fixed overlay, so the fixed-only
     * gate would miss them entirely.
     */
    function isLikelyNavMenuInfo(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < 40 || height < 20) return false;
        return !!info.isNavTagOrRole || !!info.hasNavDescendant
            || (info.linkCount || 0) >= 3;
    }

    function isLikelyNavMenu(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        // Same reasoning as isLikelyNavDrawer above — a CMP dialog must stay
        // governed by reopaqueOverlays, not get repainted here.
        if (isOverlayChrome(el)) return false;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;
        var style;
        try { style = styleFn(el); } catch (e) { return false; }
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return false; }
        var nav = navSignalsFromElement(el);
        return isLikelyNavMenuInfo({
            visibility: style.visibility,
            opacity: style.opacity,
            width: rect.width,
            height: rect.height,
            isNavTagOrRole: nav.isNavTagOrRole,
            hasNavDescendant: nav.hasNavDescendant,
            linkCount: nav.linkCount,
        });
    }

    var AUTHORED_SURFACE_MIN_SIZE = 8;
    var AUTHORED_SURFACE_DECOY_MIN_WIDTH_FRAC = 0.7;
    var AUTHORED_SURFACE_DECOY_MIN_HEIGHT_FRAC = 0.25;

    /**
     * Size-permissive counterpart to isLikelyNavMenu for
     * restoreAuthoredChromeOpacity, for a compact UI surface with no nav
     * semantics at all — a stat card, a pill button ("Sign in"), a selected-
     * tab highlight, a search-bar pill — that the site marked !important
     * opaque but is well below isLikelyModalCard's MODAL_MIN_WIDTH/HEIGHT
     * (160x80) floor. Deliberately has NO size floor of its own (the whole
     * point is to catch things below the modal-card one) but IS bounded:
     * excludes full-viewport/covering-sheet sizes (isFullViewportRect/
     * isCoveringSheetRect) plus a tighter own ceiling for the case those two
     * don't reach — a promo/hero card sized ~90vw x 35vh passes neither
     * (isCoveringSheetRect needs >=45vh) but has no business being restored
     * on the authored-opacity signal alone. That extra ceiling requires BOTH
     * dimensions to be simultaneously large (width AND height, not either
     * alone) — a lone width (or height) floor would also reject an entirely
     * legitimate full-width, short search-bar pill (~94vw x ~6vh on a phone
     * screen — confirmed via live-engine test to be exactly this shape), an
     * ordinary and common "chrome bar" shape, not the wide-and-tall promo-
     * card shape this ceiling exists to catch. Also excludes an element that
     * is one of several DOM siblings sharing its exact class name — the
     * same infinite-scroll/card-grid-batch protection
     * isFreshlyMountedContentPanel (content.js) already uses for the same
     * reason: a card-grid item with its own authored !important background
     * must stay governed by that transition-gated path, not get restored
     * unconditionally by this broader one.
     * @param {{ visibility?: string, opacity?: string, width?: number,
     *   height?: number, top?: number, left?: number, vh?: number,
     *   vw?: number, hasSiblingWithSameClass?: boolean }} info
     */
    function isLikelyAuthoredSurfaceInfo(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < AUTHORED_SURFACE_MIN_SIZE || height < AUTHORED_SURFACE_MIN_SIZE) return false;
        var vh = info.vh || 0;
        var vw = info.vw || 0;
        var sheetRect = {
            width: width,
            height: height,
            top: typeof info.top === 'number' ? info.top : 0,
            left: typeof info.left === 'number' ? info.left : 0,
        };
        if (isFullViewportRect(sheetRect, vh, vw)) return false;
        if (isCoveringSheetRect(sheetRect, vh, vw)) return false;
        if (vh > 0 && vw > 0
            && width > vw * AUTHORED_SURFACE_DECOY_MIN_WIDTH_FRAC
            && height > vh * AUTHORED_SURFACE_DECOY_MIN_HEIGHT_FRAC) {
            return false;
        }
        if (info.hasSiblingWithSameClass) return false;
        return true;
    }

    function isLikelyAuthoredSurface(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        if (isOverlayChrome(el)) return false;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;
        var style;
        try { style = styleFn(el); } catch (e) { return false; }
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return false; }
        var vp = resolveViewport(viewport);
        var hasSiblingWithSameClass = false;
        try {
            var cls = typeof el.className === 'string' ? el.className : '';
            if (cls && el.parentElement) {
                var sibs = el.parentElement.children;
                for (var i = 0; i < sibs.length; i++) {
                    if (sibs[i] !== el && sibs[i].className === cls) {
                        hasSiblingWithSameClass = true;
                        break;
                    }
                }
            }
        } catch (e3) {}
        return isLikelyAuthoredSurfaceInfo({
            visibility: style.visibility,
            opacity: style.opacity,
            width: rect.width,
            height: rect.height,
            top: rect.top,
            left: rect.left,
            vh: vp.vh,
            vw: vp.vw,
            hasSiblingWithSameClass: hasSiblingWithSameClass,
        });
    }

    // Position-agnostic counterpart to classifyNavDrawerState/Info above, for
    // menus that expand IN PLACE (display:none -> block, height:0 -> auto)
    // rather than as a position:fixed/sticky overlay — e.g. a Bootstrap-style
    // ".navbar-collapse" mobile menu, which is exactly the shape reported on
    // UC Davis OASIS: the menu is never fixed/sticky, so isLikelyNavDrawer /
    // classifyNavDrawerState can never apply to it no matter how the
    // transition gating is tuned — there is nothing to gate, because the
    // "expanded" side of that classifier requires a position it never has.
    //
    // isLikelyNavMenu (above) already exists as a position-agnostic
    // classifier, but it's paired with restoreAuthoredChromeOpacity, which
    // ALSO requires the site to have marked the background !important in its
    // own CSS — plenty of sites (plausibly OASIS) never do that, so nothing
    // today forces this shape of menu opaque at all. This is a second,
    // independent transition-gated path that doesn't depend on authored
    // !important intent.
    //
    // Deliberately stricter than isLikelyNavMenuInfo in one way, since
    // dropping the position requirement removes a whole axis of protection
    // against false positives (an ordinary always-present nav bar/sidebar
    // could otherwise qualify): it requires a genuine panel size (both width
    // AND height past a real floor, not either/or) to distinguish a
    // multi-item dropdown from an ordinary single-row nav bar — a thin,
    // full-width sticky bar (the wtatennis.com shape that caused the
    // original curtain bug) fails the height floor and stays 'ambiguous'
    // regardless of any position it takes on. The nav-signal check itself
    // (tag/role/descendant/link-count) is kept the same as isLikelyNavMenuInfo
    // — a common real-world shape here (Bootstrap's ".navbar-collapse", a
    // plain <ul>/<div> of <li><a> items with no <nav> wrapper or descendant
    // of its own) only ever satisfies the link-count fallback, so dropping
    // it would silently exclude exactly the pattern this exists to catch.
    var NAV_MENU_PANEL_MIN_WIDTH = 120;
    var NAV_MENU_PANEL_MIN_HEIGHT = 80;
    var NAV_MENU_PANEL_COLLAPSE_MAX_WIDTH = 20;
    var NAV_MENU_PANEL_COLLAPSE_MAX_HEIGHT = 10;
    var NAV_MENU_PANEL_MIN_LINKS = 5;

    /**
     * @param {{ visibility?: string, opacity?: string, display?: string,
     *   hiddenAttr?: boolean, ariaHidden?: boolean, offscreen?: boolean,
     *   width?: number, height?: number, isNavTagOrRole?: boolean,
     *   hasNavDescendant?: boolean, linkCount?: number }} info
     */
    function isLikelyNavMenuPanelInfo(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        if (info.display === 'none') return false;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < NAV_MENU_PANEL_MIN_WIDTH || height < NAV_MENU_PANEL_MIN_HEIGHT) return false;
        return !!info.isNavTagOrRole || !!info.hasNavDescendant
            || (info.linkCount || 0) >= NAV_MENU_PANEL_MIN_LINKS;
    }

    function isNavMenuPanelCollapsedInfo(info) {
        if (!info) return false;
        if (info.hiddenAttr || info.ariaHidden) return true;
        if (info.display === 'none') return true;
        if (info.visibility === 'hidden') return true;
        var opacity = parseFloat(info.opacity);
        if (!isNaN(opacity) && opacity <= 0.05) return true;
        if (info.offscreen) return true;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < 2 || height < 2) return true;
        return width < NAV_MENU_PANEL_COLLAPSE_MAX_WIDTH
            && height < NAV_MENU_PANEL_COLLAPSE_MAX_HEIGHT;
    }

    /** @returns {'expanded'|'collapsed'|'ambiguous'} */
    function classifyNavMenuPanelStateInfo(info) {
        if (isLikelyNavMenuPanelInfo(info)) return 'expanded';
        if (isNavMenuPanelCollapsedInfo(info)) return 'collapsed';
        return 'ambiguous';
    }

    /** @returns {'expanded'|'collapsed'|'ambiguous'|null} */
    // navSignals (optional): el -> navSignalsFromElement(el) precomputed for
    // a whole walk in one sweep (Session 8c: the subtree link query per
    // element was a pass's most expensive pre-step on big pages).
    function classifyNavMenuPanelState(el, getStyle, viewport, navSignals) {
        if (!el || el.nodeType !== 1) return null;
        var nav = (navSignals && navSignals(el)) || navSignalsFromElement(el);
        var hasNavSignal = !!nav.isNavTagOrRole || !!nav.hasNavDescendant
            || (nav.linkCount || 0) >= NAV_MENU_PANEL_MIN_LINKS;
        if (!hasNavSignal) return null;
        if (isOverlayChrome(el)) return null;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return null;
        var style;
        try { style = styleFn(el); } catch (e) { return null; }
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return null; }
        var vp = resolveViewport(viewport);
        var offscreen = rect.right <= 0 || rect.bottom <= 0
            || rect.left >= vp.vw || rect.top >= vp.vh;
        var hiddenAttr = !!(el.hidden || (el.hasAttribute && el.hasAttribute('hidden')));
        var ariaHidden = !!(el.getAttribute && el.getAttribute('aria-hidden') === 'true');
        return classifyNavMenuPanelStateInfo({
            visibility: style.visibility,
            opacity: style.opacity,
            display: style.display,
            width: rect.width,
            height: rect.height,
            offscreen: offscreen,
            hiddenAttr: hiddenAttr,
            ariaHidden: ariaHidden,
            isNavTagOrRole: nav.isNavTagOrRole,
            hasNavDescendant: nav.hasNavDescendant,
            linkCount: nav.linkCount,
        });
    }

    /**
     * Same content-substance gate as isModalCardShape (size floor, real
     * text, an interactive element) but WITHOUT the covering-sheet
     * exclusion (isCoveringSheetRect: >=75% viewport width AND >=45%
     * viewport height) — only the stricter full-viewport one stays. That
     * exclusion exists to protect isLikelyModalCard/findInnerModalCard,
     * which have no other way to tell a real card apart from an empty
     * curtain sized to match it, since neither is transition-gated. On a
     * narrow mobile viewport, an entirely ordinary in-flow card (a
     * date-picker, an accordion section) routinely crosses 75% width /
     * 45% height just by being a normal-sized block in a narrow, short
     * viewport — confirmed on booking.com's inline "Enter dates to see
     * prices" calendar (370x386 in a 390x664 viewport). This is only ever
     * called from classifyExpandedContentPanelStateInfo below, which is
     * ALWAYS paired with a confirmed collapsed -> expanded transition gate
     * in content.js (isNavDrawerOpenTransition) before anything gets
     * painted — a deceptive curtain has no reason to avoid position:fixed,
     * so it is caught by isLikelyModalCard's fixed-only path instead; an
     * in-flow div that only just grew from a confirmed-collapsed size is
     * far more characteristic of a legitimate expand-in-place panel.
     */
    function isExpandableContentPanelShape(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        if (isSearchChromeInfo(info)) return false;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < MODAL_MIN_WIDTH || height < MODAL_MIN_HEIGHT) return false;
        var sheetRect = {
            width: width,
            height: height,
            top: typeof info.top === 'number' ? info.top : 0,
            left: typeof info.left === 'number' ? info.left : 0,
        };
        if (isFullViewportRect(sheetRect, info.vh || 0, info.vw || 0)) return false;
        if ((info.textLength || 0) < MODAL_MIN_TEXT) return false;
        return !!info.hasAction;
    }

    /**
     * Position-agnostic counterpart to isLikelyModalCard, for cards that
     * expand IN PLACE (display:none -> block, height:0 -> auto) with no
     * position:fixed of their own AND no nav semantics — e.g. booking.com's
     * inline "Enter dates to see prices" date-picker: a plain, role-less
     * <div> in normal document flow (position: static) that grows from
     * collapsed to a large, texty, actionable white card when its trigger
     * is focused. isLikelyModalCard can never reach this shape (it requires
     * position:fixed, specifically to avoid flagging ordinary
     * absolute-positioned promo tiles/carousels as modals);
     * classifyNavMenuPanelState can't either (it requires nav tag/
     * descendant/link-count — a calendar has none of those). Uses the
     * purely-geometric isNavMenuPanelCollapsedInfo for the collapsed side —
     * its checks (hidden/display/visibility/opacity/offscreen/tiny-rect)
     * carry no nav-specific meaning despite the name.
     */
    function classifyExpandedContentPanelStateInfo(info) {
        if (isExpandableContentPanelShape(info)) return 'expanded';
        if (isNavMenuPanelCollapsedInfo(info)) return 'collapsed';
        return 'ambiguous';
    }

    /** @returns {'expanded'|'collapsed'|'ambiguous'|null} */
    function classifyExpandedContentPanelState(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return null;
        // ARIA overlays (role=dialog/menu/listbox, aria-modal, <dialog>,
        // [popover]) are already governed by reopaqueOverlays/
        // findInnerDialogPanel — never double-paint from this path.
        if (isOverlayChrome(el)) return null;
        if (isSearchChrome(el)) return null;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return null;
        var style;
        try { style = styleFn(el); } catch (e) { return null; }
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return null; }
        var vp = resolveViewport(viewport);
        var offscreen = rect.right <= 0 || rect.bottom <= 0
            || rect.left >= vp.vw || rect.top >= vp.vh;
        var hiddenAttr = !!(el.hidden || (el.hasAttribute && el.hasAttribute('hidden')));
        var ariaHidden = !!(el.getAttribute && el.getAttribute('aria-hidden') === 'true');
        var info = modalCardInfoFromElement(el, style, rect, vp);
        info.display = style.display;
        info.offscreen = offscreen;
        info.hiddenAttr = hiddenAttr;
        info.ariaHidden = ariaHidden;
        return classifyExpandedContentPanelStateInfo(info);
    }

    /**
     * Largest non-fullscreen card-like child under a full-viewport scrim.
     * Walks a few levels so portals that wrap the card in extra divs still hit.
     */
    function findInnerModalCard(el, getStyle, viewport, depth) {
        if (!el || !el.children || !el.children.length) return null;
        if (depth == null) depth = 0;
        if (depth > 3) return null;
        var best = null;
        var bestArea = 0;
        var children = el.children;
        for (var i = 0; i < children.length; i++) {
            var child = children[i];
            var childIsCard = false;
            if (child && child.nodeType === 1 && !isSearchChrome(child)) {
                var styleFn = resolveStyleFn(getStyle);
                var childStyle;
                var childRect;
                try { childStyle = styleFn && styleFn(child); } catch (e0) { childStyle = null; }
                try { childRect = child.getBoundingClientRect(); } catch (e1) { childRect = null; }
                if (childStyle && childRect) {
                    childIsCard = isInnerModalCardInfo(
                        modalCardInfoFromElement(child, childStyle, childRect, viewport)
                    );
                }
            }
            if (childIsCard) {
                var rect;
                try { rect = child.getBoundingClientRect(); } catch (e) { continue; }
                var area = (rect.width || 0) * (rect.height || 0);
                if (area > bestArea) {
                    bestArea = area;
                    best = child;
                }
            }
            var nested = findInnerModalCard(child, getStyle, viewport, depth + 1);
            if (nested) {
                var nRect;
                try { nRect = nested.getBoundingClientRect(); } catch (e2) { nRect = null; }
                var nArea = nRect ? (nRect.width || 0) * (nRect.height || 0) : 0;
                if (nArea > bestArea) {
                    bestArea = nArea;
                    best = nested;
                }
            }
        }
        return best;
    }

    /**
     * Full-viewport / covering-sheet inner panel under a genuine ARIA
     * dialog root (role="dialog"/"alertdialog", aria-modal, <dialog>,
     * [popover]). findInnerModalCard/isModalCardShape deliberately reject
     * covering-sheet sizes to protect against curtain artifacts (ad
     * wrappers, consent walls that stay empty) — but on mobile, a real
     * dialog's own content panel is routinely full-screen itself (e.g. a
     * "More" traveller/currency/language settings sheet: the
     * [role="dialog"] node carries no background of its own, and the
     * actual white panel is a plain, role-less <div> one level inside it,
     * sized to the full viewport). A content-substance signal — real text
     * plus interactive elements or links — is what tells an authentic
     * panel apart from an empty curtain div, which essentially never
     * carries this much content. Only called when the search root is
     * already a confirmed ARIA overlay root (see isOverlayRoot), so this
     * never fires on an anonymous curtain wrapper.
     */
    function isLikelyDialogPanelInfo(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        var width = info.width || 0;
        var height = info.height || 0;
        if (width < 1 || height < 1) return false;
        if ((info.textLength || 0) < DIALOG_PANEL_MIN_TEXT) return false;
        return !!info.hasAction || (info.linkCount || 0) >= DIALOG_PANEL_MIN_LINKS;
    }

    /**
     * Shallowest content-bearing descendant under a genuine ARIA dialog
     * root, allowing full-viewport sizes (unlike findInnerModalCard).
     * Searches level-by-level (breadth-first), not by largest area: a
     * scrollable content sub-div nested a level or two deeper routinely has
     * a taller bounding rect (its full scroll height) than the actual panel
     * wrapper that carries the real background one level below the dialog
     * root — area-first picking would match that inner scroller and leave
     * the panel's own header strip transparent above it. The true panel is
     * the outermost div with real content, so the first level with any
     * match wins; only among multiple candidates at that same level is the
     * largest preferred.
     */
    function findInnerDialogPanel(el, getStyle, viewport) {
        if (!el) return null;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return null;
        var queue = [el];
        var depth = 0;
        while (queue.length && depth < 4) {
            var nextQueue = [];
            var levelBest = null;
            var levelBestArea = 0;
            for (var q = 0; q < queue.length; q++) {
                var node = queue[q];
                if (!node || !node.children) continue;
                var children = node.children;
                for (var i = 0; i < children.length; i++) {
                    var child = children[i];
                    if (!child || child.nodeType !== 1 || isSearchChrome(child)) continue;
                    var childStyle;
                    var childRect;
                    try { childStyle = styleFn(child); } catch (e0) { childStyle = null; }
                    try { childRect = child.getBoundingClientRect(); } catch (e1) { childRect = null; }
                    if (childStyle && childRect
                        && isLikelyDialogPanelInfo(
                            modalCardInfoFromElement(child, childStyle, childRect, viewport)
                        )) {
                        var area = (childRect.width || 0) * (childRect.height || 0);
                        if (area > levelBestArea) {
                            levelBestArea = area;
                            levelBest = child;
                        }
                    }
                    nextQueue.push(child);
                }
            }
            if (levelBest) return levelBest;
            queue = nextQueue;
            depth++;
        }
        return null;
    }

    // Ad-network / tracking-widget "overlay tier" z-index floor — the same
    // threshold content.js's modal-card path already uses inline ("Overlay-
    // tier shells (OneSignal / OneTrust / video float) must stay
    // transparent") to tell a deliberately-opened app-shell UI surface apart
    // from an intrusive third-party overlay widget. Named here so the non-
    // ARIA fullscreen-panel fallback below can reuse the exact same,
    // already-proven cutoff rather than inventing a new number.
    var OVERLAY_TIER_Z_INDEX_FLOOR = 1000;

    /**
     * Last-resort "paint the root itself" signal for a non-ARIA,
     * position:fixed, covering-sheet element that content.js's
     * visitOverlayModalWalk has already decided is worth checking (via its
     * own position/size gating), but for which neither findInnerModalCard
     * nor findInnerDialogPanel found a smaller delegate to paint instead —
     * e.g. a Shopify Dawn-theme cart drawer (`position:fixed; width:100%;
     * max-width:531px`, which is 100% width on any phone-width viewport):
     * its entire panel IS the intended content, with nothing smaller inside
     * to delegate to, and it carries no nav semantics either (so
     * isLikelyNavDrawer never claims it, leaving it with no other path to
     * ever become opaque).
     *
     * Unlike the ARIA-root fallback in content.js (gated on isOverlayRoot),
     * there's no ARIA declaration here to lean on, so this requires two
     * independent structural signals instead: real content (hasAction +
     * enough text — the same low bar isModalCardShape already uses
     * elsewhere) AND a z-index below the ad/tracking overlay tier
     * (OVERLAY_TIER_Z_INDEX_FLOOR). Neither signal alone reliably tells a
     * curtain apart from a real panel (an ad curtain can have a close
     * button and some text; a legitimate panel can have z-index:auto) — the
     * combination, plus every gate the caller already applied before
     * reaching this point (position:fixed, covering-sheet, not already
     * ARIA/nav-drawer overlay chrome), is what keeps this narrow.
     * @param {{ textLength?: number, hasAction?: boolean,
     *   zIndex?: string|number }} info
     */
    function isLikelyNonAriaFullscreenPanelInfo(info) {
        if (!info) return false;
        if ((info.textLength || 0) < MODAL_MIN_TEXT) return false;
        if (!info.hasAction) return false;
        var z = parseInt(info.zIndex, 10);
        if (!isNaN(z) && z >= OVERLAY_TIER_Z_INDEX_FLOOR) return false;
        return true;
    }

    function isLikelyNonAriaFullscreenPanel(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;
        var style;
        try { style = styleFn(el); } catch (e) { return false; }
        var text = '';
        try { text = String(el.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e2) {}
        return isLikelyNonAriaFullscreenPanelInfo({
            textLength: text.length,
            hasAction: elementHasAction(el),
            zIndex: style.zIndex,
        });
    }

    /**
     * Predicate inputs for unit tests without a live DOM walk.
     * @param {{ tag?: string, role?: string|null, ariaModal?: string|null,
     *   className?: string, inSvg?: boolean, mask?: string, visibility?: string,
     *   opacity?: string, width?: number, height?: number, overlayRoot?: boolean,
     *   insideFloatingBanner?: boolean, modalCard?: boolean,
     *   hasSearchField?: boolean, textLength?: number }} info
     */
    function shouldSkipBrightElement(info) {
        if (!info) return true;
        var tag = (info.tag || '').toUpperCase();
        if (tag === 'HTML' || tag === 'BODY') return true;
        // Computed once, reused at the two BUTTON-specific carve-outs below
        // (BRIGHT_SKIP_TAGS and the icon-className check) — a small,
        // icon-only button (mic/send in a chat composer, a docked close/
        // clear control) is the one BUTTON shape allowed through; a
        // text-labeled button never is (see isLikelySmallIconOnlyButtonInfo).
        var isIconOnlyButton = tag === 'BUTTON' && isLikelySmallIconOnlyButtonInfo(info);
        if (tag === 'SVG') {
            if ((info.width || 0) < SVG_BACKGROUND_MIN_SIZE || (info.height || 0) < SVG_BACKGROUND_MIN_SIZE) {
                return true;
            }
        } else if (BRIGHT_SKIP_TAGS[tag]) {
            if (!isIconOnlyButton) return true;
        }
        if (info.role === 'button' && !isIconOnlyButton) {
            // Large Ask/search composer shells are role=button but must still
            // have their white fill cleared. Small chips / Reserve stay skipped.
            var composer = !!info.hasSearchField
                && (info.width || 0) >= MODAL_MIN_WIDTH
                && (info.height || 0) >= TOP_CHROME_MIN_HEIGHT;
            if (!composer) return true;
        }
        // A qualifying icon-only button plausibly carries "icon" in its own
        // className (e.g. "mic-icon-button") — without this exemption this
        // pre-existing icon-glyph-color-protection rule would immediately
        // re-skip exactly the element the carve-out above just let through.
        if (info.className && /icon/i.test(info.className) && !isIconOnlyButton) return true;
        if (info.inSvg) return true;
        if (info.mask && info.mask !== 'none') return true;
        if (info.visibility === 'hidden' || info.opacity === '0') return true;
        // Skip clearing the dialog / floating-banner / modal-card ROOT;
        // descendants may still clear so white inner cards don't sit under themed text.
        if (info.overlayRoot) return true;
        if (info.floatingBannerRoot) return true;
        if (info.modalCard) return true;
        if ((info.width || 0) < 1 || (info.height || 0) < 1) return true;
        if ((info.width || 0) < 32 && (info.height || 0) < 32) return true;
        return false;
    }

    /**
     * Top-of-viewport app bar / search chrome. These are often `relative`
     * (Google Shopping <header>, many SERP toolbars) so the sticky pass
     * never sees them, and site dark-mode fills beat `header { transparent }`.
     * @param {{ tag?: string, role?: string|null, hasSearchField?: boolean,
     *   top?: number, width?: number, height?: number, vh?: number, vw?: number,
     *   visibility?: string, opacity?: string }} info
     */
    function isTopChromeBarInfo(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        var vh = info.vh || 0;
        var vw = info.vw || 0;
        if (vh < 1 || vw < 1) return false;
        if ((info.width || 0) < vw * TOP_CHROME_MIN_WIDTH_FRAC) return false;
        var height = info.height || 0;
        var tag = (info.tag || '').toUpperCase();
        var isSemanticHeaderTag = tag === 'HEADER' || tag === 'NAV';
        var maxVh = isSemanticHeaderTag ? TOP_CHROME_MAX_VH_SEMANTIC : TOP_CHROME_MAX_VH;
        if (height < TOP_CHROME_MIN_HEIGHT || height > vh * maxVh) return false;
        var top = info.top;
        if (typeof top !== 'number' || top < -20 || top > 80) return false;
        if (isSemanticHeaderTag) return true;
        if (info.role === 'banner' || info.role === 'search') return true;
        return !!info.hasSearchField;
    }

    function isTopChromeBar(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        if (el === document.documentElement || el === document.body) return false;
        var vp = resolveViewport(viewport);
        var styleFn = resolveStyleFn(getStyle);
        var style = null;
        if (styleFn) {
            try { style = styleFn(el); } catch (e) { style = null; }
        }
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return false; }
        return isTopChromeBarInfo({
            tag: el.tagName,
            role: el.getAttribute ? el.getAttribute('role') : null,
            hasSearchField: elementHasSearchField(el),
            top: rect.top,
            width: rect.width,
            height: rect.height,
            vh: vp.vh,
            vw: vp.vw,
            visibility: style ? style.visibility : 'visible',
            opacity: style ? style.opacity : '1',
        });
    }

    var ICON_CONTROL_MIN_SIZE = 20;
    var ICON_CONTROL_MAX_SIZE = 64;
    var ICON_CONTROL_MIN_ASPECT = 0.55;
    var ICON_CONTROL_MAX_ASPECT = 1.8;
    var ICON_CONTROL_MAX_TEXT = 16;

    /**
     * A small, icon-only, actionable control taken OUT of normal document
     * flow (position:fixed/absolute) to float over other visual content it
     * doesn't share layout with — a close/share/more-options button pinned
     * to the corner of a photo, video, or map (Google Shopping's item-photo
     * controls: share / kebab-menu / close, all confirmed via screenshot to
     * lose their backing and become hard to see once themed). These
     * routinely carry their own translucent scrim so the icon glyph stays
     * legible regardless of what's underneath — a background the universal
     * transparency rule strips like any other div/a, leaving a bare icon
     * with nothing behind it. `position` is the key discriminator versus an
     * ordinary icon button living in normal document flow on the page's own
     * themed background, which never needed its own backdrop and must NOT
     * get one invented for it (a `position:static` icon button matching the
     * rest of this shape is left alone). Also excludes anything already
     * governed by the ARIA overlay/menu machinery (`isOverlayChrome`) — a
     * dialog's own close button sits on a background reopaqueOverlays/
     * findInnerDialogPanel already painted, so a second backing chip there
     * would be redundant, not a fix.
     *
     * `inTextInputShell` excludes a mic/send/clear-style icon docked
     * (commonly `position:absolute`) inside a text-entry composer/input pill
     * — a very common pattern for chat and search UIs alike. Unlike a photo/
     * video/map, that shell already sits on a themed, predictable
     * background (the input's own), so painting a scrim there is never a
     * legibility fix — it only ever adds a stray, unexplained dark pill on
     * top of chrome that never needed backing (confirmed as the shape of a
     * reported bug: Google's AI-chat "Ask anything" composer icon buttons
     * showing dark oval artifacts that weren't there before theming).
     * @param {{ visibility?: string, opacity?: string, position?: string,
     *   width?: number, height?: number, textLength?: number,
     *   isActionable?: boolean, inTextInputShell?: boolean }} info
     */
    function isLikelyFloatingIconControlInfo(info) {
        if (!info) return false;
        if (info.visibility === 'hidden' || info.opacity === '0') return false;
        if (info.position !== 'fixed' && info.position !== 'absolute') return false;
        if (info.inTextInputShell) return false;
        var w = info.width || 0;
        var h = info.height || 0;
        if (w < ICON_CONTROL_MIN_SIZE || w > ICON_CONTROL_MAX_SIZE) return false;
        if (h < ICON_CONTROL_MIN_SIZE || h > ICON_CONTROL_MAX_SIZE) return false;
        var ratio = w / h;
        if (ratio < ICON_CONTROL_MIN_ASPECT || ratio > ICON_CONTROL_MAX_ASPECT) return false;
        if ((info.textLength || 0) > ICON_CONTROL_MAX_TEXT) return false;
        return !!info.isActionable;
    }

    // The in-flow counterpart to isLikelyFloatingIconControlInfo above: a
    // small, icon-only <button> (mic/send/close-style control) docked
    // inline in normal document flow (position:static/relative — never
    // fixed/absolute, so it never qualifies for that heuristic above, which
    // only ever ADDS a scrim to floating controls). BUTTON is unconditionally
    // tag-skipped by shouldSkipBrightElement's BRIGHT_SKIP_TAGS check, so no
    // button's background is ever cleared without this carve-out.
    //
    // Position is deliberately not a signal here. With no way to read
    // :hover/:active state via JS, the only available signals are shape
    // (icon-sized, roughly square/pill) and content (no visible text label)
    // — a text-labeled button ("Sign in with Google", "Subscribe") must
    // never match, since a visible label is the strongest available signal
    // that a light/brand fill is intentional, not a stray pill artifact.
    var ICON_ONLY_BUTTON_MAX_TEXT = 1;

    /**
     * @param {{ width?: number, height?: number, textLength?: number }} info
     */
    function isLikelySmallIconOnlyButtonInfo(info) {
        if (!info) return false;
        var w = info.width || 0;
        var h = info.height || 0;
        if (w < ICON_CONTROL_MIN_SIZE || w > ICON_CONTROL_MAX_SIZE) return false;
        if (h < ICON_CONTROL_MIN_SIZE || h > ICON_CONTROL_MAX_SIZE) return false;
        var ratio = w / h;
        if (ratio < ICON_CONTROL_MIN_ASPECT || ratio > ICON_CONTROL_MAX_ASPECT) return false;
        return (info.textLength || 0) <= ICON_ONLY_BUTTON_MAX_TEXT;
    }

    // Bounded ancestor walk (small composer/toolbar shells only — a handful
    // of levels, never the whole document) checking whether `el` sits near
    // a text-entry field via the same elementHasSearchField signal already
    // used elsewhere (its selector list includes a bare `textarea`, so this
    // generalizes to any chat/typing composer, not just search boxes).
    var TEXT_INPUT_SHELL_MAX_DEPTH = 5;

    function isNearTextInputShell(el) {
        var node = el && el.parentElement;
        for (var depth = 0; node && depth < TEXT_INPUT_SHELL_MAX_DEPTH; depth++) {
            if (elementHasSearchField(node)) return true;
            node = node.parentElement;
        }
        return false;
    }

    // The text a box shows, whitespace collapsed, stopping once it passes
    // `limit` characters (the rest isn't read). Script, style, template
    // and <noscript> content are not shown: with scripts on, a <noscript>
    // fallback is raw text (Session 20, AMZ-8: Amazon's "More like this"
    // pill holds `<noscript><img …/></noscript>`, so its textContent was
    // 127 characters and the 32 px pill never counted as an icon control).
    var HIDDEN_TEXT_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1 };
    var ICON_CONTROL_TEXT_SCAN = 64;
    function shownText(node, limit) {
        var out = '';
        var n = node.firstChild;
        while (n) {
            if (n.nodeType === 3) {
                out += n.data;
                if (out.length > limit * 2 && out.replace(/\s+/g, ' ').trim().length > limit) break;
            } else if (n.nodeType === 1 && n.firstChild && !HIDDEN_TEXT_TAGS[String(n.tagName).toUpperCase()]) {
                n = n.firstChild;
                continue;
            }
            while (n && n !== node && !n.nextSibling) n = n.parentNode;
            if (!n || n === node) break;
            n = n.nextSibling;
        }
        return out.replace(/\s+/g, ' ').trim();
    }

    function isLikelyFloatingIconControl(el, getStyle, viewport) {
        if (!el || el.nodeType !== 1) return false;
        var styleFn = resolveStyleFn(getStyle);
        if (!styleFn) return false;
        var style;
        try { style = styleFn(el); } catch (e) { return false; }
        // Cheap gates first — mirrors isLikelyFloatingIconControlInfo's own
        // first two checks, so bailing here changes no outcome, only skips
        // the overlay/search-chrome lookups (closest(), a layout read and a
        // subtree query each) and getBoundingClientRect/textContent for
        // nearly every element (not fixed/absolute). Session 8c: those
        // lookups ran first and were the walk's most expensive visitor.
        if (style.visibility === 'hidden' || style.opacity === '0') return false;
        if (style.position !== 'fixed' && style.position !== 'absolute') return false;
        if (isOverlayChrome(el)) return false;
        if (isSearchChrome(el)) return false;
        var rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return false; }
        var text = '';
        try { text = shownText(el, ICON_CONTROL_TEXT_SCAN); } catch (e3) {}
        var tag = (el.tagName || '').toUpperCase();
        var role = el.getAttribute ? el.getAttribute('role') : null;
        var isActionable = tag === 'A' || tag === 'BUTTON' || role === 'button' || role === 'link'
            || style.cursor === 'pointer';
        return isLikelyFloatingIconControlInfo({
            visibility: style.visibility,
            opacity: style.opacity,
            position: style.position,
            width: rect.width,
            height: rect.height,
            textLength: text.length,
            isActionable: isActionable,
            inTextInputShell: isNearTextInputShell(el),
        });
    }

    /**
     * Identity/visibility vetoes for the fixed/sticky layer rule. Size,
     * z-index and child coverage are NOT vetoes any more (Session 4): they
     * were guesses at whether the site's own layer was opaque, and both
     * kinds of wrong guess shipped (Airbnb's header and tab bar left
     * see-through; Wikipedia's drawer and Airbnb's cookie card cleared).
     * content.js now reads the authored paint instead (classifyAuthoredPaint)
     * and routes covering sheets through the overlay rule.
     * @param {{ position?: string, mask?: string, visibility?: string,
     *   opacity?: string, overlayChrome?: boolean, width?: number,
     *   height?: number, tag?: string, id?: string, className?: string }} info
     */
    // Returns the name of the first rule that vetoes the layer rule, or null
    // when it applies. The debug HUD shows the reason; shouldSkipStickyElement
    // is the boolean form.
    function stickySkipReason(info) {
        if (!info) return 'no-info';
        var pos = info.position;
        if (pos !== 'fixed' && pos !== 'sticky') return 'not-fixed-or-sticky';
        var tag = (info.tag || '').toUpperCase();
        if (STICKY_SKIP_TAGS[tag]) return 'skip-tag';
        if (info.mask && info.mask !== 'none') return 'masked';
        if (info.visibility === 'hidden' || info.opacity === '0') return 'hidden';
        if (info.overlayChrome) return 'overlay-chrome';
        if (isAmpOverlayChromeInfo(info)) return 'amp-overlay-chrome';
        if ((info.width || 0) < 1 || (info.height || 0) < 1) return 'zero-size';
        return null;
    }

    /**
     * The layer & overlay rule's per-node verdict, from the paint the SITE
     * authored for the node (content.js readAuthoredPaint):
     *   'opaque' — paint the theme surface here and stop descending:
     *              alpha >= 0.5, or any visible tint behind a backdrop
     *              blur (frosted bars are opaque in effect).
     *   'scrim'  — overlay mode only: a dark translucent backdrop. Keep its
     *              authored color (dimmed, not solid, not cleared) and keep
     *              descending to find the card.
     *   'fade'   — no background color, a gradient fading between opaque
     *              and transparent stops: repaint the gradient in the
     *              theme color (themeGradient) and keep descending.
     *   'clear'  — transparent or a faint wash: leave it, keep descending.
     * A gradient with every stop >= 0.5 alpha (and no background color) is
     * 'opaque'. In layer mode a dark translucent bar at >= 0.5 is 'opaque':
     * it's a surface with text on it, which needs the theme surface + theme
     * text.
     * A layer that covers the screen (`covering`) is a backdrop, not a
     * card: in overlay mode a dark translucent one stays 'scrim' even
     * behind a blur (Reddit's "Save draft?" backdrop). Its own CSS
     * `opacity` counts toward how translucent it is: Google dims the page
     * behind its expanded composer with an opaque #000 layer at opacity .6
     * (G-7), which read as an opaque card and was painted the theme color.
     * @param {{ bg?: string, backdrop?: string, img?: string, opacity?: string }|null} paint
     * @param {'layer'|'overlay'} mode
     * @param {boolean} [covering]
     * @returns {'opaque'|'scrim'|'fade'|'clear'}
     */
    function classifyAuthoredPaint(paint, mode, covering) {
        if (!paint) return 'clear';
        var c = parseCssRgb(paint.bg);
        var a = c ? c.a : 0;
        var blurred = !!paint.backdrop && paint.backdrop !== 'none';
        // Frosted glass with no fill of its own (Urban Plates' sticky
        // checkout bar: transparent + backdrop-filter blur): the blur is
        // what hides the content under it, and the strip removes the blur,
        // so it's an opaque surface. A covering one is a backdrop, below.
        if (a <= AUTHORED_PAINT_MIN_ALPHA && blurred && !covering) return 'opaque';
        if (a <= AUTHORED_PAINT_MIN_ALPHA) {
            // A surface painted with a gradient and no background color (a
            // solid `linear-gradient(#fff, #fff)` band, a fade into the
            // page color). The strip leaves background-image alone, so
            // the site's own color would stay.
            var stops = gradientStopAlphas(paint.img);
            if (!stops) return 'clear';
            if (stops.min >= 0.5) return 'opaque';
            if (stops.max >= 0.5) return 'fade';
            return 'clear';
        }
        var dark = Math.max(c.r, c.g, c.b) <= AUTHORED_SCRIM_MAX_CHANNEL;
        if (mode === 'overlay' && covering && dark && paint.opacity != null) {
            var op = parseFloat(paint.opacity);
            if (op >= 0 && op < 1) a *= op;
        }
        if (mode === 'overlay' && dark && a < AUTHORED_SCRIM_MAX_ALPHA && (!blurred || covering)) return 'scrim';
        if (a >= 0.5 || blurred) return 'opaque';
        return 'clear';
    }
    var AUTHORED_PAINT_MIN_ALPHA = 0.05;

    // { min, max } alpha over a pure gradient's color stops (null if the
    // value isn't a gradient, has a url() layer, or names no colors).
    // Every color stop form a computed gradient can carry (see
    // parseCssColorFunction): Safari's `transparent` stop was skipped, so
    // a fade from transparent read as opaque (all its matched stops were).
    var CSS_COLOR_RE = /rgba?\([^)]*\)|hsla?\((?!\s*from\b)[^)]*\)|color\([^)]*\)|\b(?:oklch|oklab|lab|lch)\([^)]*\)|#[0-9a-f]{3,8}\b|\btransparent\b/gi;
    function gradientStopAlphas(value) {
        if (!isGradientBackgroundImage(value)) return null;
        var m = String(value).match(CSS_COLOR_RE);
        if (!m) return null;
        var min = 1;
        var max = 0;
        for (var i = 0; i < m.length; i++) {
            var c = parseCssRgb(m[i]);
            var a = c ? c.a : 0;
            if (a < min) min = a;
            if (a > max) max = a;
        }
        return { min: min, max: max };
    }

    /**
     * The authored gradient with every color stop replaced by `token` at
     * that stop's alpha, so a fade or a gradient band keeps its shape in
     * the theme color. Computed values serialize colors as rgb()/rgba().
     * Null for anything but a pure gradient.
     */
    function themeGradient(value, token) {
        if (!gradientStopAlphas(value)) return null;
        return String(value).replace(CSS_COLOR_RE, function (col) {
            var c = parseCssRgb(col);
            var a = c ? c.a : 0;
            if (a <= 0) return 'transparent';
            if (a >= 1) return token;
            return 'color-mix(in srgb, ' + token + ' ' + Math.round(a * 100) + '%, transparent)';
        });
    }
    /**
     * A drawer leaf painted in the drawer's own fill (Session 16, CG-5):
     * the same color within 2 per channel (a P3 token converted to sRGB
     * can round a step apart between two elements), opaque.
     */
    function sameDrawerFill(c, fill) {
        if (!c || !fill || c.a < 0.99) return false;
        return Math.abs(c.r - fill.r) <= 2 && Math.abs(c.g - fill.g) <= 2 && Math.abs(c.b - fill.b) <= 2;
    }
    /**
     * A gradient drawn only in the drawer's fill and transparency (a fade
     * into the drawer's color, built from its token): every stop is either
     * clear or the fill at some alpha. Its stops re-tinted with `token`
     * (themeGradient), else null.
     */
    function drawerFillGradient(value, fill, token) {
        if (!fill || !gradientStopAlphas(value)) return null;
        var m = String(value).match(CSS_COLOR_RE);
        var seen = false;
        for (var i = 0; m && i < m.length; i++) {
            var c = parseCssRgb(m[i]);
            if (!c) return null;
            if (c.a <= 0) continue;
            if (!sameDrawerFill({ r: c.r, g: c.g, b: c.b, a: 1 }, fill)) return null;
            seen = true;
        }
        return seen ? themeGradient(value, token) : null;
    }
    /**
     * The color a fade fades into: its most opaque stop (null unless the
     * value is a pure gradient with a stop at >= 0.5 alpha).
     */
    function gradientFadeColor(value) {
        if (!gradientStopAlphas(value)) return null;
        var m = String(value).match(CSS_COLOR_RE);
        var best = null;
        for (var i = 0; m && i < m.length; i++) {
            var c = parseCssRgb(m[i]);
            if (c && (!best || c.a > best.a)) best = c;
        }
        return best && best.a >= 0.5 ? best : null;
    }
    /**
     * A cover fade over the element's own fill (Session 8c, X-14: CSS
     * "scroll shadows", `background: linear-gradient(white 30%, transparent)
     * local, ..., white` on a scrolling table). The authored paint is an
     * opaque color, so classifyAuthoredPaint calls it opaque; but the strip
     * clears that color and leaves the white covers. Returns the fill the
     * covers fade into when the gradient has a transparent stop and its
     * opaque stop matches the element's own opaque fill, else null.
     * @param {{ bg?: string, img?: string }} paint authored paint
     */
    function selfCoverFadeFill(paint) {
        if (!paint || !paint.img || paint.img === 'none') return null;
        var fill = parseCssRgb(paint.bg);
        if (!fill || fill.a < 0.5) return null;
        var stops = gradientStopAlphas(paint.img);
        if (!stops || stops.min >= 0.5) return null;
        return isMaskFill(gradientFadeColor(paint.img), fill) ? fill : null;
    }
    var AUTHORED_SCRIM_MAX_ALPHA = 0.95;
    var AUTHORED_SCRIM_MAX_CHANNEL = 96;

    /**
     * Mask elements: a small element painted its container's color to hide
     * a line under it (a floating label on an outlined input's border, a
     * square that cuts a comment thread line off below the last reply).
     * True when one of the neighbors' lines crosses `rect`: a visible
     * border edge, or a hairline element (<= 2 px thick).
     * neighbors: [{ rect, top, right, bottom, left }] where each side is
     * the visible border width in px (0 = none).
     */
    var MASK_MAX_WIDTH = 320;
    var MASK_MAX_HEIGHT = 40;
    var MASK_MIN_SIZE = 4;
    function isMaskShape(rect) {
        return !!rect && rect.width >= MASK_MIN_SIZE && rect.height >= MASK_MIN_SIZE
            && rect.width <= MASK_MAX_WIDTH && rect.height <= MASK_MAX_HEIGHT;
    }
    function lineCrossesRect(n, r) {
        var nr = n.rect;
        if (!nr) return false;
        var xOverlap = Math.min(nr.right, r.right) - Math.max(nr.left, r.left) > 0;
        var yOverlap = Math.min(nr.bottom, r.bottom) - Math.max(nr.top, r.top) > 0;
        var inY = function (y) { return y >= r.top && y <= r.bottom; };
        var inX = function (x) { return x >= r.left && x <= r.right; };
        if (n.top > 0 && xOverlap && inY(nr.top)) return true;
        if (n.bottom > 0 && xOverlap && inY(nr.bottom)) return true;
        if (n.left > 0 && yOverlap && inX(nr.left)) return true;
        if (n.right > 0 && yOverlap && inX(nr.right)) return true;
        var thin = (nr.right - nr.left) <= 2 || (nr.bottom - nr.top) <= 2;
        return !!n.hairline && thin && xOverlap && yOverlap;
    }
    /**
     * A stacked cover (Session 8b, G-6): a bar lifted over the content
     * around it, painted its container's color (Google's "Show more"
     * backing). Bar-sized only: a full-page wrapper with a z-index isn't
     * covering anything the page color wouldn't, and painting it would
     * hide a gradient theme's background.
     */
    var STACKED_COVER_MIN_WIDTH = 40;
    var STACKED_COVER_MAX_HEIGHT = 160;
    function isStackedCoverShape(rect) {
        return !!rect && rect.width >= STACKED_COVER_MIN_WIDTH
            && rect.height >= MASK_MIN_SIZE && rect.height <= STACKED_COVER_MAX_HEIGHT;
    }
    /**
     * A subtle light divider (Session 8b, F-3: Urban Plates' checkout card,
     * `border: 1px solid #e9e9e9` on #fff): light, and barely different
     * from the authored fill it edges (under 1.3:1). Kept as authored on a
     * dark theme it's a bright line. fill: the element's own authored fill,
     * else what's behind it (null = the page, read as white).
     */
    var SUBTLE_BORDER_MIN_LUM = 0.7;
    var SUBTLE_BORDER_MAX_CONTRAST = 1.3;
    // Session 23 gate: neutral borders off the theme's own line (the site
    // color detector, both themes). On a dark theme a near-black line is
    // the site's dark page edge, unseen on the theme (Mozilla's button,
    // Genius' selects, Investopedia's menu rules, Urban Plates' footer, Sol
    // West's email field); on the light theme a light or mid-grey line is
    // the site's hairline (Census' header rule, Ulta's results, Crowdict's
    // tabs). Both take the theme's border. Colored lines are the site's.
    var THEMED_BORDER_MAX_CHROMA = 30;
    var DARK_BORDER_MAX_LUM = 0.008;
    var DARK_THEME_LIGHT_BORDER_MIN_LUM = 0.45;
    var LIGHT_THEME_BORDER_MIN_LUM = 0.3;
    var LIGHT_THEME_BORDER_MAX_LUM = 0.92;
    // Session 24 (BL-3): a neutral line that wouldn't show on the theme's
    // page (Toast's #252525 "+" ring and its rgba(0,0,0,.12) "Add items"
    // pill on a dark theme): composited over the theme background, under
    // this contrast it's 'faint' and takes the theme's border.
    var FAINT_BORDER_MAX_CONTRAST = 1.3;
    var FAINT_BORDER_MIN_ALPHA = 0.05;
    function themedBorderKind(border, themeLight, themeBg) {
        if (!border || border.a < FAINT_BORDER_MIN_ALPHA) return null;
        if (Math.max(border.r, border.g, border.b) - Math.min(border.r, border.g, border.b) > THEMED_BORDER_MAX_CHROMA) return null;
        if (themeBg) {
            var a = Math.min(1, border.a);
            var shown = { r: border.r * a + themeBg.r * (1 - a), g: border.g * a + themeBg.g * (1 - a), b: border.b * a + themeBg.b * (1 - a) };
            if (contrastRatio(relativeLuminance(shown.r, shown.g, shown.b), relativeLuminance(themeBg.r, themeBg.g, themeBg.b)) < FAINT_BORDER_MAX_CONTRAST) return 'faint';
        }
        if (border.a < 0.5) return null;
        var lb = relativeLuminance(border.r, border.g, border.b);
        // On a dark theme a light gray line is a bright stripe across the
        // themed page (Census' header rule, #d0dce1): the theme's border.
        if (!themeLight) return lb < DARK_BORDER_MAX_LUM ? 'dark' : lb >= DARK_THEME_LIGHT_BORDER_MIN_LUM ? 'light' : null;
        return lb >= LIGHT_THEME_BORDER_MIN_LUM && lb < LIGHT_THEME_BORDER_MAX_LUM ? 'light' : null;
    }
    /**
     * G-12 (Session 24b): an outline drawn as a box-shadow ring (`0 0 0
     * 1px`, no offset, no blur, not inset) is a border by another name.
     * Google's light results are white cards ringed `rgb(235,237,239) 0 0
     * 0 1px` on a gray page; themed dark, the cards and page took the
     * theme color and each gap showed two white lines. Each ring layer
     * that themedBorderKind would theme, or that is faint against the
     * authored `fill` it edges (Google's dark rings, #25282b on #22242a,
     * went black around white cards on Light Mode), gets `token`; other
     * layers are kept. Returns the rewritten value, or null when no layer
     * needs it. `fill` true: any ring layer (hasRingShadow).
     */
    var RING_MAX_SPREAD = 4;
    var FAINT_RING_MAX_CONTRAST = 1.35;
    var SHADOW_COLOR_RE = /(rgba?|hsla?|color|oklch|oklab|lab|lch)\([^)]*\)|#[0-9a-f]{3,8}\b/i;
    function ringFaintOn(c, fill) {
        if (!c || !fill || fill.a < 0.5) return false;
        var a = Math.min(1, c.a);
        var shown = { r: c.r * a + fill.r * (1 - a), g: c.g * a + fill.g * (1 - a), b: c.b * a + fill.b * (1 - a) };
        return contrastRatio(relativeLuminance(shown.r, shown.g, shown.b), relativeLuminance(fill.r, fill.g, fill.b)) < FAINT_RING_MAX_CONTRAST;
    }
    function hasRingShadow(boxShadow) {
        return themedRingShadow(boxShadow, false, null, 'x', true) !== null;
    }
    function themedRingShadow(boxShadow, themeLight, themeBg, token, fill) {
        if (!boxShadow || boxShadow === 'none') return null;
        var hit = false;
        // An inset ring is an inner border (Session 25: Slack's outline
        // "Request a demo", `#fff 0 0 0 2px inset`, white on Light Mode's
        // white); a wide inset one is a fill (parseInsetFills), kept by
        // the spread limit below.
        var layers = splitShadowLayers(String(boxShadow)).map(function (layer) {
            var m = layer.match(SHADOW_COLOR_RE);
            if (!m) return layer;
            var lens = layer.replace(m[0], '').match(/-?[\d.]+px/g) || [];
            if (lens.length < 4 || parseFloat(lens[0]) || parseFloat(lens[1]) || parseFloat(lens[2])) return layer;
            var spread = parseFloat(lens[3]);
            if (!(spread > 0 && spread <= RING_MAX_SPREAD)) return layer;
            var c = parseCssRgb(m[0]);
            if (!c || c.a < FAINT_BORDER_MIN_ALPHA) return layer;
            if (fill !== true && !themedBorderKind(c, themeLight, themeBg) && !ringFaintOn(c, fill)) return layer;
            hit = true;
            return layer.replace(m[0], token);
        });
        return hit ? layers.join(', ') : null;
    }
    /**
     * G-12 (Session 24b): secondary text, by its authored ink: a neutral
     * mid gray (a snippet's #6c6c6c, a URL's #3c4043, a dark site's
     * #9e9e9e), not near-black or near-white body text. It takes the
     * theme's muted token, as Google's own dark theme shows snippets and
     * URLs a step below its text.
     */
    var SECONDARY_INK_MIN_LUM = 0.02;
    var SECONDARY_INK_MAX_LUM = 0.6;
    var SECONDARY_INK_MAX_CHROMA = 24;
    function isSecondaryInk(c) {
        if (!c || c.a < 0.5) return false;
        if (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > SECONDARY_INK_MAX_CHROMA) return false;
        var l = relativeLuminance(c.r, c.g, c.b);
        return l > SECONDARY_INK_MIN_LUM && l < SECONDARY_INK_MAX_LUM;
    }
    /**
     * G-12 (Session 24b): a separator the site drew subtle against its own
     * fill (neutral, at most SUBTLE_SEPARATOR_MAX) that would stand out
     * on the theme: Google's dark rows (#515457 on #22242a, 2.0:1) were
     * 2.7:1 on High contrast's black and 7.8:1 on Light Mode's white.
     */
    var SUBTLE_SEPARATOR_MAX = 2.2;
    function lineContrastOn(c, bg) {
        var a = Math.min(1, c.a);
        var shown = { r: c.r * a + bg.r * (1 - a), g: c.g * a + bg.g * (1 - a), b: c.b * a + bg.b * (1 - a) };
        return contrastRatio(relativeLuminance(shown.r, shown.g, shown.b), relativeLuminance(bg.r, bg.g, bg.b));
    }
    function isStrongLineOnTheme(border, themeBg) {
        if (!border || border.a < 0.5 || !themeBg) return false;
        if (Math.max(border.r, border.g, border.b) - Math.min(border.r, border.g, border.b) > THEMED_BORDER_MAX_CHROMA) return false;
        return lineContrastOn(border, themeBg) > SUBTLE_SEPARATOR_MAX;
    }
    function isSubtleSeparator(border, fill) {
        if (!border || border.a < 0.5) return false;
        var f = fill && fill.a >= 0.5 ? fill : { r: 255, g: 255, b: 255, a: 1 };
        return lineContrastOn(border, f) <= SUBTLE_SEPARATOR_MAX;
    }
    function isSubtleLightBorder(border, fill) {
        if (!border || border.a < 0.5) return false;
        var lb = relativeLuminance(border.r, border.g, border.b);
        if (lb < SUBTLE_BORDER_MIN_LUM) return false;
        var f = fill && fill.a >= 0.5 ? fill : { r: 255, g: 255, b: 255 };
        return contrastRatio(lb, relativeLuminance(f.r, f.g, f.b)) < SUBTLE_BORDER_MAX_CONTRAST;
    }
    /**
     * BL-1 (Session 23): an inset box-shadow wide enough to cover the box
     * is a fill, not a ring. Toast's fields paint white with `box-shadow:
     * 0 0 0 30px #fff inset` (so do autofill overrides: `0 0 0 1000px #fff
     * inset`). Computed form: "rgb(255, 255, 255) 0px 0px 0px 30px inset,
     * …". Returns { fills: [rgb], rest: the other layers joined, or '' }.
     */
    var INSET_FILL_MIN_SPREAD = 6;
    function splitShadowLayers(value) {
        var out = [], depth = 0, start = 0;
        for (var i = 0; i < value.length; i++) {
            var ch = value.charAt(i);
            if (ch === '(') depth++;
            else if (ch === ')') depth--;
            else if (ch === ',' && depth === 0) { out.push(value.slice(start, i).trim()); start = i + 1; }
        }
        out.push(value.slice(start).trim());
        return out.filter(function (s) { return !!s; });
    }
    function parseInsetFills(boxShadow) {
        var res = { fills: [], rest: '' };
        if (!boxShadow || boxShadow === 'none') return res;
        var rest = [];
        var layers = splitShadowLayers(String(boxShadow));
        for (var i = 0; i < layers.length; i++) {
            var layer = layers[i];
            if (!/\binset\b/.test(layer)) { rest.push(layer); continue; }
            var colorMatch = layer.match(/(rgba?|hsla?|color|oklch|oklab|lab|lch)\([^)]*\)|#[0-9a-f]{3,8}\b/i);
            var c = colorMatch ? parseCssRgb(colorMatch[0]) : null;
            var lens = layer.replace(colorMatch ? colorMatch[0] : '', '').match(/-?[\d.]+px/g) || [];
            var spread = lens.length >= 4 ? parseFloat(lens[3]) : 0;
            if (c && c.a >= 0.5 && spread >= INSET_FILL_MIN_SPREAD) res.fills.push(c);
            else rest.push(layer);
        }
        res.rest = rest.join(', ');
        return res;
    }
    /**
     * A fill the site paints in a state (focus, open, checked, autofill…)
     * that the theme's text can't be read on: neutral (a colored state
     * fill carries meaning and keeps its own text decision) and under
     * 4.5:1 against the theme text. On a dark theme that's a light fill,
     * on a light theme a dark one.
     */
    function isUnreadableStateFill(fill, themeText) {
        if (!fill || fill.a < 0.5 || !themeText) return false;
        if (isChromaticFill(fill)) return false;
        return fillContrast(fill, themeText) < 4.5;
    }
    function isMaskOverLine(rect, neighbors) {
        if (!isMaskShape(rect) || !neighbors) return false;
        for (var i = 0; i < neighbors.length; i++) {
            if (lineCrossesRect(neighbors[i], rect)) return true;
        }
        return false;
    }
    /**
     * The mask's own fill must be opaque and match what it sits on: the
     * authored paint of the nearest ancestor that has one (null when no
     * ancestor painted anything, i.e. the page canvas, which can't be
     * read once themed: accepted).
     */
    var MASK_MATCH_MAX_CHANNEL_DIFF = 24;
    function isMaskFill(fill, behind) {
        if (!fill || fill.a < 0.5) return false;
        if (!behind) return true;
        return Math.abs(fill.r - behind.r) <= MASK_MATCH_MAX_CHANNEL_DIFF
            && Math.abs(fill.g - behind.g) <= MASK_MATCH_MAX_CHANNEL_DIFF
            && Math.abs(fill.b - behind.b) <= MASK_MATCH_MAX_CHANNEL_DIFF;
    }

    function shouldSkipStickyElement(info) {
        return stickySkipReason(info) !== null;
    }


    function contrastRatio(L1, L2) {
        var lighter = Math.max(L1, L2);
        var darker = Math.min(L1, L2);
        return (lighter + 0.05) / (darker + 0.05);
    }

    function parseHexColor(hex) {
        if (!hex || typeof hex !== 'string') return null;
        var h = hex.replace('#', '').trim();
        if (h.length === 3) {
            h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
        }
        if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
        return {
            r: parseInt(h.slice(0, 2), 16),
            g: parseInt(h.slice(2, 4), 16),
            b: parseInt(h.slice(4, 6), 16),
            a: 1,
        };
    }

    /**
     * First opaque computed background walking from el up to html.
     * Falls back to `fallbackHex` (theme background) when the stack is glass.
     * Session 8 (X-9): a node's fill can also be an opaque gradient (all
     * stops >= 0.5 alpha, averaged), or a fill layer under it: an earlier
     * absolutely positioned sibling that paints and covers the node, the
     * way Airbnb's category pill is two pointer-events:none gradient spans
     * under a position:relative label. Only a positioned node can sit on
     * such a layer, so static nodes (most of a page) skip the sibling look.
     */
    var FILL_LAYER_MAX_SIBLINGS = 4;
    function opaqueFillOf(style) {
        var parsed = parseCssRgb(style.backgroundColor);
        if (parsed && parsed.a >= 0.5) return parsed;
        var stops = gradientStopAlphas(style.backgroundImage);
        if (!stops || stops.min < 0.5) return null;
        var m = String(style.backgroundImage).match(CSS_COLOR_RE);
        var r = 0, g = 0, b = 0;
        for (var i = 0; i < m.length; i++) { var c = parseCssRgb(m[i]); r += c.r; g += c.g; b += c.b; }
        return { r: Math.round(r / m.length), g: Math.round(g / m.length), b: Math.round(b / m.length), a: 1 };
    }
    function fillLayerUnder(node, style, styleFn) {
        if (!style || !style.position || typeof node.getBoundingClientRect !== 'function') return null;
        // A z-indexed grid/flex item stacks over its siblings without being
        // positioned (Session 11, DP-1: Depop's Buy/Sell links, z-index 1 in
        // a grid, over the selected pill's light gradient thumb).
        if (style.position === 'static' && (!style.zIndex || style.zIndex === 'auto')) return null;
        var sib = node.previousElementSibling;
        var rect = null;
        for (var n = 0; sib && n < FILL_LAYER_MAX_SIBLINGS; n++, sib = sib.previousElementSibling) {
            var s;
            try { s = styleFn(sib); } catch (e) { continue; }
            if (!s || s.position !== 'absolute' || s.visibility === 'hidden' || parseFloat(s.opacity) < 0.5) continue;
            var fill = opaqueFillOf(s);
            if (!fill) continue;
            if (!rect) rect = node.getBoundingClientRect();
            var r = sib.getBoundingClientRect();
            var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
            if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) return fill;
        }
        return null;
    }
    /**
     * `cache` (optional WeakMap<Element, parsedColor|null>) memoizes the
     * ancestor walk per element for the lifetime of a single caller-owned
     * pass — safe ONLY because nothing in that pass mutates
     * `background-color` after this runs (see the caller in content.js's
     * contrast pass, which only ever writes `color`). Every ancestor
     * visited while resolving `el` is backfilled with the same result, so a
     * later sibling/descendant sharing that ancestor chain resolves in O(1)
     * instead of re-walking to the same opaque ancestor or fallback.
     */
    function effectiveBackground(el, getStyle, fallbackHex, cache) {
        var styleFn = resolveStyleFn(getStyle);
        var node = el;
        var visited = cache ? [] : null;
        var result;
        while (node && node.nodeType === 1) {
            if (cache && cache.has(node)) {
                result = cache.get(node);
                node = null;
                break;
            }
            if (visited) visited.push(node);
            if (styleFn) {
                var style;
                try { style = styleFn(node); } catch (e) { style = null; }
                if (style) {
                    var fill = opaqueFillOf(style) || fillLayerUnder(node, style, styleFn);
                    if (fill) { result = fill; node = null; break; }
                }
            }
            if (typeof document !== 'undefined') {
                if (node === document.documentElement || node === document.body) { node = null; break; }
            }
            // Out of a shadow root to its host: text in a component sits on
            // whatever the host sits on (Session 8b, contrast in shadow roots).
            node = node.parentElement || (node.parentNode && node.parentNode.host) || null;
        }
        if (result === undefined) result = parseHexColor(fallbackHex) || null;
        if (visited) {
            for (var i = 0; i < visited.length; i++) cache.set(visited[i], result);
        }
        return result;
    }

    /**
     * Session 15 (PS-1): the see-through paint between `el` and the fill
     * effectiveBackground settles on, blended over `fallbackHex`; null when
     * there is none. effectiveBackground skips a gradient with a stop under
     * 0.5 alpha and any translucent fill, so a card painted `linear-gradient(
     * rgba(255,255,255,.88), rgba(255,255,255,.4))` over a blur read as the
     * bare theme, and pale theme text was written on a white card. Each
     * layer counts with its most opaque stop (the worst place the text can
     * sit); layers stack from the bottom up, over the first opaque fill on
     * the way (else the theme). Paint under 0.15 alpha is a tint, not a fill.
     */
    var TRANSLUCENT_MIN_ALPHA = 0.15;
    var TRANSLUCENT_MAX_DEPTH = 12;
    function translucentPaintUnder(el, getStyle, fallbackHex) {
        var styleFn = resolveStyleFn(getStyle);
        var base = parseHexColor(fallbackHex);
        if (!styleFn || !base) return null;
        var layers = [];
        for (var node = el, d = 0; node && node.nodeType === 1 && d < TRANSLUCENT_MAX_DEPTH; d++) {
            var style;
            try { style = styleFn(node); } catch (e) { style = null; }
            if (style) {
                var opaque = opaqueFillOf(style);
                if (opaque) { base = opaque; break; }
                var best = null;
                var fill = parseCssRgb(style.backgroundColor);
                if (fill && fill.a >= TRANSLUCENT_MIN_ALPHA) best = fill;
                if (style.backgroundImage && style.backgroundImage !== 'none' && !/url\(/i.test(style.backgroundImage)) {
                    var m = String(style.backgroundImage).match(CSS_COLOR_RE) || [];
                    for (var i = 0; i < m.length; i++) {
                        var c = parseCssRgb(m[i]);
                        if (c && c.a >= TRANSLUCENT_MIN_ALPHA && (!best || c.a > best.a)) best = c;
                    }
                }
                if (best) layers.push(best);
            }
            if (typeof document !== 'undefined' && (node === document.documentElement || node === document.body)) break;
            node = node.parentElement || (node.parentNode && node.parentNode.host) || null;
        }
        if (!layers.length) return null;
        var r = base.r, g = base.g, b = base.b;
        for (var k = layers.length - 1; k >= 0; k--) {
            var a = Math.min(1, layers[k].a);
            r = layers[k].r * a + r * (1 - a);
            g = layers[k].g * a + g * (1 - a);
            b = layers[k].b * a + b * (1 - a);
        }
        return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: 1 };
    }

    /**
     * Whether text in `color` reads (minRatio, default 3) on the see-through
     * paint under `el` (translucentPaintUnder). True when there is none: the
     * fast text paths write only on the bare theme, and this keeps them off
     * a light card whose fill isn't decided yet (text waits for it).
     */
    function readsOnTranslucentPaint(color, el, getStyle, fallbackHex, minRatio) {
        var under = translucentPaintUnder(el, getStyle, fallbackHex);
        if (!under) return true;
        var c = parseHexColor(color) || parseCssRgb(color);
        if (!c) return true;
        var ratio = contrastRatio(relativeLuminance(c.r, c.g, c.b), relativeLuminance(under.r, under.g, under.b));
        return ratio >= (minRatio == null ? 3 : minRatio);
    }

    /**
     * Pick a text color readable on `bgParsed`.
     * Keeps `preferredHex` when it already meets minRatio; else black/white.
     */
    function pickReadableAgainstSurface(bgParsed, preferredHex, minRatio) {
        minRatio = minRatio == null ? 3.0 : minRatio;
        if (!bgParsed) return preferredHex || '#ffffff';
        var Lb = relativeLuminance(bgParsed.r, bgParsed.g, bgParsed.b);
        if (preferredHex) {
            var pref = parseHexColor(preferredHex);
            if (pref) {
                var Lp = relativeLuminance(pref.r, pref.g, pref.b);
                if (contrastRatio(Lp, Lb) >= minRatio) return preferredHex;
            }
        }
        var whiteScore = contrastRatio(1, Lb);
        var blackScore = contrastRatio(0, Lb);
        return whiteScore >= blackScore ? '#ffffff' : '#000000';
    }

    /**
     * Pick a text color readable on both wedge backgrounds.
     * Prefers `preferred` when it meets minRatio against both; else black/white.
     */
    function pickReadableAgainstBoth(preferredHex, darkHex, lightHex, minRatio) {
        minRatio = minRatio == null ? 3.0 : minRatio;
        var dark = parseHexColor(darkHex);
        var light = parseHexColor(lightHex);
        if (!dark || !light) return preferredHex || '#ffffff';
        var Ld = relativeLuminance(dark.r, dark.g, dark.b);
        var Ll = relativeLuminance(light.r, light.g, light.b);

        function ok(hex) {
            var c = parseHexColor(hex);
            if (!c) return false;
            var L = relativeLuminance(c.r, c.g, c.b);
            return contrastRatio(L, Ld) >= minRatio && contrastRatio(L, Ll) >= minRatio;
        }

        if (preferredHex && ok(preferredHex)) return preferredHex;

        var whiteScore = Math.min(
            contrastRatio(1, Ld),
            contrastRatio(1, Ll)
        );
        var blackScore = Math.min(
            contrastRatio(0, Ld),
            contrastRatio(0, Ll)
        );
        return whiteScore >= blackScore ? '#ffffff' : '#000000';
    }

    function hasPoorContrast(fgParsed, bgParsed, minRatio) {
        minRatio = minRatio == null ? 3.0 : minRatio;
        if (!fgParsed || !bgParsed) return false;
        if (bgParsed.a < 0.5) return false;
        var Lf = relativeLuminance(fgParsed.r, fgParsed.g, fgParsed.b);
        var Lb = relativeLuminance(bgParsed.r, bgParsed.g, bgParsed.b);
        return contrastRatio(Lf, Lb) < minRatio;
    }

    function isSpaShellId(id) {
        if (!id) return false;
        return !!SPA_SHELL_IDS[String(id)];
    }

    // `cache` (optional, a WeakMap kept for one pass): parent -> counts of
    // its children's short texts, built once per parent. Without it every
    // child re-reads every sibling's textContent, which is O(n^2) on a wide
    // list (1500 rows cost the contrast walk seconds).
    // The text under `node`, or null once it passes `limit` characters:
    // stops early instead of building textContent, which for <body> or a
    // page wrapper is the whole page's text plus inline CSS and JSON
    // (megabytes; Session 8c, 70-150 ms per container on GitHub/Airbnb).
    var LABEL_TEXT_LIMIT = 4096;
    function boundedText(node, limit) {
        var out = '';
        var n = node.firstChild;
        while (n) {
            if (n.nodeType === 3) {
                out += n.data;
                if (out.length > limit) return null;
            } else if (n.nodeType === 1 && n.firstChild) {
                n = n.firstChild;
                continue;
            }
            while (n && n !== node && !n.nextSibling) n = n.parentNode;
            if (!n || n === node) break;
            n = n.nextSibling;
        }
        return out;
    }

    function isStackedDuplicateLabel(el, cache) {
        if (!el || !el.parentElement || el.nodeType !== 1) return false;
        var text = '';
        try { text = boundedText(el, LABEL_TEXT_LIMIT); } catch (e) { return false; }
        if (text == null) return false;
        text = text.replace(/\s+/g, ' ').trim();
        if (!text || text.length > 96) return false;
        var parent = el.parentElement;
        var kids = parent.children;
        if (!kids || kids.length < 2) return false;
        var counts = cache ? cache.get(parent) : null;
        if (!counts) {
            counts = new Map();
            for (var i = 0; i < kids.length; i++) {
                var t = '';
                // Only short texts can match (text.length <= 96 above);
                // long ones are cut off unread.
                try { t = boundedText(kids[i], LABEL_TEXT_LIMIT); } catch (e2) { continue; }
                if (t == null) continue;
                t = t.replace(/\s+/g, ' ').trim();
                if (!t || t.length > 96) continue;
                counts.set(t, (counts.get(t) || 0) + 1);
            }
            if (cache) cache.set(parent, counts);
        }
        return (counts.get(text) || 0) >= 2;
    }

    /**
     * True when contrast should not rewrite this node: it is not painted for
     * sighted users. Visible aria-hidden presentational copies (Airbnb host
     * stats, icon SVGs using currentColor) must NOT be skipped here.
     */
    function isUnpaintedForContrast(info) {
        if (!info) return true;
        if (info.visibility === 'hidden') return true;
        if (info.display === 'none') return true;
        var opacity = parseFloat(info.opacity);
        if (!isNaN(opacity) && opacity === 0) return true;
        if ((info.width || 0) < 1 || (info.height || 0) < 1) return true;
        return false;
    }

    function isThemeBackgroundLight(hex) {
        var c = parseHexColor(hex);
        if (!c) return false;
        return relativeLuminance(c.r, c.g, c.b) >= LIGHT_SURFACE_LUM;
    }

    function isCustomElementTag(tag) {
        return typeof tag === 'string' && tag.indexOf('-') !== -1;
    }

    function isLargeLayoutShell(info) {
        if (!info) return false;
        if (isSpaShellId(info.id)) return true;
        var area = (info.width || 0) * (info.height || 0);
        var vp = (info.vh || 0) * (info.vw || 0);
        return vp > 0 && area >= vp * 0.5;
    }

    /** Card / section sized box — used to clear leftover gradients. */
    function isLargeLayoutNode(info) {
        if (!info) return false;
        var w = info.width || 0;
        var h = info.height || 0;
        if (w < 80 || h < 48) return false;
        var area = w * h;
        if (area >= 12000) return true;
        var vp = (info.vh || 0) * (info.vw || 0);
        return vp > 0 && area >= vp * 0.08;
    }

    /** Hyphenated custom element that behaves like a large layout div. */
    function isCustomLayoutElement(info) {
        if (!info || !isCustomElementTag(info.tag)) return false;
        return isLargeLayoutShell(info) || isLargeLayoutNode(info);
    }

    /** First color stop of a CSS gradient (computed rgb()/rgba() or hex), or null. */
    function firstGradientStop(value) {
        if (!isGradientBackgroundImage(value)) return null;
        var m = String(value).match(CSS_COLOR_RE);
        if (!m) return null;
        if (/^transparent$/i.test(m[0])) return { r: 0, g: 0, b: 0, a: 0 };
        return parseCssRgb(m[0]);
    }

    // A fill is "against" the theme when it sits on the other side of
    // light/dark from the theme background (a white button on a dark
    // theme); "neutral" when it has little color (white/gray/black, or a
    // pale tonal tint like Material's #e8def8), so it reads as a surface
    // rather than a brand color (#673ab7 has chroma 125).
    var CONTROL_NEUTRAL_MAX_CHROMA = 40;
    function fillAgainstTheme(fill, themeBgHex) {
        if (!fill) return false;
        var themeLight = isThemeBackgroundLight(themeBgHex);
        var L = relativeLuminance(fill.r, fill.g, fill.b);
        return themeLight ? L < 0.2 : L > 0.45;
    }
    function isNeutralFill(fill) {
        if (!fill) return false;
        return Math.max(fill.r, fill.g, fill.b) - Math.min(fill.r, fill.g, fill.b) <= CONTROL_NEUTRAL_MAX_CHROMA;
    }

    // A fill "stands apart" from what it sits on when the two differ in
    // luminance (contrast >= 1.18: Reddit's #e5ebee "Save" on a white
    // sheet is 1.2; a UA-default #efefef button on white, 1.15, doesn't)
    // or clearly in hue (a channel differs by >= 48).
    var FILL_APART_MIN_CONTRAST = 1.18;
    var FILL_APART_MIN_CHANNEL = 48;
    function fillContrast(a, b) {
        if (!a || !b) return 1;
        return contrastRatio(relativeLuminance(a.r, a.g, a.b), relativeLuminance(b.r, b.g, b.b));
    }
    function fillStandsApart(a, b) {
        if (!a || !b) return false;
        if (fillContrast(a, b) >= FILL_APART_MIN_CONTRAST) return true;
        return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) >= FILL_APART_MIN_CHANNEL;
    }

    /**
     * Buttons keep their own fill; what changes is decided from it (the
     * authored background color, or a gradient's first stop):
     *   'none'    no opaque fill (the text sits on the page: the contrast
     *             pass owns it), or the text already reads on the fill
     *   'surface' a full-width neutral fill against the theme (a white
     *             "See more" strip on a dark theme): paint it as a theme
     *             surface with theme text
     *   'text'    keep the fill, set a readable text color (`color`)
     *   'distinct' the fill stood apart from its container as authored but
     *             blends into the themed container: paint the theme's
     *             distinct control fill (`fill`, computed by the caller)
     *             with a readable text color
     * A button that stood apart from its container (`container`: the
     * authored paint of the nearest ancestor that has one; null = the
     * page, unknown) is a control, never a theme surface. One that
     * blended into its container becomes 'surface' (Session 8: at any
     * width; with the container unknown, only a full-width strip).
     * info: { fill, gradientStop, text, themeBg, themeText, widthFrac,
     *         container?, themedContainer?, distinctFill? }
     */
    // A neutral fill on the theme's side of lightness (a dark gray on a dark
    // theme): the kind of control fill that can be a tonal step of its
    // container rather than a brand color. settleButtons reads the
    // authored container only for fills like this (or ones that blend in).
    function isTonalStepFill(fill, themeBgHex) {
        return !!fill && fill.a >= 0.5 && isNeutralFill(fill) && !fillAgainstTheme(fill, themeBgHex);
    }
    var TONAL_STEP_MAX_CONTRAST = 1.6;
    // The themed container visibly differs from the authored one (a gray
    // drawer on a purple theme: 1.16:1, channels 23 apart, under the
    // stands-apart bar), not a near match (#212121 on #1C1C1E).
    var RETHEMED_MIN_CONTRAST = 1.08;
    var RETHEMED_MIN_CHANNEL = 16;
    function wasRethemed(authored, themed) {
        if (!authored || !themed) return false;
        if (fillContrast(authored, themed) >= RETHEMED_MIN_CONTRAST) return true;
        return Math.max(Math.abs(authored.r - themed.r), Math.abs(authored.g - themed.g), Math.abs(authored.b - themed.b)) >= RETHEMED_MIN_CHANNEL;
    }
    function isTonalStep(fill, container, themeBgHex) {
        return isTonalStepFill(fill, themeBgHex) && isTonalStepFill(container, themeBgHex)
            && fillContrast(fill, container) < TONAL_STEP_MAX_CONTRAST;
    }

    /**
     * C10 (Session 11, G-10): a page dim keeps its authored alpha (and the
     * site's opacity transition, which isn't touched); only its color
     * becomes a dark shade of the theme. Never opaque, never the site's
     * plain gray or black. Null for a fill with no alpha.
     */
    var SCRIM_THEME_SHARE = 40;
    function themedScrimColor(bg) {
        var c = parseCssRgb(bg);
        if (!c || !(c.a > 0)) return null;
        var shade = 'color-mix(in srgb, var(--aura-bg) ' + SCRIM_THEME_SHARE + '%, #000)';
        // An opaque fill dimmed by its own opacity (Google's #000 .lgo9kc,
        // GitHub's closed dropdowns at opacity 0) stays opaque: the opacity
        // does the dimming, and an opened panel must not turn see-through.
        var pct = Math.round(c.a * 100);
        if (pct >= 100) return shade;
        return 'color-mix(in srgb, ' + shade + ' ' + pct + '%, transparent)';
    }

    function buttonPaintDecision(info) {
        if (!info) return { mode: 'none' };
        // A gradient paints over the background color (often the UA's
        // ButtonFace on a <button>), so its first stop is the visible fill.
        var stop = info.gradientStop && info.gradientStop.a >= 0.5 ? info.gradientStop : null;
        var fill = stop || (info.fill && info.fill.a >= 0.5 ? info.fill : null);
        if (!fill) return { mode: 'none' };
        var apart = info.container ? fillStandsApart(fill, info.container) : null;
        // A neutral button that blended into its authored container (a
        // white arrow button on a white row) blends into the themed one, at
        // any width; with the container unknown (the page), only a strip.
        // Session 25: "blended" means the eye can't tell them apart (under
        // NEUTRAL_SAME_L): a light gray button on white (Pinterest's
        // #e5e5e0 "Continue with email", Coinbase's #eef0f3 icon buttons)
        // stood apart, and as a surface it took the flat theme's page color
        // and lost its shape. It takes a theme shade instead (theme first).
        var blended = apart === false && Math.abs(lightnessStar(fill) - lightnessStar(info.container)) < NEUTRAL_SAME_L;
        if (!stop && (blended || (apart === null && info.widthFrac >= 0.8)) && isNeutralFill(fill) && fillAgainstTheme(fill, info.themeBg)) {
            return { mode: 'surface', color: info.themeText };
        }
        if (apart === true && info.themedContainer && info.distinctFill
            && !fillStandsApart(fill, info.themedContainer)) {
            return { mode: 'distinct', color: pickReadableAgainstSurface(info.distinctFill, info.themeText, 4.5) };
        }
        // A tonal step of a container Aura re-themed (Session 11, CG-1b:
        // ChatGPT's #303030 search and gear circles on its #212121 drawer)
        // is the site's palette, not a brand fill: the same step from the
        // themed container, or it stays the site's gray on the theme.
        if (!stop && apart === true && info.themedContainer && info.distinctFill
            && isTonalStep(fill, info.container, info.themeBg)
            && wasRethemed(info.container, info.themedContainer)) {
            return { mode: 'distinct', color: pickReadableAgainstSurface(info.distinctFill, info.themeText, 4.5) };
        }
        // minText: 4.5 when the fill is one Aura changed (C12, Session 13);
        // a site's own fill keeps its design's 3:1 bar.
        var min = info.minText || 3.0;
        var text = info.text;
        if (text && !hasPoorContrast(text, fill, min)) return { mode: 'none' };
        return { mode: 'text', color: pickReadableAgainstSurface(fill, info.themeText, min) };
    }

    /**
     * Checkbox/radio/switch/selected controls show their state with their
     * own fill, which the universal strip leaves alone for them. A brand
     * (colored) fill is kept. A neutral fill against the theme (a white
     * unchecked box, a light-gray selected chip on a dark theme) becomes:
     *   'highlight' when the control is on (checked/selected): a theme
     *               highlight, so on and off stay distinct
     *   'clear'     when it's off: transparent, like any stripped surface
     *   'keep'      otherwise
     */
    /**
     * C12 (Session 13): a control fill that reads as a bright slab on a dark
     * theme: opaque enough to show, neutral (white/gray, not a brand color)
     * and light. Brand fills (red "Add to cart", blue "Join Prime") are not.
     */
    function isLightSlabFill(fill, themeBgHex) {
        if (!fill || fill.a < 0.5 || isThemeBackgroundLight(themeBgHex)) return false;
        return isNeutralFill(fill) && fillAgainstTheme(fill, themeBgHex);
    }
    /**
     * The gradient with every light neutral stop (see isLightSlabFill)
     * replaced by `rgb` at that stop's alpha; colored stops stay (Target's
     * "Ask Target" white center inside a brand conic ring). Null when no
     * stop changes or the value isn't a pure gradient.
     */
    function recolorLightStops(value, rgb, themeBgHex) {
        if (!gradientStopAlphas(value)) return null;
        var changed = false;
        var out = String(value).replace(CSS_COLOR_RE, function (col) {
            var c = parseCssRgb(col);
            if (!c || !isLightSlabFill({ r: c.r, g: c.g, b: c.b, a: 1 }, themeBgHex) || c.a <= 0) return col;
            changed = true;
            return c.a >= 1 ? 'rgb(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ')'
                : 'rgba(' + rgb.r + ', ' + rgb.g + ', ' + rgb.b + ', ' + c.a + ')';
        });
        return changed ? out : null;
    }
    /** Any light neutral stop at >= 0.5 alpha in a pure gradient. */
    function gradientHasLightSlabStop(value, themeBgHex) {
        if (!gradientStopAlphas(value)) return false;
        var m = String(value).match(CSS_COLOR_RE) || [];
        for (var i = 0; i < m.length; i++) {
            if (isLightSlabFill(parseCssRgb(m[i]), themeBgHex)) return true;
        }
        return false;
    }

    function stateControlDecision(info) {
        if (!info || !info.fill || info.fill.a < 0.5) return 'keep';
        if (!isNeutralFill(info.fill) || !fillAgainstTheme(info.fill, info.themeBg)) return 'keep';
        return info.on ? 'highlight' : 'clear';
    }

    // Session 17 (WD-1): color that carries information. The static sheet
    // strips every layout tag's fill; a fill that tells the reader
    // something (a word game's tile state, a status pill, a heatmap level,
    // a carousel's current dot, a calendar's today) is kept or mapped to a
    // fill with the same meaning. Only small boxes (tiles, pills, dots,
    // cells, badges, thin bars), never cards or banners, and only when the
    // fill is colored or differs from its peers' along with their state.
    var MEANING_MIN_SIDE = 4;
    var MEANING_MAX_SHORT_SIDE = 120;
    var MEANING_MAX_AREA = 25000;
    // Colored: a channel spread of 20 and HSL saturation .2 (pale tints
    // like #fee2e2 count, near-white grays like #f6f8fa and slate like
    // #64748b don't; Wordle's green #538d4e is .29).
    var MEANING_MIN_CHROMA = 20;
    var MEANING_MIN_SATURATION = 0.2;
    // A pale tint (relative luminance >= .72: pill and badge backgrounds)
    // on a dark theme becomes the same hue at HSL lightness .25.
    var MEANING_PALE_LUM = 0.72;
    var MEANING_TONE_LIGHTNESS = 0.25;
    var MEANING_TONE_MAX_SATURATION = 0.55;
    // A neutral state fill keeps its distance from the page: a mix of the
    // theme's text into its background, at least 10 %.
    var MEANING_REMAP_MIN_MIX = 0.1;
    // The site's own fill keeps the site's own text unless it's below
    // this (Wordle's yellow with white letters is 2.48:1); a fill Aura
    // chose takes text at 4.5:1.
    var MEANING_KEEP_TEXT_MIN = 2.2;
    var MEANING_TEXT_MIN = 4.5;

    function rgbToHsl(c) {
        var r = c.r / 255, g = c.g / 255, b = c.b / 255;
        var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        var l = (mx + mn) / 2;
        if (!d) return { h: 0, s: 0, l: l };
        var s = d / (1 - Math.abs(2 * l - 1));
        var h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return { h: (h * 60 + 360) % 360, s: Math.min(1, s), l: l };
    }
    function hslToRgb(h, s, l) {
        var c = (1 - Math.abs(2 * l - 1)) * s;
        var x = c * (1 - Math.abs((h / 60) % 2 - 1));
        var m = l - c / 2;
        var p = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
        return { r: Math.round((p[0] + m) * 255), g: Math.round((p[1] + m) * 255), b: Math.round((p[2] + m) * 255), a: 1 };
    }
    // hsl() / hsla() as rule text writes it (Session 23 gate: Lichess's
    // metal hover gradient, `--c-metal-top: hsl(37, 7%, 22%)`); computed
    // styles are always rgb. Relative colors (`hsl(from ...)`) aren't read.
    function parseCssHsl(color) {
        var m = String(color).match(/hsla?\(\s*(-?[\d.]+)(deg|turn|rad)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i);
        if (!m) return null;
        var h = parseFloat(m[1]);
        if (m[2] === 'turn') h *= 360;
        else if (m[2] === 'rad') h = h * 180 / Math.PI;
        h = ((h % 360) + 360) % 360;
        var c = hslToRgb(h, Math.min(1, parseFloat(m[3]) / 100), Math.min(1, parseFloat(m[4]) / 100));
        if (m[5] != null) c.a = m[5].indexOf('%') >= 0 ? parseFloat(m[5]) / 100 : parseFloat(m[5]);
        return c;
    }
    function isChromaticFill(fill) {
        if (!fill || fill.a < 0.5) return false;
        if (Math.max(fill.r, fill.g, fill.b) - Math.min(fill.r, fill.g, fill.b) < MEANING_MIN_CHROMA) return false;
        return rgbToHsl(fill).s >= MEANING_MIN_SATURATION;
    }
    // A box across the screen is a bar (a site's nav, a promo strip), not a
    // tile or a pill, unless it's a thin progress / rating bar.
    var MEANING_BAR_WIDTH_FRAC = 0.85;
    var MEANING_THIN_BAR = 12;
    function isMeaningSizedRect(width, height, vw) {
        if (!(width >= MEANING_MIN_SIDE) || !(height >= MEANING_MIN_SIDE)) return false;
        if (Math.min(width, height) > MEANING_MAX_SHORT_SIDE) return false;
        if (vw > 0 && width >= vw * MEANING_BAR_WIDTH_FRAC && height > MEANING_THIN_BAR) return false;
        return width * height <= MEANING_MAX_AREA;
    }
    // Session 24 (BL-3): a control's face can span the screen. Toast's
    // Checkout pill (361 x 48, rounded, inside its link) is a call to
    // action, not a bar: a rounded box this short, the face of a control,
    // is decided as a meaning box whatever its width.
    var CONTROL_FACE_MIN_HEIGHT = 20;
    var CONTROL_FACE_MAX_HEIGHT = 72;
    // 2, not 4 (Session 25): Weather Underground's blue "Full Forecast"
    // (350 x 39, radius 3) is as much a button as a pill.
    var CONTROL_FACE_MIN_RADIUS = 2;
    // Session 25: a link's card, taller than a button (BuzzFeed's pale blue
    // "Newsletters" entry in its menu, 353 x 91, radius 8): decided only
    // for a colored fill, so gray cards stay the theme's flat surface.
    var CONTROL_CARD_MAX_HEIGHT = 120;
    function isControlCardRect(width, height, vw) {
        if (!(width >= MEANING_MIN_SIDE) || !(height > CONTROL_FACE_MAX_HEIGHT) || height > CONTROL_CARD_MAX_HEIGHT) return false;
        return !(vw > 0) || width <= vw + 1;
    }
    function isControlFaceRect(width, height, vw) {
        if (!(width >= MEANING_MIN_SIDE) || !(height >= CONTROL_FACE_MIN_HEIGHT) || height > CONTROL_FACE_MAX_HEIGHT) return false;
        return !(vw > 0) || width <= vw + 1;
    }
    /**
     * Whether a stripped fill carries meaning:
     *   'chromatic' a colored fill on a small box;
     *   'distinct'  a neutral fill that differs from a peer's (same tag
     *               and first class) whose state differs too (class list
     *               or state attributes): an absent tile among empty ones,
     *               the current dot among the others. Peers that differ
     *               only in fill (zebra rows by nth-child) don't count.
     * @param {{ fill, sized: boolean, peerDistinct: boolean }} info
     */
    // 'control' (Session 24): a neutral fill on the face of a control (a
    // link or button) that stood apart from what it sat on: theme first,
    // it takes a theme shade, so the control keeps its shape (a light gray
    // button on a white page went clear and became a bare link).
    function meaningFillKind(info) {
        if (!info || !info.fill || info.fill.a < 0.5 || !info.sized) return null;
        if (isChromaticFill(info.fill)) return 'chromatic';
        if (info.peerDistinct) return 'distinct';
        return info.control ? 'control' : null;
    }
    function mixRgb(a, b, t) {
        return { r: Math.round(a.r + (b.r - a.r) * t), g: Math.round(a.g + (b.g - a.g) * t), b: Math.round(a.b + (b.b - a.b) * t), a: 1 };
    }
    // CIE L* (0-100) from relative luminance: steps the eye sees as even.
    function lightnessStar(c) {
        var y = relativeLuminance(c.r, c.g, c.b);
        return y <= 216 / 24389 ? y * 24389 / 27 : 116 * Math.cbrt(y) - 16;
    }
    /**
     * The fill to show for a meaning fill:
     *   { mode: 'keep' }            the site's own fill (colored, and not a
     *                               pale tint on a dark theme);
     *   { mode: 'tone', bg }        a pale tint on a dark theme: same hue,
     *                               dark (GitHub-dark-style labels);
     *   { mode: 'remap', bg }       a neutral state fill: theme text mixed
     *                               into the theme background as far as the
     *                               fill was from the page (L* distance),
     *                               so it stays as apart as it was.
     * @param {{ fill, kind, themeBg, themeText, pageFill?, split?: boolean }} info
     *   themeBg / themeText: hex strings; pageFill: the page's authored
     *   fill (rgb) or null for white.
     */
    function meaningFillPaint(info) {
        if (!info || !info.fill) return null;
        var themeBg = parseHexColor(info.themeBg);
        var themeText = parseHexColor(info.themeText);
        if (!themeBg || !themeText) return { mode: 'keep' };
        var darkTheme = !isThemeBackgroundLight(info.themeBg);
        if (info.kind === 'chromatic') {
            var hsl = rgbToHsl(info.fill);
            if (darkTheme && relativeLuminance(info.fill.r, info.fill.g, info.fill.b) >= MEANING_PALE_LUM) {
                return { mode: 'tone', bg: hslToRgb(hsl.h, Math.min(hsl.s, MEANING_TONE_MAX_SATURATION), MEANING_TONE_LIGHTNESS) };
            }
            if (fillStandsApart(info.fill, themeBg)) return { mode: 'keep' };
            // A tint that stood apart from the site's page but not from
            // the theme's (#fde2e1 on #f2f2f7): the same hue, a step
            // further from the theme background until it does.
            var dir = darkTheme ? 1 : -1;
            var l = hsl.l, toned = info.fill;
            for (var k = 0; k < 12 && !fillStandsApart(toned, themeBg); k++) {
                l = Math.min(0.92, Math.max(0.08, l + dir * 0.04));
                toned = hslToRgb(hsl.h, hsl.s, l);
            }
            return { mode: 'tone', bg: toned };
        }
        if (info.split) return { mode: 'keep' };
        // A control's fill is measured from what it sat on (info.under, the
        // nearest authored fill above it), not the page.
        var shade = neutralStateShade({ fill: info.fill, under: info.under || info.pageFill, themedUnder: themeBg, themeText: themeText, inks: info.inks || null });
        // A neutral that sat on the page's own color (Wordle's typed tile,
        // #121213 on #121213) shows the theme as the page did (S18, WD-3).
        if (!shade) return { mode: 'page' };
        return { mode: 'remap', bg: shade };
    }
    /**
     * Theme first (Session 18, WD-2 / WD-3 / RD-1): the theme shade for a
     * neutral fill (gray, near-black) that marks a state or a control:
     * theme text mixed into what it sits on as themed, as far as the fill
     * was from what it sat on as authored (CIE L* distance), at least
     * NEUTRAL_SHADE_MIN_MIX and standing apart. So the same site gray on
     * the same surface always maps to the same shade, states keep their
     * order from the surface, and two states that differed stay apart.
     * null: the fill sat on its surface's own color (under
     * NEUTRAL_SAME_L L*): it shows the themed surface (Wordle's #121212
     * header boxes, a vote button the pill's own gray).
     * @param {{ fill, under?: rgb|null (null: white), themedUnder: rgb, themeText: rgb, inks?: rgba[] }} info
     */
    var NEUTRAL_SAME_L = 3;
    var NEUTRAL_SHADE_MIN_MIX = MEANING_REMAP_MIN_MIX;
    // Inside the slab lines of fillAgainstTheme (0.45 / 0.2), with margin.
    var NEUTRAL_SHADE_MAX_LUM = 0.3;
    var NEUTRAL_SHADE_MIN_LUM = 0.24;
    var NEUTRAL_SHADE_TEXT_MIN = 4.5;
    function neutralStateShade(info) {
        if (!info || !info.fill || !info.themedUnder || !info.themeText) return null;
        var under = info.under && info.under.a >= 0.5 ? info.under : { r: 255, g: 255, b: 255, a: 1 };
        var dL = Math.abs(lightnessStar(info.fill) - lightnessStar(under));
        if (dL < NEUTRAL_SAME_L) return null;
        var t = Math.min(1, Math.max(NEUTRAL_SHADE_MIN_MIX, dL / 100));
        var bg = mixRgb(info.themedUnder, info.themeText, t);
        while (!fillStandsApart(bg, info.themedUnder) && t < 0.5) {
            t += 0.04;
            bg = mixRgb(info.themedUnder, info.themeText, t);
        }
        // Never a slab against the theme (a black CTA on a white page went
        // all the way to the theme text, a white button on a dark theme:
        // Depop's "Buy"): the mix backs off just below the slab line, in
        // small steps so the far states never read nearer than the near.
        // Session 19 (WD-6): and the theme text reads on it at 4.5:1
        // (Wordle's unused keys, #818384, mixed to a mid shade where the
        // purple theme's cream was 3.5:1 and black letters were picked).
        var darkSurface = relativeLuminance(info.themedUnder.r, info.themedUnder.g, info.themedUnder.b) < 0.5;
        var Lt = relativeLuminance(info.themeText.r, info.themeText.g, info.themeText.b);
        var maxL = Math.min(NEUTRAL_SHADE_MAX_LUM, (Lt + 0.05) / NEUTRAL_SHADE_TEXT_MIN - 0.05);
        var minL = Math.max(NEUTRAL_SHADE_MIN_LUM, (Lt + 0.05) * NEUTRAL_SHADE_TEXT_MIN - 0.05);
        var slab = function (c) { var L = relativeLuminance(c.r, c.g, c.b); return darkSurface ? L > maxL : L < minL; };
        while (slab(bg) && t > NEUTRAL_SHADE_MIN_MIX) {
            t -= 0.01;
            bg = mixRgb(info.themedUnder, info.themeText, t);
        }
        // Session 25: a control's face also holds the theme's other inks
        // (a link label, a field's placeholder: muted at its opacity),
        // which read at 4.5:1 too (Walmart's white search pill on its blue
        // bar mixed to #646464 on Dark Mode, its placeholder 2.7:1).
        var inks = info.inks || [];
        var inkFails = function (c) {
            for (var k = 0; k < inks.length; k++) {
                var ink = inks[k];
                if (!ink) continue;
                var a = ink.a == null ? 1 : ink.a;
                var shown = { r: ink.r * a + c.r * (1 - a), g: ink.g * a + c.g * (1 - a), b: ink.b * a + c.b * (1 - a) };
                if (contrastRatio(relativeLuminance(shown.r, shown.g, shown.b), relativeLuminance(c.r, c.g, c.b)) < NEUTRAL_SHADE_TEXT_MIN) return true;
            }
            return false;
        };
        while (inks.length && inkFails(bg) && t > NEUTRAL_SHADE_MIN_MIX) {
            t -= 0.01;
            bg = mixRgb(info.themedUnder, info.themeText, t);
        }
        return bg;
    }
    /**
     * G-13 (Session 24b): the shade for a text field's shell whose only
     * shape was a drop shadow (Google's light search pill: white on a white
     * header, `0 2px 8px rgba(60,64,67,.25)`), which doesn't show on a dark
     * theme: the faintest theme shade that stands apart, as a light-gray
     * shell (L* 11 below white) would map.
     */
    function fieldShellShade(themeBg, themeText) {
        var bg = parseHexColor(themeBg), text = parseHexColor(themeText);
        if (!bg || !text) return null;
        return neutralStateShade({ fill: { r: 225, g: 225, b: 225, a: 1 }, under: null, themedUnder: bg, themeText: text });
    }
    /**
     * Phone check after S24b (Blush, Google under its dark CSS): a field's
     * shell drawn lighter than its page (Google's #4d5156 pill on #22242a)
     * stays lighter on a light theme, as people know a search box. The
     * neutral shade mixes toward the theme's text, which on a light theme
     * made a darker mauve slab. Nearly white, with a soft shadow in the
     * theme's text for its shape (Google's own light pill: white, 0 2px 8px
     * at 25 %), which also shapes it on a white theme. Null on dark themes.
     */
    var FIELD_LIFT_MIX = 0.7;
    // Session 25: on a theme already white (Light Mode) the lift is the
    // page's own color, and a soft shadow alone barely shows a box on a
    // themed bar (Best Buy's search shell, Walmart's pill): it gets a thin
    // ring in the theme's text too, as a field's outline.
    var FIELD_LIFT_RING_ALPHA = 0.18;
    function fieldShellLift(themeBg, themeText) {
        var bg = parseHexColor(themeBg), text = parseHexColor(themeText);
        if (!bg || !text || relativeLuminance(bg.r, bg.g, bg.b) < 0.5) return null;
        var lifted = mixRgb(bg, { r: 255, g: 255, b: 255 }, FIELD_LIFT_MIX);
        var rgb = text.r + ', ' + text.g + ', ' + text.b;
        var ring = Math.abs(lightnessStar(lifted) - lightnessStar(bg)) < NEUTRAL_SAME_L ? '0 0 0 1px rgba(' + rgb + ', ' + FIELD_LIFT_RING_ALPHA + '), ' : '';
        return {
            bg: lifted,
            shadow: ring + '0 2px 8px rgba(' + rgb + ', 0.25)',
        };
    }
    /**
     * The text color to write on a meaning fill, or null to leave the
     * text as it shows. text: the computed color now; mode from
     * meaningFillPaint ('keep' holds the site's own pairing to 2.2:1).
     */
    function meaningTextColor(info) {
        if (!info || !info.bg) return null;
        var bg = info.bg;
        var Lbg = relativeLuminance(bg.r, bg.g, bg.b);
        var themeText = parseHexColor(info.themeText);
        if (info.text && info.text.a >= 0.5) {
            var ratio = contrastRatio(relativeLuminance(info.text.r, info.text.g, info.text.b), Lbg);
            if (ratio >= MEANING_TEXT_MIN) return null;
            // The site's own text on the site's own fill: its pairing. The
            // theme's text (the sheet's, inherited) has to read.
            var isThemeText = themeText && Math.max(Math.abs(info.text.r - themeText.r), Math.abs(info.text.g - themeText.g), Math.abs(info.text.b - themeText.b)) <= 2;
            // A control's label has to read (Session 24, BL-3: Toast's white
            // on its orange Checkout is 2.4:1): the fill stays, the label
            // takes a readable ink. A tile's letters keep the site's pairing.
            if (info.mode === 'keep' && !isThemeText && !info.control && ratio >= MEANING_KEEP_TEXT_MIN) return null;
        }
        var options = [themeText, { r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 0 }].filter(Boolean);
        var best = null, bestRatio = 0;
        for (var i = 0; i < options.length; i++) {
            var r = contrastRatio(relativeLuminance(options[i].r, options[i].g, options[i].b), Lbg);
            if (r >= MEANING_TEXT_MIN) return options[i];
            if (r > bestRatio) { best = options[i]; bestRatio = r; }
        }
        return best;
    }

    // C9 (Session 17: SW-3, RMP-3, the S16 corpus): a one-color icon that
    // doesn't read on what it sits on (< 3:1). A gray icon takes the theme
    // text; a colored one keeps its hue, its lightness moved away from the
    // background until it reads. null: leave it.
    var ICON_MIN_CONTRAST = 3;
    function iconColorFix(icon, bg, themeTextHex) {
        if (!icon || !bg || icon.a < 0.1) return null;
        var Lbg = relativeLuminance(bg.r, bg.g, bg.b);
        var ratioOf = function (c) { return contrastRatio(relativeLuminance(c.r, c.g, c.b), Lbg); };
        if (ratioOf(icon) >= ICON_MIN_CONTRAST) return null;
        var text = parseHexColor(themeTextHex);
        if (!isChromaticFill({ r: icon.r, g: icon.g, b: icon.b, a: 1 })) {
            if (text && ratioOf(text) >= ICON_MIN_CONTRAST) return { r: text.r, g: text.g, b: text.b };
            return Lbg > 0.18 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
        }
        var hsl = rgbToHsl(icon);
        var dir = Lbg > 0.18 ? -1 : 1;
        var c = icon;
        for (var l = hsl.l, k = 0; k < 20 && ratioOf(c) < ICON_MIN_CONTRAST; k++) {
            l = Math.min(0.97, Math.max(0.03, l + dir * 0.05));
            c = hslToRgb(hsl.h, hsl.s, l);
        }
        return { r: c.r, g: c.g, b: c.b };
    }

    // Session 18 (Dec 13, Amazon's green "Arrives before Christmas"
    // turning white): text whose color shows a status (a saturated green
    // or red) keeps its hue at a readable lightness, stepped away from
    // the background until it reads at 4.5:1. null: not a status color,
    // or no step reads.
    var STATUS_TEXT_MIN_SATURATION = 0.4;
    var STATUS_TEXT_MIN = 4.5;
    function statusTextColor(fg, bg) {
        if (!fg || !bg || fg.a < 0.5 || !isChromaticFill({ r: fg.r, g: fg.g, b: fg.b, a: 1 })) return null;
        var hsl = rgbToHsl(fg);
        var green = hsl.h >= 85 && hsl.h <= 165;
        var red = hsl.h >= 345 || hsl.h <= 12;
        if (!(green || red) || hsl.s < STATUS_TEXT_MIN_SATURATION) return null;
        var Lbg = relativeLuminance(bg.r, bg.g, bg.b);
        var dir = Lbg > 0.18 ? -1 : 1;
        var c = fg;
        for (var l = hsl.l, k = 0; k < 20; k++) {
            if (contrastRatio(relativeLuminance(c.r, c.g, c.b), Lbg) >= STATUS_TEXT_MIN) return { r: c.r, g: c.g, b: c.b };
            l = Math.min(0.95, Math.max(0.05, l + dir * 0.04));
            c = hslToRgb(hsl.h, hsl.s, l);
        }
        return null;
    }

    // SWP-6 (Session 22): a site's muted gray (#6c6c6c reads 5:1 on its
    // white) kept on a dark theme reads ~3.3:1. Neutral text only (a hue
    // is the status or link rules'): its lightness stepped away from the
    // background until it reads at `min`; null when it already does or
    // isn't neutral. `anyHue`: a control's brand hue (Airbnb's selected
    // "Explore" #da1249, 3.4:1 on dark) is lifted the same way, hue kept.
    var MUTED_TEXT_MAX_CHROMA = 24;
    function mutedTextLift(fg, bg, min, anyHue) {
        if (!fg || !bg || fg.a < 0.5) return null;
        if (!anyHue && Math.max(fg.r, fg.g, fg.b) - Math.min(fg.r, fg.g, fg.b) > MUTED_TEXT_MAX_CHROMA) return null;
        var Lbg = relativeLuminance(bg.r, bg.g, bg.b);
        if (contrastRatio(relativeLuminance(fg.r, fg.g, fg.b), Lbg) >= min) return null;
        var hsl = rgbToHsl(fg);
        var dir = Lbg > 0.18 ? -1 : 1;
        var c = fg;
        for (var l = hsl.l, k = 0; k < 25; k++) {
            l = Math.min(0.98, Math.max(0.02, l + dir * 0.03));
            c = hslToRgb(hsl.h, hsl.s, l);
            if (contrastRatio(relativeLuminance(c.r, c.g, c.b), Lbg) >= min) return { r: c.r, g: c.g, b: c.b };
        }
        return null;
    }

    // Session 17 corpus (control text < 4.5:1 on 80 of 90 sites on the
    // light preset: #007AFF links on #F2F2F7 are 3.6:1): the theme's link
    // color, its hue kept, stepped in lightness away from the theme
    // background until it reads at LINK_MIN_CONTRAST. A link color that
    // already reads is returned as given.
    var LINK_MIN_CONTRAST = 4.5;
    function readableLinkColor(linkHex, bgHex, min) {
        var link = parseHexColor(linkHex);
        var bg = parseHexColor(bgHex);
        if (!link || !bg) return linkHex;
        var need = min || LINK_MIN_CONTRAST;
        var Lbg = relativeLuminance(bg.r, bg.g, bg.b);
        var ratioOf = function (c) { return contrastRatio(relativeLuminance(c.r, c.g, c.b), Lbg); };
        if (ratioOf(link) >= need) return linkHex;
        var hsl = rgbToHsl(link);
        var dir = Lbg > 0.18 ? -1 : 1;
        var c = link;
        for (var l = hsl.l, k = 0; k < 40 && ratioOf(c) < need; k++) {
            l = Math.min(0.98, Math.max(0.02, l + dir * 0.02));
            c = hslToRgb(hsl.h, hsl.s, l);
        }
        var hex = function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); };
        return '#' + hex(c.r) + hex(c.g) + hex(c.b);
    }

    function isGradientBackgroundImage(value) {
        if (!value || value === 'none') return false;
        var s = String(value);
        if (/url\s*\(/i.test(s)) return false;
        return /gradient\s*\(/i.test(s);
    }

    function isPhotographicBackgroundImage(value) {
        if (!value || value === 'none') return false;
        return /url\s*\(/i.test(String(value));
    }

    // A static loading-spinner/throbber asset set as a background-image is
    // almost always meant to stay hidden behind an opaque covering element
    // until an active/loading state — never something a themed page should
    // show at rest. Deliberately narrow (whole-word "loader"/"spinner"/
    // "throbber" in the url() path, not bare "spin"/"load") so it can't
    // false-positive on unrelated asset filenames.
    var LOADER_BACKGROUND_IMAGE_RE = /\b(loader|spinner|throbber)\b/i;

    function isLoaderBackgroundImageUrl(value) {
        if (!value || value === 'none') return false;
        var s = String(value);
        var match = /url\s*\(\s*['"]?([^'")]+)['"]?\s*\)/i.exec(s);
        if (!match) return false;
        return LOADER_BACKGROUND_IMAGE_RE.test(match[1]);
    }

    /**
     * Recognizes known "flip a site into its own native dark mode"
     * conventions, for the opt-in Dark Mode toggle (nativeDarkModeEnabled
     * in the synced theme data) — when the user wants each site's own
     * designed dark palette instead of Aura's chosen theme colors, this
     * decides HOW to activate it. Deliberately conservative: only a
     * handful of well-known, unambiguous framework conventions are
     * recognized; anything else returns null and the caller falls through
     * to Aura's normal generic override passes (fail safe — never guess at
     * a bespoke `class="dark"` toggle without corroborating evidence, since
     * blindly adding an arbitrary class could do nothing on this site, or
     * collide with an unrelated class of the same name).
     *
     * Already-dark sites (dataColorMode/dataTheme already "dark") return
     * null — nothing to flip.
     *
     * @param {{
     *   hasDataColorMode?: boolean,       // <html data-color-mode> present (GitHub Primer and others)
     *   dataColorMode?: string,           // its current value
     *   hasDarkThemeCompanion?: boolean,  // data-dark-theme/data-light-theme present alongside it
     *                                     // (GitHub Primer specifically) — NOT required when
     *                                     // dataColorMode is already a clean "light"/"dark" enum
     *                                     // value, since that alone is a strong, low-ambiguity
     *                                     // signal (confirmed on joshwcomeau.com, which uses
     *                                     // data-color-mode="light"/"dark" with no Primer companion
     *                                     // attributes at all — the companion-only check missed it)
     *   hasDataBsTheme?: boolean,         // [data-bs-theme] present anywhere (Bootstrap 5.3+)
     *   hasDataTheme?: boolean,           // <html data-theme> present (Docusaurus/VitePress/Daisy UI)
     *   dataTheme?: string,
     *   hasDarkClassEvidence?: boolean,   // corroborating `dark:` utility class or
     *                                     // <meta name="color-scheme" content="... dark ...">
     *                                     // seen in the page's own markup/stylesheets
     *   hasBodyDarkClass?: boolean,       // <body> already carries a common
     *                                     // dark-mode class name (e.g. Twitch's
     *                                     // body.dark-theme, toggled by the
     *                                     // site's own bootstrap script)
     *   hasPrefersColorSchemeDarkCss?: boolean, // OS is in dark mode AND the site's
     *                                     // own CSS has an active `@media
     *                                     // (prefers-color-scheme: dark)` rule —
     *                                     // confirmed on overreacted.io, which has
     *                                     // no DOM signal (no class/data-attribute)
     *                                     // at all, only this media query
     * }} info
     * @returns {{ attr: string, value: string } | { alreadyDark: true } | null}
     *   `{ attr, value }` — the attribute (or "class") and value to set on
     *   <html> to activate the site's own dark mode; `{ alreadyDark: true }`
     *   — a known convention was recognized and the site is already dark via
     *   it, so the caller should defer (skip Aura's own theme) WITHOUT
     *   touching anything; `null` — no known convention was recognized at
     *   all, caller falls through to Aura's own theme. Distinguishing
     *   "already dark" from "unrecognized" matters: both used to collapse to
     *   `null`, which made the caller give up and apply Aura's theme on top
     *   of an already-correctly-dark site — the common case for anyone with
     *   this feature enabled in the first place.
     */
    function classifyNativeDarkModeInfo(info) {
        if (!info) return null;
        if (info.hasDataColorMode && (info.hasDarkThemeCompanion
            || info.dataColorMode === 'light' || info.dataColorMode === 'dark')) {
            return info.dataColorMode !== 'dark'
                ? { attr: 'data-color-mode', value: 'dark' }
                : { alreadyDark: true };
        }
        if (info.hasDataBsTheme) {
            return info.dataBsTheme !== 'dark'
                ? { attr: 'data-bs-theme', value: 'dark' }
                : { alreadyDark: true };
        }
        if (info.hasDataTheme) {
            return info.dataTheme !== 'dark'
                ? { attr: 'data-theme', value: 'dark' }
                : { alreadyDark: true };
        }
        if (info.hasDarkClassEvidence) {
            return !info.hasDarkClassAlready
                ? { attr: 'class', value: 'dark' }
                : { alreadyDark: true };
        }
        if (info.hasBodyDarkClass) {
            return { alreadyDark: true };
        }
        if (info.hasPrefersColorSchemeDarkCss) {
            return { alreadyDark: true };
        }
        return null;
    }

    // Geometry gate for the conservative logo-contrast pass
    // (visitLogoContrastElement in content.js). Deliberately narrow: only
    // small images plausibly acting as a brand mark ever become candidates
    // — anything bigger is far more likely a photo/hero image, which this
    // must never touch.
    var LOGO_CANDIDATE_MIN_WIDTH = 16;
    var LOGO_CANDIDATE_MIN_HEIGHT = 16;
    var LOGO_CANDIDATE_MAX_WIDTH = 220;
    var LOGO_CANDIDATE_MAX_HEIGHT = 120;

    /**
     * @param {{ width?: number, height?: number, inHeaderOrNav?: boolean,
     *   hasLogoClassHint?: boolean, isHomeLinkImage?: boolean }} info
     */
    function isLikelyLogoCandidateInfo(info) {
        if (!info) return false;
        var w = info.width || 0;
        var h = info.height || 0;
        if (w < LOGO_CANDIDATE_MIN_WIDTH || h < LOGO_CANDIDATE_MIN_HEIGHT) return false;
        if (w > LOGO_CANDIDATE_MAX_WIDTH || h > LOGO_CANDIDATE_MAX_HEIGHT) return false;
        return !!(info.inHeaderOrNav || info.hasLogoClassHint || info.isHomeLinkImage);
    }

    // A <span> carrying its own authored, non-transparent background-color
    // while sitting inline inside flowing text — e.g. Google AI Overview's
    // citation/search-term highlight spans. The existing `mark {}` CSS rule
    // (getFullStyleSheet in content.js) only reaches literal <mark> tags;
    // this closes the gap for the same visual pattern built on a bare
    // <span> instead, which the JS bright-surface pass also misses since it
    // only acts on near-white fills (isLightContentSurface) — a mid-tone
    // highlight wash isn't near-white and falls through untouched.
    //
    // No lightness requirement (unlike isLightContentSurface) — that's
    // exactly the gap being closed. Chroma is capped instead: a washy/muted
    // fill qualifies regardless of shade, but a strongly saturated color (a
    // diff +/- indicator, a colored status label) is assumed intentional and
    // left alone.
    //
    // parentHasSiblingText is the primary false-positive guard against
    // decorative badges/chips/icon spans, which are typically the SOLE
    // content of their own container rather than one inline run embedded
    // among surrounding prose.
    var INLINE_HIGHLIGHT_MIN_ALPHA = 0.15;
    var INLINE_HIGHLIGHT_MAX_CHROMA = 60;
    var INLINE_HIGHLIGHT_MIN_TEXT_LENGTH = 2;

    /**
     * @param {{ tag?: string, backgroundColor?: {r:number,g:number,b:number,a:number}|null,
     *   ownTextLength?: number, hasIconClassHint?: boolean, inCodeOrPre?: boolean,
     *   inButtonControl?: boolean, parentHasSiblingText?: boolean }} info
     */
    function isLikelyInlineHighlightSpanInfo(info) {
        if (!info) return false;
        if ((info.tag || '').toUpperCase() !== 'SPAN') return false;
        if (info.inCodeOrPre) return false;
        if (info.inButtonControl) return false;
        if (info.hasIconClassHint) return false;
        if ((info.ownTextLength || 0) < INLINE_HIGHLIGHT_MIN_TEXT_LENGTH) return false;
        if (!info.parentHasSiblingText) return false;
        var bg = info.backgroundColor;
        if (!bg || bg.a == null || bg.a < INLINE_HIGHLIGHT_MIN_ALPHA) return false;
        var spread = Math.max(bg.r, bg.g, bg.b) - Math.min(bg.r, bg.g, bg.b);
        if (spread > INLINE_HIGHLIGHT_MAX_CHROMA) return false;
        return true;
    }

    // Same threshold philosophy as isLowChroma/LIGHT_SURFACE_CHROMA, applied
    // to raw sampled pixel channels instead of a single computed-style
    // color: a near-single-color image (a flat-fill logo/wordmark) has a
    // small max-min range per channel across all sampled pixels. A photo or
    // multi-color graphic has a much wider spread and must never qualify —
    // there is no exception path, since inverting a photo would always be
    // wrong.
    var LOGO_MONOCHROME_MAX_SPREAD = 40;

    /**
     * @param {{ rSpread: number, gSpread: number, bSpread: number }} stats
     *   channel spreads (max-min) across all sampled pixels of a candidate
     *   image, as produced by a canvas getImageData sample in content.js.
     */
    function isNearMonochromeColorStats(stats) {
        if (!stats) return false;
        return stats.rSpread <= LOGO_MONOCHROME_MAX_SPREAD
            && stats.gSpread <= LOGO_MONOCHROME_MAX_SPREAD
            && stats.bSpread <= LOGO_MONOCHROME_MAX_SPREAD;
    }

    // A dark-ink logo with a small colored accent (Wikipedia's anniversary
    // wordmark: black letters, a blue "25"): too many colors for the
    // monochrome test, yet unreadable on a dark theme. It qualifies when it
    // has a see-through background (a logo; photos are opaque) and most of
    // what it draws is dark, near-gray ink. content.js inverts it with a hue
    // rotation so the accent keeps its hue.
    var LOGO_INK_MIN_TRANSPARENT_SHARE = 0.2;
    var LOGO_INK_MIN_DARK_SHARE = 0.6;

    /**
     * @param {{ transparentShare: number, darkInkShare: number }} stats
     *   from content.js's canvas sample: the share of transparent pixels, and
     *   of opaque pixels that are dark and near-gray.
     */
    function isMostlyDarkInkLogoStats(stats) {
        if (!stats || typeof stats.transparentShare !== 'number' || typeof stats.darkInkShare !== 'number') return false;
        return stats.transparentShare >= LOGO_INK_MIN_TRANSPARENT_SHARE
            && stats.darkInkShare >= LOGO_INK_MIN_DARK_SHARE;
    }

    /**
     * A fade (transparent and opaque stops, no opaque fill under it) is
     * never cleared as a layout gradient: content.js's fade rule repaints
     * it in the theme color, or leaves it authored (Session 8, G-6/X-8).
     * Clearing Google's AI Overview collapse fade left the clipped text
     * running under a see-through "Show more".
     */
    function isFadeGradientInfo(info) {
        if (info.opaqueFill) return false;
        var stops = gradientStopAlphas(info.backgroundImage);
        return !!stops && stops.min < 0.5 && stops.max >= 0.5;
    }

    function shouldClearShellBackground(info) {
        if (!info) return false;
        var tag = (info.tag || '').toUpperCase();
        if (tag === 'HTML' || tag === 'BODY') return false;
        if (info.overlayRoot || info.overlayChrome) return false;
        if (info.isControl) return false;
        if (isPhotographicBackgroundImage(info.backgroundImage)) return false;
        if (isFadeGradientInfo(info)) return false;
        if (isGradientBackgroundImage(info.backgroundImage) && shouldClearLayoutGradient(info)) {
            return true;
        }
        if (!isLargeLayoutShell(info) && !isCustomLayoutElement(info)) return false;
        if (isGradientBackgroundImage(info.backgroundImage)) return true;
        return !!info.opaqueFill;
    }

    /**
     * Clear CSS gradients (never url()) on large layout nodes / custom
     * elements — not only #app / top chrome.
     */
    function shouldClearLayoutGradient(info) {
        if (!info) return false;
        var tag = (info.tag || '').toUpperCase();
        if (tag === 'HTML' || tag === 'BODY') return false;
        if (info.overlayRoot || info.overlayChrome) return false;
        if (info.isControl) return false;
        // Google AI Overview collapse-fade: a large absolute gradient over
        // clipped text. Clearing it makes "Show more" glass.
        if (info.collapseFade) return false;
        if (!isGradientBackgroundImage(info.backgroundImage)) return false;
        if (isPhotographicBackgroundImage(info.backgroundImage)) return false;
        if (isFadeGradientInfo(info)) return false;
        return isLargeLayoutShell(info) || isLargeLayoutNode(info) || isCustomLayoutElement(info);
    }

    return {
        OVERLAY_SELECTOR: OVERLAY_SELECTOR,
        BRIGHT_SKIP_TAGS: BRIGHT_SKIP_TAGS,
        SPA_SHELL_IDS: SPA_SHELL_IDS,
        LIGHT_SURFACE_LUM: LIGHT_SURFACE_LUM,
        LIGHT_SURFACE_ALPHA: LIGHT_SURFACE_ALPHA,
        SVG_BACKGROUND_MIN_SIZE: SVG_BACKGROUND_MIN_SIZE,
        parseCssRgb: parseCssRgb,
        relativeLuminance: relativeLuminance,
        contrastRatio: contrastRatio,
        readableLinkColor: readableLinkColor,
        parseHexColor: parseHexColor,
        pickReadableAgainstBoth: pickReadableAgainstBoth,
        pickReadableAgainstSurface: pickReadableAgainstSurface,
        hasPoorContrast: hasPoorContrast,
        isNearWhiteSurface: isNearWhiteSurface,
        isLightContentSurface: isLightContentSurface,
        isLowChroma: isLowChroma,
        isFullViewportRect: isFullViewportRect,
        isCoveringSheetRect: isCoveringSheetRect,
        isAdNetworkHost: isAdNetworkHost,
        isProtectedFrame: isProtectedFrame,
        CHAT_WIDGET_HOST_SUFFIXES: CHAT_WIDGET_HOST_SUFFIXES,
        isChatWidgetHost: isChatWidgetHost,
        isAmpPrivacyFrameHost: isAmpPrivacyFrameHost,
        isAmpDocument: isAmpDocument,
        isAmpOverlayChrome: isAmpOverlayChrome,
        isAmpOverlayChromeInfo: isAmpOverlayChromeInfo,
        hasAdNetworkIframeAmong: hasAdNetworkIframeAmong,
        isAdSafeFrameContext: isAdSafeFrameContext,
        isLikelyAdSurfaceInfo: isLikelyAdSurfaceInfo,
        adSurfaceInfoFromElement: adSurfaceInfoFromElement,
        isInsideAdSurface: isInsideAdSurface,
        buildAdSurfaceCssNotSelector: buildAdSurfaceCssNotSelector,
        AD_NETWORK_HOST_SUFFIXES: AD_NETWORK_HOST_SUFFIXES,
        AD_SURFACE_ID_CLASS_TOKENS: AD_SURFACE_ID_CLASS_TOKENS,
        AD_SURFACE_CSS_SAFE_TOKENS: AD_SURFACE_CSS_SAFE_TOKENS,
        isOverlayRoot: isOverlayRoot,
        isOverlayChrome: isOverlayChrome,
        isFloatingBannerRoot: isFloatingBannerRoot,
        isInsideFloatingBanner: isInsideFloatingBanner,
        isLikelyModalCard: isLikelyModalCard,
        isLikelyModalCardInfo: isLikelyModalCardInfo,
        isInnerModalCardInfo: isInnerModalCardInfo,
        isLikelyNonAriaFullscreenPanel: isLikelyNonAriaFullscreenPanel,
        isLikelyNonAriaFullscreenPanelInfo: isLikelyNonAriaFullscreenPanelInfo,
        isLikelyNavDrawer: isLikelyNavDrawer,
        isLikelyNavDrawerInfo: isLikelyNavDrawerInfo,
        isNavDrawerCollapsedInfo: isNavDrawerCollapsedInfo,
        classifyNavDrawerStateInfo: classifyNavDrawerStateInfo,
        classifyNavDrawerState: classifyNavDrawerState,
        isNavDrawerOpenTransition: isNavDrawerOpenTransition,
        isLikelyNavMenu: isLikelyNavMenu,
        isLikelyAuthoredSurfaceInfo: isLikelyAuthoredSurfaceInfo,
        isLikelyAuthoredSurface: isLikelyAuthoredSurface,
        isLikelyNavMenuPanelInfo: isLikelyNavMenuPanelInfo,
        isNavMenuPanelCollapsedInfo: isNavMenuPanelCollapsedInfo,
        classifyNavMenuPanelStateInfo: classifyNavMenuPanelStateInfo,
        classifyNavMenuPanelState: classifyNavMenuPanelState,
        classifyExpandedContentPanelStateInfo: classifyExpandedContentPanelStateInfo,
        classifyExpandedContentPanelState: classifyExpandedContentPanelState,
        isExpandableContentPanelShape: isExpandableContentPanelShape,
        isLikelyNavMenuInfo: isLikelyNavMenuInfo,
        isSearchChrome: isSearchChrome,
        isSearchChromeInfo: isSearchChromeInfo,
        elementHasSearchField: elementHasSearchField,
        isTopChromeBar: isTopChromeBar,
        isTopChromeBarInfo: isTopChromeBarInfo,
        isLikelyFloatingIconControl: isLikelyFloatingIconControl,
        isLikelyFloatingIconControlInfo: isLikelyFloatingIconControlInfo,
        findInnerModalCard: findInnerModalCard,
        findInnerDialogPanel: findInnerDialogPanel,
        isLikelyDialogPanelInfo: isLikelyDialogPanelInfo,
        effectiveBackground: effectiveBackground,
        translucentPaintUnder: translucentPaintUnder,
        readsOnTranslucentPaint: readsOnTranslucentPaint,
        shouldSkipBrightElement: shouldSkipBrightElement,
        shouldSkipStickyElement: shouldSkipStickyElement,
        stickySkipReason: stickySkipReason,
        classifyAuthoredPaint: classifyAuthoredPaint,
        themeGradient: themeGradient,
        sameDrawerFill: sameDrawerFill,
        drawerFillGradient: drawerFillGradient,
        gradientFadeColor: gradientFadeColor,
        selfCoverFadeFill: selfCoverFadeFill,
        isMaskShape: isMaskShape,
        fillStandsApart: fillStandsApart,
        fillContrast: fillContrast,
        isNeutralFill: isNeutralFill,
        isMaskOverLine: isMaskOverLine,
        isStackedCoverShape: isStackedCoverShape,
        isSubtleLightBorder: isSubtleLightBorder,
        themedBorderKind: themedBorderKind,
        themedRingShadow: themedRingShadow,
        hasRingShadow: hasRingShadow,
        isStrongLineOnTheme: isStrongLineOnTheme,
        isSubtleSeparator: isSubtleSeparator,
        isSecondaryInk: isSecondaryInk,
        parseInsetFills: parseInsetFills,
        lightnessStar: lightnessStar,
        isUnreadableStateFill: isUnreadableStateFill,
        isMaskFill: isMaskFill,
        isSpaShellId: isSpaShellId,
        isLargeLayoutShell: isLargeLayoutShell,
        isLargeLayoutNode: isLargeLayoutNode,
        isCustomElementTag: isCustomElementTag,
        isStackedDuplicateLabel: isStackedDuplicateLabel,
        firstGradientStop: firstGradientStop,
        buttonPaintDecision: buttonPaintDecision,
        isTonalStepFill: isTonalStepFill,
        themedScrimColor: themedScrimColor,
        stateControlDecision: stateControlDecision,
        isChromaticFill: isChromaticFill,
        isMeaningSizedRect: isMeaningSizedRect,
        isControlFaceRect: isControlFaceRect,
        isControlCardRect: isControlCardRect,
        CONTROL_FACE_MIN_RADIUS: CONTROL_FACE_MIN_RADIUS,
        shownText: shownText,
        mutedTextLift: mutedTextLift,
        meaningFillKind: meaningFillKind,
        meaningFillPaint: meaningFillPaint,
        fieldShellShade: fieldShellShade,
        fieldShellLift: fieldShellLift,
        meaningTextColor: meaningTextColor,
        neutralStateShade: neutralStateShade,
        statusTextColor: statusTextColor,
        iconColorFix: iconColorFix,
        isLightSlabFill: isLightSlabFill,
        fillAgainstTheme: fillAgainstTheme,
        recolorLightStops: recolorLightStops,
        gradientHasLightSlabStop: gradientHasLightSlabStop,
        parseWideGamutColor: parseWideGamutColor,
        isUnpaintedForContrast: isUnpaintedForContrast,
        isThemeBackgroundLight: isThemeBackgroundLight,
        isCustomLayoutElement: isCustomLayoutElement,
        isGradientBackgroundImage: isGradientBackgroundImage,
        isPhotographicBackgroundImage: isPhotographicBackgroundImage,
        isLoaderBackgroundImageUrl: isLoaderBackgroundImageUrl,
        classifyNativeDarkModeInfo: classifyNativeDarkModeInfo,
        isLikelyLogoCandidateInfo: isLikelyLogoCandidateInfo,
        isNearMonochromeColorStats: isNearMonochromeColorStats,
        isMostlyDarkInkLogoStats: isMostlyDarkInkLogoStats,
        LOGO_CANDIDATE_MIN_WIDTH: LOGO_CANDIDATE_MIN_WIDTH,
        LOGO_CANDIDATE_MIN_HEIGHT: LOGO_CANDIDATE_MIN_HEIGHT,
        LOGO_CANDIDATE_MAX_WIDTH: LOGO_CANDIDATE_MAX_WIDTH,
        LOGO_CANDIDATE_MAX_HEIGHT: LOGO_CANDIDATE_MAX_HEIGHT,
        shouldClearShellBackground: shouldClearShellBackground,
        shouldClearLayoutGradient: shouldClearLayoutGradient,
        classifyMutationBatchInfo: classifyMutationBatchInfo,
        findCommonMutationAncestor: findCommonMutationAncestor,
        collectAddedElements: collectAddedElements,
        splitAddedByViewport: splitAddedByViewport,
        MUTATION_BATCH_SMALL_MAX_RECORDS: MUTATION_BATCH_SMALL_MAX_RECORDS,
        MUTATION_BATCH_SMALL_MAX_NODES: MUTATION_BATCH_SMALL_MAX_NODES,
        isLikelyInlineHighlightSpanInfo: isLikelyInlineHighlightSpanInfo,
        isLikelySmallIconOnlyButtonInfo: isLikelySmallIconOnlyButtonInfo,
    };
});
