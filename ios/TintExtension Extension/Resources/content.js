/**
 * AURA THEME ENGINE - Fixed Version with Memory Leak Prevention
 */

(function() {
    // Verbose tracing only — flip to true when diagnosing a sync issue.
    // Genuine console.error/console.warn calls on unexpected-failure paths
    // stay on regardless (mirrors background.js's AURA_DEBUG_LOGGING).
    const AURA_DEBUG_LOGGING = false;
    let currentTheme = null;
    // <iframe> elements whose same-origin contentDocument we've injected a
    // themed <style data-aura-iframe> into (see shadowRootSteps /
    // visitSameOriginIframe) — tracked only for removeTheme() cleanup.
    const sameOriginIframeModified = new Set();
    // Every copy of the engine sheet outside the document (one per open
    // shadow root, one per same-origin iframe). A theme change rewrites
    // them in the same task as the main sheet; removing the theme removes
    // them. document.querySelectorAll can't reach the shadow-root ones.
    const auraSheetCopies = new Set();
    // Site theme-color metas we overwrote: meta -> original content.
    const themeColorMetaOriginals = new Map();
    // Set when the opt-in Dark Mode toggle (nativeDarkModeEnabled) has
    // successfully flipped the site's own native dark-mode convention (see
    // applyNativeDarkModeIfEnabled) — records exactly what was changed on
    // <html> so revertNativeDarkMode() can put it back precisely, including
    // restoring a pre-existing attribute value rather than just deleting it.
    let nativeDarkModeApplied = null;
    // True while the site's own dark mode is in use instead of Aura's
    // theme (including a site that was already dark, where
    // nativeDarkModeApplied stays null). The engine is idle then.
    let nativeModeActive = false;
    let mutationObserver = null;
    let customEventListenerAttached = false;
    // Layer & overlay engine (section 3c-bis). Every element the authored-
    // paint rule wrote a background on: el -> { root, bg, opaque }.
    const layerPaints = new Map();
    // Every fixed/sticky layer or overlay root the rule evaluated:
    // root -> { mode, source, pass, dirty, painted: Set }.
    const layerRoots = new Map();
    // Tracked roots a mutation batch landed inside; the next pass
    // re-evaluates them (see runSafetyPasses).
    const pendingLayerRecheck = new Set();
    // Near-white / light-gray opaque surfaces cleared by visitBrightElement().
    const brightModified = new Set();
    const contrastModified = new Set();
    // Visible dialogs / modal cards we forced opaque with --aura-overlay.
    const overlayModified = new Set();
    // SPA shells / large gradients we forced transparent.
    const shellModified = new Set();
    // Top app-bar / search chrome we painted or cleared.
    const chromeModified = new Set();
    // Outermost top-chrome bars we painted opaque (--aura-bg). Tracked
    // separately from cleared inners so we can undo if the bar later grows
    // into a covering sheet (fox5-class curtain).
    const chromeOuterModified = new Set();
    // Nav/menu/header elements repainted opaque because the site's own CSS
    // gave them an !important background we out-specificity'd (see
    // restoreAuthoredChromeOpacity). Tracked only for removeTheme() cleanup —
    // unlike the fixed-position tiers above, a non-fixed menu can't grow
    // into a curtain by scrolling, so there's no separate revert pass.
    const chromeAuthoredModified = new Set();
    // Per-element collapsed/expanded history for menus that expand IN PLACE
    // rather than as a position:fixed/sticky overlay (see
    // classifyNavMenuPanelState / reopaqueExpandedNavMenuPanels) — e.g. a
    // Bootstrap-style ".navbar-collapse" mobile menu, which isLikelyNavDrawer
    // can never reach since it requires position fixed/sticky. Painted only
    // on a confirmed collapsed -> expanded transition, never merely because
    // it "currently looks expanded" (the wtatennis.com ambient-nav curtain).
    let navMenuPanelStateHistory = new WeakMap();
    // Pending-revert streak for navMenuPanelStateHistory's collapsed
    // direction, via notePendingRevert.
    let navMenuPanelPendingCollapse = new WeakMap();
    // In-place nav panels reopaqueExpandedNavMenuPanels saw open (state
    // only: the authored-paint rule does the painting, as layer root
    // source 'navpanel').
    const navMenuPanelOpaqueModified = new Set();
    // Google Ask-anything pill ancestors / decorative siblings we cleared.
    const askAnythingModified = new Set();
    // Elements whose ::before/::after we identified as a full-bleed
    // background layer (see clearFullBleedPseudoBackgrounds) and tagged
    // with a data-aura-pbg id so a generated stylesheet rule can reach the
    // pseudo-element (JS cannot set inline style on a pseudo-element).
    const pseudoBgCleared = new Set();
    let pseudoBgStyleEl = null;
    let pseudoBgCounter = 0;
    // token (data-aura-pbg value) -> generated CSS rule text. A Map, not an
    // array, so a nav-panel host re-derived on every pass (see
    // pseudoBgNavPanelHosts) UPDATES its one rule in place instead of
    // accumulating a duplicate for every walk that ever visits it.
    const pseudoBgRulesByToken = new Map();
    // Pseudo-bg hosts with nav semantics (see hasNavSemanticsForPseudoBg) —
    // deliberately excluded from the permanent pseudoBgCleared cache so
    // their fill is re-derived every pass rather than locked to whatever
    // open/closed state they happened to be sampled in first. Tracked here
    // only so removeTheme() can strip their data-aura-pbg attribute.
    const pseudoBgNavPanelHosts = new Set();
    // Elements whose background-image we cleared because it resolved to a
    // loader/spinner asset (see clearLoaderBackgroundImages) — normally
    // hidden behind an opaque covering element that our own transparency
    // rule strips, exposing the loader underneath.
    const loaderBgModified = new Set();
    let ignoreMutations = false;
    let sheetPassDue = false; // a stylesheet loaded during a pass: one more pass when it ends
    let ignoreMutationsTimer = null;
    let scrollListenerAttached = false;
    let scrollPassTimer = null;
    let changeListenerAttached = false;
    let transitionendListenerAttached = false;
    let focusListenersAttached = false;
    let tapListenerAttached = false;
    let toggleListenerAttached = false;
    let userInputListenersAttached = false;
    // Reveal-animation properties worth forcing a repaint pass over —
    // opacity is deliberately excluded: opacity-only hover/focus micro-
    // transitions (buttons, cards, tooltips) are extremely common and would
    // be the largest source of unwanted full-document walks, while every
    // CSS-only reveal pattern checked (including Wikipedia's, which
    // transitions opacity/visibility/transform together) also transitions
    // at least one of the properties below — so omitting opacity costs
    // nothing against the actual bug.
    const TRANSITIONEND_REVEAL_PROPERTIES = {
        transform: 1, visibility: 1, 'max-height': 1, height: 1, width: 1,
    };

    const H = (typeof AuraThemeHeuristics !== 'undefined' && AuraThemeHeuristics)
        ? AuraThemeHeuristics
        : null;
    const Split = (typeof AuraSplitTheme !== 'undefined' && AuraSplitTheme)
        ? AuraSplitTheme
        : null;
    const Resolve = (typeof AuraThemeResolve !== 'undefined' && AuraThemeResolve)
        ? AuraThemeResolve
        : null;
    // Debug HUD hooks (auraDebug.js). null unless the tab opted in with
    // #aura-debug; Release builds ship a stub that is never enabled.
    const DBG = (typeof AuraDebug !== 'undefined' && AuraDebug && AuraDebug.enabled)
        ? AuraDebug
        : null;

    // AMP gets a dedicated, isolated theming path instead of running through
    // the general reactive engine (mutation-driven sticky/overlay/shell walks
    // tuned for arbitrary SPA markup). AMP's DOM vocabulary is small and
    // well-known — a static stylesheet handles it more reliably than layering
    // more special cases onto heuristics built for a different problem.
    // See applyTheme()'s IS_AMP_DOCUMENT / IS_AMP_CONSENT_FRAME branches.
    const IS_AMP_DOCUMENT = !!(H && H.isAmpDocument && H.isAmpDocument(document));
    // The AMP consent widget (e.g. OneTrust's amp-privacy.<site> iframe) is a
    // layout="fill" overlay meant to stay pass-through except where it
    // actually draws a dialog — it is never a real page, so it never gets an
    // opaque root paint at all (see getAmpConsentFrameStyleSheet).
    const IS_AMP_CONSENT_FRAME = !!(H && H.isAmpPrivacyFrameHost
        && H.isAmpPrivacyFrameHost(window.location.hostname));
    // Ad creative frames (GPT/SafeFrame, exchange iframes, ...): never theme
    // these at all, not even cosmetically. SafeFrame / "friendly iframe"
    // rendering pipelines commonly assume the frame's document is untouched
    // by any other script before their own bootstrap code runs. A previous
    // attempt injected a transparent-canvas stylesheet here to fix empty
    // slots showing white — confirmed (extension off vs. on) to break ad
    // loading entirely, not just its color. See the isAdNetworkHost checks
    // in applyTheme() / init() below.

    let lastAppliedThemeKey = '';
    // Cache for getFullStyleSheet()'s ~400-line CSS build — keyed on
    // lastAppliedThemeKey, which is already recomputed/assigned exactly when
    // the active theme changes (applyTheme) and cleared exactly when it's
    // removed (removeTheme), so it's always in sync with what a fresh build
    // would produce. Without this, shadowRootSteps rebuilds the full sheet
    // from scratch for EVERY shadow root it finds on EVERY dispatched pass —
    // on a page like reddit.com with one shadow root per comment, that's a
    // real, self-inflicted lag source of exactly the same class already
    // fixed once for googleAiAnswerRootsCache (see below).
    let styleSheetCacheKey = null;
    let styleSheetCacheCss = '';
    let mutationDebounceTimer = null;
    // MutationRecords buffered across the debounce window AND across any
    // pass currently running (queue-and-coalesce, not drop-while-busy) — see
    // dispatchSafetyPasses. Used only to decide how to scope the next walk;
    // never read for its own content beyond target/addedNodes/removedNodes.
    let pendingMutationRecords = [];
    let safetyPassesRaf = 0;
    const SPLIT_LAYER_ID = 'aura-split-bg';
    let bodyPositionForced = false;
    // Cache for the site's own !important opaque background-color rules
    // (see getAuthoredOpaqueBgSelectors) — stylesheets rarely change after
    // load, so this is rebuilt on a TTL rather than every safety pass.
    let authoredOpaqueSelectorsCache = null;
    let authoredOpaqueSelectorsAt = 0;
    let authoredOpaqueSelectorsSheetCount = -1;
    const AUTHORED_OPAQUE_CACHE_TTL = 5000;
    const AUTHORED_OPAQUE_MAX_RULES_SCANNED = 15000;
    const AUTHORED_OPAQUE_MAX_SELECTORS = 300;
    // CSSStyleSheet -> its last scan (see getAuthoredOpaqueBgSelectors).
    const importantBgSheetScans = new WeakMap();
    let walkGeneration = 0;
    let walkSliceTimer = 0;
    const WALK_SLICE = 4000; // cap for the per-pass element loops (unrelated to yielding — see SLICE_BUDGET_MS)
    // A safety pass runs as a queue of steps (runSteps), sliced by time
    // rather than element count so one slow step on a big page can't block
    // input: each slice is its own task and stops after SLICE_BUDGET_MS.
    // While the user is typing (a key/input event in the last
    // TYPING_WINDOW_MS) slices shrink and are spaced out, so keystrokes
    // never wait behind more than a few ms of engine work. Measured with
    // tools/harness (Session 3): the old fixed 300-element rAF chunks plus
    // a synchronous shadow-root phase produced 200+ ms tasks during
    // hydration.
    const SLICE_BUDGET_MS = 8;
    const TYPING_SLICE_BUDGET_MS = 3;
    const FIRST_SCREEN_SLICE_MS = 50;
    const TYPING_SLICE_GAP_MS = 16;
    const TYPING_WINDOW_MS = 600;
    let lastUserInputAt = -Infinity;

    // How many consecutive disagreeing readings a revert/downgrade path must
    // see before it actually acts — see notePendingRevert below.
    const REVERT_CONFIRM_READINGS = 2;
    // Two calls to notePendingRevert for the SAME element during one pass
    // (same pendingRevertReading), or inside this window, are treated as
    // one reading, not two — needed because reopaqueExpandedNavMenuPanels
    // re-checks its already-opaque Set and then
    // separately re-walk the full element list within one runSafetyPasses
    // call, visiting an already-tracked element twice per real pass. Passes
    // are time-sliced (runSteps), so those two visits can be more than
    // 100ms apart; the per-pass reading counter covers that, and the time
    // window still merges calls from outside a pass. Either way the only
    // consequence of merging is slightly MORE tolerance before a revert,
    // never a wrongful paint.
    const PENDING_REVERT_DEDUP_WINDOW_MS = 100;
    let pendingRevertReading = 0;

    // Shared "require N consecutive disagreeing readings before reverting an
    // already-opaque/expanded element" gate. Originated as a one-off fix for
    // Wikipedia's mobile nav menu going transparent mid-donate-banner-image-
    // decode — generalized here after
    // confirming every other transition-gated/revert-capable pass had NO
    // such protection at all, meaning any already-correctly-painted overlay/
    // panel/sticky element anywhere was one unrelated nearby DOM change away
    // from being wrongly reverted.
    //
    // Stability-only by design: every call site below uses this ONLY on its
    // revert/downgrade path, never on its paint/upgrade path — it can only
    // make a pass more reluctant to un-paint something already correctly
    // opaque, never more willing to paint something new. `map` is a WeakMap
    // private to one call site, holding { count, lastReadAt, reading }.
    function notePendingRevert(map, el, threshold) {
        const now = Date.now();
        const entry = map.get(el);
        if (entry && (entry.reading === pendingRevertReading
            || (now - entry.lastReadAt) < PENDING_REVERT_DEDUP_WINDOW_MS)) {
            return entry.count >= threshold;
        }
        const count = (entry ? entry.count : 0) + 1;
        if (count >= threshold) {
            map.delete(el);
            return true;
        }
        map.set(el, { count, lastReadAt: now, reading: pendingRevertReading });
        return false;
    }

    function isActiveSplitTheme(theme) {
        if (!theme || !Split || !Split.isSplitTheme(theme)) return false;
        return !!Split.parseSplitColors(theme.backgroundGradient || theme);
    }

    // Mosaic tiles hidden while the Images viewer is open (reverted each pass).
    const googleImagesMosaicHidden = new Set();

    // Google Search / Images / AI Mode (not Google's apps on google.com
    // subdomains; see Resolve.GOOGLE_APP_HOSTS).
    function isGoogleHost() {
        try {
            const host = String(window.location.hostname || '').toLowerCase();
            if (Resolve && Resolve.isGoogleSearchHost) return Resolve.isGoogleSearchHost(host);
            return host === 'google.com' || host.endsWith('.google.com');
        } catch (e) {
            return false;
        }
    }

    /** Prefer the visual viewport so iOS toolbar chrome cannot shrink a
     *  `inset:0` layer below the covering-sheet / fullscreen thresholds. */
    // P-1 (Session 22) tried caching this until a resize: NFL's Aura time
    // didn't change (the forced recalc moved to the loop's next rect
    // read), so it was dropped.
    function passViewport() {
        try {
            const vv = window.visualViewport;
            if (vv && vv.height > 0 && vv.width > 0) {
                return { vh: vv.height, vw: vv.width };
            }
        } catch (e) {}
        return {
            vh: window.innerHeight || 0,
            vw: window.innerWidth || 0,
        };
    }
    // The layout viewport (innerHeight / innerWidth).
    function layoutViewport() {
        return { vh: window.innerHeight || 0, vw: window.innerWidth || 0 };
    }

    /** Images tab: legacy tbm=isch or current udm=2 unified search. */
    function isGoogleImagesPage() {
        if (!isGoogleHost()) return false;
        try {
            const href = String(window.location.href || '');
            if (/[?&]tbm=isch(?:&|$|#)/.test(href) || /[?&]udm=2(?:&|$|#)/.test(href)) {
                return true;
            }
            const tab = document.querySelector('[aria-current="page"], [aria-current="true"]');
            if (tab && /images/i.test(String(tab.textContent || ''))) return true;
        } catch (e) {}
        return false;
    }

    function removeSplitLayer() {
        const el = document.getElementById(SPLIT_LAYER_ID);
        if (el) el.remove();
        if (bodyPositionForced && document.body) {
            document.body.style.removeProperty('position');
            bodyPositionForced = false;
        }
    }

    // Re-visit elements a pass painted earlier (they may have changed
    // outside this pass's scope); drop the disconnected ones.
    function recheckTracked(set, visit) {
        Array.from(set).forEach(el => {
            if (!el || !el.isConnected) { set.delete(el); return; }
            safeVisit(visit, el);
        });
    }

    function cancelWalkSlices() {
        walkGeneration += 1;
        if (walkSliceTimer) {
            clearTimeout(walkSliceTimer);
            walkSliceTimer = 0;
        }
    }

    function noteUserInput() {
        lastUserInputAt = performance.now();
    }

    function isUserTyping() {
        return (performance.now() - lastUserInputAt) < TYPING_WINDOW_MS;
    }

    // Every slice runs in its own task, and MutationObserver records are
    // delivered at the end of each task, so whatever is queued when a slice
    // ends came from our own writes in that slice (no site code ran in
    // between). Dropping them keeps Aura's inline-style writes from widening
    // the next pass's scope to <html> or re-triggering passes. (A custom
    // element reacting synchronously to one of our writes would be dropped
    // too; the next site mutation picks it up.)
    function discardOwnMutationRecords() {
        if (!mutationObserver) return;
        try { mutationObserver.takeRecords(); } catch (e) {}
    }

    function collectElements(root) {
        try {
            return root.nodeType === 1
                ? [root, ...root.querySelectorAll('*')]
                : Array.from(root.querySelectorAll('*'));
        } catch (e) {
            return [];
        }
    }

    // A site's inline `background: var(--token)` (Walmart's popups, X-12:
    // `style="background: var(--color-core-blue-160)"`) is a shorthand with
    // a var(), so every background longhand holds a pending-substitution
    // value: the longhand reads back "", and the first longhand write or
    // removal blanks the whole shorthand. The site's fill was then gone for
    // every later probe (it read transparent) and every release (it put
    // back transparent). When the shorthand is one var() that resolves to a
    // color, the same paint as a `background-color` longhand is identical
    // and the token stays live; afterwards the engine's longhand save,
    // probe and restore work on it as on any other inline fill (Session 8d).
    const VAR_ONLY_RE = /^\s*var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)\s*$/;
    function expandInlineVarBackgrounds(root) {
        let list;
        try { list = root.querySelectorAll('[style*="var("]'); } catch (e) { return; }
        const els = root.nodeType === 1 ? [root, ...list] : list;
        for (let i = 0; i < els.length; i++) {
            const st = els[i].style;
            if (!st) continue;
            const v = st.getPropertyValue('background');
            if (!v || st.getPropertyValue('background-color')) continue;
            const m = VAR_ONLY_RE.exec(v);
            if (!m) continue;
            let resolved = '';
            try { resolved = getComputedStyle(els[i]).getPropertyValue(m[1]).trim(); } catch (e) { continue; }
            if (!resolved || !(window.CSS && CSS.supports && CSS.supports('color', resolved))) continue;
            const prio = st.getPropertyPriority('background');
            st.removeProperty('background');
            st.setProperty('background-color', v.trim(), prio);
        }
    }

    // One misbehaving element (a detached node mid-mutation, a throwing
    // getter, an SVG className, a hostile third-party web component) must
    // never abort the whole walk — the passes further down (and the
    // ignoreMutations reset in onDone) still have to run, or reactive
    // re-theming can silently wedge for the rest of the page's life.
    function safeVisit(visit, el) {
        try { visit(el); } catch (e) {}
    }

    // Runs `steps` in time-budgeted slices (see SLICE_BUDGET_MS). A step is
    // either a function (run once; may return an array of further steps,
    // which run next) or { items, visit } (visit(el) per element, split
    // across slices as needed). onDone runs after the last step unless a
    // newer pass cancelled this one (cancelWalkSlices).
    function runSteps(steps, onDone) {
        const gen = walkGeneration;
        let s = 0;
        let i = 0;
        function slice() {
            walkSliceTimer = 0;
            if (gen !== walkGeneration) return;
            // PERF-1 (Session 20): while the page scrolls, the pass yields
            // like it does to typing; what comes on screen meanwhile is the
            // scroll-ahead step's (Amazon at 4x CPU: back-to-back 8 ms
            // slices took ~1.1 s of a 4 s scroll, frames 23 ms vs 16.7).
            const typing = isUserTyping() || isUserScrolling();
            // G-15 (Session 24b): until the parsed page's first screen is
            // decided, slices run longer: each yield let a frame paint the
            // site's colors between the first-screen steps (Google after a
            // tab switch: the AI Overview's white text and dark fade for
            // ~0.5 s at 4x CPU). Not while parsing (the parser waits).
            const firstScreen = !firstScreenReadable && document.readyState !== 'loading';
            const deadline = performance.now() + (typing ? TYPING_SLICE_BUDGET_MS : firstScreen ? FIRST_SCREEN_SLICE_MS : SLICE_BUDGET_MS);
            while (s < steps.length) {
                const step = steps[s];
                if (typeof step === 'function') {
                    const more = safePass(step);
                    s++;
                    if (Array.isArray(more) && more.length) steps.splice(s, 0, ...more);
                } else {
                    const items = step.items;
                    for (; i < items.length; i++) {
                        const el = items[i];
                        if (el && el.nodeType === 1) safeVisit(step.visit, el);
                        if ((i & 15) === 15 && performance.now() >= deadline) { i++; break; }
                    }
                    // A batching step writes what it queued (see
                    // contrastBatchStep) when its items are done; the queue
                    // stays open across slices, since a slice that starts
                    // after writes pays a style recalc on its first read.
                    if (i >= items.length) {
                        if (step.flush) safePass(step.flush);
                        s++; i = 0;
                    }
                }
                if (performance.now() >= deadline) break;
            }
            // An item step cut by the deadline writes what it queued
            // (`sliceEnd`), so no frame waits on the rest of its items.
            const open = steps[s];
            if (open && typeof open !== 'function' && open.sliceEnd && i > 0) safePass(open.sliceEnd);
            discardOwnMutationRecords();
            if (gen !== walkGeneration) return;
            if (s < steps.length) {
                walkSliceTimer = setTimeout(slice, typing ? TYPING_SLICE_GAP_MS : 0);
            } else if (onDone) {
                onDone();
            }
        }
        slice();
    }

    // 1. SITE-SPECIFIC OVERRIDES
    // Each entry: { match: [hostnames], css }. A site matches when the current
    // hostname equals a listed host or is a subdomain of it (suffix match), so
    // e.g. 'google.com' also covers 'www.google.com'.
    const SITE_FIXES = [
        {
            match: ['google.com'],
            // Search, Images and AI Mode only: Forms (docs.google.com)
            // matched these rules and isGoogleHost before Session 6.
            exclude: Resolve ? Resolve.GOOGLE_APP_HOSTS : [],
            css: `
                /* The universal 'a { color: link }' rule recolors the Sign-in
                   pill's text to match its own light background, making it
                   invisible. Give it a readable themed surface instead. */
                .gb_A {
                    background-color: var(--aura-surface) !important;
                    color: var(--aura-text) !important;
                }

                /* The search input has a text-fade overlay (.u4frDf) painted as
                   a white linear-gradient. The universal rule only clears
                   background-COLOR, not background-IMAGE, so this gradient
                   survives and reads as a gray/white box to the right of the
                   query text on any non-white theme. Remove the gradient. */
                .u4frDf {
                    background-image: none !important;
                }

                /* Result-area surfaces (the AI Overview panel, answer cards)
                   set their dark background with multi-class selectors that
                   out-specify the universal 'div { ...transparent }' rule, so
                   under color-scheme:dark they keep Google's own dark surface.
                   Re-assert transparency scoped to the #rso results container:
                   an ID selector out-specifies any class-only rule, so the
                   themed page background shows through instead.
                   NOTE: the AI Overview "Show more" collapse-fade renders in an
                   isolated context that page CSS cannot reach; it is a minor
                   residual and must be pinned on-device if it needs removal. */
                /* :where() keeps the specificity; the probe exemption lets
                   readAuthoredPaint see what Google painted (a sticky bar
                   or the composer inside #rso read as transparent before
                   Session 7, so the layer rule never painted them). The
                   composer is painted by its own rule below. */
                #rso div:not([role="dialog"]):not([role="menu"]):where(:not([data-aura-probe], [data-aura-composer])) {
                    background-color: transparent !important;
                }

                /* Images tab: tap opens a second in-page screen on top of
                   the mosaic. Universal div-transparency (and the #rso rule
                   above, for non-dialog sheets) makes that screen glass.
                   Beat #rso div { transparent } for dialog/modal sheets
                   (1,1,1 vs 1,0,1). Hashed viewer classes are a fallback
                   for the older tbm=isch layout. Do not change .gb_A,
                   .u4frDf, or the #rso rule above. */
                #rso [role="dialog"],
                #rso [aria-modal="true"],
                .tvh9oe,
                .EIehLd,
                .fHE6De,
                #islsp {
                    background-color: var(--aura-bg) !important;
                }
                /* Set by paintGoogleImagesViewer while a viewer covers the
                   page (was body:has(...), which WebKit re-checks on almost
                   every DOM change: typing cost). */
                html[data-aura-gimg-viewer] #islrg,
                html[data-aura-gimg-viewer] #islmp {
                    visibility: hidden !important;
                }

                /* AI Overview collapse-fade: an empty div whose following
                   sibling (source chips may sit in between on mobile)
                   contains the expander. Marked by markGoogleAiOverview (was
                   an unscoped div:has(~ div ...):empty, re-checked on every
                   DOM change). */
                /* GG-1 (Session 19): with a photo under it, a fade that
                   was opaque only at its last pixel showed the photo
                   through its lower half and around "Show more"; and with
                   no probe exemption settleFades read this gradient as
                   Google's, so never repainted Google's own stops. Now
                   the fallback is solid from 60 % and settleFades repaints
                   Google's gradient (inline) once it has read it. */
                [data-aura-ai-fade]:where(:not([data-aura-probe])) {
                    background-color: transparent !important;
                    background-image: linear-gradient(transparent, var(--aura-bg) 60%) !important;
                }
                /* Session 24b: the probe exemption lets readAuthoredPaint see
                   Google's own (clear) button. Read with this paint, the
                   full-width "Show more" button looked like a page-colored
                   fill on Google's dark block, and the button step gave it
                   a distinct shade: a band behind the pill, on some loads
                   and not others (whichever step ran first). */
                :is([data-aura-ai-more],
                [aria-controls="m-x-content"],
                [aria-label*="Show more AI" i],
                #rso [aria-controls="m-x-content"],
                #rso [aria-label*="Show more AI" i]):where(:not([data-aura-probe])) {
                    background-color: var(--aura-bg) !important;
                    color: var(--aura-text) !important;
                }

                /* Expanded AI Overview query chip ("You said: …") is a chat
                   bubble whose hashed fill loses to universal div-transparency. */
                #m-x-content div:has(> span[role="heading"]) {
                    background-color: var(--aura-surface) !important;
                    color: var(--aura-text) !important;
                }
                #m-x-content div:has(> span[role="heading"]) span {
                    color: var(--aura-text) !important;
                }

                /* AI answer card (found by its disclaimer, marked once by
                   rethemeGoogleAiChatSurface): its blocks stay clear,
                   including content streamed in later, without per-element
                   inline writes. */
                [data-aura-ai-card] :is(div, p, li, span):not(button, [role="button"], button *, [role="button"] *):where(:not([data-aura-probe])) {
                    background-color: transparent !important;
                    background-image: none !important;
                }
                /* Ask-anything composer shell + field (marked by
                   rethemeAskAnythingComposer). */
                [data-aura-composer]:where(:not([data-aura-probe])) {
                    background-color: var(--aura-overlay) !important;
                    background-image: none !important;
                }

                /* Ask-anything field only — outer chip/icon buttons still
                   cleared in JS (rethemeAskAnythingComposer), since they're
                   found by a runtime geometry check CSS can't express. Do
                   not paint --aura-bg. background-color here is mostly
                   redundant with the universal input/div-transparency rules
                   elsewhere in this stylesheet, but stated explicitly so
                   this rule fully states its own contract. The broad "Ask"
                   match uses ~= (whitespace-token) rather than *= to better
                   approximate isAskAnythingField's \bask\b word-boundary
                   check — avoids matching unrelated words like "Mask". */
                :is(textarea, input, [contenteditable="true"], [role="textbox"]):is(
                    [placeholder*="ask anything" i],
                    [aria-label*="ask anything" i],
                    [placeholder~="ask" i],
                    [aria-label~="ask" i]
                ):not(.gLFyf):not([aria-label*="search" i]):not([placeholder*="search" i]) {
                    background-color: transparent !important;
                    background-image: none !important;
                    color: var(--aura-text) !important;
                }
            `
        },
        {
            match: ['wikipedia.org'],
            css: `
                /* Content cards: subtle surface lift (off-white analog), NOT
                   --aura-overlay which is near-black and reads as a slab. */
                .infobox, .navbox, .sidebar, .wikitable, .metadata, .mbox, .catlinks {
                    background-color: var(--aura-surface) !important;
                    color: var(--aura-text) !important;
                    /* Color only: a 1px border shorthand here resized the
                       infobox on mobile Wikipedia (no authored border),
                       re-wrapping every cell below it (Session 8c). */
                    border-color: var(--aura-border) !important;
                }

                /* Section headers only (Men's, Women's, etc.). Do NOT include
                   .infobox th — row labels like Founded/Editions are also <th
                   class="infobox-label"> and must stay flush with their data. */
                .infobox-title,
                .infobox-header {
                    background: var(--aura-elevated) !important;
                    background-color: var(--aura-elevated) !important;
                    background-image: none !important;
                    color: var(--aura-text) !important;
                }
                .infobox-label {
                    color: var(--aura-muted) !important;
                    background-color: transparent !important;
                }
                .infobox-data,
                .infobox-full-data {
                    color: var(--aura-text) !important;
                    background-color: transparent !important;
                }
                .infobox a {
                    color: var(--aura-link) !important;
                }

                /* Same header treatment for tables / navboxes. */
                .wikitable th,
                .navbox-title,
                .navbox th {
                    background: var(--aura-elevated) !important;
                    background-color: var(--aura-elevated) !important;
                    background-image: none !important;
                    color: var(--aura-text) !important;
                }

                /* Search field: inputs aren't covered by universal transparency. */
                .cdx-text-input__input {
                    background-color: var(--aura-surface) !important;
                    color: var(--aura-text) !important;
                }

                /* Footer / logo tiles use Codex fake-buttons. Theming them to
                   --aura-surface left visible tinted boxes around the logos.
                   Make them seamless so icons sit directly on the page bg.
                   Multi-class selectors beat Codex's own
                   .cdx-button--fake-button--enabled { background:#fff !important }.
                   NOTE: do NOT add .minerva-icon — those are mask-image icons
                   whose white "background" IS the visible icon color. */
                .cdx-button.cdx-button--fake-button,
                .cdx-button.cdx-button--fake-button--enabled,
                .mw-footer .cdx-button,
                .mw-footer-container .cdx-button,
                .mw-footer .cdx-button.cdx-button--fake-button,
                .mw-footer-container .cdx-button.cdx-button--fake-button {
                    background: transparent !important;
                    background-color: transparent !important;
                    background-image: none !important;
                    /* border-color, not border: none — removing the border
                       would shrink the button (layout invariance). */
                    border-color: transparent !important;
                    box-shadow: none !important;
                    color: var(--aura-text) !important;
                }

                /* Related articles (ReadMore) load asynchronously into
                   .read-more-container. Cards are <a>/<li>/summary surfaces the
                   universal div-transparency rule never reaches, so they stay
                   white without an explicit override. */
                .read-more-container,
                .read-more-container a,
                .read-more-container li,
                .read-more-container .mw-page-summary,
                .read-more-card,
                .related-pages,
                .related-pages a,
                .page-summary,
                .page-summary .content {
                    background-color: transparent !important;
                    background-image: none !important;
                    color: var(--aura-text) !important;
                    box-shadow: none !important;
                }
                .read-more-container h2,
                .read-more-container h3,
                .read-more-container p,
                .read-more-container span {
                    color: var(--aura-text) !important;
                }

                /* Leftover light Minerva surfaces. */
                .hatnote,
                .toggle-list-item {
                    background-color: transparent !important;
                    color: var(--aura-text) !important;
                }
                .last-modified-bar {
                    background-color: var(--aura-surface) !important;
                    color: var(--aura-text) !important;
                }
                .last-modified-bar a,
                .last-modified-bar span {
                    color: var(--aura-text) !important;
                }
            `
        },
        {
            // Nexstar local-news (fox5sandiego): sticky pass historically
            // re-opaqued OneSignal / OneTrust / video-float / adhesion shells
            // into a theme-colored curtain. Heuristics now skip those; this
            // CSS is a host-scoped belt-and-suspenders so stylesheet-level
            // dialog paints cannot leave an opaque sheet either.
            match: ['fox5sandiego.com'],
            css: `
                #onesignal-slidedown-container,
                .onesignal-slidedown-container,
                #onetrust-consent-sdk,
                .onetrust-pc-dark-filter,
                #onetrust-banner-sdk,
                #onetrust-pc-sdk,
                .login-registration-modal,
                .nexstar-video.video-float,
                .site-header__navigation__content,
                aside.ad-unit--adhesion,
                /* AMP article (/amp/) consent + sticky ad shells */
                amp-consent,
                amp-sticky-ad,
                .popupOverlay,
                .consentPopup,
                #myConsentFlow {
                    background-color: transparent !important;
                    background-image: none !important;
                }
            `
        },
        {
            // wtatennis.com: OneTrust is confirmed present here
            // (data-domain-script in the page source), matching the
            // fox5sandiego.com pattern above. This is belt-and-suspenders
            // only — it is NOT the fix for the reported curtain bug, which
            // is the sticky `.page-hero` section (see
            // STICKY_PAINT_HOST_SKIPS / isStickyPaintHostSkipped above).
            //
            // .main-navigation__logo-image: the header logo is a solid-purple
            // SVG wordmark (WTA_Logo_Core_Purple_RGB.svg, confirmed via the
            // site's own markup) with no theme awareness of its own. Sitting
            // on the new dark header background it reads as nearly invisible.
            // No general image-contrast capability exists in the engine
            // (IMG/SVG are always skipped by every color/contrast pass — see
            // BRIGHT_SKIP_TAGS), so this is a targeted, site-scoped fix
            // rather than a general one.
            match: ['wtatennis.com'],
            css: `
                #onetrust-consent-sdk,
                .onetrust-pc-dark-filter,
                #onetrust-banner-sdk,
                #onetrust-pc-sdk {
                    background-color: transparent !important;
                    background-image: none !important;
                }
                .main-navigation__logo-image {
                    filter: invert(1) brightness(1.6) !important;
                }
            `
        },
        {
            // youtube.com and x.com/twitter.com were verified to need no
            // override: the universal transparency + sticky/fixed pass
            // themes them cleanly. reddit.com's subreddit-info bar (name /
            // member count / "Open App") was reported still see-through on
            // device, but its live markup hasn't been inspected — this is a
            // best-guess selector list for Reddit's shreddit web-component
            // subreddit header, not a confirmed one. Being hostname-scoped
            // and selector-based, if these selectors don't match anything
            // this is simply inert; it can't affect any other element or
            // site. Replace with a precise selector once the real markup is
            // available.
            match: ['reddit.com'],
            css: `
                shreddit-subreddit-header,
                [slot="subreddit-header"] {
                    background-color: var(--aura-bg) !important;
                    color: var(--aura-text) !important;
                }
            `
        },
        {
            // SOFI-1 (Session 22): the home hero's slides are cross-origin
            // photos with SoFi's turquoise baked in, 300 px tall, over a
            // 469 px box filled the same turquoise. Stripping the box left
            // the photo's turquoise ending mid-disclaimer (the rest on the
            // theme). Aura can't read the photo's pixels to see the two
            // join, so the box keeps its color (the one theming off shows),
            // as an inset shadow: drawn over the stripped background and
            // under the content, whatever the passes write inline.
            match: ['sofi.com'],
            css: `
                .box.bg-turquoise:not(#aura-none):not([data-aura-probe]) {
                    box-shadow: inset 0 0 0 100vmax rgb(0, 162, 199) !important;
                }
            `
        }
    ];

    // Concatenate the CSS of every SITE_FIXES entry whose host matches.
    function getSiteFix(hostname) {
        if (Resolve) return Resolve.getSiteFix(hostname, SITE_FIXES);
        return SITE_FIXES
            .filter(entry => entry.match.some(h => hostname === h || hostname.endsWith('.' + h)))
            .map(entry => entry.css)
            .join('\n');
    }

    // Site-scoped selectors that must NEVER be matched by the universal
    // transparency rule's own `:is(...)` selector at all — not just
    // re-painted afterward by JS. Confirmed via extensive testing:
    // github.com's mobile hamburger/close toggle (three <span> bars
    // painted via `background-color: currentColor`) sits inside these
    // plain <div> ancestors, and GitHub's CSS `transform` transition on
    // those bars (rotating hamburger -> X when the menu opens) never
    // composites once the universal rule's OWN stylesheet !important
    // background-color rule matches the ancestor chain — a browser-level
    // compositing failure. A competing !important rule (even the exact
    // same value) or a post-hoc JS repaint does NOT avoid this; only
    // never letting the universal rule's selector match these elements in
    // the first place does. Paired with CHROME_REPAINT_DISABLED_HOSTS
    // above (which stops reopaqueTopChrome from independently repainting
    // the same chain via JS) and the matching skip inside paintChrome's
    // inner loop.
    //
    // [class*=] prefix matching, not exact class names: these are
    // CSS-module hashed class names (e.g.
    // `MarketingHeader-module__toggleSlot__hDxbh`) whose hash suffix can
    // change across GitHub deploys; the human-readable prefix is stable.
    const UNIVERSAL_TRANSPARENCY_HOST_EXCLUDES = [
        {
            match: ['github.com'],
            selectors: [
                '[class*="MarketingHeader-module__toggleSlot"]',
                '[class*="MarketingHeader-module__topRow"]',
                '[class*="MarketingHeader-module__bar__"]',
            ],
        },
    ];

    function getUniversalTransparencyExcludeNot(hostname) {
        if (!hostname) return '';
        const host = String(hostname).toLowerCase();
        const frags = [];
        UNIVERSAL_TRANSPARENCY_HOST_EXCLUDES.forEach(entry => {
            const matches = Resolve && Resolve.hostMatches
                ? Resolve.hostMatches(host, entry.match)
                : entry.match.some(h => host === h || host.endsWith('.' + h));
            if (matches) {
                entry.selectors.forEach(sel => frags.push(`:not(${sel})`));
            }
        });
        return frags.join('');
    }

    // Cheap substring check mirroring getUniversalTransparencyExcludeNot,
    // for the JS-side skip inside paintChrome's inner loop (see
    // UNIVERSAL_TRANSPARENCY_HOST_EXCLUDES above for why both are needed).
    function isUniversalTransparencyHostExcluded(el) {
        if (!el || typeof el.className !== 'string' || !el.className) return false;
        let host;
        try { host = String(window.location.hostname || '').toLowerCase(); } catch (e) { return false; }
        if (!host) return false;
        for (const entry of UNIVERSAL_TRANSPARENCY_HOST_EXCLUDES) {
            const matches = Resolve && Resolve.hostMatches
                ? Resolve.hostMatches(host, entry.match)
                : entry.match.some(h => host === h || host.endsWith('.' + h));
            if (!matches) continue;
            for (const sel of entry.selectors) {
                const m = /\[class\*="([^"]+)"\]/.exec(sel);
                if (m && el.className.indexOf(m[1]) >= 0) return true;
            }
        }
        return false;
    }

    // Pick the theme that applies to the current page.
    // Precedence: per-site theme > time-based day/night > global theme.
    // The app stores the native "Dark Mode" switch at the top level of the
    // theme data, not on a theme (X-5): it's carried onto the resolved
    // theme here, so applyTheme, its key and the cache all see it.
    function resolveTheme(themeData) {
        let theme;
        if (Resolve) {
            theme = Resolve.resolveTheme(themeData, window.location.hostname);
        } else {
            if (!themeData) return null;
            const host = window.location.hostname;
            const siteTheme = themeData.siteThemes && themeData.siteThemes[host];
            theme = siteTheme || resolveTimeBasedTheme(themeData.timeBasedRule) || themeData.globalTheme || null;
        }
        if (!theme || !themeData || themeData.nativeDarkModeEnabled === undefined) return theme;
        return Object.assign({}, theme, { nativeDarkModeEnabled: !!themeData.nativeDarkModeEnabled });
    }

    function resolveTimeBasedTheme(rule) {
        if (Resolve) return Resolve.resolveTimeBasedTheme(rule);
        return null;
    }

    // Google's light state on a dark theme (Dec 28): Google sets every text
    // color through color variables (221 uses, no fixed colors). Its dark
    // state uses the same names with light values, which is why it looks
    // right from the first frame; in the light state the text stayed
    // Google's near-black until the pass reached it (on first loads and
    // fast scrolls). The page's own variables are read as its sheets
    // arrive, and the dark-valued ones are set to the theme's inks: dark
    // neutrals to its text, mid grays to secondary text, blues to the link.
    // Nothing is named: Google's variable names change with its deploys.
    const GOOGLE_INK_ID = 'aura-google-ink';
    let googleInkSheets = new WeakSet();
    let googleInkNames = new Set();   // :root custom properties that hold colors
    let googleBodyVar = '';           // the variable Google colors body text with
    let googleInkObserver = null;
    function parseInkColor(value) {
        return value.charCodeAt(0) === 35 ? H.parseHexColor(value) : (/^rgba?\(/.test(value) && H.parseCssRgb ? H.parseCssRgb(value) : null);
    }
    function googleInkRole(value) {
        const c = parseInkColor(value);
        if (!c || (c.a != null && c.a < 0.9)) return null;
        const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
        const chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
        if (c.b - Math.max(c.r, c.g) > 60 && lum >= 40 && lum < 160) return 'link';
        if (lum < 60) return 'text';
        if (lum < 125 && chroma < 50) return 'muted';
        // Its light surfaces too (the AI Mode composer and the bottom bar
        // stayed white, and typed text sat dark on them): white to the
        // theme's background, light grays to a raised shade of it, as
        // Google's own dark state has them.
        if (lum > 238 && chroma < 25) return 'bg';
        if (lum > 200 && chroma < 30) return 'surface';
        return null;
    }
    // Names only: what each holds is read from the values in use when the
    // sheet is written (the stylesheet text holds Google's light and dark
    // definitions both).
    function scanGoogleInkSheet(sheet) {
        if (!sheet || googleInkSheets.has(sheet)) return;
        let rules;
        try { rules = sheet.cssRules; } catch (e) { return; }   // cross-origin: not yet readable
        googleInkSheets.add(sheet);
        for (let i = 0; i < rules.length; i++) {
            const r = rules[i];
            if (!r || r.type !== 1 || !r.style) continue;
            const sel = r.selectorText;
            if (sel === ':root') {
                const st = r.style;
                for (let j = 0; j < st.length; j++) {
                    const name = st[j];
                    if (name.charCodeAt(0) === 45 && name.charCodeAt(1) === 45 && parseInkColor(st.getPropertyValue(name).trim())) googleInkNames.add(name);
                }
            } else if (sel === 'body' && !googleBodyVar) {
                const m = /^var\((--[\w-]+)/.exec(r.style.getPropertyValue('color').trim());
                if (m) googleBodyVar = m[1];
            }
        }
    }
    function writeGoogleInk(theme) {
        let el = document.getElementById(GOOGLE_INK_ID);
        // Only Google's light state, told by the color it gives body text
        // (--bbQxAb on Dec 28: #4e5059 light, #ced0d9 dark). In its dark
        // state the page already reads right and nothing is changed. The
        // values are read with this sheet set aside.
        const roles = {};
        let light = false;
        const ours = el && el.sheet;
        if (ours) ours.disabled = true;
        try {
            const cs = getComputedStyle(document.documentElement);
            const body = googleBodyVar ? parseInkColor(cs.getPropertyValue(googleBodyVar).trim()) : null;
            light = !!body && (0.2126 * body.r + 0.7152 * body.g + 0.0722 * body.b) < 130;
            if (light) googleInkNames.forEach(name => {
                const role = googleInkRole(cs.getPropertyValue(name).trim());
                if (role) roles[name] = role;
            });
        } catch (e) { light = false; }
        if (ours) ours.disabled = false;
        if (!light) { if (el) el.remove(); return; }
        const muted = themeMutedColor(theme);
        const textRgb = H.parseHexColor(theme.text || '#e0e0e0');
        const bgRgb = H.parseHexColor(theme.background || '#121212');
        const mix = (a, b, t) => a && b
            ? `rgb(${Math.round(a.r + (b.r - a.r) * t)}, ${Math.round(a.g + (b.g - a.g) * t)}, ${Math.round(a.b + (b.b - a.b) * t)})`
            : null;
        const ink = {
            text: theme.text || '#e0e0e0',
            muted: muted || (textRgb ? `rgba(${textRgb.r}, ${textRgb.g}, ${textRgb.b}, 0.65)` : theme.text),
            link: themeLinkColor(theme),
            bg: theme.background || '#121212',
            surface: mix(bgRgb, textRgb, 0.08) || theme.background || '#121212',
        };
        let decl = '';
        for (const name in roles) decl += `${name}:${ink[roles[name]]}!important;`;
        const css = decl ? `:root{${decl}}` : '';
        if (!css) { if (el) el.remove(); return; }
        if (!el) {
            el = document.createElement('style');
            el.id = GOOGLE_INK_ID;
            (document.head || document.documentElement).appendChild(el);
        }
        if (el.textContent !== css) el.textContent = css;
    }
    function syncGoogleInk(theme) {
        const off = () => {
            const el = document.getElementById(GOOGLE_INK_ID);
            if (el) el.remove();
            if (googleInkObserver) { googleInkObserver.disconnect(); googleInkObserver = null; }
            googleInkSheets = new WeakSet();
            googleInkNames = new Set();
            googleBodyVar = '';
        };
        if (!theme || !isGoogleHost() || !H || !H.parseHexColor || H.isThemeBackgroundLight(theme.background || '#121212')) return off();
        const scanAll = () => {
            const sheets = document.styleSheets;
            for (let i = 0; i < sheets.length; i++) {
                const owner = sheets[i].ownerNode;
                if (owner && owner.id && owner.id.indexOf('aura-') === 0) continue;
                scanGoogleInkSheet(sheets[i]);
            }
        };
        scanAll();
        writeGoogleInk(theme);
        if (googleInkObserver) return;
        // Google's sheets arrive while it parses, and later with new results:
        // decide each new one before the frame that paints with it.
        googleInkObserver = new MutationObserver(records => {
            if (!currentTheme) return;
            for (const rec of records) {
                for (const n of rec.addedNodes) {
                    if (n.nodeType === 1 && (n.tagName === 'STYLE' || n.tagName === 'LINK')) {
                        // Every new sheet is judged again: one can switch
                        // Google to its dark state (its dark values arrive
                        // after its light ones) without adding variables.
                        scanAll();
                        writeGoogleInk(currentTheme);
                        return;
                    }
                }
            }
        });
        try { googleInkObserver.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
        try {
            document.addEventListener('load', e => {
                const t = e.target;
                if (t && t.tagName === 'LINK' && currentTheme) { scanAll(); writeGoogleInk(currentTheme); }
            }, true);
        } catch (e) {}
    }

    function themeLinkColor(theme) {
        const link = theme.link || '#8ab4f8';
        return H && H.readableLinkColor ? H.readableLinkColor(link, theme.background || '#121212') : link;
    }
    // Session 24: optional per-theme tokens (Dark Mode and Light Mode
    // match Google's). A visited link color, made readable like the link;
    // absent, visited links take the link color as before.
    function themeVisitedColor(theme) {
        if (!theme.visited || !H || !H.parseHexColor || !H.parseHexColor(theme.visited)) return null;
        return H.readableLinkColor ? H.readableLinkColor(theme.visited, theme.background || '#121212') : theme.visited;
    }
    // Secondary text; absent, the theme's text at 65 %.
    function themeMutedColor(theme) {
        return theme.muted && H && H.parseHexColor && H.parseHexColor(theme.muted) ? theme.muted : null;
    }

    // The theme's other inks a control's face holds (Session 25): its
    // link color and a field's placeholder (muted at the placeholder
    // rule's 0.75; no muted token: the text at 65 %). Per theme object.
    let faceInksCache = null;
    function faceInks() {
        const theme = currentTheme;
        if (!theme || !H || !H.parseHexColor) return null;
        if (faceInksCache && faceInksCache.theme === theme) return faceInksCache.inks;
        const link = H.parseHexColor(themeLinkColor(theme));
        const muted = H.parseHexColor(themeMutedColor(theme) || '');
        const text = H.parseHexColor(theme.text || '#e0e0e0');
        const hint = muted ? { r: muted.r, g: muted.g, b: muted.b, a: 0.75 } : text ? { r: text.r, g: text.g, b: text.b, a: 0.65 * 0.75 } : null;
        const inks = [link, hint].filter(Boolean);
        faceInksCache = { theme, inks };
        return inks;
    }

    // 2. CORE THEME GENERATOR
    function getFullStyleSheet(theme) {
        if (!theme) return '';
        const bgColor = theme.background || '#121212';
        const textColor = theme.text || '#e0e0e0';
        // Consistency: only true split when colors parse successfully.
        const wantsSplit = !!(Split && Split.isSplitTheme(theme));
        const splitColors = wantsSplit ? Split.parseSplitColors(theme.backgroundGradient || theme) : null;
        const isSplit = !!(wantsSplit && splitColors);
        const isGradient = !isSplit && theme.backgroundType === 'gradient' && !!theme.backgroundGradient;
        const bgGradient = isGradient ? theme.backgroundGradient : null;

        const siteFix = getSiteFix(window.location.hostname);
        const usesGradientBg = !!bgGradient;
        const invertText = (Split && Split.SPLIT_INVERT_TEXT) || '#ffffff';
        const resolvedText = isSplit ? invertText : textColor;
        // The theme's link color, made readable on the theme background
        // (bends "your chosen color" for 4.5:1; Session 17 corpus).
        const resolvedLink = isSplit ? invertText : themeLinkColor(theme);
        const resolvedVisited = isSplit ? null : themeVisitedColor(theme);
        const resolvedMuted = isSplit ? null : themeMutedColor(theme);
        const splitLayerCss = (isSplit && Split && Split.liveSplitPaintCss)
            ? Split.liveSplitPaintCss(splitColors.dark, splitColors.light, Split.SPLIT_PCT_START)
            : (isSplit && Split && Split.liveSplitLayerCss)
                ? Split.liveSplitLayerCss(splitColors.dark, splitColors.light, Split.SPLIT_PCT_START)
                : '';

        // A hairline that reads on the theme's own background: white-alpha
        // vanishes on a light theme, so light themes get black-alpha.
        const border = isSplit
            ? 'rgba(128, 128, 128, 0.35)'
            : (H && H.isThemeBackgroundLight && H.isThemeBackgroundLight(bgColor))
                ? 'rgba(0, 0, 0, 0.15)'
                : 'rgba(255, 255, 255, 0.15)';

        const layoutTags = `
                div, main, section, article, header, nav, aside,
                ul, ol, li, footer, figure, figcaption,
                table, thead, tbody, tfoot, tr, td, th,
                form, fieldset, a
        `;
        const overlayNot =
            ':not([role="dialog"]):not([role="alertdialog"]):not([role="menu"]):not([role="listbox"]):not([aria-modal="true"]):not(dialog):not([popover]):not([data-aura-sheet])' +
            // Toast/snackbar notifications (react-toastify, notistack, sonner,
            // ...) use role="alert"/"status" or aria-live, not role="dialog" —
            // exempt them from the blanket transparency strip too, so their
            // own semantic color (red/green/blue for error/success/info)
            // survives instead of leaving a colorless, backgroundless
            // notification. Unlike a real dialog/menu, a toast's color IS the
            // message, so it's exempted from the strip rather than routed
            // through the generic --aura-overlay wash the JS overlay pass
            // uses for ARIA dialogs. A toast that happens to be near-white is
            // still caught by the separate (tag-based) bright-surface pass.
            ':not([role="alert"]):not([role="status"]):not([aria-live="assertive"]):not([aria-live="polite"])' +
            getUniversalTransparencyExcludeNot(window.location.hostname);
        const probeNot = ':where(:not([data-aura-probe]))';
        // A fill that carries meaning (settleMeaningFills, Session 17):
        // the site's own, live through its later state changes.
        const keepNot = ':where(:not([data-aura-keep]))';
        // The page's own root fill, read by authoredPageFill (Session 8d).
        // Background only: color-scheme stays on, it's inherited and
        // flipping it would restyle the whole page for the read.
        const rootProbeNot = ':where(:not([data-aura-rootprobe]))';
        // Checkbox/radio/switch and selected controls keep their own state
        // fill; JS maps it (settleStateControls), and restores the parts
        // inside one from the authored-paint probe (a descendant clause
        // here would make every element's match walk its ancestors on
        // every style recalc). Zero specificity, like probeNot.
        // The current item (aria-current: ChatGPT's blue "Chat" pill, CG-3,
        // Session 13) keeps its fill the same way: it marks where you are.
        const stateNot = ':where(:not([role="checkbox"], [role="radio"], [role="switch"], [aria-checked], [aria-selected="true"], [aria-current="page"], [aria-current="true"], [aria-current="location"], [aria-current="step"]))';
        const textBlend = 'normal';
        const splitTextFill = (isSplit && Split && Split.liveSplitTextFillCss && Split.liveSplitTextGradient)
            ? Split.liveSplitTextFillCss(Split.liveSplitTextGradient(Split.SPLIT_PCT_START))
            : '';
        const splitLinkFill = (isSplit && Split && Split.liveSplitTextFillCss && Split.liveSplitLinkGradient)
            ? Split.liveSplitTextFillCss(Split.liveSplitLinkGradient(Split.SPLIT_PCT_START))
            : '';
        const colorScheme = (H && H.isThemeBackgroundLight && H.isThemeBackgroundLight(bgColor))
            ? 'light'
            : 'dark';

        return `
            :root {
                --aura-bg: ${bgColor};
                --aura-text: ${resolvedText};
                --aura-link: ${resolvedLink};
                /* Collapsed to flat --aura-bg (no elevation/depth tint): any
                   white/black blend produces a visibly different shade for
                   a colored theme, which reads as inconsistent rather than
                   as intentional depth. Keeping these as distinct tokens
                   (rather than deleting them and rewriting every call site)
                   means every dialog/chrome-bar/composer-pill/authored-
                   surface pass that already reads --aura-surface/-elevated/
                   -overlay now renders perfectly flat, with zero risk of
                   missing a usage site. */
                --aura-surface: var(--aura-bg);
                --aura-elevated: var(--aura-bg);
                --aura-muted: ${resolvedMuted || 'color-mix(in srgb, var(--aura-text) 65%, transparent)'};
                --aura-visited: ${resolvedVisited || 'var(--aura-link)'};
                --aura-border: ${border};
                --aura-overlay: var(--aura-bg);
                /* Semantic / design-system tokens (Wikipedia Codex, etc.).
                   !important on all of these: they deliberately collide with
                   real sites' own variable names to hijack their theming —
                   confirmed live on Wikipedia, whose own native dark mode
                   defines "html.skin-theme-clientpref-night { --color-base:
                   #eaecf0 }", a higher-specificity selector than bare :root
                   that silently wins (and defeats this hijack) whenever a
                   user has Wikipedia's own dark mode active, since neither
                   side previously had !important to settle it. */
                --color-base: var(--aura-text) !important;
                --color-emphasized: var(--aura-text) !important;
                --color-subtle: var(--aura-muted) !important;
                --color-progressive: var(--aura-link) !important;
                --color-visited: var(--aura-visited) !important;
                --color-link: var(--aura-link) !important;
                --color-link-red: var(--aura-link) !important;
                --color-base-fixed: var(--aura-text) !important;
                --color-emphasized-fixed: var(--aura-text) !important;
                --background-color-base: var(--aura-bg) !important;
                --background-color-neutral: var(--aura-surface) !important;
                --background-color-neutral-subtle: transparent !important;
                --background-color-interactive: var(--aura-elevated) !important;
                --background-color-interactive-subtle: var(--aura-surface) !important;
                /* Discord / common app-shell tokens */
                --background-primary: var(--aura-bg) !important;
                --background-secondary: var(--aura-surface) !important;
                --background-tertiary: var(--aura-elevated) !important;
                --md-sys-color-surface: var(--aura-surface) !important;
                --bg-primary: var(--aura-bg) !important;
                --color-background: var(--aura-bg) !important;
            }
            html {
                color-scheme: ${colorScheme} !important;
            }
            html${rootProbeNot} {
                background-color: ${isSplit ? splitColors.dark : bgColor} !important;
                ${isSplit ? '' : 'background-image: none !important;'}
            }
            ${isSplit ? `
            /* Dual: corner-to-corner on the visual viewport. html background is
               the mix-blend backdrop; html::before is the compositor lock. */
            ${splitLayerCss}
            body {
                color: var(--aura-text) !important;
            }
            body${rootProbeNot} {
                background-color: transparent !important;
                background-image: none !important;
            }
            ` : usesGradientBg ? `
            html${rootProbeNot} {
                background-image: ${bgGradient} !important;
                background-attachment: fixed !important;
                background-repeat: no-repeat !important;
                background-size: cover !important;
            }
            body {
                color: var(--aura-text) !important;
            }
            body${rootProbeNot} {
                background-color: transparent !important;
                background-image: none !important;
            }` : `
            html${rootProbeNot} {
                background: ${bgColor} !important;
            }
            body {
                color: var(--aura-text) !important;
            }
            body${rootProbeNot} {
                background-color: ${bgColor} !important;
                background: ${bgColor} !important;
            }`}


            /* probeNot (zero specificity, so the cascade is unchanged) is on
               every rule that strips or repaints a background:
               readAuthoredPaint sets data-aura-probe to read what the site
               itself painted. */
            /* backdrop-filter is kept (Session 22, SEE-1 and SWP-7):
               removing it left a frosted menu or player bar see-through
               until a pass painted it (Apple Music), and took away the
               containing block of the layer's fixed children (Steam's
               search suggestions jumped 62 px). A frosted layer is decided
               opaque by its authored paint (classifyAuthoredPaint). */
            :is(${layoutTags})${overlayNot}${probeNot}${stateNot}${keepNot} {
                background-color: transparent !important;
            }
            /* Zero duration, not transition: none (Session 15, AM-6). A
               transition already running when the mark goes on is kept
               (its property is still listed), so the site's transitionend
               still fires: \`none\` cancelled Amazon's closing slide, its
               menu never finished closing and covered the ☰. Aura's own
               write starts no transition either way. */
            [data-aura-notrans] {
                transition-duration: 0s !important;
                transition-delay: 0s !important;
            }

            /* thead is swept into the transparent rule above like every other
               layout tag, flattening header/body rows into an undifferentiated
               grid on every site except Wikipedia's dedicated .wikitable fix.
               Same :is()+overlayNot shape as the rule above, so this matches
               it in specificity and wins purely by coming later in the
               stylesheet — no JS pass needed. Scoped to <thead> only (not
               <th> generally) so scattered <th scope="row"> cells inside a
               data table's body aren't individually painted. thead's own
               background legitimately shows through its (already-transparent)
               child tr/th cells per normal table background-painting rules. */
            :is(thead)${overlayNot} {
                background-color: var(--aura-elevated) !important;
            }

            /* Common SPA roots: first-paint assist. JS inline !important is the guarantee. */
            :is(#app, #app-mount, #root, #__next, #__nuxt)${probeNot} {
                background-color: transparent !important;
                background-image: none !important;
            }

            /* [role="tooltip"] included here (and in the matching JS-side
               OVERLAY_SELECTOR in themeHeuristics.js): Tippy/Popper/Floating
               UI-style tooltip bubbles are almost always position:absolute,
               not fixed — unlike an arbitrary absolute div (which the JS
               modal-card path deliberately never paints, since "absolute" is
               too common a position for ordinary promo tiles/carousel
               items), role="tooltip" is an unambiguous, intentional ARIA
               declaration with no equivalent false-positive risk, so it's
               safe to paint on the same unconditional CSS rule as
               dialog/menu/listbox rather than needing the JS pass's
               position-based gating. CSS-level (not JS-pass-only) because
               tooltips are often shown/hidden faster than the ~150ms
               mutation-debounce window, so waiting for the JS pass would
               mean many tooltips flash transparent or never get themed
               before they're gone. */
            dialog${probeNot},
            [popover]${probeNot},
            [role="dialog"]${probeNot},
            [role="alertdialog"]${probeNot},
            [role="menu"]${probeNot},
            [role="listbox"]${probeNot},
            [role="tooltip"]${probeNot},
            [aria-modal="true"]${probeNot},
            [data-aura-sheet]${probeNot} {
                background-color: var(--aura-overlay) !important;
                color: var(--aura-text) !important;
                -webkit-text-fill-color: var(--aura-text) !important;
                background-image: none !important;
                mix-blend-mode: normal !important;
            }
            dialog *,
            [popover] *,
            [role="dialog"] *,
            [role="alertdialog"] *,
            [role="menu"] *,
            [role="listbox"] *,
            [role="tooltip"] *,
            [aria-modal="true"] *,
            [data-aura-sheet] * {
                mix-blend-mode: normal !important;
                -webkit-text-fill-color: var(--aura-text) !important;
                color: var(--aura-text) !important;
                background-clip: border-box !important;
                -webkit-background-clip: border-box !important;
            }
            /* Buttons inside dialogs/sheets/menus take the theme text
               color from the rule above like everything else; the button
               pass (settleButtons) then sets a readable color against each
               button's own fill. The old 'color: revert' here reverted to
               the user-agent ButtonText, which is light under a forced
               dark color-scheme: light text on light buttons (Reddit's
               "Save"). */
            dialog::backdrop {
                background-color: color-mix(in srgb, color-mix(in srgb, var(--aura-bg) 40%, #000) 45%, transparent) !important;
            }
            dialog a,
            [popover] a,
            [role="dialog"] a,
            [role="alertdialog"] a,
            [role="menu"] a,
            [role="listbox"] a,
            [role="tooltip"] a,
            [aria-modal="true"] a,
            [data-aura-sheet] a {
                color: var(--aura-link) !important;
            }
            /* A tooltip has no scrim: on a flat theme its bubble took the
               page's color and no edge (Toast's "Sign in for a faster
               ordering experience", #222 in the sticky nav), so it keeps
               the thin ring a layer's popover gets (Session 25). */
            [role="tooltip"]${probeNot} {
                box-shadow: 0 0 0 1px color-mix(in srgb, var(--aura-text) 35%, transparent) !important;
            }

            /* Color only — do NOT paint --aura-surface. A fill here shows up as a
               highlight inside Google's search / AI "Ask anything" fields (those
               were already seamless via inherited transparency). White leftover
               inputs are cleared by the light-surface pass where safe.
               probeNot: the meaning step reads a field's own fill (Walmart's
               white search pill, Session 25). */
            input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="color"]):not([type="hidden"])${probeNot},
            textarea${probeNot},
            select${probeNot} {
                background-color: transparent !important;
                color: var(--aura-text) !important;
                caret-color: var(--aura-text) !important;
                mix-blend-mode: ${textBlend} !important;
                ${isSplit && splitTextFill ? splitTextFill : ''}
            }
            ::placeholder {
                color: var(--aura-muted) !important;
                opacity: 0.75;
            }
            input:-webkit-autofill,
            input:-webkit-autofill:hover,
            input:-webkit-autofill:focus,
            textarea:-webkit-autofill,
            select:-webkit-autofill {
                -webkit-text-fill-color: var(--aura-text) !important;
                caret-color: var(--aura-text) !important;
                transition: background-color 99999s ease-out 0s;
            }

            :is(
                [style*="background-color:#fff"],
                [style*="background-color: #fff"],
                [style*="background-color:#FFF"],
                [style*="background-color: #FFF"],
                [style*="background-color:#ffffff"],
                [style*="background-color: #ffffff"],
                [style*="background-color:#FFFFFF"],
                [style*="background-color: #FFFFFF"],
                [style*="background-color:white"],
                [style*="background-color: white"],
                [style*="background-color:rgb(255, 255, 255)"],
                [style*="background-color:rgb(255,255,255)"],
                [style*="background:#fff"],
                [style*="background: #fff"],
                [style*="background:#ffffff"],
                [style*="background: #ffffff"],
                [style*="background:#FFF"],
                [style*="background: #FFF"],
                [style*="background:#FFFFFF"],
                [style*="background: #FFFFFF"],
                [class*="bg-white"],
                [class*="bg-gray-50"],
                [class*="bg-slate-50"],
                [class*="bg-neutral-50"],
                [class*="bg-stone-50"]
            ):not(button):not([role="button"]):not(input):not(select):not(textarea):not(svg):not(img):not([class*="icon" i]):not([class*="Icon"]):not([role="dialog"]):not([role="alertdialog"]):not([role="menu"]):not([role="listbox"]):not([aria-modal="true"]):not(dialog):not([popover])${probeNot} {
                background-color: transparent !important;
            }

            /* Citation / selection highlights (Google AI Overview uses
               background-IMAGE on <mark>, which the universal color-only
               rule never clears). Theme the wash so light text stays readable. */
            mark {
                background-color: var(--aura-elevated) !important;
                background-image: none !important;
                color: var(--aura-text) !important;
                -webkit-text-fill-color: var(--aura-text) !important;
            }

            h1, h2, h3, h4, h5, h6, p, li, td, th, label, figcaption, dt, dd,
            strong, em, b, i, small, blockquote, cite, code, pre, summary {
                ${isSplit && splitTextFill ? splitTextFill : `
                color: var(--aura-text) !important;
                mix-blend-mode: ${textBlend} !important;
                `}
            }
            a${probeNot} {
                ${isSplit && splitLinkFill ? splitLinkFill : `
                color: var(--aura-link) !important;
                mix-blend-mode: ${textBlend} !important;
                `}
            }
            ${resolvedVisited ? 'a:visited' + probeNot + ' { color: var(--aura-visited) !important; }' : ''}
            /* Text in a link's own ink (G-12: Google's titles color a
               classed div, not the <a>); :visited works here, script can't. */
            a [data-aura-linkink] { color: var(--aura-link) !important; }
            ${resolvedVisited ? 'a:visited [data-aura-linkink] { color: var(--aura-visited) !important; }' : ''}
            img, svg, video, canvas, iframe {
                mix-blend-mode: normal !important;
            }

            /* Native form controls previously excluded from all styling
               (checkbox/radio/range/color inputs, <progress>) — accent-color
               is purpose-built for exactly this and broadly supported, so
               this is near-zero-risk theming essentially for free.
               !important: same class of bug just confirmed for scrollbar
               styling — accent-color is a popular, easy-to-set property many
               sites use for their own branded form controls (Bootstrap 5.3+
               form-checks among them), and a bare, non-important rule here
               loses to any such site rule of equal-or-higher specificity
               regardless of injection order. */
            input[type="checkbox"], input[type="radio"], input[type="range"], progress {
                accent-color: var(--aura-link) !important;
            }

            /* <meter> isn't part of the CSS Accent Color spec (unlike
               checkbox/radio/range/progress above), so it's completely
               untouched by the rule above and shows its default light track
               forever. Retint just the track via the WebKit pseudo-element
               Safari actually renders it with (this is a Safari extension) —
               the semantic value-color pseudo-elements (optimum/sub-optimum/
               even-less-good) are left alone. */
            meter {
                background: var(--aura-surface) !important;
            }
            meter::-webkit-meter-bar {
                background: var(--aura-surface) !important;
            }

            /* Polish: without these, a themed page still shows the native
               light-mode text-selection highlight, default scrollbars, and
               default focus ring, which reads as unfinished. !important on
               both: sites very commonly style their own ::selection (brand
               highlight color) and :focus-visible (accessibility/brand
               outline color) — same missing-!important defect class just
               confirmed for scrollbars and accent-color, and these two are
               if anything more commonly overridden by site CSS than either
               of those. */
            ::selection {
                background: var(--aura-overlay) !important;
                color: var(--aura-text) !important;
            }
            /* Excludes text-entry surfaces: those already have their
               background stripped by the input/textarea/select rule below,
               so a forced link-color ring floats around an otherwise-empty
               box with nothing to anchor it — confirmed on reddit.com's
               reply composer as a stray "colored line" appearing exactly
               while focused/typing. Everything else keeps the branded ring
               this rule was written for. */
            :focus-visible:not(input):not(textarea):not(select):not([contenteditable]) {
                outline-color: var(--aura-link) !important;
            }
            /* No scrollbar rules (Session 17 corpus, lichess; A/B, GitHub):
               scrollbar-color switches off a site's own ::-webkit-scrollbar
               sizing (lichess's scroller reflowed, 157 elements moved), and
               a bare ::-webkit-scrollbar-thumb / -track rule gives every
               overflow box a classic scrollbar that takes width (GitHub's
               tab bar crossed its container-query breakpoint and dropped
               its icons). iOS scrollbars are overlays: nothing to recolor. */

            /* Printing a themed page should never waste ink on a forced-dark
               background or produce broken on-paper contrast. */
            @media print {
                html, html body {
                    color-scheme: light !important;
                    background: #ffffff !important;
                }
                * {
                    background-color: transparent !important;
                    background-image: none !important;
                    color: #000000 !important;
                    box-shadow: none !important;
                }
            }

            ${siteFix}
        `;
    }

    // Memoized wrapper around getFullStyleSheet() — see styleSheetCacheKey
    // above. `key` must be the caller's current lastAppliedThemeKey (or the
    // freshly-computed equivalent, e.g. applyTheme's local `themeKey` right
    // before it's assigned to lastAppliedThemeKey) so a stale cache entry is
    // never served across a real theme change.
    function getFullStyleSheetCached(theme, key) {
        if (key === styleSheetCacheKey) return styleSheetCacheCss;
        styleSheetCacheCss = getFullStyleSheet(theme);
        styleSheetCacheKey = key;
        return styleSheetCacheCss;
    }

    // 2b. AMP — DEDICATED, ISOLATED PATH
    // AMP's DOM is a small, well-known vocabulary (hyphenated custom
    // elements + a handful of consent/notification widget patterns), unlike
    // the arbitrary SPA markup the general engine's JS safety-net passes
    // (sticky/overlay/shell walks) are tuned for. Rather than keep teaching
    // those generic, mutation-reactive heuristics about AMP one regression at
    // a time, AMP documents and the AMP consent iframe get their own static
    // stylesheet and skip the JS engine entirely (see applyTheme()).
    const AMP_GENERIC_CONTENT_TAGS = [
        'amp-img', 'amp-anim', 'amp-video', 'amp-video-iframe', 'amp-iframe',
        'amp-layout', 'amp-fit-text', 'amp-fx-flying-carpet',
        'amp-carousel', 'amp-base-carousel', 'amp-accordion', 'amp-sidebar',
        'amp-list', 'amp-social-share', 'amp-analytics', 'amp-pixel',
        'amp-embed', 'amp-ad', 'amp-geo', 'amp-selector',
    ];
    // Consent / notification chrome AMP (or a widget it embeds) renders as a
    // layout="fill" overlay. These must stay pass-through — forcing any
    // opaque fill on them curtains the whole viewport over the article.
    const AMP_OVERLAY_CHROME_SELECTORS = [
        'amp-consent', 'amp-sticky-ad', 'amp-lightbox', 'amp-user-notification',
        '.popupOverlay', '.consentPopup', '#myConsentFlow',
        '.onetrust-pc-dark-filter', '#onetrust-banner-sdk', '#onetrust-pc-sdk',
        '#onesignal-slidedown-container', '.onesignal-slidedown-container',
    ];

    /** Appended after getFullStyleSheet() for a top-level AMP document. */
    function getAmpDocumentOverrideCss() {
        return `
            :is(${AMP_GENERIC_CONTENT_TAGS.join(', ')}) {
                background-color: transparent !important;
                background-image: none !important;
            }
            :is(${AMP_OVERLAY_CHROME_SELECTORS.join(', ')}) {
                background-color: transparent !important;
                background-image: none !important;
            }
        `;
    }

    /**
     * Full replacement stylesheet for the AMP consent iframe (never combined
     * with getFullStyleSheet). No root paint at all: this frame is a
     * layout="fill" overlay, not a real page, and is invisible whenever it
     * has nothing to show — forcing html/body opaque would curtain the
     * article underneath even when no dialog is active.
     */
    function getAmpConsentFrameStyleSheet(theme) {
        if (!theme) return '';
        const textColor = theme.text || '#e0e0e0';
        const linkColor = themeLinkColor(theme);
        const colorScheme = (H && H.isThemeBackgroundLight && H.isThemeBackgroundLight(theme.background || '#121212'))
            ? 'light'
            : 'dark';
        return `
            html {
                color-scheme: ${colorScheme} !important;
            }
            body {
                color: ${textColor} !important;
            }
            a {
                color: ${linkColor} !important;
            }
            :is(${AMP_OVERLAY_CHROME_SELECTORS.join(', ')}) {
                background-color: transparent !important;
                background-image: none !important;
            }
        `;
    }

    // 3. APPLY BACKGROUND DIRECTLY TO HTML/BODY
    function applyBackgroundColors(theme) {
        const bgColor = theme.background || '#121212';
        const wantsSplit = !!(Split && Split.isSplitTheme(theme));
        const splitColors = wantsSplit ? Split.parseSplitColors(theme.backgroundGradient || theme) : null;
        const isSplit = !!(wantsSplit && splitColors);
        const isGradient = !isSplit && theme.backgroundType === 'gradient' && !!theme.backgroundGradient;
        const imageBg = (!isSplit && isGradient) ? theme.backgroundGradient : null;
        const bodyTransparent = !!(imageBg || isSplit);

        if (document.documentElement) {
            const de = document.documentElement.style;
            const scheme = (H && H.isThemeBackgroundLight && H.isThemeBackgroundLight(bgColor))
                ? 'light'
                : 'dark';
            de.setProperty('color-scheme', scheme, 'important');
            if (isSplit) {
                const paint = (Split && Split.liveSplitBackground)
                    ? Split.liveSplitBackground(splitColors.dark, splitColors.light, Split.SPLIT_PCT_START)
                    : null;
                const grad = paint
                    ? paint.image
                    : Split.buildSplitGradient(splitColors.dark, splitColors.light, Split.SPLIT_PCT_START);
                de.setProperty('background-color', splitColors.dark, 'important');
                de.setProperty('background-image', grad, 'important');
                de.setProperty('background-repeat', 'no-repeat', 'important');
                de.setProperty('background-attachment', 'fixed', 'important');
                de.setProperty('background-position', '0 0', 'important');
                de.setProperty('background-size', paint && paint.sizeFallback ? paint.sizeFallback : '100vw 100vh', 'important');
                if (paint && paint.sizeMid) {
                    de.setProperty('background-size', paint.sizeMid, 'important');
                }
                if (paint && paint.size) {
                    de.setProperty('background-size', paint.size, 'important');
                }
            } else if (imageBg) {
                de.setProperty('background-color', bgColor, 'important');
                de.setProperty('background-image', imageBg, 'important');
                de.setProperty('background-attachment', 'fixed', 'important');
                de.setProperty('background-repeat', 'no-repeat', 'important');
                de.setProperty('background-size', 'cover', 'important');
                de.removeProperty('background-position');
            } else {
                de.setProperty('background', bgColor, 'important');
                de.setProperty('background-image', 'none', 'important');
                de.removeProperty('background-position');
                de.removeProperty('background-size');
            }
        }

        if (document.body) {
            const bs = document.body.style;
            if (bodyTransparent) {
                bs.setProperty('background-color', 'transparent', 'important');
                bs.setProperty('background-image', 'none', 'important');
            } else {
                bs.setProperty('background-color', bgColor, 'important');
                bs.setProperty('background', bgColor, 'important');
            }
        }

        // Live split paints on html. Drop any leftover sibling wallpaper.
        removeSplitLayer();
    }

    // 3b. BRIGHT / LIGHT-SURFACE SAFETY NET
    // CSS tag/class rules lose to high-specificity or CSS-variable whites on
    // random sites. Clear near-white and low-chroma light-gray leftovers;
    // never touch controls, icons, media, dialogs, modal cards, or tiny tiles.

    // Google AI Overview collapse-fade: empty overlay in the same parent as
    // the expander. Google-only — never run this detector on other hosts.
    function isAiOverviewCollapseFade(el) {
        if (!isGoogleHost() || !el || el.nodeType !== 1) return false;
        if (el.childNodes && el.childNodes.length) return false;
        const parent = el.parentElement;
        if (!parent || typeof parent.querySelector !== 'function') return false;
        try {
            return !!parent.querySelector(
                '[aria-controls="m-x-content"], [aria-label*="Show more AI" i]'
            );
        } catch (e) {
            return false;
        }
    }

    function visitBrightElement(el, vh, vw, modalCardCache) {
        if (!el || el.nodeType !== 1 || !H || overlayModified.has(el) || layerPaints.has(el) || maskPaints.has(el)) return;
        if (el === document.documentElement || el === document.body) return;
        if (meaningPaints.has(el)) return;
        if (el.id === 'aura-core-engine') return;
        // State controls and the parts inside them belong to
        // settleStateControls (their fill is their state).
        if (isStateControlElement(el) || stateControlModified.has(el)
            || (el.closest && el.closest(STATE_CONTROL_SELECTOR))) return;

        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        // So do the absolute layers inside a button (a progress band):
        // settleButtons decides them with the control (Session 10, X-17).
        if (style.position === 'absolute' && (controlLayerPaints.has(el) || isInsideControl(el))) return;
        // The only writes below need a background image (the layout-gradient
        // clear) or a light fill: anything else is skipped before the rect,
        // modal-card and search-field reads (Session 8c: most elements).
        const isLight = H.isLightContentSurface || H.isNearWhiteSurface;
        const parsed = H.parseCssRgb(style.backgroundColor);
        if (style.backgroundImage === 'none' && !isLight(parsed)) return;

        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }

        const mask = style.webkitMaskImage || style.maskImage;
        const overlayRoot = H.isOverlayRoot(el);
        const floatingBannerRoot = H.isFloatingBannerRoot(el, getComputedStyle, { vh, vw });
        const modalCard = isLikelyModalCardCached(el, modalCardCache, vh, vw);
        const isControl = !!(H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]);
        const hasSearchField = !!(H.elementHasSearchField && H.elementHasSearchField(el));
        const collapseFade = isAiOverviewCollapseFade(el);
        if (collapseFade) return;

        // Only computed for BUTTON — el.textContent walks the whole subtree,
        // and every other tag ignores this field, so computing it
        // unconditionally for every element in the main walk would add an
        // O(subtree-size) cost site-wide for a value only the icon-only-
        // button carve-out (shouldSkipBrightElement) ever reads.
        let textLength;
        if (el.tagName === 'BUTTON') {
            let text = '';
            try { text = String(el.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) {}
            textLength = text.length;
        }

        if (H.shouldSkipBrightElement({
            tag: el.tagName,
            role: el.getAttribute('role'),
            className: typeof el.className === 'string' ? el.className : '',
            inSvg: typeof el.closest === 'function' && !!el.closest('svg'),
            mask: mask || 'none',
            visibility: style.visibility,
            opacity: style.opacity,
            width: rect.width,
            height: rect.height,
            overlayRoot,
            floatingBannerRoot,
            modalCard,
            hasSearchField,
            textLength,
        })) {
            return;
        }

        if (H.shouldClearLayoutGradient && H.shouldClearLayoutGradient({
            id: el.id,
            tag: el.tagName,
            width: rect.width,
            height: rect.height,
            vh,
            vw,
            overlayRoot,
            overlayChrome: H.isOverlayChrome(el),
            backgroundImage: style.backgroundImage,
            isControl,
            collapseFade,
        })) {
            el.style.setProperty('background-image', 'none', 'important');
            brightModified.add(el);
        }

        if (!isLight(parsed)) return;
        // A link's face (a chip) takes the inline step's shade, in this task:
        // left to that step, cards added while scrolling (Amazon's white "See
        // options") showed for 6+ frames (Session 25).
        if (el.tagName === 'SPAN' && H.isNeutralFill(parsed) && isLinkFaceSpan(el)) {
            queueLinkFaceSpan(el);
            return;
        }

        // Light themes (Sepia, Paper, Light Mode): Google Images viewer cards
        // are beige/white stacked layers. Clearing them makes Visit/Share/Save
        // and captions overlap. Keep author fills when the page is already light.
        if (H.isThemeBackgroundLight && currentTheme && H.isThemeBackgroundLight(currentTheme.background)) {
            return;
        }

        // Session 25: a small control over a photo (Costco's white promo
        // arrows on the carousel image) keeps its face: cleared, its dark
        // arrow sat bare on the photo.
        if (rect.height <= SLAB_WRAPPER_MAX_HEIGHT && rect.width <= SLAB_WRAPPER_MAX_HEIGHT * 2 && isButtonLikeElement(el) && faceOverMedia(el)) return;
        if (el.style.getPropertyValue('background-color') !== 'transparent') snapNextWrite(el);
        noteSiteInlineBg(el);
        el.style.setProperty('background-color', 'transparent', 'important');
        // C12 (Session 13, AM-4): a small control box cleared to the dark
        // theme takes its CSS icons with it in the same step (Amazon's
        // filter button: a dark sliders glyph drawn for its white box).
        if (rect.height <= SLAB_WRAPPER_MAX_HEIGHT && (isButtonLikeElement(el) || el.querySelector(NESTED_BUTTON_SELECTOR))) invertControlIcons(el);
        brightModified.add(el);
    }

    // 3c. OVERLAY / POPUP SAFETY NET
    // Sticky pass skips dialogs (hidden cookie sheets, etc.). Visible modals
    // still need an opaque sheet so theming cannot leave them glass-like.
    // Full-viewport and covering-sheet scrims are left transparent (Maps /
    // cookie-curtain guard); their inner card is painted instead.
    function paintOverlaySheet(el) {
        noteSiteInlineBg(el);
        el.style.setProperty('background-color', 'var(--aura-overlay)', 'important');
        el.style.setProperty('mix-blend-mode', 'normal', 'important');
        // Icon-font glyphs (Font Awesome et al.) render via inherited `color`
        // with no text content of their own, so the separate contrast pass
        // (which reads textContent) never sees them — pairing a guaranteed
        // legible text color with every opaque background write here avoids
        // a same-tone icon-on-background invisibility (confirmed as a risk
        // on coingecko's fixed scroll-to-top button, whose Tailwind
        // light-mode text-color classes would otherwise sit unchanged on a
        // freshly dark-painted background).
        el.style.setProperty('color', 'var(--aura-text)', 'important');
        overlayModified.add(el);
        queueLayerFaces(el);
    }
    // A sheet the overlay pass paints holds control faces too (BuzzFeed's
    // "Newsletters" card in its menu, NPS's "Close"): decided at the end of
    // the task that painted it, all sheets of the task together.
    let layerFacesQueue = null;
    function queueLayerFaces(el) {
        if (!layerFacesQueue) {
            layerFacesQueue = new Set();
            queueMicrotask(() => safePass(() => {
                const q = layerFacesQueue;
                layerFacesQueue = null;
                // Every layer of the task in one face step: one probe, one
                // style recalc (Reddit decides its header layer 10-14 times
                // a load; each alone cost a page-wide recalc, ~10 ms at 4x).
                const els = [];
                q.forEach(r => { if (r.isConnected) safePass(() => collectLayerFaces(r, els)); });
                if (els.length) {
                    const steps = faceSteps(els);
                    for (let i = 0; i < steps.length; i++) steps[i]();
                }
                // Ours, at the end of Aura's own task (as the link faces').
                discardOwnMutationRecords();
            }));
        }
        layerFacesQueue.add(el);
    }

    // The link faces a task's bright pass met, shaded together at its end:
    // their ancestor chains are read in one probe, not one probe (a style
    // recalc) per span.
    let linkFaceQueue = null;
    function queueLinkFaceSpan(el) {
        if (!linkFaceQueue) {
            linkFaceQueue = new Set();
            queueMicrotask(() => safePass(() => {
                const q = Array.from(linkFaceQueue).filter(e => e.isConnected);
                linkFaceQueue = null;
                const chains = new Set();
                q.forEach(e => { let n = e.parentElement; for (let d = 0; n && n.nodeType === 1 && d < 8; d++, n = n.parentElement) chains.add(n); });
                if (chains.size) readAuthoredPaint(Array.from(chains));
                q.forEach(e => safeVisit(visitInlineHighlightElement, e));
                // At the end of Aura's own task (no site code between): the
                // probe's marks and these writes are ours. Delivered, they
                // read as site changes and started full passes (Session 25:
                // NFL ran 4-6 where S24b ran 2, its Aura time +50 %).
                discardOwnMutationRecords();
            }));
        }
        linkFaceQueue.add(el);
    }

    function isOverlayCoveringSheet(rect, vh, vw) {
        if (!rect) return false;
        if (H.isFullViewportRect(rect, vh, vw)) return true;
        return !!(H.isCoveringSheetRect && H.isCoveringSheetRect(rect, vh, vw));
    }

    // 3c-bis. LAYER & OVERLAY ENGINE — decide by AUTHORED paint, not geometry.
    // The universal rule strips every layout background before any JS runs,
    // so a plain getComputedStyle can't tell whether the site's own header,
    // tab bar, drawer or cookie card was opaque. readAuthoredPaint asks the
    // cascade directly: every rule that strips or repaints a background is
    // guarded by :where(:not([data-aura-probe])) (zero specificity), so an
    // element carrying data-aura-probe computes the site's own paint again.
    // A batch is flagged, read in one style recalc and unflagged in the same
    // task, so no frame ever renders the probe state. data-aura-* isn't in
    // the observer's attributeFilter, so probing creates no mutation records.
    // data-aura-notrans holds transitions off until the next frame so
    // neither flip animates. Aura's own inline writes on a probed element
    // are lifted for the read and put back after it.
    //
    // Results are cached per element, keyed by className. A class or style
    // mutation inside a tracked root marks the root dirty (markDirtyLayerRoots),
    // which forces a fresh read for its whole subtree on the next evaluation.
    const authoredPaintCache = new WeakMap(); // el -> { key, paint, epoch }
    // Session 25: a read made before the site's stylesheet loaded (a
    // Tailwind sheet after the markup: Stanford's red CTAs read clear and
    // radius 0) stays wrong under the same class list. Every stylesheet
    // that finishes loading starts a new epoch.
    let sheetEpoch = 0;
    try { document.addEventListener('load', e => { const t = e.target; if (t && t.tagName === 'LINK') sheetEpoch++; }, true); } catch (e) {}
    // The site's own inline background/color, saved before the engine's
    // first write on an element so a release (or a probe) can restore it.
    const siteInlinePaint = new WeakMap();
    const LAYER_INLINE_PROPS = ['background-color', 'background-image', 'color'];
    let notransPending = [];
    let notransRaf = 0;

    // The cache key: class names, plus the state attributes sites style
    // fills by (Session 10): a selected tab, an expanded accordion header,
    // a disabled button or an open popup changes its fill with no class
    // change, and the cached paint was the old state's.
    const PROBE_STATE_ATTRS = ['aria-expanded', 'aria-selected', 'aria-current', 'aria-pressed', 'aria-checked', 'disabled', 'data-state', 'open'];
    function probeKey(el) {
        let key;
        if (typeof el.className === 'string') key = el.className;
        else { try { key = el.getAttribute('class') || ''; } catch (e) { key = ''; } }
        // Most elements carry no attribute besides class: no reads.
        if (!el.attributes || el.attributes.length < (key ? 2 : 1)) return key;
        try {
            for (let i = 0; i < PROBE_STATE_ATTRS.length; i++) {
                const v = el.getAttribute(PROBE_STATE_ATTRS[i]);
                if (v !== null) key += '|' + PROBE_STATE_ATTRS[i] + '=' + v;
            }
        } catch (e) {}
        return key;
    }

    // Other passes' inline background writes (all !important) hide the
    // authored value from a probe too, so they're lifted for the read.
    // Session 25: the site's own inline fill, kept when an Aura step first
    // writes over it (Best Buy's header is <div style="background-color:
    // #0046be">: the top-chrome pass wrote var(--aura-bg) over it, the
    // probe lifted that and read the header as clear, and the white search
    // shell under it was measured from the page and lost its face).
    const siteInlineBg = new Map(); // el -> [value, priority]
    const stackedBarPaints = new Set(); // settleStackedTopBars (declared here: read by auraWroteInlineBg)
    function noteSiteInlineBg(el) {
        if (siteInlineBg.has(el) || auraWroteInlineBg(el)) return;
        const v = el.style.getPropertyValue('background-color');
        if (v && v.indexOf('--aura') < 0) siteInlineBg.set(el, [v, el.style.getPropertyPriority('background-color')]);
    }
    function auraWroteInlineBg(el) {
        return overlayModified.has(el) || brightModified.has(el) || shellModified.has(el)
            || chromeModified.has(el) || chromeAuthoredModified.has(el)
            || askAnythingModified.has(el) || googleAiChatModified.has(el)
            || inlineHighlightModified.has(el) || maskPaints.has(el) || buttonFillKept.has(el)
            || fadePaints.has(el) || stackedBarPaints.has(el) || (meaningPaints.has(el) && !!meaningPaints.get(el).wroteBg);
    }

    // The write about to happen on el lands at once instead of animating
    // through the site's own transitions (`transition: all .1s` on
    // Walmart's tiles, `color .15s` on its text): an Aura fix fading in
    // late reads as a flash (X-11). Transitions return next frame.
    function snapNextWrite(el) {
        if (el.hasAttribute('data-aura-notrans')) return;
        el.setAttribute('data-aura-notrans', '');
        notransPending.push(el);
        if (!notransRaf) notransRaf = requestAnimationFrame(clearNotrans);
    }

    function clearNotrans() {
        notransRaf = 0;
        const list = notransPending;
        notransPending = [];
        for (let i = 0; i < list.length; i++) {
            try { list[i].removeAttribute('data-aura-notrans'); } catch (e) {}
        }
    }

    // A probe mid-fade reads where the site's transition is going, not
    // where it is (Session 15): the zero-duration notrans mark no longer
    // cuts a running transition short (AM-6), so Urban Plates' focused
    // label read rgba(247,248,244,0) at the start of its .3 s fade, went
    // unpainted, and faded the site's near-white in under white text.
    // Read only; the transition runs on.
    const FADE_END_PROPS = { 'background-color': 'backgroundColor', opacity: 'opacity' };
    function fadeEndPaint(el, paint) {
        let anims;
        try { anims = el.getAnimations ? el.getAnimations() : []; } catch (e) { return; }
        for (let i = 0; i < anims.length; i++) {
            const a = anims[i];
            // A keyframe animation too (Session 18, WD-3: Wordle's typed
            // tile pops in from opacity 0 over 100 ms; read in its first
            // frame, the tile went unpainted, in some frames and not
            // others). Its end is its last keyframe that sets the
            // property; one that leaves the end to the element's own
            // style (an entrance: `0% { opacity: 0 }` only) ends visible.
            if (a.animationName && a.playState === 'running' && a.effect && a.effect.getKeyframes) {
                let frames;
                try { frames = a.effect.getKeyframes(); } catch (e) { continue; }
                for (const prop in FADE_END_PROPS) {
                    const k = FADE_END_PROPS[prop];
                    const set = frames.filter(f => f[k] != null && f[k] !== '');
                    if (!set.length) continue;
                    const last = set[set.length - 1];
                    if (last.computedOffset === 1 || last.offset === 1) {
                        if (k === 'opacity') paint.opacity = String(last[k]);
                        else paint.bg = String(last[k]);
                    } else if (k === 'opacity') paint.opacity = '1';
                }
                continue;
            }
            const key = a.transitionProperty && FADE_END_PROPS[a.transitionProperty];
            if (!key || a.playState !== 'running' || !a.effect || !a.effect.getKeyframes) continue;
            let frames;
            try { frames = a.effect.getKeyframes(); } catch (e) { continue; }
            const end = frames.length && frames[frames.length - 1][key];
            if (end == null || end === '') continue;
            if (key === 'opacity') paint.opacity = String(end);
            else paint.bg = String(end);
        }
    }

    // Authored { bg, backdrop } per element of `els` (null if unreadable).
    function readAuthoredPaint(els, force) {
        const out = new Array(els.length);
        const todo = [];
        for (let i = 0; i < els.length; i++) {
            const c = force ? null : authoredPaintCache.get(els[i]);
            if (c && c.epoch === sheetEpoch && c.key === probeKey(els[i])) out[i] = c.paint;
            else todo.push(i);
        }
        if (!todo.length) return out;
        const lifted = [];
        const liftedTokens = [];
        for (let t = 0; t < todo.length; t++) {
            const el = els[todo[t]];
            if (layerPaints.has(el)) {
                lifted.push([el, null]);
                restoreSiteInline(el);
            } else if (auraWroteInlineBg(el)) {
                const saved = LAYER_INLINE_PROPS.slice(0, 2).map(p => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
                lifted.push([el, saved]);
                saved.forEach(([p]) => el.style.removeProperty(p));
                const site = siteInlineBg.get(el);
                if (site) el.style.setProperty('background-color', site[0], site[1]);
            }
            // A drawer's themed tokens are ours too (markDrawerSheet).
            const marks = drawerSheetMarks.get(el);
            if (marks && marks.length) {
                marks.forEach(([name, prev]) => { if (prev) el.style.setProperty(name, prev); else el.style.removeProperty(name); });
                liftedTokens.push(el);
            }
            el.setAttribute('data-aura-notrans', '');
            el.setAttribute('data-aura-probe', '');
        }
        for (let t = 0; t < todo.length; t++) {
            const el = els[todo[t]];
            let paint = null;
            try {
                const cs = getComputedStyle(el);
                paint = {
                    bg: cs.backgroundColor,
                    backdrop: cs.webkitBackdropFilter || cs.backdropFilter || 'none',
                    img: cs.backgroundImage,
                    opacity: cs.opacity,
                    radius: cs.borderTopLeftRadius,
                };
            } catch (e) {}
            if (paint) fadeEndPaint(el, paint);
            out[todo[t]] = paint;
            authoredPaintCache.set(el, { key: probeKey(el), paint, epoch: sheetEpoch });
        }
        for (let t = 0; t < todo.length; t++) {
            const el = els[todo[t]];
            el.removeAttribute('data-aura-probe');
            notransPending.push(el);
        }
        for (let l = 0; l < lifted.length; l++) {
            const [el, saved] = lifted[l];
            if (saved) saved.forEach(([p, v, prio]) => { if (v) el.style.setProperty(p, v, prio); });
            else applyLayerPaint(el, layerPaints.get(el));
        }
        for (let l = 0; l < liftedTokens.length; l++) {
            const el = liftedTokens[l];
            if (el) drawerSheetMarks.get(el).forEach(([name]) => el.style.setProperty(name, 'var(--aura-overlay)'));
        }
        // FL-2 (Session 26): the read above left the site's own paint as
        // the element's last computed style; the frame's recalc, with the
        // mark gone, then animated from it through the site's transition
        // (a header jumped back to its #f4f4f4 and faded to the theme on a
        // first visit). One read with the mark still on, after the probe
        // and Aura's own paint are back, lands that paint at once (only
        // the probed elements are dirty).
        for (let t = 0; t < todo.length; t++) {
            try { void getComputedStyle(els[todo[t]]).backgroundColor; } catch (e) {}
        }
        if (!notransRaf) notransRaf = requestAnimationFrame(clearNotrans);
        return out;
    }

    // A root painted `background: inherit` (Session 22, Tumblr's fixed
    // header takes its parent's rgb(13, 13, 13)) reads clear while the
    // parent is stripped: it is read again with the parent lifted too,
    // once per state. Lifting the parent changes nothing for a root that
    // doesn't inherit.
    const inheritedPaints = new WeakMap();
    function readInheritedPaint(root, paint, force) {
        const p = root.parentElement;
        if (!paint || !p || p === document.body || p === document.documentElement) return paint;
        if (paint.img && paint.img !== 'none') return paint;
        const c = H.parseCssRgb(paint.bg);
        if (!c || c.a > 0) return paint;
        const key = probeKey(root) + '|' + probeKey(p);
        const known = inheritedPaints.get(root);
        if (known && known.key === key && !force) return known.paint;
        const read = readAuthoredPaint([p, root], true)[1] || paint;
        inheritedPaints.set(root, { key, paint: read });
        return read;
    }

    function restoreSiteInline(el) {
        const saved = siteInlinePaint.get(el);
        LAYER_INLINE_PROPS.forEach((p, i) => {
            const s = saved && saved[i];
            if (s && s[1]) el.style.setProperty(p, s[1], s[2]);
            else el.style.removeProperty(p);
        });
    }

    function applyLayerPaint(el, rec) {
        const st = el.style;
        // The layer rule owns this surface: an inline-highlight write
        // (text pinned dark against the authored white) would leave dark
        // text on the theme fill (Session 8, a white share disc on a photo).
        if (rec.opaque && inlineHighlightModified.has(el)) revertInlineHighlightElement(el);
        if (st.getPropertyValue('background-color') !== rec.bg || st.getPropertyPriority('background-color') !== 'important') {
            snapNextWrite(el);
            st.setProperty('background-color', rec.bg, 'important');
        }
        // A gradient-painted surface: the gradient in the theme color.
        if (rec.img && (st.getPropertyValue('background-image') !== rec.img || st.getPropertyPriority('background-image') !== 'important')) {
            st.setProperty('background-image', rec.img, 'important');
        }
        // Same icon/text legibility pairing as paintOverlaySheet: an opaque
        // theme surface gets the theme text color.
        if (rec.opaque && st.getPropertyValue('color') !== 'var(--aura-text)') {
            st.setProperty('color', 'var(--aura-text)', 'important');
        }
    }

    function writeLayerPaint(el, entry, root, bg, opaque, img) {
        let rec = layerPaints.get(el);
        // The layer's paint wins over a meaning fill on the same box: the
        // site's own inline values come back before they're saved, and
        // its text then pairs with the layer's fill, not the site's.
        if (meaningPaints.has(el)) releaseMeaningPaint(el);
        if (!rec) {
            if (!siteInlinePaint.has(el)) {
                // Another pass's inline write isn't the site's paint.
                const ours = auraWroteInlineBg(el);
                siteInlinePaint.set(el, LAYER_INLINE_PROPS.map(p => (ours && p !== 'color')
                    ? [p, '', '']
                    : [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]));
            }
            rec = { root: null, bg: '', opaque: false, img: '' };
            layerPaints.set(el, rec);
        }
        if (rec.root !== root) {
            const prev = rec.root && layerRoots.get(rec.root);
            if (prev) prev.painted.delete(el);
            rec.root = root;
            entry.painted.add(el);
        }
        if (rec.opaque && !opaque) {
            const saved = siteInlinePaint.get(el);
            const c = saved && saved[2];
            if (c && c[1]) el.style.setProperty('color', c[1], c[2]);
            else el.style.removeProperty('color');
        }
        if (rec.img && !img) {
            const saved = siteInlinePaint.get(el);
            const b = saved && saved[1];
            if (b && b[1]) el.style.setProperty('background-image', b[1], b[2]);
            else el.style.removeProperty('background-image');
        }
        rec.bg = bg;
        rec.opaque = opaque;
        rec.img = img || '';
        applyLayerPaint(el, rec);
        // Store the browser's serialization so the style-rewrite check in
        // the observer compares like with like.
        rec.bg = el.style.getPropertyValue('background-color');
        if (rec.img) rec.img = el.style.getPropertyValue('background-image');
    }

    const layerRings = new WeakMap(); // el -> [site box-shadow, priority]
    const LAYER_RING = '0 0 0 1px color-mix(in srgb, var(--aura-text) 35%, transparent)';
    function setLayerRing(el) {
        const st = el.style;
        if (!layerRings.has(el)) layerRings.set(el, [st.getPropertyValue('box-shadow'), st.getPropertyPriority('box-shadow')]);
        const site = layerRings.get(el)[0];
        let authored = site;
        if (!authored) { try { authored = getComputedStyle(el).boxShadow; } catch (e) {} }
        const v = LAYER_RING + (authored && authored !== 'none' && authored.indexOf('color-mix') < 0 ? ', ' + authored : '');
        if (st.getPropertyValue('box-shadow') !== v) st.setProperty('box-shadow', v, 'important');
    }
    function clearLayerRing(el) {
        const saved = layerRings.get(el);
        layerRings.delete(el);
        if (saved && saved[0]) el.style.setProperty('box-shadow', saved[0], saved[1]);
        else el.style.removeProperty('box-shadow');
    }
    function releaseLayerPaint(el) {
        const rec = layerPaints.get(el);
        if (!rec) return;
        if (layerRings.has(el)) clearLayerRing(el);
        try { restoreSiteInline(el); } catch (e) {}
        const entry = rec.root && layerRoots.get(rec.root);
        if (entry) entry.painted.delete(el);
        layerPaints.delete(el);
        repaintDrawerSheetLeaf(el);
    }

    // source: only release roots registered by that path (null = any).
    function releaseLayerRoot(root, source) {
        const entry = layerRoots.get(root);
        if (!entry || (source && entry.source !== source)) return;
        Array.from(entry.painted).forEach(releaseLayerPaint);
        layerRoots.delete(root);
    }

    // Root plus the descendants worth judging: depth-limited, wide enough
    // relative to the root (narrow children are buttons/pills/icons, not
    // the layer's surface), not a control or media element, and not itself
    // fixed/sticky (that one is its own root). A custom element's open
    // shadow root is descended too: Reddit's sticky bars are hosts with no
    // paint of their own whose surface is a plain div inside the shadow
    // root. A node this root already painted stays a candidate regardless
    // of width, so a transient reflow can't drop and re-add its paint.
    const LAYER_MAX_DEPTH = { layer: 3, overlay: 6 };
    const LAYER_MIN_WIDTH_FRAC = { layer: 0.4, overlay: 0.3 };
    const LAYER_MAX_NODES = 48;
    // C11 (Session 13): layers laid over a photo, canvas or video.
    const mediaLayers = new WeakSet();
    const MEDIA_PANEL_MIN_WIDTH = 24;
    const MEDIA_SCAN_MAX = 6;

    function collectLayerCandidates(root, mode, overMedia) {
        const nodes = [root];
        const parent = [-1];
        let rootWidth = 0;
        let rootHeight = 0;
        try { const rr = root.getBoundingClientRect(); rootWidth = rr.width; rootHeight = rr.height; } catch (e) {}
        // Over a photo, a pill is a small part of the layer (C11).
        const minWidth = overMedia ? MEDIA_PANEL_MIN_WIDTH : Math.max(1, rootWidth * LAYER_MIN_WIDTH_FRAC[mode]);
        // A cell as tall as the bar is part of its surface, however narrow
        // (Session 16, SW-2: Sol's bottom bar is a transparent row of an
        // 80 px white CALL cell and a wide APPLY NOW cell; the sheet
        // stripped CALL and the walk never judged it, so the hero photo
        // showed through it).
        const cellHeight = rootHeight * 0.9;
        let level = [0];
        for (let depth = 1; depth <= LAYER_MAX_DEPTH[mode] && level.length; depth++) {
            const next = [];
            for (let li = 0; li < level.length && nodes.length < LAYER_MAX_NODES; li++) {
                const node = nodes[level[li]];
                const kids = node.shadowRoot
                    ? [...node.shadowRoot.children, ...node.children]
                    : node.children;
                for (let k = 0; kids && k < kids.length && nodes.length < LAYER_MAX_NODES; k++) {
                    const kid = kids[k];
                    if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[kid.tagName]) continue;
                    const rec = layerPaints.get(kid);
                    if (!(rec && rec.root === root)) {
                        let r;
                        try { r = kid.getBoundingClientRect(); } catch (e) { continue; }
                        // A 0 px wrapper whose children are positioned out
                        // of it, or one with display: contents, is walked
                        // through (Session 22: Kayak's cookie card, in a
                        // role=dialog box 0 px tall around its absolute
                        // viewport; HuffPost's sticky masthead, its opaque
                        // header under a contents hydrator). The walk
                        // stopped there and the card stayed stripped.
                        const through = r.height < 1 && kid.childElementCount > 0
                            && (r.width >= minWidth || (r.width === 0 && getComputedStyle(kid).display === 'contents'));
                        if (r.height < 1 && !through) continue;
                        if (!through && r.width < minWidth && !(depth === 1 && r.width >= MEDIA_PANEL_MIN_WIDTH && r.height >= cellHeight)) continue;
                        let pos = '';
                        try { pos = getComputedStyle(kid).position; } catch (e) { continue; }
                        if (pos === 'fixed' || pos === 'sticky') continue;
                    }
                    nodes.push(kid);
                    parent.push(level[li]);
                    next.push(nodes.length - 1);
                }
            }
            level = next;
        }
        return { nodes, parent };
    }

    // The rule itself. mode 'layer' (fixed/sticky bars, sidebars): paint the
    // first authored-opaque node per branch --aura-bg and stop descending
    // there; never paint an authored-transparent node. mode 'overlay'
    // (drawers, modals, cookie sheets): same, with --aura-overlay for the
    // card, plus a dark translucent backdrop keeps its authored scrim
    // color. An authored-transparent wrapper is left alone and descended
    // through. Evaluated at most once per pass per root.
    // A control (or a control's face) in a layer: short, and narrower than
    // a bar or rounded (Slack's full-width purple "GET STARTED" pill in its
    // menu sheet was painted the sheet's overlay color).
    function isLayerControlFace(el) {
        if (!(el.tagName === 'A' ? el.hasAttribute('href') : isButtonLikeElement(el))) return isChromeControlFace(el);
        const w = el.offsetWidth, h = el.offsetHeight;
        if (!(h >= 16 && h <= 72 && w > 0)) return false;
        if (w < (passViewport().vw || 1) * 0.85) return true;
        try { return parseFloat(getComputedStyle(el).borderTopLeftRadius) >= (H.CONTROL_FACE_MIN_RADIUS || 4); } catch (e) { return false; }
    }
    function layerControlKeeps(el, paint) {
        const fill = paint && paint.bg && H.parseCssRgb(paint.bg);
        return !!fill && fill.a >= 0.5 && !H.isNeutralFill(fill) && isLayerControlFace(el);
    }
    function evaluateAuthoredLayer(root, mode, source) {
        if (!root || root.nodeType !== 1 || !H || !H.classifyAuthoredPaint) return;
        let entry = layerRoots.get(root);
        if (entry && entry.pass === pendingRevertReading && entry.mode === mode) return;
        if (!entry) {
            entry = { mode, source, pass: 0, dirty: false, painted: new Set() };
            layerRoots.set(root, entry);
        }
        entry.mode = mode;
        entry.source = source;
        entry.pass = pendingRevertReading;
        const force = entry.dirty;
        entry.dirty = false;

        // An authored-opaque root covers everything under it: no need to
        // walk or probe its descendants.
        const rootPaint = readInheritedPaint(root, readAuthoredPaint([root], force)[0], force);
        let rootCovering = false;
        if (mode === 'overlay') {
            const { vh, vw } = passViewport();
            try { rootCovering = isOverlayCoveringSheet(root.getBoundingClientRect(), vh, vw); } catch (e) {}
        }
        const rootOpaque = H.classifyAuthoredPaint(rootPaint, mode, rootCovering) === 'opaque';
        const overMedia = mediaLayers.has(root);
        const { nodes, parent } = rootOpaque ? { nodes: [root], parent: [-1] } : collectLayerCandidates(root, mode, overMedia);
        const paints = [rootPaint].concat(nodes.length > 1 ? readAuthoredPaint(nodes.slice(1), force) : []);
        const token = mode === 'overlay' ? 'var(--aura-overlay)' : 'var(--aura-bg)';
        const covered = new Array(nodes.length);
        const wanted = new Map();
        const fieldFaces = [];
        let anyOpaque = false;
        for (let i = 0; i < nodes.length; i++) {
            if (parent[i] >= 0 && covered[parent[i]]) { covered[i] = true; continue; }
            // A selectable control's fill layer is decided with the control
            // (settleControlSlabs), so selected and not stay apart.
            if (isSlabControlLayer(nodes[i])) continue;
            // Session 25: a fixed or sticky control is a control, not a
            // surface: Weather Underground's orange "Feedback" tab and
            // Outlook's navy one took the page color here and lost their
            // shape. The meaning and button steps decide them. Only a
            // chromatic face: a white one (Amazon's "More like this" pill
            // over a photo) still takes the layer's fill in its first frame.
            if (layerControlKeeps(nodes[i], paints[i])) continue;
            // A field's shell is its face, not the layer's surface (Best
            // Buy's search shell inside its open autocomplete layer took
            // the overlay color): the meaning step decides it below.
            if (i > 0 && isLayerFieldFace(nodes[i])) { fieldFaces.push(nodes[i]); continue; }
            const verdict = H.classifyAuthoredPaint(paints[i], mode, i === 0 && rootCovering);
            // A gradient the site painted (with or without a color under
            // it) is repainted in the theme color, so a white band or edge
            // fade doesn't stay white over a themed surface.
            const img = (verdict === 'opaque' || verdict === 'fade') && paints[i]
                ? H.themeGradient(paints[i].img, token) : null;
            // C11 (Session 13, A-5, CW-1): content over imagery keeps a
            // fill at the site's own transparency, blur kept: a light
            // translucent pill ("Guest favorite", rgba(255,255,255,.925)
            // over a listing photo) takes the theme color at that alpha,
            // so its themed text reads on the photo. A dark one is a scrim
            // below (a dark theme shade at its alpha).
            const mediaAlpha = overMedia && i > 0 && verdict === 'opaque' && !img ? (H.parseCssRgb(paints[i] && paints[i].bg) || { a: 1 }).a : 1;
            const line = verdict === 'opaque' && !img ? layerLineFill(nodes[i], paints[i]) : null;
            if (line) {
                wanted.set(nodes[i], [line, false]);
            } else if (mediaAlpha < 0.99) {
                wanted.set(nodes[i], ['color-mix(in srgb, ' + token + ' ' + Math.round(mediaAlpha * 100) + '%, transparent)', true]);
                covered[i] = true;
                anyOpaque = true;
            } else if (verdict === 'opaque') {
                wanted.set(nodes[i], [token, true, img]);
                covered[i] = true;
                anyOpaque = true;
            } else if (verdict === 'fade' && img) {
                wanted.set(nodes[i], ['transparent', false, img]);
            } else if (verdict === 'scrim') {
                // A page dim keeps its alpha; its color is a dark shade of
                // the theme (C10, Session 11: G-10 was Google's plain gray).
                // A small control's scrim over a photo keeps its own.
                const dim = SMALL_SURFACE_SOURCES[source] ? null : H.themedScrimColor && H.themedScrimColor(paints[i].bg);
                wanted.set(nodes[i], [dim || paints[i].bg, false]);
            }
        }
        // A covering ARIA overlay is painted by the static OVERLAY_SELECTOR
        // rule, so "leave the wrapper alone" means writing transparent.
        // Fallback kept from the old path: an ARIA overlay with no
        // authored-opaque surface anywhere (e.g. a date-picker grid of plain
        // cells) keeps the static paint rather than floating its content
        // over the page.
        if (source === 'aria' && !wanted.has(root)) {
            if (anyOpaque) wanted.set(root, ['transparent', false]);
            else wanted.set(root, [token, true]);
        }
        // SEE-1 (Session 22): a covering layer read as a backdrop (dark,
        // translucent, frosted) that holds its own text and no card of its
        // own is the sheet itself: Apple Music's open ☰ panel,
        // rgba(38,38,40,.6) behind blur(16px), kept its 60 % dim with the
        // blur removed, and its items sat straight over the page. Reddit's
        // "Save draft?" backdrop keeps its dim: its card is opaque. Only a
        // frosted one: without blur the site's own layer shows the page.
        if (mode === 'overlay' && rootCovering && !anyOpaque && wanted.has(root) && !wanted.get(root)[1]
            && rootPaint && rootPaint.backdrop && rootPaint.backdrop !== 'none' && H.shownText && H.shownText(root).trim()) {
            wanted.set(root, [token, true]);
        }
        if (mode === 'overlay' && anyOpaque) addOverlayNubs(nodes, paints, wanted, token);
        // Session 25: a control's brand face in the layer is the meaning
        // step's, not a surface: BuzzFeed's pink app pill (a clickable
        // rounded <div>, the only fill in its fixed bottom bar) was painted
        // the theme's page color, its hue gone.
        const layerFaces = [];
        for (let i = 0; i < nodes.length; i++) {
            const el = nodes[i];
            if (el === root || !wanted.has(el) || !wanted.get(el)[1]) continue;
            const c = paints[i] && H.parseCssRgb(paints[i].bg);
            if (!c || c.a < 0.5 || H.isNeutralFill(c)) continue;
            if (!isControlEl(el) && !isClickableFace(el, paints[i])) continue;
            wanted.delete(el);
            layerFaces.push(el);
        }
        Array.from(entry.painted).forEach(el => { if (!wanted.has(el)) releaseLayerPaint(el); });
        wanted.forEach(([bg, opaque, img], el) => writeLayerPaint(el, entry, root, bg, opaque, img));
        if (layerFaces.length) {
            const faces = layerFaces.filter(meaningCandidate);
            if (faces.length) settleMeaningFills(faces);
        }
        // Session 25: a floating icon control painted the theme's surface
        // (Costco's white carousel arrows, half over a photo, half over the
        // page) merges with the page and a dark photo: a thin ring in the
        // theme's text keeps its outline.
        const ringed = source === 'icon' && wanted.has(root) && wanted.get(root)[1];
        if (ringed) setLayerRing(root);
        else if (layerRings.has(root)) clearLayerRing(root);
        // Small-surface roots (icon controls, popovers) are re-found by
        // every pass's walk, so one that painted nothing isn't tracked for
        // scroll re-checks.
        if (SMALL_SURFACE_SOURCES[source] && !entry.painted.size) layerRoots.delete(root);
        if (fieldFaces.length) safePass(() => settleMeaningFills(fieldFaces));
        queueLayerFaces(root);
    }
    function isLayerFieldFace(el) {
        const box = meaningBox(el);
        return !!box && box[1] >= (H.CONTROL_FACE_MIN_HEIGHT || 20) && box[1] <= 72 && isFieldFace(el, box);
    }
    // Session 25: the control faces in a layer (a menu's link chips, a
    // tooltip's button, a dialog's CTA: BuzzFeed's "Newsletters", Al
    // Jazeera's account tooltip, LA Times' "CONTINUE") are decided with
    // the layer, in its task: the layer's walk skips anything narrower
    // than a panel, and the pass's meaning step reached late layers late
    // or never, so the strip left them shapeless. Once per walk.
    const LAYER_FACES_MAX = 40;
    const LAYER_FACE_SELECTOR = 'a[href], button, [role="button"]';
    function collectLayerFaces(root, els) {
        if (!root || root === document.body || root === document.documentElement) return;
        let found = [];
        try { found = root.querySelectorAll(LAYER_FACE_SELECTOR); } catch (e) { return; }
        if (!found.length) return;
        const gen = walkGeneration;
        const start = els.length;
        for (let i = 0; i < found.length && els.length - start < LAYER_FACES_MAX * 3; i++) {
            const c = found[i];
            if (faceDecidedGen.get(c) === gen || layerFaceTried.get(c) === gen) continue;
            els.push(c);
            const k = c.firstElementChild;
            if (k) { els.push(k); if (k.firstElementChild) els.push(k.firstElementChild); }
        }
        // faceSteps marks the faces it settles; the others stay the pass's
        // (Amtrak's navy tab, not yet a candidate when its sticky nav was
        // decided, was skipped by the pass's meaning step all generation).
        // A shown control looked at once per walk; a hidden one (a closed
        // menu's) again when its layer is next decided. Reddit's layers,
        // decided 10-14 times a load, re-read every control each time.
        // A class flip that makes one a face later is the change path's.
        for (let i = 0; i < found.length && i < LAYER_FACES_MAX * 3; i++) {
            const c = found[i];
            if (c.offsetWidth > 0) layerFaceTried.set(c, gen);
        }
    }
    const layerFaceTried = new WeakMap(); // control -> walk generation it was looked at, shown

    const SMALL_SURFACE_SOURCES = { icon: 1, popover: 1 };

    // UCD-1 (Session 24b): a thin line in a fixed or sticky layer (a
    // scroll-progress bar, a top-edge accent, a track) is a meaning fill,
    // not a surface. UC Davis's 10 px gold bar (fixed under the header,
    // grown by scaleX) was painted --aura-bg: a page-colored slab over the
    // line of text under it. It takes the meaning rule's fill instead: a
    // colored one keeps its hue, a neutral one a theme shade, so it stays
    // a line of its own height. Null for anything that holds text or
    // controls, or is taller than the meaning step's thin bar.
    const LAYER_LINE_MAX_HEIGHT = 12;
    function layerLineFill(el, paint) {
        if (!(el instanceof HTMLElement) || !paint || !currentTheme || !H.meaningFillPaint) return null;
        if (paint.img && paint.img !== 'none') return null;
        const fill = H.parseCssRgb(paint.bg);
        if (!fill || fill.a < 0.5) return null;
        // offsetHeight: a transform (scaleX) doesn't change it.
        const h = el.offsetHeight;
        if (!(h >= 1 && h <= LAYER_LINE_MAX_HEIGHT)) return null;
        if (H.shownText(el).trim() || el.querySelector('img, svg, video, canvas, iframe, input, button, a, [role]')) return null;
        const decision = H.meaningFillPaint({
            fill, kind: H.isChromaticFill(fill) ? 'chromatic' : 'control',
            themeBg: currentTheme.background || '#121212', themeText: currentTheme.text || '#FFFFFF',
            pageFill: authoredPageFill(), under: null, split: isActiveSplitTheme(currentTheme),
        });
        if (!decision || decision.mode === 'keep') return paint.bg;
        if (decision.mode === 'page') return 'transparent';
        return 'rgb(' + decision.bg.r + ', ' + decision.bg.g + ', ' + decision.bg.b + ')';
    }

    // A tooltip/popover arrow is a small absolutely positioned child
    // (usually a rotated square) painted the card's own color. It's far
    // narrower than the card, so it's never a layer candidate, and a white
    // nub would be left on a theme-painted card. Same authored color as
    // the card it sits on = part of that surface: paint it with the card.
    const NUB_MAX_SIZE = 24;
    function addOverlayNubs(nodes, paints, wanted, token) {
        const nubs = [];
        const cardBg = [];
        for (let i = 0; i < nodes.length; i++) {
            const w = wanted.get(nodes[i]);
            if (!w || !w[1]) continue;
            const kids = nodes[i].children;
            for (let k = 0; kids && k < kids.length && nubs.length < 16; k++) {
                const kid = kids[k];
                if (wanted.has(kid) || (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[kid.tagName])) continue;
                if (kid.childElementCount || String(kid.textContent || '').trim()) continue;
                let r, pos;
                try { r = kid.getBoundingClientRect(); pos = getComputedStyle(kid).position; } catch (e) { continue; }
                if (pos !== 'absolute' || r.width < 1 || r.height < 1 || r.width > NUB_MAX_SIZE || r.height > NUB_MAX_SIZE) continue;
                nubs.push(kid);
                cardBg.push(paints[i] && paints[i].bg);
            }
        }
        addPseudoNubs(nodes, paints, wanted, token);
        if (!nubs.length) return;
        const nubPaints = readAuthoredPaint(nubs);
        for (let n = 0; n < nubs.length; n++) {
            if (nubPaints[n] && nubPaints[n].bg === cardBg[n]) wanted.set(nubs[n], [token, true]);
        }
    }

    // The arrow can also be a ::before/::after, on the card or on a wrapper
    // around it (Walmart's "Spanish / Español" popup: `.BaseHighlight::before`,
    // a rotated 11 px square in the card's #001e60, X-12's "dark-blue
    // diamond"). The universal rule never reaches a pseudo-element, so its
    // computed fill is the authored one: same rule as above, written through
    // the pseudo-override sheet (Session 8d).
    const pseudoNubHosts = new Set();
    function addPseudoNubs(nodes, paints, wanted, token) {
        const cardBgs = new Set();
        for (let i = 0; i < nodes.length; i++) {
            const w = wanted.get(nodes[i]);
            if (w && w[1] && paints[i] && paints[i].bg) cardBgs.add(paints[i].bg);
        }
        // Read the authored pseudo fill: a nub painted by an earlier pass
        // has its marker lifted for the read (one recalc for the batch).
        const n = Math.min(nodes.length, 64);
        const toks = new Array(n);
        for (let i = 0; i < n; i++) {
            toks[i] = nodes[i].getAttribute('data-aura-pnub');
            if (toks[i]) nodes[i].removeAttribute('data-aura-pnub');
        }
        const found = new Array(n);
        for (let i = 0; i < n; i++) {
            const rules = [];
            for (const pseudo of ['::before', '::after']) {
                let ps;
                try { ps = getComputedStyle(nodes[i], pseudo); } catch (e) { continue; }
                if (!ps || ps.content === 'none' || ps.content === 'normal' || ps.position !== 'absolute') continue;
                const pw = parseFloat(ps.width);
                const ph = parseFloat(ps.height);
                if (!(pw >= 1 && ph >= 1 && pw <= NUB_MAX_SIZE && ph <= NUB_MAX_SIZE)) continue;
                if (!cardBgs.has(ps.backgroundColor)) continue;
                rules.push(pseudo);
            }
            found[i] = rules;
        }
        for (let i = 0; i < n; i++) if (toks[i]) nodes[i].setAttribute('data-aura-pnub', toks[i]);
        let changed = false;
        for (let i = 0; i < n; i++) {
            const el = nodes[i];
            const rules = found[i];
            let tok = toks[i];
            if (!rules.length) {
                if (tok && pseudoBgRulesByToken.delete('nub' + tok)) changed = true;
                continue;
            }
            if (!tok) {
                tok = String(++pseudoBgCounter);
                el.setAttribute('data-aura-pnub', tok);
                pseudoNubHosts.add(el);
            }
            const css = rules.map(p => `[data-aura-pnub="${tok}"]${p} { background-color: ${token} !important; }`).join('\n');
            if (pseudoBgRulesByToken.get('nub' + tok) !== css) {
                pseudoBgRulesByToken.set('nub' + tok, css);
                changed = true;
            }
        }
        if (changed) {
            const sheet = ensurePseudoBgStyleEl();
            const css = Array.from(pseudoBgRulesByToken.values()).join('\n');
            if (sheet.textContent !== css) sheet.textContent = css;
        }
    }

    // Overlay entry point shared by reopaqueOverlays, visitOverlayModalWalk
    // and visitStickyElement. Google Images' viewer is a full-screen second
    // page, not a cookie scrim: it stays opaque (see paintGoogleImagesSheet).
    function paintAuthoredOverlay(el, source) {
        if (isGoogleImagesPage()) {
            paintGoogleImagesSheet(el);
            return;
        }
        evaluateAuthoredLayer(el, 'overlay', source);
    }

    // Persistence. A class/style mutation inside a tracked root forces a
    // fresh probe for that root; any mutation inside one re-evaluates it
    // (new nodes, a late donate banner) even when the pass is scoped below
    // it. Returns the touched roots.
    function markDirtyLayerRoots(records) {
        const touched = new Set();
        if (!layerRoots.size) return touched;
        const seen = new Set();
        for (let i = 0; i < records.length; i++) {
            const rec = records[i];
            const dirty = rec.type === 'attributes' && (rec.attributeName === 'class' || rec.attributeName === 'style');
            let node = rec.target;
            for (let d = 0; node && d < 40; d++) {
                const key = dirty ? node : null;
                if (key && seen.has(key)) break;
                if (key) seen.add(key);
                const entry = layerRoots.get(node);
                if (entry) {
                    touched.add(node);
                    if (dirty) entry.dirty = true;
                }
                node = node.parentNode || node.host;
            }
        }
        return touched;
    }

    // Re-check tracked roots only (scroll, resize, mutations inside a root):
    // cached probes, so this is a handful of rect reads and no-op writes.
    function recheckLayerRoots(roots) {
        const { vh, vw } = passViewport();
        roots.forEach(root => {
            const entry = layerRoots.get(root);
            if (!entry) return;
            if (!root.isConnected) {
                releaseLayerRoot(root);
                return;
            }
            if (entry.source === 'sticky') visitStickyElement(root, vh, vw);
            else evaluateAuthoredLayer(root, entry.mode, entry.source);
        });
    }

    // The site rewrote `style` on an element we painted (React style props,
    // animation libraries): its inline paint is the new authored value, so
    // save it, put ours back right away (no transparent frame), and have
    // the root re-probe on the next pass.
    function repairRewrittenLayerPaints(records) {
        let repaired = false;
        for (let i = 0; i < records.length; i++) {
            const r = records[i];
            if (r.type !== 'attributes' || r.attributeName !== 'style') continue;
            const el = r.target;
            const rec = layerPaints.get(el);
            if (!rec || el.style.getPropertyValue('background-color') === rec.bg) continue;
            siteInlinePaint.set(el, LAYER_INLINE_PROPS.map(p => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]));
            const entry = layerRoots.get(rec.root);
            if (entry) entry.dirty = true;
            applyLayerPaint(el, rec);
            repaired = true;
        }
        if (repaired) discardOwnMutationRecords();
    }

    // isLikelyModalCard is independently recomputed up to 4x per element per
    // runSafetyPasses invocation (here, plus visitOverlayModalWalk,
    // visitBrightElement, visitStickyElement) — each call redoes
    // modalCardInfoFromElement's el.textContent subtree serialization plus
    // 2 querySelector subtree scans, the single most expensive per-element
    // check in the engine. Nothing mutates `el` between these calls within
    // one invocation, so the result is safe to memoize per element for the
    // lifetime of one cache (created fresh each runSafetyPasses call, same
    // pattern as effectiveBgCache). `cache` is optional — falls back to
    // uncached behavior for call sites that don't have one (shadowRootSteps'
    // shadow-root sweep, the scroll-triggered layer re-check).
    function isLikelyModalCardCached(el, cache, vh, vw) {
        if (!H || !H.isLikelyModalCard) return false;
        if (!cache) return !!H.isLikelyModalCard(el, getComputedStyle, { vh, vw });
        if (cache.has(el)) return cache.get(el);
        const result = !!H.isLikelyModalCard(el, getComputedStyle, { vh, vw });
        cache.set(el, result);
        return result;
    }

    function reopaqueOverlays(root) {
        if (!root || !currentTheme || !H) return;

        const { vh, vw } = passViewport();
        const seen = new Set();
        // ShadowRoot (nodeType 11) implements the same ParentNode interface
        // as Element, so scope.querySelectorAll(...) below works identically
        // when scope is a shadow root — see the identical fix already made
        // for reopaqueTopChrome's scope resolution.
        const scope = (root.nodeType === 1 || root.nodeType === 11) ? root : document.documentElement;
        const candidates = [];

        try {
            const listed = scope.querySelectorAll(
                (H && H.OVERLAY_SELECTOR) ||
                'dialog, [popover], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [aria-modal="true"]'
            );
            listed.forEach(el => candidates.push(el));
            if (root.nodeType === 1 && H.isOverlayRoot(root)) {
                candidates.unshift(root);
            }
        } catch (e) {
            return;
        }

        function consider(el) {
            if (!el || el.nodeType !== 1 || seen.has(el)) return;
            seen.add(el);
            if (H.isSearchChrome && H.isSearchChrome(el)) return;

            let style;
            try { style = getComputedStyle(el); } catch (e) { return; }
            if (style.visibility === 'hidden' || style.opacity === '0') return;
            if (style.display === 'none') return;

            let rect;
            try { rect = el.getBoundingClientRect(); } catch (e) { return; }
            if (rect.width < 1 || rect.height < 1) return;

            // A covering ARIA overlay is backdrop + card: decide each by
            // authored paint. A smaller one (menu, listbox, popover) keeps
            // the flat --aura-overlay sheet: its own surface is very often
            // an unstyled wrapper inside the site's real popup box, which
            // isn't part of this root.
            if (isOverlayCoveringSheet(rect, vh, vw)) {
                paintAuthoredOverlay(el, 'aria');
                return;
            }
            if (layerRoots.has(el)) releaseLayerRoot(el);

            paintOverlaySheet(el);
        }

        candidates.forEach(consider);
    }

    function visitOverlayModalWalk(el, vh, vw, seen, modalCardCache) {
        if (!el || el.nodeType !== 1 || !H || seen.has(el)) return;
        if (isAdThemingSkipped(el)) {
            releaseLayerRoot(el, 'overlay');
            return;
        }
        if (H.isAmpOverlayChrome && H.isAmpOverlayChrome(el)) {
            releaseLayerRoot(el, 'overlay');
            return;
        }
        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        const pinned = style.position === 'fixed' || style.position === 'sticky';
        if (style.visibility === 'hidden' || style.opacity === '0' || style.display === 'none') return;
        // Nav drawers (hamburger menus) go through the overlay rule even at
        // overlay-tier z-index (the modal-card veto below). Classification
        // is gated to fixed/sticky elements: a drawer is one by definition
        // (isLikelyNavDrawerInfo requires it), and navSignalsFromElement's
        // subtree link query was O(n²) when run for every element. No
        // collapsed -> expanded transition gate any more: it stopped
        // ambient link rows (store.hypixel.net's hero) from being painted
        // on shape alone, and the authored-paint rule now leaves anything
        // the site didn't paint opaque untouched. wtatennis.com stays
        // excluded via isChromeRepaintDisabledForHost.
        if (pinned && H.classifyNavDrawerState && !isChromeRepaintDisabledForHost()
            && H.classifyNavDrawerState(el, getComputedStyle, { vh, vw }) === 'expanded') {
            seen.add(el);
            paintAuthoredOverlay(el, 'overlay');
            return;
        }
        // Non-ARIA, position:fixed covering sheet: a custom modal, cookie
        // sheet or drawer (truthfinder.com's .modal-container, a Shopify
        // cart drawer, Airbnb's cookie card). reopaqueOverlays only sees
        // ARIA roles, so route it through the overlay rule here: backdrop
        // keeps its authored scrim, the authored-opaque card is painted,
        // transparent wrappers are left alone. Gated on !isOverlayChrome so
        // this never double-handles an element reopaqueOverlays owns.
        if (style.position === 'fixed' && !H.isOverlayChrome(el)) {
            let fixedRect;
            try { fixedRect = el.getBoundingClientRect(); } catch (eRect) { fixedRect = null; }
            if (fixedRect && fixedRect.width >= 1 && fixedRect.height >= 1
                && isOverlayCoveringSheet(fixedRect, vh, vw)) {
                seen.add(el);
                paintAuthoredOverlay(el, 'overlay');
                return;
            }
        }
        if (isLikelyModalCardCached(el, modalCardCache, vh, vw)) {
            seen.add(el);
            if (H.isSearchChrome && H.isSearchChrome(el)) return;
            // Overlay-tier cards (z-index >= 1000: Google's app-promo
            // bottom sheet, Wikipedia's fundraising banner) go through the
            // authored-paint rule like any other card; until Session 7
            // they were all skipped as the fox5sandiego.com curtain class.
            // A curtain is a transparent wrapper, which the rule leaves
            // alone; fox5's own shells stay skipped by host.
            if (isChromePaintHostSkipped(el)) {
                releaseLayerRoot(el, 'overlay');
                return;
            }
            let rect;
            try { rect = el.getBoundingClientRect(); } catch (e) { return; }
            if (rect.width < 1 || rect.height < 1) return;
            paintAuthoredOverlay(el, 'overlay');
        }
    }

    function revertGoogleImagesMosaic() {
        googleImagesMosaicHidden.forEach(el => {
            try { el.style.removeProperty('visibility'); } catch (e) {}
        });
        googleImagesMosaicHidden.clear();
    }

    function paintGoogleImagesSheet(el) {
        if (!el || el === document.body || el === document.documentElement) return;
        el.style.setProperty('background-color', 'var(--aura-bg)', 'important');
        el.style.setProperty('background-image', 'none', 'important');
        overlayModified.add(el);
    }

    function hideGoogleImagesMosaicEl(el) {
        if (!el || el.nodeType !== 1) return;
        el.style.setProperty('visibility', 'hidden', 'important');
        googleImagesMosaicHidden.add(el);
    }

    /**
     * Current Images UI (udm=2) does not use #islrg / .tvh9oe. The viewer is
     * a covering sheet with a Close control; hashed classes change. Walk from
     * the close button / dialog to a large ancestor and paint it opaque, then
     * hide mosaic siblings so the original grid cannot show through.
     */
    function setGoogleImagesViewerOpen(open) {
        const html = document.documentElement;
        if (!html || html.hasAttribute('data-aura-gimg-viewer') === open) return;
        if (open) html.setAttribute('data-aura-gimg-viewer', '');
        else html.removeAttribute('data-aura-gimg-viewer');
    }

    function paintGoogleImagesViewer(root) {
        revertGoogleImagesMosaic();
        if (!isGoogleImagesPage() || !H) { setGoogleImagesViewerOpen(false); return; }

        const { vh, vw } = passViewport();
        const scope = root && root.nodeType === 1 ? root : document.documentElement;
        const covers = new Set();

        function considerCover(el) {
            if (!el || el.nodeType !== 1 || covers.has(el)) return;
            if (el === document.body || el === document.documentElement) return;
            let rect;
            try { rect = el.getBoundingClientRect(); } catch (e) { return; }
            if (rect.width < vw * 0.7 || rect.height < vh * 0.45) return;
            let style;
            try { style = getComputedStyle(el); } catch (e2) { return; }
            if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return;
            covers.add(el);
            paintGoogleImagesSheet(el);
        }

        function coverFrom(start) {
            if (!start) return;
            let node = start;
            while (
                node &&
                node.nodeType === 1 &&
                node !== document.body &&
                node !== document.documentElement
            ) {
                let rect;
                try { rect = node.getBoundingClientRect(); } catch (e) { break; }
                if (rect.width >= vw * 0.7 && rect.height >= vh * 0.45) {
                    considerCover(node);
                    return;
                }
                node = node.parentElement;
            }
        }

        let listed;
        try {
            listed = scope.querySelectorAll(
                '[aria-modal="true"], [role="dialog"], [role="alertdialog"]'
            );
        } catch (e) {
            listed = [];
        }
        listed.forEach(considerCover);

        let closers;
        try {
            closers = scope.querySelectorAll(
                '[aria-label="Close"], [aria-label="Close image"], [aria-label="Close dialog"]'
            );
        } catch (e2) {
            closers = [];
        }
        closers.forEach(btn => coverFrom(btn));

        covers.forEach(cover => {
            const parent = cover.parentElement;
            if (!parent) return;
            for (let i = 0; i < parent.children.length; i++) {
                const sib = parent.children[i];
                if (!sib || sib === cover) continue;
                if (sib.contains(cover) || cover.contains(sib)) continue;
                hideGoogleImagesMosaicEl(sib);
            }
        });

        try {
            const mosaic = scope.querySelectorAll('#islrg, #islmp');
            if (covers.size > 0) {
                mosaic.forEach(hideGoogleImagesMosaicEl);
            }
        } catch (e3) {}
        setGoogleImagesViewerOpen(covers.size > 0);
    }

    // 3d. STICKY/FIXED LAYERS
    // The universal transparency rule strips backgrounds off sticky/fixed
    // headers and bars, so page content would scroll through them. CSS
    // can't select by computed position, so visitStickyElement hands every
    // fixed/sticky element to the authored-paint rule (section 3c-bis).
    // Curtains (fox5sandiego.com / usopen.com-class CMP wrappers) stay
    // unpainted because their authored paint is transparent, not because
    // of their size.
    // H.isInsideAdSurface, with each node's own verdict cached (Session 8c:
    // the walk asked this for every element from several visitors, each a
    // dozen regexes on 8 ancestors). The cache is keyed on the strings the
    // verdict reads, so a class/id/aria change is a fresh read.
    const adSelfCache = new WeakMap(); // node -> [key, isAd]
    function isAdSurfaceSelf(node) {
        const info = H.adSurfaceInfoFromElement(node);
        if (!info) return false;
        const key = info.className + '|' + (info.id || '') + '|' + (info.ariaLabel || '') + '|' + (info.ariaRoledescription || '') + '|' + info.tag;
        const hit = adSelfCache.get(node);
        if (hit && hit[0] === key) return hit[1];
        const v = !!H.isLikelyAdSurfaceInfo(info);
        adSelfCache.set(node, [key, v]);
        return v;
    }

    function isAdThemingSkipped(el) {
        if (!el || !H) return false;
        try {
            if (H.adSurfaceInfoFromElement && H.isLikelyAdSurfaceInfo) {
                // Same walk as H.isInsideAdSurface: el and up to 7
                // ancestors, stopping at <html>.
                const root = document.documentElement;
                for (let node = el, depth = 0; node && node.nodeType === 1 && node !== root && depth < 8; node = node.parentElement, depth++) {
                    if (isAdSurfaceSelf(node)) return true;
                }
                return false;
            }
            if (H.isInsideAdSurface && H.isInsideAdSurface(el)) return true;
        } catch (e) {}
        return false;
    }

    // Host-scoped exclusions from EVERY opaque-chrome repaint pass below
    // (sticky/fixed safety net, top-chrome seeding). These are legitimate
    // sticky/fixed CONTENT sections (not chrome) that still get swept up by
    // one of those passes — e.g. too short to trip the covering-sheet skip,
    // or a bare semantic <header>/<nav> tag that the top-chrome seed treats
    // as chrome by tag alone. The site's own layout intentionally scrolls
    // other content up over/under them, and an opaque --aura-bg paint blocks
    // that reveal instead of letting it show through. CSS can't stop this
    // (our own inline style already wins any stylesheet !important), so it
    // has to be a JS-side skip like this one.
    //
    // wtatennis.com: `.page-hero` / `[data-widget*="sticky-page-hero"]` is a
    // `<header>` that is `position: sticky; top: 0; z-index: 0` (confirmed
    // via the site's own screen.css) and pins at the top of the viewport
    // while later sections scroll up over it. Both visitStickyElement
    // (generic sticky layer rule) AND reopaqueTopChrome (which treats any
    // semantic <header>/<nav> near the top as chrome, regardless of nav
    // signal, since the UC Davis relaxation) paint it opaque independently —
    // it has to be excluded from both. Painting it opaque produces exactly
    // the reported bug: page looks fine, then gets curtained by the theme
    // color, with content only flashing through while actively scrolling.
    const CHROME_PAINT_HOST_SKIPS = [
        {
            match: ['wtatennis.com'],
            selectors: ['.page-hero', '[data-widget*="sticky-page-hero"]']
        },
        {
            // fox5sandiego.com (X-2): the overlay-tier shells its SITE_FIXES
            // entry keeps transparent. Before Session 7 every z-index >=
            // 1000 modal card was skipped; these stay skipped by host.
            match: ['fox5sandiego.com'],
            selectors: [
                '#onesignal-slidedown-container', '.onesignal-slidedown-container',
                '#onetrust-consent-sdk', '#onetrust-consent-sdk *',
                '.login-registration-modal', '.nexstar-video.video-float',
                'aside.ad-unit--adhesion', 'amp-consent', 'amp-sticky-ad',
                '.popupOverlay', '.consentPopup', '#myConsentFlow'
            ]
        }
    ];

    // Kill-switch for the two opaque-repaint passes that treat "is this
    // fixed/sticky and near the top" alone as evidence of legitimate chrome,
    // rather than trying to name every element. wtatennis.com's own
    // screen.css shows its <nav class="main-navigation"> is `position:
    // relative` by default and only becomes `position: sticky` when the
    // site's OWN scroll JS toggles a `scroll-lock`/`scroll-lock-off` class
    // post-load (a hide-on-scroll-down / show-on-scroll-up nav pattern) —
    // not from any authored fixed/sticky CSS present at initial paint. That
    // exactly matches the reported timing (fine at first, curtained about a
    // second later) and the scroll behavior (content flashes through only
    // while actively scrolling, then gets re-covered once scrolling stops
    // and our passes re-run). Because the element only becomes fixed/sticky
    // via a class toggle we cannot distinguish in advance from a real nav
    // bar becoming sticky, targeting it by selector (as with the .page-hero
    // skip above) does not generalize here.
    //
    // This host-disable is checked in FOUR places: the scroll/resize layer
    // re-check (formerly reopaqueStickyFixed), reopaqueTopChrome,
    // restoreAuthoredChromeOpacity, and the nav-drawer branch in
    // visitOverlayModalWalk.
    //
    // A narrower version once disabled only the first two (reasoning: only
    // those fired on the thin sticky nav bar, so the other two should be
    // safe to leave on and would let the opened hamburger drawer stay
    // opaque). That reasoning did not hold up on-device — re-enabling
    // restoreAuthoredChromeOpacity / isLikelyNavDrawer for this host brought
    // the curtain back. Root cause unconfirmed (no live DOM access), but the
    // empirical result is unambiguous: on wtatennis.com, all four have to
    // stay off together. Do not narrow this again without on-device
    // confirmation that the curtain is still gone — this is the second time
    // that exact change has reintroduced it.
    //
    // Net effect: the opened hamburger menu on this host is NOT repainted by
    // any of these four — that trade was made deliberately to keep the
    // curtain fixed, since the curtain was reported as the more severe
    // issue. The menu is instead fixed by a mechanism outside these four:
    // wtatennis.com paints its mobile menu's background via a `::before`
    // pseudo-element (`.main-navigation__mobile:before`), not a real
    // element background, so it's handled by visitPseudoBgElement's
    // nav-panel branch (see clearFullBleedPseudoBackgrounds) instead —
    // untouched by this host-disable, and by construction never touches
    // `.page-hero`/the sticky nav bar, so it carries no risk of
    // reintroducing the curtain.
    //
    // github.com: confirmed via extensive headless + on-device testing —
    // the mobile hamburger/close toggle is three <span> bars painted via
    // `background-color: currentColor` (see visitContrastElement's
    // currentColor-fill skip), inside plain <div> ancestors that
    // reopaqueTopChrome repaints as chrome. GitHub runs a CSS `transform`
    // transition on those bars when the menu opens (rotating hamburger ->
    // X); with reopaqueTopChrome repeatedly repainting the same ancestor
    // chain while that transition is active, the browser's compositor
    // fails to ever paint the transitioning bars — genuinely present
    // (correct color, correct geometry) but zero rendered pixels. Neither
    // a competing stylesheet rule nor a post-hoc JS repaint avoids this;
    // only leaving the chain alone entirely does (see
    // UNIVERSAL_TRANSPARENCY_HOST_EXCLUDES below for the other half of
    // this fix — CSS-level exclusion for the same ancestor chain). Net
    // effect, same trade-off as wtatennis.com above: the header loses its
    // themed background (falls back to GitHub's own near-black chrome)
    // while the mobile menu is open, in exchange for the close button,
    // logo, and sign-in link being visible at all.
    const CHROME_REPAINT_DISABLED_HOSTS = ['wtatennis.com', 'github.com'];

    function isChromeRepaintDisabledForHost() {
        let host;
        try { host = String(window.location.hostname || '').toLowerCase(); } catch (e) { return false; }
        if (!host) return false;
        return Resolve && Resolve.hostMatches
            ? Resolve.hostMatches(host, CHROME_REPAINT_DISABLED_HOSTS)
            : CHROME_REPAINT_DISABLED_HOSTS.some(h => host === h || host.endsWith('.' + h));
    }

    function isChromePaintHostSkipped(el) {
        if (!el) return false;
        let host;
        try { host = String(window.location.hostname || '').toLowerCase(); } catch (e) { return false; }
        if (!host) return false;
        for (let i = 0; i < CHROME_PAINT_HOST_SKIPS.length; i++) {
            const entry = CHROME_PAINT_HOST_SKIPS[i];
            const matches = Resolve && Resolve.hostMatches
                ? Resolve.hostMatches(host, entry.match)
                : entry.match.some(h => host === h || host.endsWith('.' + h));
            if (!matches) continue;
            for (let j = 0; j < entry.selectors.length; j++) {
                try { if (el.matches(entry.selectors[j])) return true; } catch (e2) {}
            }
        }
        return false;
    }

    // Builds the info object stickySkipReason reads. Shared by
    // visitStickyElement and the debug inspector so the HUD shows exactly
    // what the engine saw. Only identity/visibility facts: whether a layer
    // gets painted is the authored-paint rule's call (section 3c-bis), not
    // its size, z-index or how much of it its children cover.
    // A fixed layer inside an overlay is the overlay's (its static paint
    // covers it) only while the overlay root's box holds it. Session 16,
    // SW-1: Sol's "VIP List" popup is a fixed, authored-white panel inside
    // a 0 px tall role="dialog" wrapper; the dialog's paint covered
    // nothing, the sheet stripped the panel, and no path painted it (every
    // one skipped it as overlay chrome): the form drew over the hero photo.
    const OVERLAY_HOLD_SLOP = 2;
    function isCoveredOverlayChrome(el, style, rect) {
        if (!H.isOverlayChrome(el)) return false;
        if (style.position !== 'fixed' || H.isOverlayRoot(el) || !rect) return true;
        const host = el.parentElement && el.parentElement.closest && el.parentElement.closest(H.OVERLAY_SELECTOR);
        if (!host) return true;
        let hr;
        try { hr = host.getBoundingClientRect(); } catch (e) { return true; }
        return hr.left <= rect.left + OVERLAY_HOLD_SLOP && hr.top <= rect.top + OVERLAY_HOLD_SLOP
            && hr.right >= rect.right - OVERLAY_HOLD_SLOP && hr.bottom >= rect.bottom - OVERLAY_HOLD_SLOP;
    }

    function stickyInfoFor(el, style, rect, vh, vw) {
        const mask = style.webkitMaskImage || style.maskImage;
        return {
            position: style.position,
            mask: mask || 'none',
            visibility: style.visibility,
            opacity: style.opacity,
            // A sticky bar inside an overlay scrolls over the overlay's own
            // content (Urban Plates' category header in its open, non-modal
            // <dialog>, U-1): the overlay's paint doesn't cover it, so it's
            // judged as a layer. Only the overlay root itself is the static
            // overlay rule's.
            overlayChrome: style.position === 'sticky' && H.isOverlayRoot ? H.isOverlayRoot(el) : isCoveredOverlayChrome(el, style, rect),
            tag: el.tagName,
            id: el.id,
            className: typeof el.className === 'string' ? el.className : '',
            width: rect.width,
            height: rect.height,
            top: rect.top,
            left: rect.left,
            zIndex: style.zIndex,
            vh,
            vw,
        };
    }

    // Every fixed/sticky layer: a covering sheet (drawer, cookie sheet,
    // full-screen menu) goes through the overlay rule, anything else
    // (header, toolbar, tab bar, search bar, sidebar) through the layer
    // rule. Both paint only what the site painted opaque.
    // Modal drawers in waiting (Session 11, CG-1). ChatGPT keeps its ☰
    // drawer mounted while closed (role=complementary, inert, visibility
    // hidden, translateX(-330px)); opening is a ~500 ms slide, and only
    // after it does the site set role=dialog / aria-modal and drop inert.
    // The dialog rules (fill, text, links) applied from then on, so the
    // items slid in with the link color and turned to the text color; and
    // as an authored-opaque layer root its header/footer bands (spans
    // filled with the drawer's own token) were never painted. A tall fixed
    // nav panel that is closed (hidden or off screen) and waiting to be
    // modal (inert, aria-modal or a dialog role) is decided as the sheet
    // it opens into, from the first pass; once seen, it stays one.
    // Drawers with no modal marker (Wikipedia's) are left as they were.
    const drawerSheets = new WeakSet();
    const drawerSheetMarks = new Map(); // el -> [[token, previous inline value], ...]
    const drawerSheetFills = new Set();
    const drawerSheetFades = new Set();
    // Drawers themed by painting their fill's leaves (no token matched):
    // el -> the authored fill those leaves match.
    const drawerSheetLeafFill = new Map();
    const DRAWER_SHEET_MIN_VH = 0.6;
    const DRAWER_SHEET_MIN_WIDTH = 160;
    function isModalDrawerSheet(el, rect, wasHidden, vh, vw) {
        if (drawerSheets.has(el)) return true;
        if (rect.height < vh * DRAWER_SHEET_MIN_VH || rect.width < DRAWER_SHEET_MIN_WIDTH) return false;
        if (!(wasHidden || rect.right <= 1 || rect.left >= vw - 1)) return false;
        const role = el.getAttribute('role') || '';
        if (!(el.hasAttribute('inert') || el.getAttribute('aria-modal') === 'true' || role === 'dialog' || role === 'alertdialog')) return false;
        let navLike = false;
        try { navLike = !!el.querySelector('nav, [role="navigation"]') || el.querySelectorAll('a[href]').length >= 3; } catch (e) {}
        if (!navLike) return false;
        drawerSheets.add(el);
        return true;
    }

    function parseTokenColor(v) {
        if (!v) return null;
        const c = v.charCodeAt(0);
        // '#', 'r'gb, 'c'olor(), 'o'klch/'o'klab, 'l'ab/'l'ch: the forms a
        // color token's computed value takes (P3 screens: oklch, Session 13).
        if (c !== 35 && c !== 114 && c !== 99 && c !== 111 && c !== 108) return null;
        return H.parseCssRgb(v);
    }

    // The drawer's fill as a design token (C7): ChatGPT's bands are
    // `.xkwynen { background-color: var(--x38ouj3) }`, the drawer's own
    // class. Every custom property on the drawer whose value is its
    // authored fill is set to the themed one there, so whatever the site
    // fills with that token inside it (bands, sections, late rows) follows
    // in every state. With no such token (or an engine that doesn't list
    // custom properties), empty descendants filled exactly like the drawer
    // take the themed fill instead.
    function markDrawerSheet(el) {
        // Leaves mounted since (ChatGPT's header and footer band spans) get
        // the same paint every time the drawer is decided (visitStickyElement).
        if (drawerSheetMarks.has(el)) return;
        el.setAttribute('data-aura-sheet', '');
        const marks = [];
        drawerSheetMarks.set(el, marks);
        const paint = readAuthoredPaint([el])[0];
        const fill = paint && H.parseCssRgb(paint.bg);
        if (!fill || fill.a < 0.99) return;
        const same = c => !!c && c.a >= 0.99 && c.r === fill.r && c.g === fill.g && c.b === fill.b;
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return; }
        for (let i = 0; i < cs.length; i++) {
            const name = cs[i];
            if (name.charCodeAt(0) !== 45 || name.charCodeAt(1) !== 45 || name.startsWith('--aura-')) continue;
            if (!same(parseTokenColor(cs.getPropertyValue(name).trim()))) continue;
            marks.push([name, el.style.getPropertyValue(name)]);
            el.style.setProperty(name, 'var(--aura-overlay)');
        }
        if (marks.length) return;
        // No custom property listed with the drawer's fill: its leaves that
        // paint it are painted instead. Session 15 (CG-5/CG-1b): Safari's
        // computed style doesn't list custom properties the way Chromium's
        // does (simulated: the phone's gray header and footer bands, IMG_0871,
        // reproduced exactly), so on the phone this is the path, and it ran
        // once: band spans mounted after that kept ChatGPT's #212121.
        drawerSheetLeafFill.set(el, fill);
        paintDrawerSheetLeaves(el, fill);
    }

    function paintDrawerSheetLeaves(el, fill) {
        let all;
        try { all = el.querySelectorAll('*'); } catch (e) { return; }
        for (let i = 0; i < all.length && i < 400; i++) paintDrawerSheetLeaf(all[i], fill);
    }

    function paintDrawerSheetLeaf(n, fill) {
        if (n.childElementCount || !(n instanceof HTMLElement)) return;
        // Still ours (another step's release clears the inline paint).
        if (n.style.getPropertyValue('background-color') === 'var(--aura-overlay)') return;
        let cs;
        try { cs = getComputedStyle(n); } catch (e) { return; }
        // Session 16 (CG-5, the phone's gray fade and bottom band, IMG_0889,
        // not reproduced off the phone): a fill a rounding step apart, and a
        // fade drawn as a gradient of the drawer's color, are the drawer's
        // paint too.
        if (H.sameDrawerFill(H.parseCssRgb(cs.backgroundColor), fill)) {
            n.style.setProperty('background-color', 'var(--aura-overlay)', 'important');
            drawerSheetFills.add(n);
        }
        const img = cs.backgroundImage && cs.backgroundImage !== 'none' && !n.style.getPropertyValue('background-image')
            ? H.drawerFillGradient(cs.backgroundImage, fill, 'var(--aura-overlay)') : null;
        if (img) {
            n.style.setProperty('background-image', img, 'important');
            drawerSheetFades.add(n);
        }
    }

    // A layer paint released on a leaf of such a drawer falls back to the
    // drawer's paint in the same step, not to the site's fill (the layer
    // rule releases the bands whenever the sheet itself is painted).
    function repaintDrawerSheetLeaf(n) {
        if (!drawerSheetLeafFill.size || !n.closest) return;
        const sheet = n.closest('[data-aura-sheet]');
        const fill = sheet && drawerSheetLeafFill.get(sheet);
        if (fill) paintDrawerSheetLeaf(n, fill);
    }

    function revertDrawerSheets() {
        drawerSheetMarks.forEach((marks, el) => {
            try {
                el.removeAttribute('data-aura-sheet');
                marks.forEach(([name, prev]) => { if (prev) el.style.setProperty(name, prev); else el.style.removeProperty(name); });
            } catch (e) {}
        });
        drawerSheetMarks.clear();
        drawerSheetFills.forEach(n => { try { n.style.removeProperty('background-color'); } catch (e) {} });
        drawerSheetFills.clear();
        drawerSheetFades.forEach(n => { try { n.style.removeProperty('background-image'); } catch (e) {} });
        drawerSheetFades.clear();
        drawerSheetLeafFill.clear();
    }

    // TB-1 (Session 22): Safari tints its toolbar from what's fixed at the
    // screen's top and bottom edges. An anchor ad's box there
    // (nextchessmove.com: a full-width transparent fixed footer holding a
    // light wrapper Aura strips and a 320 x 50 cross-origin ad frame) left
    // only the ad frame's own document at the edge, which Aura can't theme
    // (ad frames are never themed), and Safari's bottom toolbar turned
    // white with the ad (IMG_0976 vs 0977). The box around the ad takes the
    // theme fill; the ad frame and its content stay as they are. Bounded to
    // an edge-spanning strip (90 % of the width, at most EDGE_AD_MAX_HEIGHT
    // tall) holding a frame or an ad, so a tall transparent container
    // never becomes a sheet over the page.
    const EDGE_AD_MAX_HEIGHT = 160;
    function paintEdgeAdBox(el, vh, vw) {
        let r;
        try { r = el.getBoundingClientRect(); } catch (e) { return false; }
        if (r.width < vw * 0.9 || r.height < 20 || r.height > EDGE_AD_MAX_HEIGHT) return false;
        if (!(r.bottom >= vh - 2 || r.top <= 2)) return false;
        if (!el.querySelector('iframe') && !isAdThemingSkipped(el)) return false;
        let entry = layerRoots.get(el);
        if (!entry) {
            entry = { mode: 'layer', source: 'sticky', pass: 0, dirty: false, painted: new Set() };
            layerRoots.set(el, entry);
        }
        entry.pass = pendingRevertReading;
        if (!layerPaints.has(el) || layerPaints.get(el).bg !== 'var(--aura-bg)') writeLayerPaint(el, entry, el, 'var(--aura-bg)', true);
        return true;
    }

    function visitStickyElement(el, vh, vw, modalCardCache) {
        if (!el || el.nodeType !== 1 || !H) return;
        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        if (style.position !== 'fixed' && style.position !== 'sticky') {
            releaseLayerRoot(el, 'sticky');
            return;
        }
        if (style.position === 'fixed' && paintEdgeAdBox(el, vh, vw)) return;
        if (isAdThemingSkipped(el) || isChromePaintHostSkipped(el)
            || (H.isAmpOverlayChrome && H.isAmpOverlayChrome(el))) {
            releaseLayerRoot(el, 'sticky');
            return;
        }
        // Modal cards are the overlay walk's (same rule, overlay mode).
        if (isLikelyModalCardCached(el, modalCardCache, vh, vw)) return;
        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }
        const info = stickyInfoFor(el, style, rect, vh, vw);
        let skip = H.stickySkipReason(info);
        const wasHidden = skip === 'hidden';
        // A hidden layer (opacity 0 / visibility hidden) is decided as if
        // shown (Session 10): sites reveal bars and pills by flipping an
        // attribute the observer doesn't watch (Target's sticky chips:
        // data-enabled; Airbnb's "Prices include all fees" pill), so it
        // came out see-through. Painted while hidden, it's right the
        // moment it shows; the paint itself is invisible until then.
        if (skip === 'hidden') {
            info.visibility = 'visible';
            info.opacity = '1';
            skip = H.stickySkipReason(info);
        }
        if (skip) {
            releaseLayerRoot(el, 'sticky');
            return;
        }
        // Fixed or sticky (Session 12, CG-1: ChatGPT's phone drawer is a
        // sticky, inert aside; the desktop one is fixed).
        if (isModalDrawerSheet(el, rect, wasHidden, vh, vw)) {
            markDrawerSheet(el);
            evaluateAuthoredLayer(el, 'overlay', 'sticky');
            // After the layer rule: once the sheet itself is painted it
            // releases what it painted below it, and spans aren't stripped,
            // so the bands showed the site's gray again on the reopen.
            if (drawerSheetLeafFill.has(el)) paintDrawerSheetLeaves(el, drawerSheetLeafFill.get(el));
            return;
        }
        const covering = style.position === 'fixed' && isOverlayCoveringSheet(rect, vh, vw);
        if (covering && isGoogleImagesPage()) {
            paintGoogleImagesSheet(el);
            return;
        }
        evaluateAuthoredLayer(el, covering ? 'overlay' : 'layer', 'sticky');
        if (style.position === 'fixed' && !wasHidden) decideCurtainsOverBackdrop(el, style, rect, vh, vw);
    }

    // A fixed backdrop the page scrolls over (Session 22, Stanford: a pull
    // quote made fixed, full screen, under a z-index 10 sibling holding the
    // page's opaque sections and a screen-tall gap; the quote shows through
    // the gap and the sections slide over it). With the sections stripped,
    // the quote showed through the cards' text after a flick. Positioned
    // siblings stacked above the backdrop (its own or its wrappers', a few
    // levels up) are decided by the layer rule: their authored-opaque
    // sections keep a theme fill.
    const CURTAIN_UP_DEPTH = 3;
    const CURTAIN_SIBLINGS_MAX = 16;
    function decideCurtainsOverBackdrop(el, style, rect, vh, vw) {
        if (rect.width < vw * 0.9 || rect.height < vh * 0.5 || rect.bottom <= 0 || rect.top >= vh) return;
        let z = parseInt(style.zIndex, 10);
        if (!(z >= 0)) z = 0;
        for (let n = el, d = 0; n && d <= CURTAIN_UP_DEPTH; n = n.parentElement, d++) {
            const p = n.parentElement;
            if (!p || n === document.body || p === document.documentElement) break;
            if (d > 0) {
                // A wrapper with its own stacking order: its siblings are
                // compared with it.
                let cs;
                try { cs = getComputedStyle(n); } catch (e) { break; }
                const nz = parseInt(cs.zIndex, 10);
                if (cs.position !== 'static' && nz >= 0) z = nz;
            }
            for (let s = p.firstElementChild, k = 0; s && k < CURTAIN_SIBLINGS_MAX; s = s.nextElementSibling) {
                if (s === n || isOwnNode(s)) continue;
                k++;
                let cs;
                try { cs = getComputedStyle(s); } catch (e) { continue; }
                if (cs.position !== 'relative' && cs.position !== 'absolute') continue;
                if (!(parseInt(cs.zIndex, 10) > z)) continue;
                const owner = layerRoots.get(s);
                if (owner && owner.source !== 'curtain') continue;
                let r;
                try { r = s.getBoundingClientRect(); } catch (e) { continue; }
                if (r.height < vh * 0.5 || r.right <= rect.left || r.left >= rect.right) continue;
                evaluateAuthoredLayer(s, 'layer', 'curtain');
            }
        }
    }

    // Debug-only (HUD inspect): which layer/overlay rule applies to `el` and
    // why. Never called by the engine itself.
    function explainLayer(el) {
        const out = {};
        if (!el || el.nodeType !== 1 || !H) return out;
        const { vh, vw } = passViewport();
        let style, rect;
        try { style = getComputedStyle(el); rect = el.getBoundingClientRect(); } catch (e) { return out; }
        try { out.modalCard = !!isLikelyModalCardCached(el, null, vh, vw); } catch (e) {}
        out.coveringSheet = isOverlayCoveringSheet(rect, vh, vw);
        out.overlayRoot = !!H.isOverlayRoot(el);
        out.overlayChrome = !!H.isOverlayChrome(el);
        out.adSkipped = isAdThemingSkipped(el);
        if (style.position === 'fixed' || style.position === 'sticky') {
            try { out.stickySkip = H.stickySkipReason(stickyInfoFor(el, style, rect, vh, vw)) || 'none (rule applies)'; } catch (e) {}
        }
        try {
            const paint = readAuthoredPaint([el], true)[0];
            out.authoredLayer = H.classifyAuthoredPaint(paint, out.coveringSheet ? 'overlay' : 'layer');
        } catch (e) {}
        const entry = layerRoots.get(el);
        if (entry) out.layerRoot = entry.mode + '/' + entry.source + ', painted ' + entry.painted.size;
        const rec = layerPaints.get(el);
        if (rec) out.layerPaint = rec.bg;
        if (H.classifyNavDrawerState && (style.position === 'fixed' || style.position === 'sticky')) {
            try { out.navDrawer = H.classifyNavDrawerState(el, getComputedStyle, { vh, vw }); } catch (e) {}
        }
        return out;
    }

    // 3d-bis. SMALL SURFACES — floating icon controls and positioned
    // popovers, through the same authored-paint rule (overlay mode).
    //
    // Small icon-only controls (close/share/kebab-menu) pinned via
    // position:fixed/absolute to float over media — a product photo, a map
    // — often carry their own translucent scrim so the icon stays legible
    // (Google Shopping's item-photo share/kebab-menu/close cluster). The
    // shape alone doesn't say whether the site painted one: Airbnb's
    // category chips match it with a transparent 28x28 span around an
    // emoji <video>, and a chat launcher's square wrapper matches it around
    // a round button. So the shape only nominates; the rule decides: a
    // dark scrim keeps its authored color, an opaque fill becomes
    // --aura-overlay, a transparent element is never painted (its opaque
    // child, e.g. the round button, is). A fixed/sticky element the layer
    // rule already owns is left to it.
    function visitFloatingIconControlElement(el, vh, vw, out) {
        if (!el || el.nodeType !== 1 || !H || !H.isLikelyFloatingIconControl) return;
        const entry = layerRoots.get(el);
        if (entry && entry.source !== 'icon') return;
        if (layerPaints.has(el) && !entry) return;
        // The shape test first: it rejects nearly every element on cheap
        // style reads (Session 8c).
        if (H.isLikelyFloatingIconControl(el, getComputedStyle, { vh, vw })
            && !isChromeRepaintDisabledForHost() && !isAdThemingSkipped(el) && !isInsideControl(el)) {
            out.push(el);
            return;
        }
        // Decided once, it stays one while it floats (Session 20, AMZ-8:
        // Amazon's pill expands from a 32 px circle to 119 x 32 with its
        // label; the next pass no longer saw an icon's shape and released
        // it, see-through over the photo until another pass painted it as
        // a popover). Its own paint still decides, as for a popover.
        if (entry && isStillFloating(el)) { out.push(el); return; }
        if (entry) releaseLayerRoot(el, 'icon');
    }
    function isStillFloating(el) {
        let st;
        try { st = getComputedStyle(el); } catch (e) { return false; }
        return (st.position === 'absolute' || st.position === 'fixed') && st.display !== 'none' && st.visibility !== 'hidden';
    }

    // A layer inside a button is part of the control (a progress band, a
    // pressed-state layer, an icon disc): settleButtons decides it with
    // the button (Session 10, X-17), not as a popup of its own.
    function isInsideControl(el) {
        const p = el.parentElement;
        return !!(p && p.closest && p.closest(NESTED_BUTTON_SELECTOR));
    }

    // Positioned popovers with no ARIA role (Walmart's "Spanish/Español
    // now available" tooltip): position:absolute with an explicit z-index,
    // so it stacks over the page, but not fixed, not a covering sheet and
    // not a modal card, so no other overlay path sees it. The shape only
    // nominates (size-bounded, cheap reads the walk already makes); the
    // site's own paint decides, so an absolute caption or badge row the
    // site left transparent stays transparent.
    const POPOVER_MIN_WIDTH = 40;
    const POPOVER_MIN_HEIGHT = 24;
    function visitPopoverElement(el, vh, vw, out) {
        if (!el || el.nodeType !== 1 || !H) return;
        const entry = layerRoots.get(el);
        if (entry && entry.source !== 'popover') return;
        // Decided at focus, before it has rows (C5b, AM-1): stays one
        // while 0 px tall or growing as the user types.
        if (fieldPopups.has(el)) { out.push(el); return; }
        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        let nominated = style.position === 'absolute'
            && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
            && !(H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName])
            && !H.isOverlayChrome(el)
            && !(layerPaints.has(el) && !entry) && !isAdThemingSkipped(el)
            && !isInsideControl(el);
        let rect = null;
        if (nominated) {
            try { rect = el.getBoundingClientRect(); } catch (e) { rect = null; }
            // Covering is judged against the layout viewport, and a popover
            // already decided stays one (Session 12, AM-1): the keyboard
            // shrinks the visual viewport to ~450 px, Amazon's 223 px
            // suggestions then "covered" it, and the next pass released
            // the paint (opaque for a moment, then see-through).
            nominated = !!rect && rect.width >= POPOVER_MIN_WIDTH && rect.height >= POPOVER_MIN_HEIGHT
                && (!!entry || !isOverlayCoveringSheet(rect, layoutViewport().vh || vh, layoutViewport().vw || vw)
                    || isCoveringAbsoluteSheet(style, rect) || isHungStackedSheet(el, style, rect));
        }
        // Search chrome is the bar itself. A dropdown hung out of it is a
        // floating layer like any other (Session 11, AM-1: Amazon's mobile
        // suggestions, #suggestions2, absolute at z-index 21000 inside the
        // role="search" form, stayed see-through over the nav). A layer
        // holding the field, or an ARIA list the overlay rule owns, stays
        // out.
        if (nominated && H.isSearchChrome && H.isSearchChrome(el)) {
            nominated = hangsOutOfAnchor(el, rect) && !H.elementHasSearchField(el) && !isAriaOverlayList(el);
        }
        // No z-index (Walmart's "Spanish / Español" and country popups,
        // X-12: an absolute layer hung off a 48 px anchor): still stacked
        // over the page. What sets a popup apart from a badge or an icon
        // laid over its own box is that it hangs out of its anchor.
        // A layer laid over a photo (Airbnb's listing photos, A-5: the
        // "Guest favorite" pill, frosted white, in a transparent absolute
        // layer the size of the photo) is the same kind of surface.
        if (nominated && style.zIndex === 'auto') {
            nominated = hangsOutOfAnchor(el, rect) || laidOverMedia(el, rect);
            if (nominated) hangingPopovers.add(el);
        }
        // A stacked layer that is clear itself and painted by its child
        // (Session 18, WD-4 / WD-5: Wordle's games drawer, a covering
        // absolute <section> at z 2000 whose sliding child holds the
        // fill; its toaster, an empty absolute box at z 1000 a toast is
        // dropped into) is evaluated even when clear, like a hung-off one.
        if (nominated && !hangingPopovers.has(el) && (isCoveringAbsoluteSheet(style, rect) || hangsOutOfAnchor(el, rect))) hangingPopovers.add(el);
        if (nominated && !mediaLayers.has(el) && laidOverMedia(el, rect)) mediaLayers.add(el);
        if (nominated) out.push(el);
        else if (entry) releaseLayerRoot(el, 'popover');
    }

    // An absolute layer stacked over the content (a positive z-index) that
    // covers the screen is a sheet, not a page wrapper (Session 16, LH-2:
    // a portal's "Thank you" sheet, absolute inset-0 in the content area
    // with the site's card color; no path claimed a covering absolute
    // layer, the sheet stripped its fill and its text drew over the page).
    // Its own paint decides, as for any popover: a clear one stays clear.
    function isCoveringAbsoluteSheet(style, rect) {
        if (style.position !== 'absolute' || style.zIndex === 'auto' || !(parseInt(style.zIndex, 10) > 0)) return false;
        return isOverlayCoveringSheet(rect, layoutViewport().vh, layoutViewport().vw);
    }

    // A dropdown sheet stacked by its header, not by itself (Session 22:
    // TIME's ☰ menu, a top-full absolute panel at z-index auto, 545 px
    // under its 47 px nav in a z-index 10002 header; Archive.org's, at
    // z-index -1 in a z-index 4 top nav, in shadow DOM). Read as page
    // wrappers, no path claimed them and their stripped fills let the
    // page's text through. It hangs below a bar-sized anchor and a
    // positioned ancestor within HUNG_SHEET_STACK_DEPTH has a positive
    // z-index.
    const HUNG_SHEET_STACK_DEPTH = 4;
    function isHungStackedSheet(el, style, rect) {
        if (style.position !== 'absolute' || parseInt(style.zIndex, 10) > 0) return false;
        const anchor = el.offsetParent;
        if (!anchor || anchor === document.body || anchor === document.documentElement) return false;
        let a;
        try { a = anchor.getBoundingClientRect(); } catch (e) { return false; }
        if (a.height * 2 > rect.height || rect.top < a.bottom - POPOVER_HANG_MIN_PX) return false;
        for (let n = anchor, d = 0; n && n !== document.body && d < HUNG_SHEET_STACK_DEPTH; n = n.parentElement || (n.parentNode && n.parentNode.host), d++) {
            let cs;
            try { cs = getComputedStyle(n); } catch (e) { return false; }
            if (cs.position !== 'static' && parseInt(cs.zIndex, 10) > 0) return true;
        }
        return false;
    }

    // Hung-off popups are often a transparent positioning wrapper around
    // the painted card, so their roots are evaluated even when clear.
    const hangingPopovers = new WeakSet();
    const POPOVER_HANG_MIN_PX = 16;
    function laidOverMedia(el, rect) {
        const anchor = el.offsetParent;
        if (!anchor || anchor === document.body || anchor === document.documentElement) return false;
        // Any of the first few media under the anchor (Session 13, A-5:
        // Airbnb's first is a 329×18 <picture> strip below the photo; the
        // photo <img> came second, so the pill layer was never "over" it).
        let media;
        try { media = anchor.querySelectorAll('img, picture, video, canvas'); } catch (e) { return false; }
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        for (let i = 0; i < media.length && i < MEDIA_SCAN_MAX; i++) {
            if (el.contains(media[i])) continue;
            let m;
            try { m = media[i].getBoundingClientRect(); } catch (e) { continue; }
            if (cx >= m.left && cx <= m.right && cy >= m.top && cy <= m.bottom) return true;
        }
        return false;
    }
    function isAriaOverlayList(el) {
        try { return el.matches(H.OVERLAY_SELECTOR) || !!el.querySelector(H.OVERLAY_SELECTOR); } catch (e) { return false; }
    }

    function hangsOutOfAnchor(el, rect) {
        const anchor = el.offsetParent;
        if (!anchor || anchor === document.body || anchor === document.documentElement) return false;
        let a;
        try { a = anchor.getBoundingClientRect(); } catch (e) { return false; }
        return rect.bottom - a.bottom >= POPOVER_HANG_MIN_PX || a.top - rect.top >= POPOVER_HANG_MIN_PX
            || rect.right - a.right >= POPOVER_HANG_MIN_PX || a.left - rect.left >= POPOVER_HANG_MIN_PX;
    }

    // Steps that settle what the walk nominated: one batched probe for all
    // of them (one style recalc), then the rule per element, sliced.
    function decidePopover(el) {
        const v = H.classifyAuthoredPaint(readAuthoredPaint([el])[0], 'overlay');
        if (v === 'clear' && !hangingPopovers.has(el) && !paintedByCoveringChild(el)) releaseLayerRoot(el, 'popover');
        else evaluateAuthoredLayer(el, 'overlay', 'popover');
    }

    // Session 24b (Wikipedia): a clear stacked layer whose child paints it.
    // The fundraising banner's close tooltip is an OOUI PopupWidget appended
    // to <body> (absolute, z-index 5, clear) around .oo-ui-popupWidget-popup
    // (relative, white, bordered, its full size). Its offset parent is the
    // body, so it doesn't "hang out of an anchor"; read as clear, it was
    // released, and the card stayed stripped: a see-through note over the
    // article title. A child covering the layer with an opaque authored
    // fill makes it a popover like any other.
    const POPOVER_CHILD_COVER = 0.9;
    function paintedByCoveringChild(el) {
        let r;
        try { r = el.getBoundingClientRect(); } catch (e) { return false; }
        if (!(r.width > 0 && r.height > 0)) return false;
        const kids = [];
        for (let k = el.firstElementChild; k && kids.length < 6; k = k.nextElementSibling) {
            let kr;
            try { kr = k.getBoundingClientRect(); } catch (e) { continue; }
            if (kr.width * kr.height >= POPOVER_CHILD_COVER * r.width * r.height) kids.push(k);
        }
        if (!kids.length) return false;
        const paints = readAuthoredPaint(kids);
        return paints.some(p => H.classifyAuthoredPaint(p, 'overlay') === 'opaque');
    }

    function smallSurfaceSteps(icons, popovers) {
        return [
            () => { if (icons.length || popovers.length) readAuthoredPaint(icons.concat(popovers)); },
            { items: icons, visit: el => evaluateAuthoredLayer(el, 'overlay', 'icon') },
            { items: popovers, visit: decidePopover },
            () => syncOverlayBorderImages(),
        ];
    }

    // Overlays drawn with a border-image (Session 10, X-18: GitHub's Primer
    // Brand tooltip draws its body and arrow with `border-image:
    // conic-gradient(var(--c)) fill`, clipped by clip-path, over a
    // background in the same color). The overlay rule repaints the
    // background only, so the arrow and the fill column stayed: a dark bar
    // through the text. The border image takes the overlay's themed fill.
    // Only elements that have a gradient border image are touched (a solid
    // image on an ordinary bordered dialog would replace its border color).
    const borderImagePaints = new Map();   // el -> saved inline border-image-source
    const BORDER_IMAGE_MAX = 40;
    function syncOverlayBorderImages() {
        if (!currentTheme || !H) return;
        // Only open popovers (Primer's tooltip is one): the style read below
        // forces a recalc, which on Reddit cost ~90 ms a pass over every
        // dialog/menu/listbox and ~40 ms over its role=tooltip nodes.
        // Matching :popover-open needs no style.
        let els;
        try { els = document.querySelectorAll('[popover]:popover-open'); } catch (e) { return; }
        if (!els.length) return;
        for (let i = 0; i < els.length && i < BORDER_IMAGE_MAX; i++) {
            const el = els[i];
            let src = '';
            let bg = '';
            try {
                const cs = getComputedStyle(el);
                src = cs.borderImageSource;
                bg = cs.backgroundColor;
            } catch (e) { continue; }
            const c = H.parseCssRgb(bg);
            if (!/gradient\(/i.test(src) || /url\(/i.test(src) || !(c && c.a >= 0.5)) continue;
            const want = `linear-gradient(${bg}, ${bg})`;
            if (!borderImagePaints.has(el)) borderImagePaints.set(el, [el.style.getPropertyValue('border-image-source'), el.style.getPropertyPriority('border-image-source')]);
            if (el.style.getPropertyValue('border-image-source') !== want) el.style.setProperty('border-image-source', want, 'important');
        }
    }

    function revertOverlayBorderImages() {
        borderImagePaints.forEach((saved, el) => {
            try {
                if (saved[0]) el.style.setProperty('border-image-source', saved[0], saved[1]);
                else el.style.removeProperty('border-image-source');
            } catch (e) {}
        });
        borderImagePaints.clear();
    }

    // Google-only: clear dark Ask-anything pill shells that CSS :has misses.
    // Walk ancestors of the Ask field and empty previous siblings with an
    // opaque fill (decorative chip layers). Never paint --aura-bg / surface.
    function clearAskAnythingFill(el) {
        if (!el || el.nodeType !== 1) return;
        let position = '';
        try { position = getComputedStyle(el).position; } catch (e) {}
        if (position === 'fixed' || position === 'sticky') {
            // A fixed/sticky composer bar renders in its own layer over
            // independently-scrolling content — transparent here reveals
            // whatever's genuinely rendered underneath (confirmed via
            // device screenshot: sharp AI Overview text visible through the
            // pill, not blurred — a floating-layer reveal, not a residual
            // timing gap). Give it its own opaque surface instead, matching
            // how paintChrome already treats fixed/sticky chrome elsewhere.
            el.style.setProperty('background-color', 'var(--aura-overlay)', 'important');
        } else {
            el.style.setProperty('background-color', 'transparent', 'important');
        }
        el.style.setProperty('background-image', 'none', 'important');
        askAnythingModified.add(el);
    }

    function isAskAnythingField(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.classList && el.classList.contains('gLFyf')) return false;
        const aria = String(el.getAttribute('aria-label') || '');
        if (/search/i.test(aria)) return false;
        const ph = String(el.getAttribute('placeholder') || '');
        if (/ask\s+anything/i.test(ph) || /ask\s+anything/i.test(aria)) return true;
        if (/^ask$/i.test(ph.trim()) || /^ask$/i.test(aria.trim())) return true;
        if (/\bask\b/i.test(ph) || /\bask\b/i.test(aria)) {
            // Broad "Ask" match, but skip plain Search fields already gated.
            return !/search/i.test(ph);
        }
        return false;
    }

    function clearAskAnythingDecorativeSibling(sib) {
        if (!sib || sib.nodeType !== 1) return;
        let text = '';
        try { text = String(sib.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) {}
        if (text.length > 0) return;
        if (sib.children && sib.children.length > 0) return;
        let style;
        try { style = getComputedStyle(sib); } catch (e2) { return; }
        if (!style || style.visibility === 'hidden' || style.opacity === '0' || style.display === 'none') return;
        const parsed = H && H.parseCssRgb ? H.parseCssRgb(style.backgroundColor) : null;
        // A fixed page dim beside the pill (AI Mode's .umNuof: #22242a at
        // 60%, shown by removing `hidden`) is a scrim, not a decorative
        // layer: painting it opaque was the Nov 20 curtain (G-10). The
        // layer rule gives it its themed shade.
        if (style.position === 'fixed' && H.classifyAuthoredPaint
            && H.classifyAuthoredPaint({ bg: style.backgroundColor, img: style.backgroundImage, backdrop: style.backdropFilter }, 'overlay', true) === 'scrim') return;
        const hasOpaque = !!(parsed && parsed.a >= 0.5);
        const hasGradient = !!(H && H.isGradientBackgroundImage
            && H.isGradientBackgroundImage(style.backgroundImage));
        if (!hasOpaque && !hasGradient) return;
        // The band behind the pill fades the answer out under the
        // composer: the fade rule repaints it in the theme color.
        if (!hasOpaque && isFadePaint(style.backgroundColor, style.backgroundImage)) return;
        clearAskAnythingFill(sib);
    }

    // Icon-only controls docked in/near the Ask-anything composer (mic,
    // send, "+"/tools) — cleared unconditionally here rather than relying
    // solely on the general-engine BUTTON carve-out (visitBrightElement):
    // that pass only clears a background that reads as authored near-white,
    // and only paints a scrim (isLikelyFloatingIconControl) when
    // position:fixed/absolute — on this specific, evolving Google surface a
    // more permissive, site-scoped "any icon-only control near this field
    // gets a transparent background + themed icon color" is both safer (the
    // container is already reliably located via the Ask-anything field) and
    // more robust to markup Aura hasn't seen a live sample of.
    // True if a button's SVG shapes carry >=2 distinct explicit fill colors
    // — a multi-color logo/brand mark, not a single-color icon glyph.
    // Mirrors isNearMonochromeColorStats's "never touch genuinely
    // multi-color content" philosophy (rethemeLogoContrast), applied to
    // explicit fill attributes instead of sampled pixels: confirmed cause
    // of the AI Mode header Google logo rendering as a flat single-color
    // blob — this loop force-painted every path's fill to one theme color
    // with no color-count check, and it's reachable whenever a brand
    // logo's clickable wrapper falls inside the composer's ancestor sweep.
    function svgShapesLookMultiColor(shapes) {
        const seen = new Set();
        for (let i = 0; i < shapes.length; i++) {
            let fill = '';
            try { fill = shapes[i].getAttribute('fill') || ''; } catch (e) {}
            fill = fill.trim().toLowerCase();
            if (!fill || fill === 'none' || fill === 'currentcolor' || fill === 'transparent') continue;
            seen.add(fill);
            if (seen.size > 1) return true;
        }
        return false;
    }

    // True if `shape` and every ancestor up to (excluding) `boundary` is
    // currently visible. A common icon-button pattern keeps both an
    // enabled- and disabled-state icon in the DOM at once, toggling
    // visibility via class/attribute rather than swapping nodes — if those
    // two variants use different explicit fill colors,
    // svgShapesLookMultiColor would (incorrectly) see 2 colors and treat
    // the button as a multi-color logo the moment the second variant
    // appears, even though only one is ever visible at a time. Filtering to
    // visible shapes first keeps the multi-color check (and the paint
    // below) scoped to what's actually on screen.
    function isShapeVisible(shape, boundary) {
        try {
            let node = shape;
            while (node && node !== boundary) {
                const style = getComputedStyle(node);
                if (style.display === 'none' || style.visibility === 'hidden') return false;
                node = node.parentElement;
            }
            return true;
        } catch (e) {
            return true; // unknown — default to visible rather than silently excluding
        }
    }

    function clearAskAnythingIconButton(btn) {
        if (!btn || btn.nodeType !== 1) return;
        let text = '';
        // innerText (not textContent): a common accessible-icon-button
        // pattern keeps a visually-hidden label (e.g. a screen-reader-only
        // "Send" span) alongside the icon — textContent counts that as a
        // visible label and skips the button entirely, leaving its icon
        // untouched. Harmless while the pill was transparent (the icon
        // still showed against real page content behind it), but once the
        // pill is painted opaque an untouched icon can blend straight into
        // it and disappear. innerText respects CSS visibility, so a
        // hidden label no longer counts.
        try { text = String(btn.innerText || '').trim(); } catch (e) {}
        if (text.length > 1) return; // has a visible label — leave it alone
        btn.style.setProperty('background-color', 'transparent', 'important');
        btn.style.setProperty('background-image', 'none', 'important');
        btn.style.setProperty('color', 'var(--aura-text)', 'important');
        askAnythingModified.add(btn);
        // `color` alone only fixes the glyph if the icon's SVG inherits via
        // `fill: currentColor` — Google's Material-style icons often bake an
        // explicit fill color onto the path/shape itself instead, which
        // `color` never reaches (confirmed as the likely cause of the send
        // button staying invisible after the background/color fix alone).
        // Force every descendant shape directly so it's correct either way
        // — but never for a multi-color mark (a brand logo), only a
        // genuine single-color icon glyph, and only among currently-visible
        // shapes (see isShapeVisible).
        let shapes;
        try { shapes = btn.querySelectorAll('svg, path, circle, rect, line, polygon, polyline, use'); } catch (e) { shapes = null; }
        const visibleShapes = shapes ? Array.from(shapes).filter(s => isShapeVisible(s, btn)) : [];
        if (visibleShapes.length && !svgShapesLookMultiColor(visibleShapes)) {
            for (let i = 0; i < visibleShapes.length; i++) {
                visibleShapes[i].style.setProperty('fill', 'var(--aura-text)', 'important');
                askAnythingModified.add(visibleShapes[i]);
            }
        }
    }

    function clearAskAnythingIconButtons(container) {
        if (!container || container.nodeType !== 1) return;
        let buttons;
        try { buttons = container.querySelectorAll('button, [role="button"]'); } catch (e) { return; }
        buttons.forEach(clearAskAnythingIconButton);
    }

    function rethemeAskAnythingComposer(root) {
        if (!root || !currentTheme || !isGoogleHost()) return;
        // Typing mutates the composer; once it's marked, passes during
        // typing leave it alone (the marks are CSS, they don't need
        // re-applying).
        if (isUserTyping() && document.querySelector('[data-aura-composer]')) return;
        const scope = root.nodeType === 1 ? root : document.documentElement;
        let fields;
        try {
            fields = scope.querySelectorAll(
                'textarea, input, [contenteditable="true"], [role="textbox"]'
            );
        } catch (e) {
            return;
        }
        fields.forEach(field => {
            if (!isAskAnythingField(field)) return;
            let node = field;
            // Composer-row-shaped ancestors collected during the climb;
            // painted below once the climb finishes (see the paint step).
            const sizedAncestors = [];
            // Innermost position:fixed/sticky ancestor seen during the
            // climb, tracked separately from sizedAncestors — see its use
            // in the paint step below. Google has since added an extra
            // inner wrapper div (confirmed live: a ~42px-tall sliver that
            // also happens to satisfy the size band below) between the
            // field and its real floating pill, pushing the actual pill to
            // the 9th ancestor — one level past this climb's old 8-hop
            // limit. sizedAncestors[0] (the innermost size-matching
            // ancestor) resolved to that inner sliver instead of the real
            // pill, so only a thin strip got painted opaque while the
            // pill's own background — and the +/mic/send icon buttons that
            // live inside IT, not inside the sliver — stayed untouched,
            // reproducing the on-device report (AI Overview text visible
            // through the composer, icons gone). 10 gives a couple of
            // hops' margin beyond the 9 currently needed.
            let floatingAncestor = null;
            for (let depth = 0; depth < 10; depth++) {
                const parent = node.parentElement;
                if (!parent || parent === document.body || parent === document.documentElement) {
                    break;
                }
                let rect;
                try { rect = parent.getBoundingClientRect(); } catch (e2) { break; }
                // The height/width band below is only a proxy for "this
                // looks like the composer row" — it says nothing about
                // whether THIS ancestor is the actual floating layer.
                // Checking position independently catches a floating shell
                // that's taller than 180px (padding/safe-area/extra rows)
                // or that doesn't itself fall in the 36-180/160 band while
                // an inner, position:static row does — both would otherwise
                // leave the true floating layer never painted opaque,
                // reproducing "composer sees through to page content"
                // regardless of Google's exact markup shape.
                let position = '';
                try { position = getComputedStyle(parent).position; } catch (ePos) {}
                const isFloating = position === 'fixed' || position === 'sticky';
                if (!isFloating && rect.height > 180) break;
                if (isFloating || (rect.height >= 36 && rect.width >= 160)) {
                    sizedAncestors.push(parent);
                }
                if (isFloating && !floatingAncestor) {
                    floatingAncestor = parent;
                }
                // Decorative empty previous siblings behind the field / pill.
                let sib = node.previousElementSibling;
                while (sib) {
                    clearAskAnythingDecorativeSibling(sib);
                    sib = sib.previousElementSibling;
                }
                node = parent;
            }
            // Paint step: always opaque, never transparent, regardless of
            // whether any ancestor turned out to be floating. Three rounds
            // of fixes here all previously branched on foundFloatingAncestor
            // — but that's a live getComputedStyle(...).position read that
            // can genuinely flip true mid-session (Google very plausibly
            // pins the composer via a JS/IntersectionObserver class toggle
            // only once the page scrolls, not an always-on CSS position).
            // The moment it flipped to true, the old code ran
            // clearAskAnythingFill on every sized ancestor, which paints
            // TRANSPARENT on any of them that isn't itself fixed/sticky —
            // reproducing exactly the on-device report: the box looked
            // normal at first, then went transparent, then its +/send
            // icons blended into whatever real page content was now
            // showing through. Only ever paint the single INNERMOST sized
            // ancestor (closest to the field — established in round 2 to
            // be the actual rounded pill, not an outer square layout
            // wrapper) plus the field itself, opaque, unconditionally, on
            // every pass — no code path left that can ever set either back
            // to transparent. clearAskAnythingFill is intentionally not
            // used here anymore; it's still used elsewhere for genuinely
            // decorative empty siblings, where transparent is correct.
            // The fill is a scoped sheet rule on [data-aura-composer]
            // (SITE_FIXES), so Google rewriting the shell's inline style or
            // classes can't undo it; this used to be an inline write plus a
            // dedicated MutationObserver re-applying it on every change.
            const paintComposerShell = el => {
                markGoogleNode(el, 'data-aura-composer');
                clearAskAnythingIconButtons(el);
            };
            if (sizedAncestors.length) {
                paintComposerShell(sizedAncestors[0]);
            }
            // Additive: paint the real floating pill too when the climb
            // found one distinct from the innermost size-matching wrapper
            // above (see floatingAncestor's doc comment). Every
            // previously-working case is untouched — sizedAncestors[0] is
            // still painted exactly as before — this only adds coverage
            // for the shape where the two differ.
            if (floatingAncestor && floatingAncestor !== sizedAncestors[0]) {
                paintComposerShell(floatingAncestor);
            }
            markGoogleNode(field, 'data-aura-composer');
        });
    }

    // Marks (data-aura-*) Aura puts on Google's own nodes for scoped
    // SITE_FIXES rules. Not in the observer's attributeFilter, so setting
    // them causes no pass.
    const googleMarkedNodes = new Set();
    function markGoogleNode(el, attr) {
        if (!el.hasAttribute(attr)) el.setAttribute(attr, '');
        googleMarkedNodes.add(el);
    }
    function unmarkGoogleNodes() {
        googleMarkedNodes.forEach(el => {
            try {
                el.removeAttribute('data-aura-composer');
                el.removeAttribute('data-aura-ai-card');
                el.removeAttribute('data-aura-ai-fade');
                el.removeAttribute('data-aura-ai-more');
            } catch (e) {}
        });
        googleMarkedNodes.clear();
    }

    // AI Overview "Show more": the expander's parent, and the empty divs
    // before any ancestor of it (the collapse fade; source chips may sit in
    // between on mobile). Replaces two unscoped :has() rules.
    const GOOGLE_AI_EXPANDER_SELECTOR = '[aria-controls="m-x-content"], [aria-label*="Show more AI" i]';
    function markGoogleAiOverview() {
        let expanders;
        try { expanders = document.querySelectorAll(GOOGLE_AI_EXPANDER_SELECTOR); } catch (e) { return; }
        for (let i = 0; i < expanders.length && i < 10; i++) {
            const x = expanders[i];
            if (x.parentElement && x.parentElement.tagName === 'DIV') markGoogleNode(x.parentElement, 'data-aura-ai-more');
            let node = x.parentElement;
            for (let depth = 0; node && node !== document.body && depth < 8; depth++, node = node.parentElement) {
                if (node.tagName !== 'DIV') continue;
                for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
                    if (sib.tagName === 'DIV' && !sib.firstChild) markGoogleNode(sib, 'data-aura-ai-fade');
                }
            }
        }
    }

    function revertAskAnythingComposer() {
        unmarkGoogleNodes();
        askAnythingModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
                el.style.removeProperty('color');
                el.style.removeProperty('fill');
            } catch (e) {}
        });
        askAnythingModified.clear();
    }

    // GOOGLE AI-CHAT ANSWER SURFACE (site override — general per-span/
    // per-button heuristics missed real cases on this specific, fast-
    // evolving surface; Google's own class names are obfuscated and rotate,
    // so instead of guessing at them this anchors on a fixed, visible,
    // user-facing string Google shows under every AI-generated answer:
    // "AI responses may include mistakes." Once that landmark locates the
    // answer card, everything inside it is scoped tightly enough that a
    // much more permissive "clear every block background, clear every
    // icon-only button" pass is safe — the false-positive risk is contained
    // to this one identified card, not the rest of google.com.
    const googleAiChatModified = new Set();
    const AI_DISCLAIMER_TEXT_RE = /AI responses may include mistakes/i;
    const AI_ANSWER_ROOT_MIN_WIDTH = 200;
    const AI_ANSWER_ROOT_MIN_HEIGHT = 150;
    // The disclaimer search below scans every leaf div/p/span/small under
    // `scope` and reads each one's textContent — cheap on a small scoped
    // subtree, but this pass runs on every reactive repaint, including one
    // per keystroke while typing in a contenteditable composer (a plain
    // <textarea>'s value changes don't mutate the DOM at all, but a rich
    // composer's often does). Re-running the full scan every keystroke was
    // a real, self-inflicted lag source. New AI answer cards don't appear
    // anywhere near that often, so the search itself is throttled — the
    // (cheap, container-scoped) re-clearing of already-found cards still
    // runs every pass to catch newly streamed-in content inside them.
    let googleAiAnswerRootsCache = [];
    let googleAiAnswerRootsCacheAt = 0;
    const GOOGLE_AI_ANSWER_ROOT_RESCAN_MS = 1500;

    // An ancestor that also holds the Ask-anything composer is the page
    // column, not the card: marking it cleared every icon button on the
    // page, and the card's repaint observer and the composer's fed each
    // other's mutations forever (a runaway on the AI Mode fixture with the
    // Session 5 engine too).
    const ASK_FIELD_SELECTOR = 'textarea[aria-label*="ask" i], textarea[placeholder*="ask" i], [contenteditable="true"][aria-label*="ask" i]';
    function findGoogleAiAnswerRoot(el) {
        let node = el;
        let best = null;
        for (let depth = 0; node && depth < 10; depth++) {
            if (node === document.body || node === document.documentElement) break;
            try { if (node.querySelector(ASK_FIELD_SELECTOR)) break; } catch (e) {}
            let rect;
            try { rect = node.getBoundingClientRect(); } catch (e) { break; }
            if (rect.width >= AI_ANSWER_ROOT_MIN_WIDTH && rect.height >= AI_ANSWER_ROOT_MIN_HEIGHT) {
                best = node;
            }
            node = node.parentElement;
        }
        return best;
    }

    function findGoogleAiAnswerRoots(scope) {
        let leaves;
        try {
            // Leaf-like text nodes only (no element children) — the
            // disclaimer renders as a short standalone text run, and
            // checking only leaves keeps this O(matching elements), not
            // O(n^2) the way testing every element's full-subtree
            // textContent would be on a large page.
            leaves = scope.querySelectorAll('div, p, span, small');
        } catch (e) {
            return [];
        }
        const roots = new Set();
        for (let i = 0; i < leaves.length && roots.size < 5; i++) {
            const el = leaves[i];
            if (el.children && el.children.length > 0) continue;
            let text = '';
            try { text = el.textContent || ''; } catch (e2) { continue; }
            if (text.length > 200 || !AI_DISCLAIMER_TEXT_RE.test(text)) continue;
            const container = findGoogleAiAnswerRoot(el);
            if (container) roots.add(container);
        }
        return Array.from(roots);
    }

    // The card's blocks are cleared by a scoped sheet rule on
    // [data-aura-ai-card] (SITE_FIXES), which also covers streamed-in
    // content; this used to rewrite every div/p/li/span inline from a
    // dedicated observer on each mutation while the answer streamed.
    function repaintGoogleAiAnswerContainer(container) {
        markGoogleNode(container, 'data-aura-ai-card');
        clearAskAnythingIconButtons(container);
    }

    function rethemeGoogleAiChatSurface(root) {
        if (!root || !currentTheme || !isGoogleHost()) return;
        markGoogleAiOverview();
        // Re-check prior clears first — same pattern as every other
        // modified-Set pass — so a card outside this frame's scoped walk
        // (see Problem 1's mutation scoping) still gets revisited.
        Array.from(googleAiChatModified).forEach(el => {
            if (!el || !el.isConnected) {
                googleAiChatModified.delete(el);
            }
        });
        googleAiAnswerRootsCache = googleAiAnswerRootsCache.filter(el => el && el.isConnected);
        const now = Date.now();
        const auraPerfCacheMiss = googleAiAnswerRootsCache.length === 0
            || now - googleAiAnswerRootsCacheAt > GOOGLE_AI_ANSWER_ROOT_RESCAN_MS;
        if (AURA_DEBUG_LOGGING) {
            // Temporary instrumentation for the Google lag/flash investigation
            // (SUBMISSION_READINESS.md items 6/7) — see the matching note in
            // dispatchSafetyPasses.
            console.log('Aura perf: AI answer root cache', auraPerfCacheMiss ? 'miss (rescanning)' : 'hit');
        }
        if (auraPerfCacheMiss) {
            // Search from the document root, not just `scope` — a scoped,
            // typing-triggered pass's root is very likely inside the
            // composer, nowhere near the answer card the disclaimer lives
            // in, and this call is already throttled above so the extra
            // reach doesn't reintroduce the per-keystroke cost.
            googleAiAnswerRootsCache = findGoogleAiAnswerRoots(document.documentElement);
            googleAiAnswerRootsCacheAt = now;
        }
        googleAiAnswerRootsCache.forEach(repaintGoogleAiAnswerContainer);
    }

    function revertGoogleAiChatSurface() {
        googleAiChatModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
                el.style.removeProperty('color');
            } catch (e) {}
        });
        googleAiChatModified.clear();
        googleAiAnswerRootsCache = [];
        googleAiAnswerRootsCacheAt = 0;
    }

    // 3d-bis. TOP CHROME — headers/search bars that are not sticky/fixed yet
    // (Google Shopping <header>, many SERP toolbars). Site color-scheme:dark
    // fills beat the universal `header { transparent }` rule. Paint the
    // outermost bar and clear inner layout fills so scroll doesn't leave a
    // gray slab stacked on a themed one.
    function revertChromeOuterPaint(el) {
        try {
            el.style.removeProperty('background-color');
            el.style.removeProperty('background-image');
            el.style.removeProperty('color');
            const site = siteInlineBg.get(el);
            if (site) { el.style.setProperty('background-color', site[0], site[1]); siteInlineBg.delete(el); }
        } catch (e) {}
        chromeOuterModified.delete(el);
        chromeModified.delete(el);
    }

    function reopaqueTopChrome(root) {
        if (!root || !currentTheme || !H || !H.isTopChromeBar) return;
        if (isChromeRepaintDisabledForHost()) return;

        const { vh, vw } = passViewport();
        // ShadowRoot (nodeType 11) implements the same ParentNode interface
        // as Element, so scope.querySelectorAll(...) below works identically
        // when scope is a shadow root — it just can't cross a FURTHER shadow
        // boundary from there, which is fine: nested shadow roots are
        // handled by shadowRootSteps (via runSafetyPasses), not by this function.
        const scope = (root.nodeType === 1 || root.nodeType === 11) ? root : document.documentElement;
        const painted = new Set();

        // Undo outer bars that are no longer safe top chrome (grew into a
        // covering sheet, scrolled away from the top band, etc.).
        Array.from(chromeOuterModified).forEach(el => {
            if (!el || !el.isConnected) {
                chromeOuterModified.delete(el);
                return;
            }
            let rect;
            try { rect = el.getBoundingClientRect(); } catch (e) {
                revertChromeOuterPaint(el);
                return;
            }
            if (isOverlayCoveringSheet(rect, vh, vw)
                || isChromePaintHostSkipped(el)
                || !H.isTopChromeBar(el, getComputedStyle, { vh, vw })) {
                revertChromeOuterPaint(el);
            }
        });

        // The outermost top bar at or above each node, memoized for this
        // call (Session 15, C8): the seeds share most of their ancestors,
        // and each ancestor was judged again for every seed under it
        // (Amazon: up to 220 ms a call at phone speed). Each node is judged
        // once now; the answer is the same.
        const outermostAt = new Map();
        function outermost(el) {
            const chain = [];
            let node = el;
            let above = null;
            while (
                node &&
                node.nodeType === 1 &&
                node !== document.body &&
                node !== document.documentElement
            ) {
                if (outermostAt.has(node)) { above = outermostAt.get(node); break; }
                chain.push(node);
                node = node.parentElement;
            }
            for (let i = chain.length - 1; i >= 0; i--) {
                if (!above && H.isTopChromeBar(chain[i], getComputedStyle, { vh, vw })) above = chain[i];
                outermostAt.set(chain[i], above);
            }
            return above;
        }

        // Fixed/sticky bars and everything inside them belong to the
        // layer engine (visitStickyElement), which paints by authored
        // paint. Painting or clearing them here too would fight it.
        function isPinned(node) {
            try {
                const pos = getComputedStyle(node).position;
                return pos === 'fixed' || pos === 'sticky';
            } catch (e) { return false; }
        }

        function paintChrome(el) {
            if (!el || painted.has(el)) return;
            if (isAdThemingSkipped(el) || isChromePaintHostSkipped(el)) return;
            if (isPinned(el) || layerPaints.has(el)) {
                if (layerPaints.has(el)) {
                    chromeOuterModified.delete(el);
                    chromeModified.delete(el);
                } else if (chromeOuterModified.has(el)) {
                    revertChromeOuterPaint(el);
                }
                return;
            }
            let rect;
            try { rect = el.getBoundingClientRect(); } catch (e) { return; }
            // Never paint a covering sheet as top chrome — same curtain class.
            if (isOverlayCoveringSheet(rect, vh, vw)) return;
            // Shape says "top bar"; the site's own paint says whether it's
            // a surface. A bar the site left transparent (a header laid
            // over a hero image) stays transparent, and so do its insides:
            // the universal rule already clears them.
            if (H.classifyAuthoredPaint(readAuthoredPaint([el])[0], 'layer') !== 'opaque') {
                if (chromeOuterModified.has(el)) revertChromeOuterPaint(el);
                return;
            }
            painted.add(el);
            noteSiteInlineBg(el);
            el.style.setProperty('background-color', 'var(--aura-bg)', 'important');
            el.style.setProperty('background-image', 'none', 'important');
            el.style.setProperty('color', 'var(--aura-text)', 'important');
            chromeModified.add(el);
            chromeOuterModified.add(el);

            let inners;
            try {
                inners = el.querySelectorAll(
                    'div, nav, header, form, section, ul, ol, li, fieldset'
                );
            } catch (e) {
                return;
            }
            // Precompute once per outer bar (not per descendant — an
            // O(inner x selectors) el.matches() scan could hit 250 x 300
            // calls per bar per pass) which descendants the SITE ITSELF
            // marked !important opaque. A non-fixed/sticky descendant that
            // matches (and passes the same accept-gate
            // restoreAuthoredChromeOpacity uses) must not be blindly forced
            // transparent below — confirmed on Google Maps' search pill:
            // its icon buttons and input track are position:absolute, not
            // fixed/sticky, so they fell through to the unconditional
            // `transparent` line every pass, including the scroll fast-path
            // (window 'scroll' listener below calls reopaqueTopChrome alone,
            // not restoreAuthoredChromeOpacity) — this branch is load-
            // bearing on its own, not just a redundant hedge against that
            // other pass.
            let authoredOpaqueDescendants = null;
            const authoredSelectorsForChrome = H ? getAuthoredOpaqueBgSelectors() : [];
            if (authoredSelectorsForChrome.length) {
                authoredOpaqueDescendants = new Set(
                    findAuthoredOpaqueElements(el, authoredSelectorsForChrome)
                );
            }
            let n = 0;
            const pinnedInners = [];
            for (const inner of inners) {
                if (!inner || inner.nodeType !== 1) continue;
                if (++n > 250) break;
                if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[inner.tagName]) continue;
                if (inner.getAttribute('role') === 'button') continue;
                // A control's face in the bar (Wells Fargo's white "Sign On"
                // pill on its red header) is the meaning step's: shaded or
                // kept, never cleared into the bar (Session 24 gate).
                if (isChromeControlFace(inner)) continue;
                // Overlay-role elements (menus, listboxes/autocomplete
                // dropdowns, dialogs) are already correctly painted by the
                // static OVERLAY_SELECTOR CSS rule the instant they appear.
                // Every other paint pass in this file defers to that via
                // isOverlayChrome — this loop was the one place that didn't,
                // so an autocomplete suggestions list nested inside top
                // chrome got its correct CSS paint clobbered by the
                // unconditional transparent write below on every debounced
                // mutation pass (i.e. every keystroke), producing a
                // continuous correct-then-transparent flash.
                if (H.isOverlayChrome && H.isOverlayChrome(inner)) continue;
                if (isUniversalTransparencyHostExcluded(inner)) continue;
                // A fixed/sticky descendant renders in its own layer,
                // detached from this element's box: it and its subtree are
                // the layer engine's.
                if (layerPaints.has(inner)) continue;
                if (pinnedInners.length && pinnedInners.some(p => p.contains(inner))) continue;
                if (isPinned(inner)) {
                    pinnedInners.push(inner);
                    continue;
                }
                if (authoredOpaqueDescendants && authoredOpaqueDescendants.has(inner)
                    && !isAdThemingSkipped(inner) && !isChromePaintHostSkipped(inner)
                    && (H.isLikelyNavMenu(inner, getComputedStyle, { vh, vw })
                        || (H.isLikelyAuthoredSurface && H.isLikelyAuthoredSurface(inner, getComputedStyle, { vh, vw })))
                    && H.classifyAuthoredPaint(readAuthoredPaint([inner])[0], 'layer') === 'opaque') {
                    if (!painted.has(inner)) {
                        // --aura-overlay, not --aura-bg: matches what
                        // restoreAuthoredChromeOpacity and the floating-icon-
                        // control pass already paint this class of surface,
                        // so a pill's icon children and its own wrapper
                        // don't show a visible color seam between them.
                        noteSiteInlineBg(inner);
                        inner.style.setProperty('background-color', 'var(--aura-overlay)', 'important');
                        inner.style.setProperty('background-image', 'none', 'important');
                        chromeModified.add(inner);
                        painted.add(inner);
                    }
                    continue;
                }
                // Session 25: the site's inline fill under it is kept for
                // the probe (NPS's banner, <div style="background-color:
                // #000">: read as the sheet's white, its 12 % white button
                // composited to white on white and went clear).
                noteSiteInlineBg(inner);
                inner.style.setProperty('background-color', 'transparent', 'important');
                chromeModified.add(inner);
                let img = '';
                try { img = getComputedStyle(inner).backgroundImage; } catch (e2) { img = ''; }
                if (H.isGradientBackgroundImage && H.isGradientBackgroundImage(img)) {
                    inner.style.setProperty('background-image', 'none', 'important');
                }
            }
        }

        let seeds;
        try {
            // Search/combobox fields are seeded directly too, not just their
            // semantic wrappers — isTopChromeBarInfo already accepts a
            // near-top bar purely on `hasSearchField` with no tag/role
            // requirement (Google Shopping's <header> comment above), but
            // that only helps if `outermost()` ever gets called starting
            // from somewhere inside the bar. A search bar built as a plain,
            // role-less <div> (no <form>/[role=search]/<header> wrapper —
            // the likely shape of Google Maps' "Find a place" bar, going
            // transparent with no live-DOM confirmation possible: Google's
            // bot detection blocked every attempt to load the real page
            // this session) is otherwise invisible to this pass no matter
            // how correct isTopChromeBar's own logic is.
            seeds = scope.querySelectorAll(
                'header, nav, [role="banner"], [role="search"], form, #searchform, ' +
                '[role="combobox"], [role="searchbox"], ' +
                'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):' +
                'not([type="submit"]):not([type="button"]):not([type="password"]), textarea'
            );
        } catch (e) {
            return;
        }
        // A semantic wrapper whose real bar is a position:fixed child (UC
        // Davis's .header__bar) needs nothing here: the fixed child is a
        // layer root of its own.
        seeds.forEach(el => {
            const rootEl = outermost(el);
            if (rootEl) paintChrome(rootEl);
        });
    }

    // 3d-ter. AUTHORED-INTENT CHROME RESTORATION — general, position-agnostic.
    // The universal transparency rule (getFullStyleSheet's layoutTags) is
    // !important with a long :not() chain, which gives it more accumulated
    // specificity than most sites' own selectors. When a site ALSO marks a
    // nav/menu/header opaque with !important (extremely common —
    // WordPress/Divi-style themes routinely do this for header, dropdown
    // submenus, mobile menu, and search overlay via one shared selector),
    // our rule wins the specificity tie and silently defeats their
    // deliberate opaque styling — regardless of whether the element is
    // position:fixed, absolute, or static, which is why the fixed-position
    // heuristics above (isLikelyModalCard, isLikelyNavDrawer, isTopChromeBar)
    // don't catch this class of site. Instead of guessing at more structural
    // patterns, ask the site's own CSS what it intended, and restore opacity
    // for anything that both (a) the site explicitly marked !important
    // opaque and (b) looks like real navigation/chrome (isLikelyNavMenu),
    // not just any !important-styled promo/card that should stay themed.
    function collectImportantBgSelectors(rules, out, budget) {
        for (let i = 0; i < rules.length && budget.scanned < AUTHORED_OPAQUE_MAX_RULES_SCANNED
            && out.length < AUTHORED_OPAQUE_MAX_SELECTORS; i++) {
            const rule = rules[i];
            budget.scanned++;
            if (!rule) continue;
            // Recurse into genuinely nested rule groups — @media/@supports/
            // @layer, OR native CSS Nesting's inline nested selectors within
            // an ordinary style rule. Browsers with CSS Nesting support
            // (Chromium 120+, Safari 17.2+ — i.e. most real devices today)
            // expose a `cssRules` CSSRuleList on EVERY CSSStyleRule now, not
            // just grouping at-rules, so mere truthiness can no longer tell
            // "this is a container" apart from "this is a plain rule with
            // an incidental empty list" — check length instead. And do NOT
            // `continue` after recursing: a nesting-parent rule (`.card { .. }
            // & .icon { .. } }`) can carry its own !important background
            // declaration too, so its own selector must still be checked
            // below regardless of whether it also has nested children.
            if (rule.cssRules && rule.cssRules.length > 0) {
                try { collectImportantBgSelectors(rule.cssRules, out, budget); } catch (e) {}
            }
            // PERF-2 (Session 21): the longhand's priority first. An
            // important `background` shorthand marks `background-color`
            // important too, so one cheap read rules out almost every rule;
            // the values and the selector (both serialized on read) only
            // for the few left. Amazon's 15,000 rules: 157 -> 14 ms (1x).
            // A `var()` shorthand leaves the longhand's value empty (pending
            // substitution): its value is the shorthand's.
            const st = rule.style;
            if (!st) continue;
            let bg = '';
            try {
                if (st.getPropertyPriority('background-color') !== 'important') continue;
                bg = st.getPropertyValue('background-color') || st.getPropertyValue('background');
            } catch (e2) { continue; }
            if (!bg) continue;
            const v = bg.trim().toLowerCase();
            if (v === 'transparent' || v === 'none' || v === 'initial' || v === 'inherit') continue;
            if (/rgba?\([^)]*,\s*0(\.0+)?\s*\)/.test(v)) continue;
            const sel = rule.selectorText;
            if (sel) out.push(sel);
        }
    }

    function getAuthoredOpaqueBgSelectors() {
        const now = Date.now();
        // Deferred/preload stylesheets (a common WordPress/perf-plugin
        // pattern — <link rel="preload" as="style" onload="this.rel=
        // 'stylesheet'">) don't register in document.styleSheets until
        // they finish loading, which can be after our first scan. A pure
        // time-based TTL can then serve a stale, incomplete selector list
        // for its full window. Force a rescan whenever the sheet count
        // changes, regardless of TTL.
        const sheetCount = document.styleSheets ? document.styleSheets.length : 0;
        if (authoredOpaqueSelectorsCache
            && sheetCount === authoredOpaqueSelectorsSheetCount
            && (now - authoredOpaqueSelectorsAt) < AUTHORED_OPAQUE_CACHE_TTL) {
            return authoredOpaqueSelectorsCache;
        }
        const selectors = [];
        const budget = { scanned: 0 };
        try {
            const sheets = Array.from(document.styleSheets);
            for (let i = 0; i < sheets.length
                && budget.scanned < AUTHORED_OPAQUE_MAX_RULES_SCANNED
                && selectors.length < AUTHORED_OPAQUE_MAX_SELECTORS; i++) {
                // Aura's own sheets aren't the site's paint: their
                // !important rules nominated elements Aura itself paints
                // (Google's "Show more" row), and a rule without the probe
                // exemption then read back as "authored opaque".
                const sheet = sheets[i];
                const owner = sheet.ownerNode;
                if (owner && owner.id && owner.id.indexOf('aura-') === 0) continue;
                let rules;
                try { rules = sheet.cssRules || sheet.rules; } catch (e) { continue; }
                if (!rules) continue;
                // A sheet whose rule count and starting budget are unchanged
                // gives the same selectors: reused instead of reading four
                // CSSOM values per rule again every TTL (Session 8c:
                // 15,000 rules, 20-60 ms, on Airbnb/GitHub/Reddit).
                const len = rules.length;
                const prev = importantBgSheetScans.get(sheet);
                if (prev && prev.len === len && prev.scannedBefore === budget.scanned && prev.outBefore === selectors.length) {
                    budget.scanned += prev.scanned;
                    for (let k = 0; k < prev.selectors.length; k++) selectors.push(prev.selectors[k]);
                    continue;
                }
                const scannedBefore = budget.scanned;
                const outBefore = selectors.length;
                collectImportantBgSelectors(rules, selectors, budget);
                importantBgSheetScans.set(sheet, {
                    len, scannedBefore, outBefore,
                    scanned: budget.scanned - scannedBefore,
                    selectors: selectors.slice(outBefore),
                });
            }
        } catch (e) {}
        authoredOpaqueSelectorsCache = selectors;
        authoredOpaqueSelectorsAt = now;
        authoredOpaqueSelectorsSheetCount = sheetCount;
        return selectors;
    }

    // Shared by restoreAuthoredChromeOpacity and paintChrome's inner loop:
    // find every element under `scope` matching any of the (capped,
    // TTL-cached) authored !important-opaque selectors. One combined
    // comma-list query is a single native tree walk — cheaper than either
    // scanning `scope` with a broad candidate pre-filter first, or running
    // one querySelectorAll per selector. Falls back to per-selector queries
    // (deduped via the Set) only if the combined string itself is malformed
    // — one bad fragment in a 300-selector comma-list would otherwise fail
    // the whole query, unlike el.matches() which fails per-selector.
    function findAuthoredOpaqueElements(scope, selectors) {
        try {
            return scope.querySelectorAll(selectors.join(','));
        } catch (e) {
            const seen = new Set();
            for (let i = 0; i < selectors.length; i++) {
                try {
                    scope.querySelectorAll(selectors[i]).forEach(el => seen.add(el));
                } catch (e2) {}
            }
            return Array.from(seen);
        }
    }

    // SM-1 (Session 22): text the site keeps invisible stays invisible.
    // Sites hide a twin of their visible text with a transparent color: a
    // full-card link over its title (Apple Music's editorial cards), a
    // native <select> laid over the label it mirrors (AMC's filters,
    // Tailwind `text-transparent`). Aura's text rules (`a`, `select`, h1...)
    // are !important and override that color, so the twin painted over the
    // visible copy: smudged text. The site's own rules that make text
    // transparent are mirrored as one rule in #aura-hidden-ink, boosted by
    // two IDs over every text rule of Aura's sheet. Pure CSS, so text added
    // later is covered from its first frame. Gradient text (`background-
    // clip: text` with a transparent color) is left out: it's visible text,
    // and Aura's solid color keeps it readable.
    const HIDDEN_INK_RE = /^(transparent|rgba\([^)]*,\s*0*(\.0*)?\s*\)|(rgb|hsl)a?\([^)]*\/\s*0*(\.0*)?%?\s*\)|#0000|#[0-9a-f]{6}00)$/i;
    // Gradient text in its own class (Tailwind's `bg-clip-text` beside
    // `text-transparent`) keeps Aura's solid color too.
    const HIDDEN_INK_NOT = ':not([class*="clip-text" i]):not([class*="gradient-text" i]):not([class*="text-gradient" i])';
    const hiddenInkSheetScans = new WeakMap();
    let hiddenInkStyleEl = null;
    let hiddenInkCss = '';
    let hiddenInkFrame = 0;
    const hiddenInkFrag = typeof document !== 'undefined' ? document.createDocumentFragment() : null;
    // A <style>'s own text says whether it can hold a transparent text
    // color (`color:` itself, not background- or border-color): most
    // sheets are skipped without a CSSOM walk. Rules a script inserted
    // (insertRule) aren't in the text: a sheet without text is walked.
    const HIDDEN_INK_TEXT_RE = /(?:^|[;{\s])(?:caret-)?color\s*:\s*(?:transparent|rgba\([^)]*,\s*0*\.?0*\s*\)|(?:rgb|hsl)a?\([^)]*\/\s*0*\.?0*%?\s*\)|#0000\b|#[0-9a-f]{6}00\b)/i;
    // Per call; the rest goes on in the next frame (Amazon's ~15,000 rules
    // took 63-117 ms in one frame before first paint at 4x CPU).
    const HIDDEN_INK_BUDGET_MS = 6;
    // One property read per rule; the selector only for the few hits.
    // Session 26: a transparent caret too. A site that draws its own caret
    // hides the real one (Google's AI Overview "Ask anything" box: a
    // blinking, color-cycling `.CEpIFc::after`); Aura's `caret-color` on
    // every field brought the real caret back beside it, two carets that
    // flickered apart while typing.
    function collectHiddenInkRule(rule, ink, caret) {
        if (rule.cssRules && rule.cssRules.length > 0) {
            for (let k = 0; k < rule.cssRules.length; k++) { try { collectHiddenInkRule(rule.cssRules[k], ink, caret); } catch (e) {} }
        }
        const st = rule.style;
        if (!st) return;
        let cc = '';
        try { cc = st.caretColor; } catch (e5) {}
        if (cc && HIDDEN_INK_RE.test(cc.trim())) {
            const csel = rule.selectorText;
            let ok = !!csel && csel.indexOf('::') < 0 && csel.indexOf(':-webkit-') < 0;
            if (ok) { try { hiddenInkFrag.querySelector(csel); } catch (e6) { ok = false; } }
            if (ok) caret.push(csel);
        }
        let c = '';
        try { c = st.color; } catch (e2) { return; }
        if (!c || !HIDDEN_INK_RE.test(c.trim())) return;
        let bc = '';
        try { bc = st.getPropertyValue('-webkit-background-clip') || st.getPropertyValue('background-clip'); } catch (e3) {}
        if (bc && /\btext\b/.test(bc)) return;
        const sel = rule.selectorText;
        if (!sel || sel.indexOf('::') >= 0 || sel.indexOf(':-webkit-') >= 0) return;
        try { hiddenInkFrag.querySelector(sel); } catch (e4) { return; }
        ink.push(sel);
    }
    // Before the next frame paints (a site <style> or stylesheet load).
    function scheduleHiddenInk() {
        if (hiddenInkFrame || !currentTheme) return;
        hiddenInkFrame = requestAnimationFrame(() => { hiddenInkFrame = 0; safePass(syncHiddenInk); });
    }
    function syncHiddenInk() {
        if (!currentTheme || !document.styleSheets) return;
        const ink = [];
        const caret = [];
        const deadline = performance.now() + HIDDEN_INK_BUDGET_MS;
        let unfinished = false;
        try {
            const sheets = document.styleSheets;
            for (let i = 0; i < sheets.length; i++) {
                const sheet = sheets[i];
                const owner = sheet.ownerNode;
                if (owner && owner.id && owner.id.indexOf('aura-') === 0) continue;
                let rules;
                try { rules = sheet.cssRules; } catch (e) { continue; }
                if (!rules) continue;
                // Incremental per sheet (`len`: rules read so far): CSS-in-
                // JS sheets grow by insertRule (no mutation); only the new
                // rules are read.
                const len = rules.length;
                let prev = hiddenInkSheetScans.get(sheet);
                if (!prev || len < prev.len) {
                    prev = { len: 0, ink: [], caret: [] };
                    const text = owner && owner.localName === 'style' ? owner.textContent : '';
                    if (text && !HIDDEN_INK_TEXT_RE.test(text)) prev.len = len;
                    hiddenInkSheetScans.set(sheet, prev);
                }
                if (len > prev.len) {
                    if (performance.now() >= deadline) { unfinished = true; continue; }
                    let k = prev.len;
                    for (; k < len; k++) {
                        try { if (rules[k]) collectHiddenInkRule(rules[k], prev.ink, prev.caret); } catch (e) {}
                        if ((k & 63) === 63 && performance.now() >= deadline) { k++; break; }
                    }
                    prev.len = k;
                    if (k < len) unfinished = true;
                }
                for (let k = 0; k < prev.ink.length; k++) ink.push(prev.ink[k]);
                for (let k = 0; k < prev.caret.length; k++) caret.push(prev.caret[k]);
            }
        } catch (e) {}
        if (unfinished) scheduleHiddenInk();
        const css = (ink.length
            ? ':is(' + ink.join(',') + ')' + HIDDEN_INK_NOT + ':not(#aura-ink-a):not(#aura-ink-b) { color: transparent !important; -webkit-text-fill-color: transparent !important; }'
            : '') + (caret.length
            ? ':is(' + caret.join(',') + '):not(#aura-ink-a):not(#aura-ink-b) { caret-color: transparent !important; }'
            : '');
        if (css === hiddenInkCss && (!css || (hiddenInkStyleEl && hiddenInkStyleEl.isConnected))) return;
        hiddenInkCss = css;
        if (!hiddenInkStyleEl) {
            hiddenInkStyleEl = document.createElement('style');
            hiddenInkStyleEl.id = 'aura-hidden-ink';
        }
        hiddenInkStyleEl.textContent = css;
        if (css && !hiddenInkStyleEl.isConnected) (document.head || document.documentElement).appendChild(hiddenInkStyleEl);
    }
    function removeHiddenInk() {
        hiddenInkCss = '';
        if (hiddenInkStyleEl) hiddenInkStyleEl.remove();
    }

    // Position-agnostic counterpart to the isLikelyNavDrawer transition gate
    // in visitOverlayModalWalk, for menus that expand IN PLACE (display:none
    // -> block, height:0 -> auto) rather than as a position:fixed/sticky
    // overlay — e.g. a Bootstrap-style ".navbar-collapse" mobile menu.
    // isLikelyNavDrawer can never reach this shape (it requires position
    // fixed/sticky), and restoreAuthoredChromeOpacity only helps when the
    // site marks its own background !important, which not every site does.
    // Same collapsed -> expanded transition gate as the drawer path, via the
    // same isNavDrawerOpenTransition function (its logic is generic to any
    // two state strings, not specific to drawers).
    // The transition gate decides WHEN a panel counts as open; what gets
    // painted is the authored-paint rule's call (overlay mode), like a
    // drawer: the panel's own surface if the site painted it, else its
    // authored-opaque inner list, never a transparent wrapper.
    function revertNavMenuPanelPaint(el) {
        releaseLayerRoot(el, 'navpanel');
        navMenuPanelOpaqueModified.delete(el);
    }

    // H.navSignalsFromElement for every element of a walk in one sweep:
    // visited in reverse document order, each element's descendants are
    // already counted when it is reached. Same values as the per-element
    // subtree queries (links: a[href] descendants; nav: a nav/navigation
    // descendant), O(n) instead of O(n x subtree).
    function navSignalSweep(elements) {
        const map = new WeakMap();
        const reversed = elements.slice().reverse();
        return {
            get: el => map.get(el) || null,
            step: {
                items: reversed,
                visit(el) {
                    let links = 0;
                    let navDesc = false;
                    for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
                        if (c.localName === 'a' && c.hasAttribute('href')) links++;
                        const tag = c.tagName;
                        if (tag === 'NAV' || c.getAttribute('role') === 'navigation') navDesc = true;
                        const sub = map.get(c);
                        if (sub) { links += sub.linkCount; navDesc = navDesc || sub.hasNavDescendant || sub.isNavTagOrRole; }
                    }
                    const isNavTagOrRole = el.tagName === 'NAV' || el.getAttribute('role') === 'navigation';
                    // navSignalsFromElement only looks for a nav descendant
                    // when the element isn't one itself.
                    map.set(el, { isNavTagOrRole, hasNavDescendant: !isNavTagOrRole && navDesc, linkCount: links });
                },
            },
        };
    }

    function visitNavMenuPanelElement(el, vh, vw, navSignals) {
        if (!el || el.nodeType !== 1 || !H || !H.classifyNavMenuPanelState) return;
        if (isChromeRepaintDisabledForHost()) return;
        const navState = H.classifyNavMenuPanelState(el, getComputedStyle, { vh, vw }, navSignals);
        if (navState === 'expanded') {
            const prevNavState = navMenuPanelStateHistory.get(el);
            // Deliberately has no "freshly mounted" fallback (the removed
            // content-panel pass had one) — see the
            // matching comment on the nav-drawer branch in
            // visitOverlayModalWalk for why: a permanent, always-visible,
            // nav-shaped element (no real 'collapsed' sighting to ever
            // transition from) gets misclassified as "just opened" on every
            // page load, painting it opaque over whatever it was sitting on
            // (confirmed regression on store.hypixel.net). Reverted.
            const isOpenTransition = !!(H.isNavDrawerOpenTransition
                && H.isNavDrawerOpenTransition(prevNavState, navState));
            navMenuPanelPendingCollapse.delete(el);
            // Same history-poisoning fix as the nav-drawer branch of
            // visitOverlayModalWalk: only record 'expanded' once actually treated as an
            // open. A panel that ever mounts pre-expanded (no earlier
            // 'collapsed' sighting — e.g. opened via a URL hash on load)
            // would otherwise get prevNavState stuck at 'expanded' forever,
            // and isNavDrawerOpenTransition (which requires prevState ===
            // 'collapsed') could never fire again for it.
            if (isOpenTransition || navMenuPanelOpaqueModified.has(el)) {
                // Written only once geometry/visibility are confirmed below
                // (immediately before the paint itself), not here at the top
                // of the block — otherwise a pass that catches this element
                // mid-CSS-transition (still hidden/zero-size for this one
                // debounced pass, a near-universal shape for an animating
                // menu) would still commit 'expanded' to history despite
                // never actually painting, permanently poisoning prevNavState
                // and locking the element out of ever being painted. See the
                // matching comment in visitOverlayModalWalk's nav-drawer branch.
                let style;
                try { style = getComputedStyle(el); } catch (e) { return; }
                if (style.visibility === 'hidden' || style.opacity === '0') return;
                if (style.display === 'none') return;
                let rect;
                try { rect = el.getBoundingClientRect(); } catch (e2) { return; }
                if (rect.width < 1 || rect.height < 1) return;
                navMenuPanelStateHistory.set(el, 'expanded');
                // A fixed/sticky panel is already a drawer/layer root.
                const owner = layerRoots.get(el);
                if (!owner || owner.source === 'navpanel') evaluateAuthoredLayer(el, 'overlay', 'navpanel');
                navMenuPanelOpaqueModified.add(el);
            }
            return;
        }
        if (navState === 'collapsed') {
            // "Don't flicker on one disagreeing sample" — see
            // notePendingRevert's doc comment.
            if (navMenuPanelStateHistory.get(el) === 'expanded') {
                if (notePendingRevert(navMenuPanelPendingCollapse, el, REVERT_CONFIRM_READINGS)) {
                    navMenuPanelStateHistory.set(el, 'collapsed');
                    if (navMenuPanelOpaqueModified.has(el)) revertNavMenuPanelPaint(el);
                }
            } else {
                navMenuPanelStateHistory.set(el, 'collapsed');
                if (navMenuPanelOpaqueModified.has(el)) revertNavMenuPanelPaint(el);
            }
        }
        // 'ambiguous' or null: leave history and any existing paint alone.
    }

    function reopaqueExpandedNavMenuPanels(root, precollected) {
        if (!root || !currentTheme || !H) return;
        const { vh, vw } = passViewport();
        // Re-check prior paints first — they may have closed without being
        // re-visited by the sliced walk this frame.
        Array.from(navMenuPanelOpaqueModified).forEach(el => {
            if (!el || !el.isConnected) {
                navMenuPanelOpaqueModified.delete(el);
                return;
            }
            safeVisit(e => visitNavMenuPanelElement(e, vh, vw), el);
        });
        const elements = precollected || collectElements(root);
        const limit = Math.min(elements.length, WALK_SLICE);
        for (let i = 0; i < limit; i++) {
            safeVisit(e => visitNavMenuPanelElement(e, vh, vw), elements[i]);
        }
    }

    // PERF-2 (Session 21): the query is one native call whose cost is
    // elements x selectors (Amazon's results: 11k x 300, ~540 ms at 4x
    // CPU, the longest Aura task of the load and a 700 ms scroll stall).
    // As pass steps, one selector chunk each, the pass yields between
    // them; the matches are put back in document order before deciding.
    const AUTHORED_OPAQUE_QUERY_CHECKS = 60000;
    function restoreAuthoredChromeOpacity(root) {
        if (!root || !currentTheme || !H || !H.isLikelyNavMenu) return;
        if (isChromeRepaintDisabledForHost()) return;
        const selectors = getAuthoredOpaqueBgSelectors();
        if (!selectors.length) return;
        const scope = root.nodeType === 1 ? root : document.documentElement;
        // Query every authored !important-opaque selector directly — this is
        // a strict superset of the old nav-ish pre-filter (which also
        // required el.matches(selectors[i]) afterward), and catches compact,
        // non-nav-shaped surfaces (a stat card, a "Sign in" pill, a
        // selected-tab highlight) the old candidate list could never reach
        // no matter what el.matches() found, since they were never queried
        // for in the first place. See isLikelyAuthoredSurface below.
        const size = scope.getElementsByTagName('*').length || 1;
        const chunk = Math.max(4, Math.floor(AUTHORED_OPAQUE_QUERY_CHECKS / size));
        if (chunk >= selectors.length) return decideAuthoredOpaque(findAuthoredOpaqueElements(scope, selectors));
        const found = new Set();
        const steps = [];
        for (let i = 0; i < selectors.length; i += chunk) {
            const part = selectors.slice(i, i + chunk);
            steps.push(() => { const m = findAuthoredOpaqueElements(scope, part); for (let k = 0; k < m.length; k++) found.add(m[k]); });
        }
        steps.push(() => decideAuthoredOpaque(Array.from(found).sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1)));
        return steps;
    }

    function decideAuthoredOpaque(candidates) {
        if (!currentTheme) return;
        const { vh, vw } = passViewport();
        // A matching !important rule is only a nomination: a later or more
        // specific site rule can still win, and `background: url(...)
        // !important` passes the text filter with a transparent color. The
        // probe (one batch) says what the site actually paints.
        const accepted = [];
        const recheck = [];
        for (let ci = 0; ci < candidates.length && accepted.length <= 200; ci++) {
            const el = candidates[ci];
            if (chromeAuthoredModified.has(el)) {
                if (chromeAuthoredEpoch.get(el) !== sheetEpoch) recheck.push(el);
                continue;
            }
            if (isAdThemingSkipped(el) || isChromePaintHostSkipped(el)) continue;
            if (H.isAmpOverlayChrome && H.isAmpOverlayChrome(el)) continue;
            let style;
            try { style = getComputedStyle(el); } catch (e2) { continue; }
            const parsed = H.parseCssRgb && H.parseCssRgb(style.backgroundColor);
            const currentlyTransparent = !parsed || parsed.a < 0.5;
            if (!currentlyTransparent) continue;
            if (layerPaints.has(el)) continue;
            if (H.isLikelyNavMenu(el, getComputedStyle, { vh, vw })
                || (H.isLikelyAuthoredSurface && H.isLikelyAuthoredSurface(el, getComputedStyle, { vh, vw }))) {
                accepted.push(el);
            }
        }
        // Session 25: one painted under an older sheet or root class is read
        // again; a control that now shows a brand fill is the meaning step's
        // (Slack's header "Get started" turns from white to purple when the
        // page scrolls: <body> takes is-down-scroll).
        const faces = [];
        if (recheck.length) {
            const again = readAuthoredPaint(recheck);
            for (let i = 0; i < recheck.length; i++) {
                const el = recheck[i];
                chromeAuthoredEpoch.set(el, sheetEpoch);
                if (!isChromaticControlPaint(el, again[i])) continue;
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
                chromeAuthoredModified.delete(el);
                faces.push(el);
            }
        }
        if (accepted.length) {
            const paints = readAuthoredPaint(accepted);
            for (let i = 0; i < accepted.length; i++) {
                if (H.classifyAuthoredPaint(paints[i], 'layer') !== 'opaque') continue;
                const el = accepted[i];
                if (isChromaticControlPaint(el, paints[i])) { faces.push(el); continue; }
                // A neutral control's face (Slack's white "Get Started" on
                // its purple hero) takes a face's shade: the overlay color
                // is the page's on a flat theme, and it lost its shape.
                const fill = isControlEl(el) && H.parseCssRgb(paints[i].bg);
                const shade = fill && fill.a >= 0.5 ? neutralFaceShade(el, fill) : null;
                el.style.setProperty('background-color', shade ? 'rgb(' + shade.r + ', ' + shade.g + ', ' + shade.b + ')' : 'var(--aura-overlay)', 'important');
                el.style.setProperty('background-image', 'none', 'important');
                chromeAuthoredModified.add(el);
                chromeAuthoredEpoch.set(el, sheetEpoch);
            }
        }
        const meaning = faces.filter(meaningCandidate);
        if (meaning.length) settleMeaningFills(meaning);
    }
    const chromeAuthoredEpoch = new WeakMap();
    // What an authored paint shows as a fill: its color, or a gradient's
    // first stop (Slack's hero is a purple gradient on a clear section:
    // read by its color alone, the white button on it sat on the page).
    function paintedFill(paint) {
        if (!paint) return null;
        const g = paint.img && paint.img !== 'none' ? H.firstGradientStop(paint.img) : null;
        if (g && g.a >= 0.5) return g;
        return H.parseCssRgb(paint.bg);
    }
    // A link or button whose authored fill is a brand hue: a control's
    // face, not a surface to flatten.
    function isChromaticControlPaint(el, paint) {
        const c = paint && H.parseCssRgb(paint.bg);
        if (!c || c.a < 0.5 || H.isNeutralFill(c)) return false;
        return isControlEl(el);
    }
    function isControlEl(el) {
        try { return el.matches('a[href], button, [role="button"]'); } catch (e) { return false; }
    }

    // 3d. TEXT CONTRAST SAFETY NET — pick black/white against the visible stack.
    // Skipped for split themes so invert (white + difference) is not flattened.
    // Painted aria-hidden copies (Airbnb host stats, currentColor icons) are
    // rewritten; unused stacked Google Images labels are still skipped.
    function visitContrastElement(el, effectiveBgCache) {
        const picked = contrastDecision(el, effectiveBgCache);
        if (picked != null) writeContrastColor(el, picked);
    }

    // First-screen text first (Session 8c, Load-6): the contrast step is a
    // pass's last, after every surface step, so on a big page at phone
    // speed visible text kept the site's dark color for seconds. These
    // steps run at the start of a pass, for elements on the first screen
    // (1.25 viewports), and decide only text sitting straight on the theme
    // background, as contrastAddedNodes does: the steps after this can't
    // change that background, so the final contrast step agrees and
    // nothing changes twice.
    const FIRST_SCREEN_VH = 1.25;
    // G-12 speed (Session 24b): the screens below the first, decided right
    // after it (buttons and text on the theme background within
    // NEAR_SCREENS_VH; borders and rings on the whole page), not at the
    // pass's end. Google's light results kept dark text, Google's blue
    // titles and white rings for 9-15 s at phone speed while the walk ran
    // its surface steps over 3,000 elements; the user scrolled into them.
    const NEAR_SCREENS_VH = 4;
    const NEAR_TEXT_CHUNK = 48;
    const NEAR_BORDER_CHUNK = 400;
    // Set once the first pass has decided the first screen's text (Session
    // 18, AMZ-7): work that can wait (the meaning step's per-frame path)
    // holds off until then.
    let firstScreenReadable = false;
    // fillOf's mark for a descendant inside a box the meaning step owns.
    const MEANING_BOX = { r: 0, g: 0, b: 0, a: 0 };
    const STATUS_CONTROL_SEL = 'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"], summary, select';
    const FIRST_SCREEN_GRID_COLS = 9;
    const FIRST_SCREEN_GRID_ROWS = 18;
    const FIRST_SCREEN_GRID_DEPTH = 3;
    function firstScreenContrastSteps(elements, vh) {
        if (!currentTheme || !H || !H.effectiveBackground || isActiveSplitTheme(currentTheme)) return [];
        const themeBg = H.parseHexColor && H.parseHexColor(currentTheme.background);
        if (!themeBg) return [];
        const onScreen = [];
        const onScreenEmpty = [];
        const near = [];
        const below = [];
        const bottom = vh * FIRST_SCREEN_VH;
        const nearBottom = vh * NEAR_SCREENS_VH;
        const bgCache = new WeakMap();
        const imageCands = [];
        const parsed = document.readyState !== 'loading';
        const decide = el => {
            const picked = contrastDecision(el, bgCache);
            if (picked == null) return;
            const bg = H.effectiveBackground(el, getComputedStyle, currentTheme.background, bgCache);
            if (!bg || bg.r !== themeBg.r || bg.g !== themeBg.g || bg.b !== themeBg.b) return;
            if (!readsOnTranslucent(el, picked)) return;
            writeContrastColor(el, picked);
        };
        return [
            // What's on screen first, by hit-testing (Session 18, AMZ-7):
            // the rect collect below reads every element of the page (11k
            // on Amazon's results: ~4 s at phone speed before any text was
            // decided). A grid of points and the text-holding boxes up to
            // FIRST_SCREEN_GRID_DEPTH above each hit: a few ms.
            () => {
                const vw = passViewport().vw;
                const seen = new Set();
                for (let gy = 0; gy < FIRST_SCREEN_GRID_ROWS; gy++) {
                    for (let gx = 0; gx < FIRST_SCREEN_GRID_COLS; gx++) {
                        let el = null;
                        try { el = document.elementFromPoint((gx + 0.5) * vw / FIRST_SCREEN_GRID_COLS, (gy + 0.5) * vh / FIRST_SCREEN_GRID_ROWS); } catch (e) {}
                        for (let d = 0; el && d < FIRST_SCREEN_GRID_DEPTH && el !== document.body; d++, el = el.parentElement) {
                            if (seen.has(el)) break;
                            seen.add(el);
                            if (!isOwnNode(el) && hasOwnText(el)) safeVisit(decide, el);
                        }
                    }
                }
            },
            // Fixed and sticky layers at the screen's top and bottom edges
            // (Session 22, SEE-1): Apple Music's frosted mini-player was
            // decided by the walk, 13 s after load, and stayed see-through
            // until then. After the grid, whose hit tests already paid the
            // page's layout (first, it paid it again: NFL 0.5-0.65 s at 4x).
            () => decideEdgeLayers(),
            {
                items: elements,
                visit(el) {
                    const r = el.getBoundingClientRect();
                    if (!(r.width > 0 && r.height > 0) || r.bottom <= 0) return;
                    if (r.top < bottom) { (el.firstChild ? onScreen : onScreenEmpty).push(el); return; }
                    below.push(el);
                    if (r.top < nearBottom) near.push(el);
                },
            },
            // First-screen scrims and the layers on them (Session 19, GG-1:
            // Google's AI Overview photo showed the site's dark scrim, then
            // its stripped solid band, until the walk's fade and popover
            // steps seconds later): a fade into the page is repainted in
            // the theme with its own stops, and an absolute box over a
            // photo (the band under "Show more") is decided by its paint.
            () => {
                const fades = [], popovers = [];
                for (const el of onScreenEmpty) safeVisit(e => visitFadeElement(e, fades, null), el);
                for (const el of onScreen) {
                    safeVisit(e => visitFadeElement(e, fades, null), el);
                    safeVisit(e => visitPopoverElement(e, vh, passViewport().vw, popovers), el);
                }
                // Element scrims only: a pseudo-element fade's host is a
                // control the walk's button steps decide first.
                const own = fades.filter(f => !f[1]);
                if (own.length) safePass(() => settleFades(own));
                return popovers.length ? [() => { readAuthoredPaint(popovers); }, { items: popovers, visit: decidePopover }] : [];
            },
            // The first screen's photo backgrounds start sampling here, not
            // after the element walk (Session 15, PS-1: PlayStation's bright
            // hero kept its image without the theme scrim for ~9 s while
            // the walk ran). The walk finds them already decided.
            () => [{
                items: onScreen,
                visit(el) { visitBackgroundImageElement(el, vh, passViewport().vw, imageCands); },
            }, () => settleBackgroundImages(imageCands)],
            () => [{
                items: onScreen,
                visit(el) {
                    decide(el);
                    // Its descendants inherit the new color: cached
                    // backgrounds stay valid, but their own decisions
                    // must read it (a style read after a write is one
                    // recalc, paid only where text was fixed).
                },
            }],
            // P-2 (Session 22): the first screen's buttons and icons with
            // its text. On heavy pages the full pass runs 9-15 s or never
            // reaches its button and icon steps (CNN's ☰ still #0c0c0c at
            // 20 s, SWP-2; Amazon's "Sign in securely" in the link blue on
            // its yellow fill, SWP-5). The walk decides them again later.
            // Its fills in the site's own colors and its borders too, after
            // the buttons (gate: Square's black ☰ bars waited 7-20 s for the
            // walk's site-color step; Goal's edition label, Outlook's tab;
            // Census' header rule). No pseudo-elements here: the walk reads
            // them.
            () => {
                const buttons = [], states = [], icons = [], siteColors = [];
                for (const el of onScreen) {
                    safeVisit(e => visitControlElement(e, buttons, states, null), el);
                    visitIconCandidate(el, icons);
                }
                const steps = [];
                if (buttons.length) steps.push(() => settleButtons(buttons));
                if (states.length) steps.push(() => settleStateControls(states));
                if (icons.length) steps.push(() => settleIcons(icons));
                const borders = [];
                steps.push(() => [{
                    items: onScreen,
                    visit(el) { visitSiteColorElement(el, siteColors, true); visitBorderElement(el, borders); },
                }, () => { if (siteColors.length) settleSiteColors(siteColors); }, () => { if (borders.length) settleBorders(borders); }]);
                // Session 25: control faces too (a pill's fill, a search
                // shell, a field shaped by its fill), after the buttons and
                // site colors they defer to. The walk's meaning step comes
                // seconds later on a busy page (Vimeo's pills at 4.5 s of a
                // 2,000-element page), and until then the static sheet
                // has stripped them: bare labels, no shape.
                return steps;
            },
            () => { if (parsed) firstScreenReadable = true; },
            // The screens below: text in chunks (fastContrast writes only text
            // on the theme background, as the first screen does), then their
            // borders and rings in one batch.
            () => {
                const steps = [];
                // Its buttons first, as on the first screen (their labels read
                // on their own fills: Google's AI Overview source chips).
                const buttons = [], states = [];
                for (const el of near) safeVisit(e => visitControlElement(e, buttons, states, null), el);
                if (buttons.length) steps.push(() => settleButtons(buttons));
                if (states.length) steps.push(() => settleStateControls(states));
                // Their scrims too, as on the first screen (G-17: Google's AI
                // Overview fade just below it stayed a dark band on Blush
                // until the walk's fade step, 4-7 s at phone speed).
                // Empty boxes only (a scrim holds nothing): a style read for
                // every element of four screens cost ~200 ms on Google.
                const fades = [], empty = near.filter(el => !el.firstElementChild && !hasOwnText(el));
                steps.push({ items: empty, visit(el) { visitFadeElement(el, fades, null); } }, () => {
                    const own = fades.filter(f => !f[1]);
                    if (own.length) settleFades(own);
                });
                const text = near.filter(el => el.firstChild && hasOwnText(el));
                for (let i = 0; i < text.length; i += NEAR_TEXT_CHUNK) {
                    const chunk = text.slice(i, i + NEAR_TEXT_CHUNK);
                    steps.push(() => { fastContrast(chunk); });
                }
                // The faces below after their text and scrims (each face's
                // own label is decided on its fill by the meaning step):
                // before them, they held Google's AI Overview text ~0.6 s
                // longer after a tab switch at 4x CPU (Session 25).
                steps.push(() => faceSteps(onScreen.concat(onScreenEmpty)));
                steps.push(() => faceSteps(near));
                // Borders and rings are cheap to decide: the whole page below,
                // in chunks so each list stays under the per-list budget.
                for (let i = 0; i < below.length; i += NEAR_BORDER_CHUNK) {
                    const part = below.slice(i, i + NEAR_BORDER_CHUNK), list = [];
                    steps.push({ items: part, visit(el) { visitBorderElement(el, list); } }, () => { if (list.length) settleBorders(list); });
                }
                return steps;
            },
        ];
    }

    // Control faces among `els` (the first screen's, the screens below),
    // decided by the meaning step in chunks. The walk's meaning step skips
    // what this pass decided here (faceDecidedGen).
    const FACE_STEP_MAX = 240;
    const SCROLL_FACES_MAX = 40;
    const faceDecidedGen = new WeakMap();
    function faceSteps(els) {
        const gen = walkGeneration;
        const faces = [];
        for (let i = 0; i < els.length && faces.length < FACE_STEP_MAX; i++) {
            const el = els[i];
            if (faceDecidedGen.get(el) === gen) continue;
            if (!MEANING_TAGS[el.tagName] && !FIELD_FACE_TAGS[el.tagName]) continue;
            safeVisit(e => {
                if (!meaningCandidate(e)) return;
                const box = meaningBox(e);
                if (box && meaningFaceControl(e, box)) faces.push(e);
            }, el);
        }
        const steps = [];
        for (let i = 0; i < faces.length; i += MEANING_STEP_CHUNK) {
            const part = faces.slice(i, i + MEANING_STEP_CHUNK);
            steps.push(() => {
                if (gen !== walkGeneration) return;
                part.forEach(el => faceDecidedGen.set(el, gen));
                settleMeaningFills(part);
            });
        }
        return steps;
    }

    // The pass's contrast step decides first and writes in batches
    // (Session 8c): a write followed by the next element's reads cost a
    // style recalc per write (late-text: 1500 writes, the step that left
    // visible text dark for seconds at phone speed). A queued write's
    // descendants inherit its color, so the queue is written out before
    // one of them is decided; and at the end of every slice (runSteps
    // calls `flush`), so no frame shows a half-applied batch.
    function contrastBatchStep(items, getCache) {
        const queue = [];
        const open = []; // queued elements, in document order, that may still contain what comes next
        function flush() {
            for (let i = 0; i < queue.length; i += 2) {
                try { writeContrastColor(queue[i], queue[i + 1]); } catch (e) {}
            }
            queue.length = 0;
            open.length = 0;
        }
        return {
            items,
            flush,
            visit(el) {
                while (open.length && !open[open.length - 1].contains(el)) open.pop();
                if (open.length) flush();
                const picked = contrastDecision(el, getCache());
                if (picked == null) return;
                queue.push(el, picked);
                open.push(el);
            },
        };
    }

    // Text whose visible color is a forced -webkit-text-fill-color, not
    // its `color` (Session 14, CG-3 on the light theme): inside a dialog,
    // menu or drawer sheet the sheet sets the fill to the theme text on
    // every descendant, so a decision written to `color` alone never
    // showed (ChatGPT's blue "Chat" link: white picked, black shown, 4.41:1).
    // Marked by contrastDecision; a transparent fill (gradient text) is
    // the site's and isn't marked.
    const contrastFillForced = new WeakSet();
    // The sheet's rule that forces the fill on every descendant.
    const SHEET_TEXT_FILL_SCOPE = 'dialog, [popover], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [aria-modal="true"], [data-aura-sheet]';
    function inSheetTextScope(el) {
        try { return !!(el.parentElement && el.parentElement.closest(SHEET_TEXT_FILL_SCOPE)); } catch (e) { return false; }
    }
    const contrastFillWritten = new Set();
    // The contrast step's colors are rules, not inline styles (Session 23
    // gate): a site's state rule mirrored into #aura-state-fills can't
    // outrank an inline !important color decided at rest (Target's and
    // Nike's link blue on the hover shade, GOV.UK's white on its yellow).
    // Two fixed rules, ID-boosted (2,1,0) so they outrank the site's rules
    // as the inline write did, take the color from a custom property set
    // inline on the element; the mirror's three IDs outrank them in the
    // state. Fixed: a rule per color appended to the sheet restyled the
    // whole page for each new color while scrolling (NFL's fast-scroll
    // frames 355 -> 567 ms). Inline where a sheet can't win: in a shadow
    // root (document sheets don't reach it), or over an inline !important
    // color (the site's own, or another step's, which this write replaced
    // in one slot before).
    const INK_ATTR = 'data-aura-ink';
    const INK_FILL_ATTR = 'data-aura-inkf';
    const INK_VARS = { 'data-aura-ink': '--aura-ink-c', 'data-aura-inkf': '--aura-ink-f' };
    const INK_BOOST = ':not(#aura-tk-a):not(#aura-tk-b)';
    // G-13 (Session 24b): an underline authored in the text's own color
    // follows the ink (Google's active tab: text-decoration-color set to
    // the tab's text color, #16171a, stayed dark under the light ink).
    const INK_DECO_ATTR = 'data-aura-inkd';
    const inkDecoration = new WeakSet();
    const inkDecoInline = new WeakSet();
    const INK_CSS = '[' + INK_ATTR + ']' + INK_BOOST + ' { color: var(--aura-ink-c) !important; }\n'
        + '[' + INK_FILL_ATTR + ']' + INK_BOOST + ' { -webkit-text-fill-color: var(--aura-ink-f) !important; }\n'
        + '[' + INK_DECO_ATTR + ']' + INK_BOOST + ' { text-decoration-color: var(--aura-ink-c) !important; }';
    const inkAttrEls = new Set();
    let inkStyleEl = null;
    function inkBySheet(el, prop) {
        if (el.style.getPropertyPriority(prop) === 'important') return false;
        const root = el.getRootNode ? el.getRootNode() : document;
        return root === document;
    }
    // A page whose CSP blocks inline <style> (Mastodon's nonce; the
    // csp-tokens fixture) never applies #aura-ink: inline writes there, as
    // before (CSSOM writes aren't blocked).
    let inkSheetApplies = null;
    function inkSheetReady() {
        if (inkSheetApplies === false) return false;
        if (!inkStyleEl) {
            inkStyleEl = document.createElement('style');
            inkStyleEl.id = 'aura-ink';
            inkStyleEl.textContent = INK_CSS;
        }
        if (!inkStyleEl.isConnected) (document.head || document.documentElement).appendChild(inkStyleEl);
        if (inkSheetApplies === null) {
            try { inkSheetApplies = !!(inkStyleEl.sheet && inkStyleEl.sheet.cssRules.length); } catch (e) { inkSheetApplies = false; }
        }
        return inkSheetApplies;
    }
    function setInk(el, attr, prop, picked) {
        if (!inkBySheet(el, prop) || !inkSheetReady()) {
            dropInk(el, attr);
            el.style.setProperty(prop, picked, 'important');
            return;
        }
        if (el.style.getPropertyValue(INK_VARS[attr]) !== picked) el.style.setProperty(INK_VARS[attr], picked);
        if (!el.hasAttribute(attr)) el.setAttribute(attr, '');
        inkAttrEls.add(el);
    }
    function inkOf(el, attr) {
        return el.hasAttribute(attr) ? el.style.getPropertyValue(INK_VARS[attr]) : '';
    }
    function dropInk(el, attr) {
        if (el.hasAttribute(attr)) el.removeAttribute(attr);
        el.style.removeProperty(INK_VARS[attr]);
    }
    // Lifts the contrast step's color (rule and inline) from el.
    function clearInk(el, fill) {
        dropInk(el, INK_ATTR);
        if (el.hasAttribute(LINK_INK_ATTR)) el.removeAttribute(LINK_INK_ATTR);
        if (el.hasAttribute(INK_DECO_ATTR)) el.removeAttribute(INK_DECO_ATTR);
        if (inkDecoInline.has(el)) { el.style.removeProperty('text-decoration-color'); inkDecoInline.delete(el); }
        el.style.removeProperty('color');
        if (fill) {
            dropInk(el, INK_FILL_ATTR);
            el.style.removeProperty('-webkit-text-fill-color');
        }
    }
    function writeContrastColor(el, picked) {
        // A late text-color fix snaps instead of fading through the site's
        // own `transition: color` (Walmart: 24 elements): the old color
        // animating into the new one read as a flash (X-11). Transitions
        // come back next frame, as after a probe.
        if (linkInkPicks.has(el)) {
            if (!el.hasAttribute(LINK_INK_ATTR)) { snapNextWrite(el); el.setAttribute(LINK_INK_ATTR, ''); }
            dropInk(el, INK_ATTR);
            contrastModified.add(el);
            return;
        }
        if (el.hasAttribute(LINK_INK_ATTR)) el.removeAttribute(LINK_INK_ATTR);
        if (inkOf(el, INK_ATTR) !== picked && el.style.getPropertyValue('color') !== picked) snapNextWrite(el);
        setInk(el, INK_ATTR, 'color', picked);
        if (inkDecoration.has(el)) {
            if (el.hasAttribute(INK_ATTR)) { if (!el.hasAttribute(INK_DECO_ATTR)) el.setAttribute(INK_DECO_ATTR, ''); }
            else { el.style.setProperty('text-decoration-color', picked, 'important'); inkDecoInline.add(el); }
        }
        // A fill color written earlier is rewritten with it, forced now or
        // not: a stale one wins over `color` (white text left on a light
        // card after a meaning fill gave way to a layer's, Session 17).
        if (contrastFillForced.has(el) || contrastFillWritten.has(el)) {
            setInk(el, INK_FILL_ATTR, '-webkit-text-fill-color', picked);
            contrastFillWritten.add(el);
        }
        contrastModified.add(el);
    }

    // Read-only half of the contrast pass: the color to write, or null.
    // contrastAddedNodes decides a whole batch before writing any of it.
    // Per-pass cache for H.isStackedDuplicateLabel (parent -> child text
    // counts); reset with the effective-background cache.
    let duplicateLabelCache = new WeakMap();

    // Text in nodes the site just added (hydration, infinite scroll,
    // streamed answers) is fixed here, in the observer callback before the
    // next frame, instead of at the next pass's contrast step. Only text
    // that sits straight on the theme background is decided: under an
    // authored surface the pass's bright/shell steps may still change the
    // background, so that text waits for the pass (one change, not two).
    // Off until the first full-document pass has collected its elements:
    // everything parsed before then is in that pass, and running here on
    // every parser batch of a cache-applied load forced style recalcs of
    // the half-built page (a 25-30 ms task). Off, too, while the document
    // is still parsing (Session 8c): a pass started mid-parse turned it
    // on, and each parser chunk then forced a style recalc and layout of
    // the growing page (GitHub: 30 of them in one 500 ms task); the end of
    // parsing restarts the full pass, first-screen text first
    // (watchParseEnd).
    //
    // A batch bigger than that (Session 14, LT-1: a page of result cards
    // loaded while scrolling, Amazon 375-3217 elements, Airbnb rows of
    // 500+) used to wait for the pass, and a pass already running had
    // collected its elements before the insert: the cards kept the site's
    // dark text for 1-2 s on the phone. Now what's on or near the screen is
    // decided in the next animation frame, before it paints, within
    // ADDED_CONTRAST_SYNC_MS, and the rest (cards below the fold, which
    // scroll in next) in slices right after, each within SLICE_BUDGET_MS,
    // newest batch first. On dark themes the light-surface step runs on
    // the added nodes first (AM-5). Small batches are decided here, as
    // before, within the same budget. A node appended together with its
    // container counts once.
    const FAST_CONTRAST_MAX_ELEMENTS = 300;
    const ADDED_CONTRAST_MAX = 8000;
    const ADDED_CONTRAST_SYNC_MS = 12;
    const ADDED_CONTRAST_NEAR_VH = 1.5;
    let fullPassCollected = false;
    let fullPassCollectedAt = 0;
    // Session 26 (FL-1): while parsing, the fast paths run only in the
    // parse frame (runParseFrame), on what the parser added near the screen.
    let parseFrameDeciding = false;
    function parseHeld() { return document.readyState === 'loading' && !parseFrameDeciding; }
    let addedQueue = [];
    let addedContrastTimer = 0;
    function contrastAddedNodes(records) {
        if (!fullPassCollected || parseHeld() || !currentTheme || !H || !H.effectiveBackground || isUserTyping() || isActiveSplitTheme(currentTheme)) return;
        const els = H.collectAddedElements
            ? H.collectAddedElements(records, node => !node.isConnected || isOwnNode(node), ADDED_CONTRAST_MAX)
            : null;
        if (!els) return;
        // In a heavy page's frame (runHeavyRecords) every batch takes the
        // budgeted path below, on screen first: deciding a small batch in
        // full there made the frame itself long (Airbnb's flick at 4x CPU).
        if (els.length <= FAST_CONTRAST_MAX_ELEMENTS && (!inHeavyFrame || heavyFrameIdle)) {
            // The text is decided here in full, as before; the light-surface
            // step within the budget, which starts after the first read has
            // laid out the new nodes (that read alone used the budget up on
            // Amazon). Surfaces left are cleared from the queue, and their
            // text decided again after.
            if (!els.length) return;
            void els[0].getBoundingClientRect();
            // FL-1 parse frame: only the text inside a surface this frame
            // turned dark (it would stand dark on dark); text on the theme
            // background waits for the parse-end pass, as before. Deciding
            // all of it each frame of a long parse cost Google's page
            // ~0.5 s more at 4x, and the pass decides it again.
            const preLit = parseFrameDeciding ? new Set(els.filter(e => brightModified.has(e))) : null;
            const lit = brightAdded(els, performance.now() + ADDED_CONTRAST_SYNC_MS / 2);
            if (preLit) {
                const lit2 = els.filter(e => brightModified.has(e) && !preLit.has(e));
                if (lit2.length) fastContrast(els.filter(e => lit2.some(c => c === e || c.contains(e))));
            } else fastContrast(els);
            if (lit < els.length) queueAddedContrast(els.slice(lit), els.filter(hasOwnText), []);
            return;
        }
        // A big batch is decided in the next animation frame, before its
        // style and layout: the first read lays out the new cards, which
        // forced at the end of the site's task made that task long
        // (80 ms at phone speed) and was wasted when the site changed
        // the page again before the frame. In the frame it is the
        // frame's own layout, on the DOM that frame paints.
        for (let i = 0; i < els.length; i++) addedBigBatch.push(els[i]);
        // Already in a frame (a heavy page's records, runHeavyRecords): now.
        if (inHeavyFrame) decideAddedBatch();
        else if (!addedBigFrame) addedBigFrame = requestAnimationFrame(() => safePass(decideAddedBatch));
    }

    let addedBigBatch = [];
    let addedBigFrame = 0;
    function decideAddedBatch() {
        addedBigFrame = 0;
        const seen = new Set();
        const els = addedBigBatch.filter(el => el.isConnected && !seen.has(el) && seen.add(el));
        addedBigBatch = [];
        if (!els.length || !currentTheme || isUserTyping() || isActiveSplitTheme(currentTheme)) return;
        const split = H.splitAddedByViewport(els, el => el.getBoundingClientRect(), layoutViewport().vh || 800, ADDED_CONTRAST_NEAR_VH, hasOwnText);
        // SCR-2 (Session 20): what lands on the screen is decided first, in
        // this frame, scrolling or not: Amazon appends its next results at
        // the end of the page after the scroll has stopped, and the near
        // and below-screen nodes (the cards' wrappers among them) used up
        // the frame before any on-screen text, which then waited in the
        // slice queue behind the pass. Light surfaces and icon controls
        // first: text on a card that clears is decided on the theme, as
        // the pass decides it (one change, not two). An on-screen batch
        // gets the scroll frame's budget; what's left on or near the
        // screen goes on in the next frames (pullAddedOnScreen).
        const screen = split.now.slice(0, split.screen);
        const nearNow = split.now.slice(split.screen);
        const deadline = performance.now() + (screen.length ? SCROLL_FRAME_BUDGET_MS : ADDED_CONTRAST_SYNC_MS);
        const lit = brightAdded(screen, deadline);
        const screenText = screen.filter(hasOwnText);
        const done = lit < screen.length ? 0 : fastContrast(screenText, deadline);
        const screenLeft = screenText.slice(done);
        // Text left from any batch goes ahead of the wrappers left. What's
        // on or near the screen is at the front of each list, already
        // split here (pullAddedOnScreen reads no rects for it).
        const nearText = nearNow.filter(hasOwnText), screenOther = screen.filter(el => !hasOwnText(el)), nearOther = nearNow.filter(el => !hasOwnText(el));
        queueAddedContrast(screen.slice(lit).concat(nearNow, split.later),
            screenLeft.concat(nearText, split.later.slice(0, split.laterText)),
            screenOther.concat(nearOther, split.later.slice(split.laterText)),
            { bright: screen.length - lit + nearNow.length, text: screenLeft.length + nearText.length, other: screenOther.length + nearOther.length });
        if (screen.length || nearNow.length) scheduleScrollAhead();
    }

    function hasOwnText(el) {
        for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.data.trim()) return true;
        return false;
    }

    // AM-5 (Session 14): the pass's light-surface step for added nodes, on
    // dark themes. A late card's white button (Amazon's "See options", a
    // white `span.a-button` around a link) kept its fill, under the
    // theme's link color, until a pass reached it: seconds on a page that
    // mutates as much as Amazon's. Returns how many were visited.
    // Session 20 (AMZ-8): and their floating icon controls, on any theme.
    // Amazon's "More like this" pill (a white 32 px circle over each
    // product photo) was painted only by a pass; the sheet strips it, so
    // in the cards Amazon appends at the end of the results it showed the
    // photo through for as long as a pass took to reach it (93 of 93 after
    // 18 s, live), and its theme-colored label sat on the photo once it
    // expanded. Decided here, in the same frame and before the text.
    const addedIconTried = new WeakSet();
    function isActionableMarkup(el) {
        const tag = el.tagName;
        if (tag === 'A' || tag === 'BUTTON') return true;
        const role = el.getAttribute('role');
        return role === 'button' || role === 'link';
    }
    function brightAdded(els, deadline) {
        if (!els.length) return els.length;
        const dark = !H.isThemeBackgroundLight(currentTheme.background || '#121212');
        const { vh, vw } = passViewport();
        const cards = new WeakMap();
        const icons = [];
        // Icon controls by their markup (a link, a button, role button or
        // link: no style read for the rest), each once, all before the
        // light-surface writes: read after a write, a box read forces a
        // layout, and reading every node's style cost the added path 4x on
        // Amazon-shaped cards. A control that is one only by its cursor is
        // left to the pass.
        for (let k = 0; k < els.length; k++) {
            const el = els[k];
            if (addedIconTried.has(el) || !isActionableMarkup(el)) continue;
            addedIconTried.add(el);
            safeVisit(e => visitFloatingIconControlElement(e, vh, vw, icons), el);
        }
        let i = 0;
        if (dark) {
            for (; i < els.length; i++) {
                if (deadline && (i & 15) === 15 && performance.now() >= deadline) break;
                safeVisit(el => visitBrightElement(el, vh, vw, cards), els[i]);
            }
        } else i = els.length;
        if (icons.length) {
            safePass(() => readAuthoredPaint(icons));
            for (let k = 0; k < icons.length; k++) safeVisit(el => evaluateAuthoredLayer(el, 'overlay', 'icon'), icons[k]);
        }
        discardOwnMutationRecords();
        return i;
    }

    // One entry per batch. Every batch's light surfaces and text, newest
    // batch first, go before any batch's wrappers: on a feed the newest is
    // where the page is being scrolled to (LT-1 at phone speed: a page of
    // cards prefetched three screens down waited behind the last batch's
    // wrappers and was scrolled into view still dark), and an older
    // batch's text must not wait behind a newer batch's wrappers (Amazon:
    // 246 text elements behind 1,916 wrappers).
    function queueAddedContrast(bright, text, other, near) {
        if (!bright.length && !text.length && !other.length) return;
        addedQueue.push({ bright, text, other, near: near || null, at: near ? window.scrollY : 0 });
        if (!addedContrastTimer) addedContrastTimer = setTimeout(addedContrastSlice, 0);
    }

    // SCR-1 (Session 19): a fast flick on a big feed scrolled content into
    // view before its turn: Amazon's results kept the site's dark text for
    // ~2 s at phone speed (the pass, in 8 ms slices, was still on its
    // surface steps), and queued added batches kept their insert-time
    // order. While either has work left, a scroll schedules one step in
    // the next animation frame, before it paints, within
    // SCROLL_FRAME_BUDGET_MS: queued added nodes on or near the screen
    // move to the front of their batch and are decided first (surfaces,
    // then text, then wrappers); then the text the pass hasn't reached,
    // found by hit-testing as the first-screen step does and widened to
    // the card around each hit. Like the first-screen step, only text on
    // the theme background is written, so the pass agrees later. Never
    // while typing; no style read in the scroll listener.
    // Above the slice budget on purpose: during a flick, one longer frame
    // is better than a screen of the site's text (Amazon at 4x CPU: a
    // text decision is ~0.2 ms, a screen of results ~250 of them).
    const SCROLL_FRAME_BUDGET_MS = 24;
    const SCROLL_BLOCK_MAX_VH = 0.75;
    const SCROLL_RECT_MAX = 3000;
    const SCROLL_GRID_COLS = 3;
    const SCROLL_GRID_ROWS = 8;
    // Text gets at least this long in a frame the hit-tests used up.
    const SCROLL_TEXT_MIN_MS = 4;
    let scrollAheadFrame = 0;
    let scrollAheadGen = -1;
    let scrollAheadDone = new WeakSet();
    let scrollAheadBlocks = new WeakSet();
    let scrollAheadCarry = [];
    function scheduleScrollAhead() {
        if (scrollAheadFrame || !currentTheme || !fullPassCollected || (!walkSliceTimer && !addedQueue.length)) return;
        scrollAheadFrame = requestAnimationFrame(() => { scrollAheadFrame = 0; safePass(decideScrollAhead); });
    }

    // The hit-test search for text the pass hasn't reached runs for a
    // scroll (and its own leftovers), not for an added batch's frames.
    let scrollAheadScrolled = false;
    let lastScrollAt = -1e9;
    const SCROLL_IDLE_MS = 150;
    function onScrollAhead() {
        scrollAheadScrolled = true;
        lastScrollAt = performance.now();
        scheduleScrollAhead();
    }
    function isUserScrolling() {
        return performance.now() - lastScrollAt < SCROLL_IDLE_MS;
    }

    function decideScrollAhead() {
        const scrolled = scrollAheadScrolled;
        scrollAheadScrolled = false;
        if (!currentTheme || !H || !H.effectiveBackground || isUserTyping() || isActiveSplitTheme(currentTheme)) return;
        const deadline = performance.now() + SCROLL_FRAME_BUDGET_MS;
        const { vh, vw } = passViewport();
        // Added nodes on or near the screen not done in this frame go on
        // in the next one, scrolling or not (SCR-2).
        const left = addedQueue.length ? pullAddedOnScreen(vh, deadline) : false;
        if (walkSliceTimer && (scrolled || scrollAheadCarry.length) && performance.now() < deadline) decideScreenText(vh, vw, deadline);
        discardOwnMutationRecords();
        if (left) scheduleScrollAhead();
    }

    // Returns whether work on or near the screen is left. On screen first,
    // then near: each tier's light surfaces, then its text (text waits
    // for the surfaces it may sit on, not for those further down), then
    // the wrappers (SCR-2: on-screen text left from a batch's first frame
    // waited behind every near card's surfaces).
    // G-15 (Session 24b): each batch is split once per scroll position.
    // Split again every frame, after the last frame's writes, each rect
    // read forced a layout of the page: on Google's results at 4x CPU,
    // 3,000 reads a frame for ~1.2 s after load (tab switches took
    // seconds to read). The split is kept as a count of the elements on
    // or near the screen at the front of each list; the slices take from
    // the front too, so it can only overcount (some far ones go early).
    const ADDED_SPLIT_MOVE_VH = 0.25;
    function pullAddedOnScreen(vh, deadline) {
        let reads = 0, left = false;
        const y = window.scrollY;
        const tierOf = el => {
            if (++reads > SCROLL_RECT_MAX) return 2;
            const r = el.getBoundingClientRect();
            if (!(r.width > 0 || r.height > 0)) return 2;
            if (r.bottom > 0 && r.top < vh) return 0;
            return r.bottom > -vh * 0.5 && r.top < vh * ADDED_CONTRAST_NEAR_VH ? 1 : 2;
        };
        for (let k = addedQueue.length - 1; k >= 0; k--) {
            const b = addedQueue[k];
            const parts = {};
            const fresh = b.near && Math.abs(y - b.at) < vh * ADDED_SPLIT_MOVE_VH;
            if (fresh && !b.near.bright && !b.near.text && !b.near.other) continue;
            for (const key of ['bright', 'text', 'other']) {
                const p = [[], [], []];
                if (fresh) {
                    const n = Math.min(b.near[key], b[key].length);
                    for (let i = 0; i < b[key].length; i++) if (b[key][i].isConnected) p[i < n ? 0 : 2].push(b[key][i]);
                } else {
                    for (const el of b[key]) if (el.isConnected) p[tierOf(el)].push(el);
                }
                parts[key] = p;
            }
            const run = (key, tier) => {
                const list = parts[key][tier];
                if (!list.length) return true;
                if (performance.now() >= deadline) { left = true; return false; }
                const done = key === 'bright' ? brightAdded(list, deadline) : fastContrast(list, deadline);
                parts[key][tier] = list.slice(done);
                if (done < list.length) { left = true; return false; }
                return true;
            };
            for (const tier of [0, 1]) if (run('bright', tier)) run('text', tier);
            run('other', 0);
            run('other', 1);
            b.near = {};
            for (const key of ['bright', 'text', 'other']) {
                b[key] = parts[key][0].concat(parts[key][1], parts[key][2]);
                b.near[key] = parts[key][0].length + parts[key][1].length;
            }
            if (!fresh) b.at = y;
        }
        addedQueue = addedQueue.filter(b => b.bright.length || b.text.length || b.other.length);
        return left;
    }

    // PERF-1 (Session 20): cards this pass generation has walked, newest
    // last. A grid point inside one isn't hit-tested again: on Amazon at
    // 4x CPU, 148 of 184 scroll frames hit-tested the whole grid (~1 ms a
    // point) and found nothing new.
    let scrollAheadKnown = [];
    const SCROLL_KNOWN_MAX = 80;
    function decideScreenText(vh, vw, deadline) {
        if (scrollAheadGen !== walkGeneration) { scrollAheadGen = walkGeneration; scrollAheadDone = new WeakSet(); scrollAheadBlocks = new WeakSet(); scrollAheadCarry = []; scrollAheadKnown = []; }
        const text = [], blocks = new Set(), seen = new Set();
        const take = el => { if (!scrollAheadDone.has(el) && !isOwnNode(el) && hasOwnText(el)) { scrollAheadDone.add(el); text.push(el); } };
        // A sparse grid: a hit-test costs ~1 ms on an 11k-element page at
        // phone speed, so points inside a card already found, this frame
        // or before, are skipped.
        const found = [];
        for (const b of scrollAheadKnown) {
            if (!b.isConnected) continue;
            const r = b.getBoundingClientRect();
            if (r.bottom > 0 && r.top < vh) found.push(r);
        }
        for (let gy = 0; gy < SCROLL_GRID_ROWS; gy++) {
            for (let gx = 0; gx < SCROLL_GRID_COLS; gx++) {
                const x = (gx + 0.5) * vw / SCROLL_GRID_COLS, y = (gy + 0.5) * vh / SCROLL_GRID_ROWS;
                if (found.some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) continue;
                let el = null;
                try { el = document.elementFromPoint(x, y); } catch (e) {}
                if (!el || seen.has(el) || el === document.body || el === document.documentElement) continue;
                seen.add(el);
                let block = el;
                for (let d = 0; d < 8; d++) {
                    if (d < FIRST_SCREEN_GRID_DEPTH) take(block);
                    const up = block.parentElement;
                    if (!up || up === document.body || up.getBoundingClientRect().height > vh * SCROLL_BLOCK_MAX_VH) break;
                    block = up;
                }
                if (!blocks.has(block)) { blocks.add(block); found.push(block.getBoundingClientRect()); }
            }
        }
        // Text a frame left over, if still on or near the screen, goes
        // before the cards' text; each card is walked once.
        const carried = [];
        for (const el of scrollAheadCarry) {
            const r = el.isConnected ? el.getBoundingClientRect() : null;
            if (r && r.bottom > -vh * 0.5 && r.top < vh * ADDED_CONTRAST_NEAR_VH) carried.push(el);
            else scrollAheadDone.delete(el);
        }
        text.push(...carried);
        // G-12 (Session 24b): each new block's borders and rings too (the
        // sticky header Google reveals on scroll kept its white ring and
        // rows until the pass ended).
        // Session 25: and its control faces (pills, shells, fields shaped
        // by their fill), which the walk may not reach on a heavy page.
        const borders = [], faces = [];
        const gen = walkGeneration;
        const face = el => {
            if (faces.length >= SCROLL_FACES_MAX || faceDecidedGen.get(el) === gen || meaningPaints.has(el)) return;
            if (!MEANING_TAGS[el.tagName] && !FIELD_FACE_TAGS[el.tagName]) return;
            if (!meaningCandidate(el)) return;
            const box = meaningBox(el);
            if (box && meaningFaceControl(el, box)) faces.push(el);
        };
        for (const block of blocks) {
            if (scrollAheadBlocks.has(block)) continue;
            scrollAheadBlocks.add(block);
            const all = block.getElementsByTagName('*');
            visitBorderElement(block, borders);
            safeVisit(face, block);
            let i = 0;
            for (; i < all.length && text.length < 1500; i++) { take(all[i]); visitBorderElement(all[i], borders); safeVisit(face, all[i]); }
            if (i === all.length) {
                scrollAheadKnown.push(block);
                if (scrollAheadKnown.length > SCROLL_KNOWN_MAX) scrollAheadKnown.shift();
            }
        }
        if (borders.length) settleBorders(borders);
        if (faces.length) {
            faces.forEach(el => faceDecidedGen.set(el, gen));
            settleMeaningFills(faces);
        }
        // On-screen text first; the rest of a card (below the fold) after.
        const onScreen = [], below = [];
        for (const el of text) { const r = el.getBoundingClientRect(); (r.bottom > 0 && r.top < vh ? onScreen : below).push(el); }
        text.length = 0;
        text.push(...onScreen, ...below);
        const done = fastContrast(text, Math.max(deadline, performance.now() + SCROLL_TEXT_MIN_MS));
        // Left over: the next frame, even when the scroll has stopped.
        scrollAheadCarry = text.slice(done);
        if (scrollAheadCarry.length) scheduleScrollAhead();
    }

    // Never while typing: what's left waits for the pass, as before.
    function addedContrastSlice() {
        addedContrastTimer = 0;
        if (!currentTheme || isUserTyping() || isActiveSplitTheme(currentTheme)) { addedQueue = []; return; }
        const deadline = performance.now() + SLICE_BUDGET_MS;
        while (performance.now() < deadline) {
            let b = null;
            for (let i = addedQueue.length - 1; i >= 0 && !b; i--) if (addedQueue[i].bright.length || addedQueue[i].text.length) b = addedQueue[i];
            if (b) {
                if (b.bright.length) {
                    const list = b.bright.filter(el => el.isConnected);
                    const lit = safePass(() => brightAdded(list, deadline));
                    b.bright = lit == null ? [] : list.slice(lit);
                    if (b.bright.length) break;
                    continue;
                }
                const list = b.text.filter(el => el.isConnected);
                const done = safePass(() => fastContrast(list, deadline));
                b.text = done == null ? [] : list.slice(done);
                if (b.text.length) break;
                continue;
            }
            for (let i = addedQueue.length - 1; i >= 0 && !b; i--) if (addedQueue[i].other.length) b = addedQueue[i];
            if (!b) break;
            const list = b.other.filter(el => el.isConnected);
            const done = safePass(() => fastContrast(list, deadline));
            b.other = done == null ? [] : list.slice(done);
            if (b.other.length) break;
        }
        addedQueue = addedQueue.filter(b => b.bright.length || b.text.length || b.other.length);
        if (addedQueue.length) addedContrastTimer = setTimeout(addedContrastSlice, 0);
    }

    // Buttons in nodes the site just added are settled here too, before
    // the next frame (X-11, Walmart's ☰ drawer: its rows are full-width
    // `button.bg-white` and a white pill; the sheet turned their text light
    // at once while their fill waited up to 300 ms for the pass, so the
    // drawer opened with white bars and unreadable text). Same gates as
    // the added-text path; a bounded count, so a feed of cards with a
    // button each still waits for the pass.
    const FAST_BUTTON_MAX = 24;
    // In the parse frame (FL-1) the batch is what the parser added on or
    // near the screen, not a feed: Best Buy's result cards (large white
    // <button>s) came 30 to a frame and all waited for the pass (~3 s
    // white at 4x). There the first PARSE_BUTTON_MAX in document order
    // (the top of the screen first) are decided and the rest wait.
    const PARSE_BUTTON_MAX = 80;
    const BUTTON_STATE_ATTRS = { class: 1, 'data-state': 1, 'aria-pressed': 1, 'aria-checked': 1, 'aria-selected': 1, 'aria-current': 1, 'aria-expanded': 1 };
    function settleAddedButtons(records) {
        if (!fullPassCollected || parseHeld() || !currentTheme || !H || isUserTyping()) return;
        const buttons = [];
        for (let r = 0; r < records.length; r++) {
            const rec = records[r];
            // A state flip on a button the step decided (Session 18:
            // Wordle's key turning "absent", a vote turning pressed): its
            // fill is the new state's, decided again in the same frame.
            if (rec.type === 'attributes') {
                const t = rec.target;
                if (BUTTON_STATE_ATTRS[rec.attributeName] && buttonPaints.has(t) && buttons.indexOf(t) < 0) {
                    if (buttons.length >= FAST_BUTTON_MAX) return;
                    buttons.push(t);
                }
                continue;
            }
            if (rec.type !== 'childList') continue;
            for (let n = 0; n < rec.addedNodes.length; n++) {
                const node = rec.addedNodes[n];
                if (node.nodeType !== 1 || !node.isConnected || isOwnNode(node)) continue;
                if (parseFrameDeciding && buttons.length >= PARSE_BUTTON_MAX) break;
                if (isButtonLikeElement(node) && buttons.indexOf(node) < 0) buttons.push(node);
                let inner;
                try { inner = node.querySelectorAll(NESTED_BUTTON_SELECTOR); } catch (e) { continue; }
                if (parseFrameDeciding) {
                    for (let k = 0; k < inner.length && buttons.length < PARSE_BUTTON_MAX; k++) if (buttons.indexOf(inner[k]) < 0) buttons.push(inner[k]);
                    if (buttons.length >= PARSE_BUTTON_MAX) break;
                    continue;
                }
                if (buttons.length + inner.length > FAST_BUTTON_MAX) return;
                for (let k = 0; k < inner.length; k++) buttons.push(inner[k]);
            }
        }
        if (!buttons.length) return;
        // A see-through button that covers the screen is a scrim (ChatGPT's
        // menu backdrop, 35 % opacity), not a control face: in the parse
        // frame it keeps the scrim rule's paint. Painted as a face first,
        // it showed a gray (#373737 on screen) for 200-300 ms before the
        // pass's. An opaque one (GitHub's white backdrop) is decided here.
        if (parseFrameDeciding) {
            const vp = passViewport();
            const big = vp.vw * vp.vh * 0.4;
            for (let i = buttons.length - 1; i >= 0; i--) {
                let r, cs;
                try { r = buttons[i].getBoundingClientRect(); cs = getComputedStyle(buttons[i]); } catch (e) { continue; }
                if (r.width * r.height < big) continue;
                const fill = H.parseCssRgb ? H.parseCssRgb(cs.backgroundColor) : null;
                if (parseFloat(cs.opacity) < 0.95 || (fill && fill.a != null && fill.a < 0.95)) buttons.splice(i, 1);
            }
            if (!buttons.length) return;
        }
        settleButtons(buttons);
        discardOwnMutationRecords();
    }

    // A surface revealed inside a tracked layer by a class or state flip
    // (display:none → block, `hidden` removed) is decided here too, before
    // the next frame (Session 12, CG-2: ChatGPT's composer footer reveals
    // a black band at hydration that stayed black for 100-300 ms until the
    // pass, a visible flash at phone speed). Not for `style` records:
    // animation libraries write those every frame. Bounded per batch: a
    // hydration batch flips classes in every bar at once, so the first
    // roots are decided and the rest wait for the pass.
    const FAST_REVEAL_ATTRS = { class: 1, hidden: 1, open: 1, 'data-state': 1, 'aria-hidden': 1, 'aria-expanded': 1 };
    const FAST_REVEAL_MAX_ROOTS = 8;
    function settleRevealedLayers(records) {
        if (!layerRoots.size || !fullPassCollected || parseHeld() || !currentTheme || !H || isUserTyping() || isChromeRepaintDisabledForHost()) return;
        const roots = new Set();
        const seen = new Set();
        for (let i = 0; i < records.length && roots.size < FAST_REVEAL_MAX_ROOTS; i++) {
            const rec = records[i];
            if (rec.type !== 'attributes' || !FAST_REVEAL_ATTRS[rec.attributeName] || isOwnNode(rec.target)) continue;
            for (let node = rec.target, d = 0; node && d < 40; d++) {
                if (seen.has(node)) break;
                seen.add(node);
                if (layerRoots.has(node)) { roots.add(node); break; }
                node = node.parentNode || node.host;
            }
        }
        if (!roots.size) return;
        roots.forEach(root => {
            const entry = layerRoots.get(root);
            entry.dirty = true;
            entry.pass = -1;
        });
        recheckLayerRoots(roots);
        discardOwnMutationRecords();
    }

    // A fixed or sticky layer that isn't tracked yet, inserted or revealed
    // by a class or state flip, is decided here too, before its first frame
    // (Session 15, AM-6). The sheet strips its fill the moment it exists, and
    // only the pass's element walk finds fixed layers: on a busy page that
    // took seconds, so Amazon's ☰ drawer, built on the first open, slid in
    // with no fill and no scrim. The node and two levels below it are
    // checked (a drawer's container, its canvas and backdrop), bounded per
    // batch; never while typing.
    const FAST_FIXED_SCAN_MAX = 32;
    // 8 (Session 16): a portal opened a sheet, a dialog and an alert in one
    // batch (five layers); the fifth waited for the pass.
    const FAST_FIXED_MAX_ROOTS = 8;
    // Collected in the callback without a style read; decided in the next
    // animation frame, before it paints. A read in the callback forced the
    // style of everything the site had just changed inside the site's task
    // (Amazon at phone speed: up to 760 ms); in the frame it's the frame's
    // own style work.
    let fixedRevealStarts = [];
    let fixedRevealFrame = 0;
    // A fixed layer the rule declined (not a layer root) is decided again
    // only when its own classes or state change (Amazon flips classes near
    // its sticky bars all the time).
    const fixedRevealDecided = new WeakMap();
    // Its key: the probe key, and whether it's hidden (Session 22: Zoom's
    // drawer opens by aria-hidden alone; decided once while closed, it
    // waited for a pass, see-through under the menu for up to 2 s).
    function revealKey(el) {
        let key = probeKey(el);
        try {
            const ah = el.getAttribute('aria-hidden');
            if (ah !== null) key += '|aria-hidden=' + ah;
            if (el.hasAttribute('hidden')) key += '|hidden';
        } catch (e) {}
        return key;
    }
    const STACKED_HOST_DEPTH = 3;
    const FAST_FIXED_STARTS_MAX = 256;
    const FIXED_UP_DEPTH = 12;
    function stackedLayerHost(el, seen) {
        for (let n = el && el.parentElement, d = 0; n && d < STACKED_HOST_DEPTH; n = n.parentElement, d++) {
            if (n === document.body || n === document.documentElement || seen.has(n)) return null;
            seen.add(n);
            let cs;
            try { cs = getComputedStyle(n); } catch (e) { return null; }
            if (cs.position === 'fixed' || cs.position === 'sticky') return null;
            if (cs.position !== 'absolute') continue;
            if (!(parseInt(cs.zIndex, 10) > 0)) {
                let r = null;
                try { r = n.getBoundingClientRect(); } catch (e) {}
                if (!r || !isHungStackedSheet(n, cs, r)) return null;
            }
            // Decided this pass with other children: its new one is judged.
            const entry = layerRoots.get(n);
            if (entry) entry.pass = 0;
            return n;
        }
        return null;
    }
    // A layer still opening (Session 22: Archive.org's ☰ menu, in the
    // frame its class changes, is a 0 px clip box with the panel 220 px
    // above it, sliding down; HuffPost's toaster slides up from below the
    // screen for 1.2 s) is decided again when its transitions end. Twice
    // at most per box: a carousel's slides animate forever.
    const REVEAL_ANIM_RECHECKS = 2;
    const revealAnimWaits = new WeakMap();
    function recheckAfterAnimations(el) {
        const n = revealAnimWaits.get(el) || 0;
        if (n < 0 || n >= REVEAL_ANIM_RECHECKS || typeof el.getAnimations !== 'function') return;
        let anims;
        try { anims = el.getAnimations({ subtree: true }); } catch (e) { return; }
        anims = anims.filter(a => a.playState === 'running' && !(a.effect && a.effect.getTiming().iterations === Infinity));
        if (!anims.length) return;
        revealAnimWaits.set(el, -1);
        Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => requestAnimationFrame(() => {
            revealAnimWaits.set(el, n + 1);
            if (!el.isConnected || !currentTheme) return;
            const entry = layerRoots.get(el);
            if (entry) entry.pass = 0;
            safePass(() => { decideFoundLayer(el); discardOwnMutationRecords(); });
        }));
    }
    // early: a shadow root's own content (Session 25: LA Times' meter
    // dialog renders into its component before the first full pass on a
    // heavy page is collected, and stayed see-through until it was).
    function settleRevealedFixedLayers(records, early) {
        if ((!fullPassCollected && !early) || parseHeld() || !currentTheme || !H || isUserTyping() || isChromeRepaintDisabledForHost()) return;
        for (let r = 0; r < records.length && fixedRevealStarts.length < FAST_FIXED_STARTS_MAX; r++) {
            const rec = records[r];
            if (rec.type === 'attributes') {
                if (FAST_REVEAL_ATTRS[rec.attributeName] && rec.target.nodeType === 1 && !isOwnNode(rec.target)) fixedRevealStarts.push(rec.target);
                continue;
            }
            if (rec.type !== 'childList') continue;
            for (let n = 0; n < rec.addedNodes.length && fixedRevealStarts.length < FAST_FIXED_STARTS_MAX; n++) {
                const node = rec.addedNodes[n];
                if (node.nodeType === 1 && !isOwnNode(node)) fixedRevealStarts.push(node);
            }
        }
        if (fixedRevealStarts.length && !fixedRevealFrame) fixedRevealFrame = requestAnimationFrame(() => safePass(decideRevealedFixedLayers));
    }

    // Fixed and sticky layers at the screen's top and bottom edges (Session
    // 22, SEE-1): each edge point's hit is followed up to its layer, which
    // is decided by the layer rule. The first-screen steps' first step
    // (a hit test forces layout: not in the observer's frames).
    function decideEdgeLayers() {
        if (!currentTheme || !H) return;
        const { vh, vw } = passViewport();
        const inset = Math.min(48, vh / 8);
        const layers = new Set();
        for (const y of [2, inset, vh - inset, vh - 2]) {
            for (const fx of [0.1, 0.5, 0.9]) {
                let el = null;
                try { el = document.elementFromPoint(vw * fx, y); } catch (e) {}
                for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
                    if (layers.has(el)) break;
                    const pos = getComputedStyle(el).position;
                    if (pos === 'fixed' || pos === 'sticky') { layers.add(el); break; }
                }
            }
        }
        layers.forEach(el => { if (!isOwnNode(el)) safeVisit(e => visitStickyElement(e, vh, vw, null), el); });
    }

    function decideRevealedFixedLayers() {
        fixedRevealFrame = 0;
        const starts = fixedRevealStarts;
        fixedRevealStarts = [];
        if (!currentTheme || isUserTyping()) return;

        const seen = new Set();
        const found = [];
        // A box dropped into a stacked absolute layer that was there
        // already (WD-5: a toast into Wordle's empty toaster) is decided
        // with that layer: up to STACKED_HOST_DEPTH ancestors are looked at.
        for (let i = 0; i < starts.length && i < FAST_FIXED_SCAN_MAX && found.length < FAST_FIXED_MAX_ROOTS; i++) {
            const host = stackedLayerHost(starts[i], seen);
            if (host) found.push(host);
        }
        // Up from each start too (Session 22, TB-1 / SEE-1): content added
        // into a fixed box nothing tracks yet (an anchor ad's frame filling
        // its footer, a player swapped into its bar) decides that box.
        const upSeen = new Set();
        for (let i = 0; i < starts.length && i < FAST_FIXED_SCAN_MAX && found.length < FAST_FIXED_MAX_ROOTS; i++) {
            for (let n = starts[i].parentElement, d = 0; n && d < FIXED_UP_DEPTH && n !== document.body && n !== document.documentElement; n = n.parentElement, d++) {
                if (upSeen.has(n) || layerRoots.has(n)) break;
                upSeen.add(n);
                let pos;
                try { pos = getComputedStyle(n).position; } catch (e) { break; }
                if (pos === 'fixed' || pos === 'sticky') {
                    if (fixedRevealDecided.get(n) !== revealKey(n) && found.indexOf(n) < 0) found.push(n);
                    break;
                }
            }
        }
        // Every start is read (Session 22: Apple Music swaps its player
        // bar in with a few hundred hydration nodes; the scan's 32 ran out
        // first); below them, FAST_FIXED_SCAN_MAX nodes more. In the frame,
        // after its recalc, a position read is cheap.
        let level = starts;
        let budget = starts.length + FAST_FIXED_SCAN_MAX;
        for (let depth = 0; depth <= 2 && level.length && seen.size < budget && found.length < FAST_FIXED_MAX_ROOTS; depth++) {
            const next = [];
            for (let i = 0; i < level.length && seen.size < budget && found.length < FAST_FIXED_MAX_ROOTS; i++) {
                const el = level[i];
                if (seen.has(el) || !el.isConnected) continue;
                seen.add(el);
                if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]) continue;
                if (!layerRoots.has(el) && fixedRevealDecided.get(el) !== revealKey(el)) {
                    let cs;
                    try { cs = getComputedStyle(el); } catch (e) { continue; }
                    if (cs.position === 'fixed' || cs.position === 'sticky') found.push(el);
                    // A covering absolute sheet too (Session 16, LH-2).
                    // Or one stacked by its header (Session 22, TIME, Archive.org).
                    else if (cs.position === 'absolute') {
                        let r = null;
                        try { r = el.getBoundingClientRect(); } catch (e) {}
                        if (r && (isCoveringAbsoluteSheet(cs, r) || isHungStackedSheet(el, cs, r))) found.push(el);
                        else if (r && r.height < POPOVER_MIN_HEIGHT) recheckAfterAnimations(el);
                    }
                }
                if (depth < 2) {
                    for (let k = 0; k < el.children.length; k++) next.push(el.children[k]);
                    // Session 25: and into an open shadow root. LA Times'
                    // modality-custom-element is added with its root built
                    // and filled at once: the fixed frame and its dialog
                    // inside showed see-through for 2.7 s (4x CPU) until
                    // a pass's sticky step reached them.
                    const sr = el.shadowRoot;
                    if (sr) for (let k = 0; k < sr.children.length; k++) next.push(sr.children[k]);
                }
            }
            level = next;
        }
        if (!found.length) return;
        for (let i = 0; i < found.length; i++) {
            decideFoundLayer(found[i]);
            recheckAfterAnimations(found[i]);
        }
        discardOwnMutationRecords();
    }

    function decideFoundLayer(el) {
        const { vh, vw } = passViewport();
        safeVisit(el => {
            const pos = getComputedStyle(el).position;
            // A fixed card (Session 22, HuffPost's campaign toaster, shown
            // by a class) is the overlay walk's, which only passes ran: it
            // slid in stripped and was painted 2.7 s later.
            if (pos === 'fixed' && isLikelyModalCardCached(el, null, vh, vw)) { visitOverlayModalWalk(el, vh, vw, new Set(), null); return; }
            if (pos !== 'absolute') { visitStickyElement(el, vh, vw); return; }
            const pops = [];
            visitPopoverElement(el, vh, vw, pops);
            pops.forEach(decidePopover);
        }, el);
        fixedRevealDecided.set(el, revealKey(el));
    }

    // C5b (Session 13): fades and masks that appear late are decided in the
    // observer callback, before the next frame, like settleRevealedLayers.
    // A-6: Airbnb's carousel inserts its left arrow (a button whose
    // ::before is the edge fade) when the row scrolls right; it showed
    // white for < 1 s until the pass. R-5: Reddit's "more replies" rows
    // load while scrolling, their ::before connector mask in Reddit's page
    // color until the pass. Added nodes (and class/hidden flips) are walked
    // with the fade and mask visitors, bounded per batch; never while
    // typing, never for `style` records.
    const FAST_SURFACE_MAX = 160;
    const FAST_SURFACE_ATTRS = { class: 1, hidden: 1 };
    function settleAddedSurfaces(records) {
        if (!fullPassCollected || parseHeld() || !currentTheme || !H || isUserTyping()) return;
        const els = [];
        const seen = new Set();
        const take = el => {
            if (els.length >= FAST_SURFACE_MAX || seen.has(el)) return;
            seen.add(el);
            els.push(el);
        };
        for (let r = 0; r < records.length && els.length < FAST_SURFACE_MAX; r++) {
            const rec = records[r];
            if (rec.type === 'attributes') {
                if (!FAST_SURFACE_ATTRS[rec.attributeName] || isOwnNode(rec.target) || rec.target.nodeType !== 1) continue;
                take(rec.target);
                continue;
            }
            if (rec.type !== 'childList') continue;
            for (let n = 0; n < rec.addedNodes.length && els.length < FAST_SURFACE_MAX; n++) {
                const node = rec.addedNodes[n];
                if (node.nodeType !== 1 || !node.isConnected || isOwnNode(node)) continue;
                take(node);
                const inner = node.getElementsByTagName('*');
                // A whole feed page is the pass's job.
                if (inner.length > FAST_SURFACE_MAX) return;
                for (let k = 0; k < inner.length; k++) take(inner[k]);
            }
        }
        if (!els.length) return;
        const fades = [];
        const pseudoMasks = [];
        const masks = [];
        // BL-2 (Session 23): a light divider in an added section (Toast's
        // checkout `.separator`, a 4 px #f7f7f7 border) is decided in its
        // batch's frame too, not only by a full pass that a heavy page may
        // not finish. So are the section's fields.
        const borders = [];
        const fields = [];
        const siteColors = [];
        for (let i = 0; i < els.length; i++) {
            safeVisit(el => visitFadeElement(el, fades, pseudoMasks), els[i]);
            safeVisit(el => visitMaskElement(el, masks), els[i]);
            safeVisit(el => visitBorderElement(el, borders), els[i]);
            if (els[i].matches && els[i].matches(FIELD_FILL_SELECTOR)) fields.push(els[i]);
            safeVisit(el => visitSiteColorElement(el, siteColors, true), els[i]);
        }
        if (borders.length) settleBorders(borders);
        if (fields.length) settleFieldFills(fields);
        if (siteColors.length) settleSiteColors(siteColors);
        if (!fades.length && !pseudoMasks.length && !masks.length) { if (borders.length || fields.length || siteColors.length) discardOwnMutationRecords(); return; }
        if (masks.length) settleMasks(masks);
        if (fades.length) settleFades(fades);
        if (pseudoMasks.length) settlePseudoMasks(pseudoMasks);
        discardOwnMutationRecords();
    }

    // C5b (Session 13, AM-1): a text field's own popup, decided when the
    // field gains focus, before the first keystroke. Amazon's suggestions
    // (#suggestions2: absolute, z-index 21000, authored white) sit in the
    // search form from load at 0 px tall, so no pass nominated them; they
    // grew on the first keystroke and passes wait while typing, so they
    // stayed see-through for a couple of seconds. The field's form (or
    // search/combobox wrapper) and its aria-controls/aria-owns targets
    // are scanned once per focus (bounded); a z-indexed absolute layer
    // that doesn't hold the field and whose authored paint is opaque is
    // decided as a popover now and kept as one.
    const fieldPopups = new WeakSet();
    const FIELD_POPUP_SCAN_MAX = 200;
    const FIELD_POPUP_MAX = 4;
    function preDecideFieldPopups(field) {
        if (!field || field.nodeType !== 1 || !fullPassCollected || !currentTheme || !H || isChromeRepaintDisabledForHost()) return;
        const tag = field.tagName;
        const texty = tag === 'TEXTAREA' || field.isContentEditable || field.getAttribute('role') === 'combobox'
            || (tag === 'INPUT' && /^(text|search|email|url|tel|)$/i.test(field.getAttribute('type') || ''));
        if (!texty) return;
        const scopes = [];
        const wrap = field.closest('form, [role="search"], [role="combobox"]');
        if (wrap && wrap !== document.body) scopes.push(wrap);
        ['aria-controls', 'aria-owns'].forEach(a => {
            const ids = (field.getAttribute(a) || '').split(/\s+/).filter(Boolean);
            ids.forEach(id => { const t = document.getElementById(id); if (t) scopes.push(t); });
        });
        const cands = [];
        let scanned = 0;
        for (let s = 0; s < scopes.length && cands.length < FIELD_POPUP_MAX; s++) {
            const scope = scopes[s];
            const list = [scope].concat(Array.from(scope.getElementsByTagName('*')).slice(0, FIELD_POPUP_SCAN_MAX - scanned));
            scanned += list.length;
            for (let i = 0; i < list.length && cands.length < FIELD_POPUP_MAX; i++) {
                const el = list[i];
                if (el === field || el.contains(field) || fieldPopups.has(el) || (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName])) continue;
                let cs;
                try { cs = getComputedStyle(el); } catch (e) { continue; }
                if ((cs.position !== 'absolute' && cs.position !== 'fixed') || cs.zIndex === 'auto' || cs.display === 'none') continue;
                cands.push(el);
            }
            if (scanned >= FIELD_POPUP_SCAN_MAX) break;
        }
        // The field's own bar, opened over the header (Session 22, Google
        // News: its search <form>, absolute and white, is laid over the
        // "News" logo when the field opens; stripped, the logo read
        // through the typed text). It holds the field, so it isn't a
        // popup above; laid over another element's text, it's a layer.
        const bar = field.parentElement && field.parentElement.closest('form, [role="search"]');
        if (bar && bar !== document.body && !fieldPopups.has(bar) && cands.length < FIELD_POPUP_MAX && laidOverOtherText(bar)) cands.push(bar);
        if (!cands.length) return;
        const paints = readAuthoredPaint(cands);
        for (let i = 0; i < cands.length; i++) {
            if (H.classifyAuthoredPaint(paints[i], 'overlay') !== 'opaque') continue;
            fieldPopups.add(cands[i]);
            evaluateAuthoredLayer(cands[i], 'overlay', 'popover');
        }
        discardOwnMutationRecords();
    }

    const LAID_OVER_SCAN_MAX = 200;
    function laidOverOtherText(el) {
        let cs, r;
        try { cs = getComputedStyle(el); r = el.getBoundingClientRect(); } catch (e) { return false; }
        if ((cs.position !== 'absolute' && cs.position !== 'fixed') || r.width < 1 || r.height < 1) return false;
        const scope = el.offsetParent || el.parentElement;
        if (!scope) return false;
        const all = scope.getElementsByTagName('*');
        for (let i = 0; i < all.length && i < LAID_OVER_SCAN_MAX; i++) {
            const n = all[i];
            if (el.contains(n) || n.contains(el)) continue;
            let own = false;
            for (let c = n.firstChild; c && !own; c = c.nextSibling) own = c.nodeType === 3 && c.data.trim() !== '';
            if (!own) continue;
            let t;
            try { t = n.getBoundingClientRect(); } catch (e) { continue; }
            if (t.width && t.height && t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top) return true;
        }
        return false;
    }

    // C9 icon contrast (Session 17; SW-3's navy X, RMP-3's close X and
    // password eye, the S16 corpus's dark icons on CNN, Target, IKEA ...).
    // A visible inline <svg> of 48 px or less painted in one color (the
    // detector's definition) that reads under 3:1 on what it sits on, as
    // themed, gets a color that reads (H.iconColorFix): the svg's `color`
    // (currentColor icons) and its shapes' fill / stroke where they were
    // that color. Multi-color marks (logos) keep theirs. Last step of the
    // pass, after every fill is settled; re-decided each pass.
    const ICON_PASS_MAX = 300;
    const ICON_SHAPES = 'path, circle, rect, polygon, polyline, line, ellipse, use';
    const iconPaints = new Map(); // svg -> [[el, prop], ...]
    function releaseIconPaint(svg) {
        const list = iconPaints.get(svg);
        iconPaints.delete(svg);
        if (!list) return;
        list.forEach(([el, prop]) => { try { el.style.removeProperty(prop); } catch (e) {} });
    }
    function revertIconPaints() {
        Array.from(iconPaints.keys()).forEach(releaseIconPaint);
    }
    function visitIconCandidate(el, out) {
        if (out.length < ICON_PASS_MAX && el.tagName === 'svg' && !(el.parentElement && el.parentElement.closest('svg'))) out.push(el);
    }
    function settleIcons(svgs) {
        if (!svgs.length || !currentTheme || !H || !H.iconColorFix || isActiveSplitTheme(currentTheme)) return;
        const { vh, vw } = passViewport();
        const themeText = currentTheme.text || '#FFFFFF';
        const bgCache = new WeakMap();
        const writes = [];
        for (let i = 0; i < svgs.length; i++) {
            const svg = svgs[i];
            if (!svg.isConnected) { iconPaints.delete(svg); continue; }
            if (iconPaints.has(svg)) releaseIconPaint(svg);
            let r;
            try { r = svg.getBoundingClientRect(); } catch (e) { continue; }
            if (r.width < 8 || r.height < 8 || r.width > 48 || r.height > 48 || r.bottom <= -vh || r.top >= vh * 2 || r.right <= 0 || r.left >= vw) continue;
            const shapes = Array.prototype.slice.call(svg.querySelectorAll(ICON_SHAPES), 0, 12);
            if (!shapes.length) continue;
            let col = null;
            const keys = new Set();
            const painted = [];
            for (let k = 0; k < shapes.length; k++) {
                let scs;
                try { scs = getComputedStyle(shapes[k]); } catch (e) { continue; }
                if (scs.display === 'none' || scs.visibility !== 'visible') continue;
                const f = H.parseCssRgb(scs.fill);
                const st = H.parseCssRgb(scs.stroke);
                const c = f && f.a > 0.1 ? f : (st && st.a > 0.1 ? st : null);
                if (!c) continue;
                keys.add(c.r + ',' + c.g + ',' + c.b);
                col = c;
                painted.push([shapes[k], f && f.a > 0.1, st && st.a > 0.1]);
            }
            if (!col || keys.size > 1) continue;
            let cs;
            try { cs = getComputedStyle(svg); } catch (e) { continue; }
            if (cs.visibility !== 'visible' || parseFloat(cs.opacity) < 0.1) continue;
            const bg = H.effectiveBackground(svg, getComputedStyle, currentTheme.background, bgCache);
            const fix = H.iconColorFix(col, bg, themeText);
            if (!fix) continue;
            writes.push([svg, 'rgb(' + fix.r + ', ' + fix.g + ', ' + fix.b + ')', painted]);
        }
        for (let i = 0; i < writes.length; i++) {
            const [svg, css, painted] = writes[i];
            const list = [[svg, 'color']];
            svg.style.setProperty('color', css, 'important');
            painted.forEach(([sh, hasFill, hasStroke]) => {
                if (hasFill) { sh.style.setProperty('fill', css, 'important'); list.push([sh, 'fill']); }
                if (hasStroke) { sh.style.setProperty('stroke', css, 'important'); list.push([sh, 'stroke']); }
            });
            iconPaints.set(svg, list);
        }
    }

    // Invariant backstop (Session 17, Dec 11 audit item 1). Every shape
    // above wins a fill back by recognizing a layer; one no step recognizes
    // stays stripped and its text draws over the page (SW-1, LH-1/2,
    // RMP-1). After a pass and in the frame after an insert, a grid of
    // points over the screen is hit-tested: the topmost text at a point,
    // then down the stack to the first fill. Another element's text there
    // first means one layer's text is drawn over another's with nothing
    // between; the covering layer (the nearest positioned ancestor of the
    // top text that doesn't hold the text under it) is decided like any
    // overlay: its own authored paint decides, so a layer the site left
    // clear (its own overlap, decorative type) stays clear. Text over a
    // photo, video or a painted background stops the walk (on purpose).
    // Within BACKSTOP_BUDGET_MS per run; the grid resumes where it left off.
    const BACKSTOP_ENABLED = true;
    const BACKSTOP_BUDGET_MS = 4;
    // A row about every two text lines: a covering panel (a menu, a
    // sheet, a suggestion list) spans several, so it is hit; a sweep runs
    // over a few frames. 4 x 30 cost twice as much for the same corpus
    // catches.
    const BACKSTOP_COLS = 3;
    const BACKSTOP_ROWS = 20;
    const BACKSTOP_STACK_MAX = 16;
    let backstopFrame = 0;
    let backstopNext = 0;
    // Grid points left in the current sweep (0: none under way). A sweep
    // spread over frames continues until all its points are done, then
    // stops; a new trigger starts a new one.
    let backstopLeft = 0;
    const BACKSTOP_MEDIA = { IMG: 1, VIDEO: 1, CANVAS: 1, PICTURE: 1, IFRAME: 1 };
    // A page that inserts all the time (tickers, ads, hydration) gets a
    // sweep at most every BACKSTOP_GAP_MS; the one after the gap still
    // runs. At 120 ms a busy page swept all the time (Session 17 A/B:
    // +0.4 s Aura time per load on the Google fixtures).
    const BACKSTOP_GAP_MS = 1000;
    // A sweep that finds nothing doubles the gap, up to BACKSTOP_GAP_MAX_MS;
    // a find or a tap or scroll (what opens a menu or a popup) sets it back.
    // Airbnb and Amazon insert for the whole load and the sweeps found
    // nothing there: +0.4 s Aura time per load at a flat 1 s (a
    // hit-tested point costs about 1 ms on a 13,000-element page). Inserts
    // still trigger one: a layer that arrives after the last pass (Booking,
    // Home Depot, weather.com in the corpus) is found by nothing else.
    const BACKSTOP_GAP_MAX_MS = 8000;
    let backstopGap = BACKSTOP_GAP_MS;
    let backstopFound = false;
    function resetBackstopGap() { backstopGap = BACKSTOP_GAP_MS; }
    let backstopLastAt = -Infinity;
    // A layer is decided once: its own authored paint gives the same
    // answer on every sweep, and a site that left it clear kept it out of
    // layerRoots, so each sweep re-decided it (Airbnb: +0.9 s per load).
    // Later class / style flips reach it through the observer paths.
    const backstopDecided = new WeakSet();
    let backstopGapTimer = 0;
    function scheduleBackstop() {
        // After the first readable screen (AMZ-7): a pass during parsing
        // ends long before the page's text is decided.
        if (!BACKSTOP_ENABLED || backstopFrame || backstopGapTimer || !currentTheme || !fullPassCollected || !firstScreenReadable) return;
        const wait = backstopLastAt + backstopGap - performance.now();
        if (wait > 0) { backstopGapTimer = setTimeout(() => { backstopGapTimer = 0; scheduleBackstop(); }, wait); return; }
        backstopFrame = requestAnimationFrame(() => { backstopFrame = 0; backstopLastAt = performance.now(); safePass(runBackstop); });
    }
    function continueBackstop() {
        if (backstopFrame || !backstopLeft) return;
        backstopFrame = requestAnimationFrame(() => { backstopFrame = 0; safePass(runBackstop); });
    }
    function ownTextAt(el, x, y) {
        let n = 0;
        for (let c = el.firstChild; c && n < 6; c = c.nextSibling) {
            if (c.nodeType !== 3 || !c.data.trim()) continue;
            n++;
            const range = document.createRange();
            range.selectNodeContents(c);
            const rects = range.getClientRects();
            for (let i = 0; i < rects.length; i++) {
                const r = rects[i];
                if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
            }
        }
        return false;
    }
    function paintsUnder(el) {
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return true; }
        const c = H.parseCssRgb(cs.backgroundColor);
        return (!!c && c.a >= 0.5) || (cs.backgroundImage && cs.backgroundImage !== 'none');
    }
    function backstopLayerFor(topEl, under) {
        let n = topEl;
        for (let d = 0; n && d < 14 && n !== document.body && n !== document.documentElement; d++, n = n.parentElement) {
            if (n.contains(under)) return null;
            let pos = '';
            try { pos = getComputedStyle(n).position; } catch (e) { return null; }
            // Sticky bars are the sticky step's; a layer some step already
            // decided (or one inside it) is that step's (re-deciding a
            // header as an overlay released its paint: Session 17 A/B).
            if (pos === 'sticky' || layerRoots.has(n) || layerPaints.has(n)) return null;
            if (pos === 'absolute' || pos === 'fixed') return n;
        }
        return null;
    }
    function runBackstop() {
        if (!currentTheme || !document.elementsFromPoint) return;
        // Not between keystrokes: once typing pauses.
        if (isUserTyping()) {
            if (!backstopGapTimer) backstopGapTimer = setTimeout(() => { backstopGapTimer = 0; scheduleBackstop(); }, TYPING_WINDOW_MS);
            return;
        }
        const { vh, vw } = passViewport();
        const total = BACKSTOP_COLS * BACKSTOP_ROWS;
        if (!backstopLeft) { backstopLeft = total; backstopFound = false; }
        const t0 = performance.now();
        const layers = new Set();
        let k = 0;
        for (; k < backstopLeft && performance.now() - t0 < BACKSTOP_BUDGET_MS; k++) {
            const idx = (backstopNext + k) % total;
            const x = ((idx % BACKSTOP_COLS) + 1) * vw / (BACKSTOP_COLS + 1);
            const y = (Math.floor(idx / BACKSTOP_COLS) + 0.5) * vh / BACKSTOP_ROWS;
            let stack;
            try { stack = document.elementsFromPoint(x, y); } catch (e) { return; }
            let top = -1;
            for (let i = 0; i < stack.length && i < BACKSTOP_STACK_MAX; i++) {
                if (BACKSTOP_MEDIA[stack[i].tagName]) break;
                if (ownTextAt(stack[i], x, y)) { top = i; break; }
                // A box with a fill over any text below hides it.
                if (paintsUnder(stack[i])) break;
            }
            if (top < 0) continue;
            const topEl = stack[top];
            if (isOwnNode(topEl) || (topEl.closest && topEl.closest('[aria-hidden="true"]'))) continue;
            for (let j = top + 1; j < stack.length && j < top + BACKSTOP_STACK_MAX; j++) {
                const u = stack[j];
                if (u === document.body || u === document.documentElement) break;
                // The text's own block: its fill or photo is what it sits on.
                if (u.contains(topEl)) { if (paintsUnder(u)) break; continue; }
                // Another branch under it: its text, or a photo under a
                // floating layer's text (RMP-1: suggestions over the hero).
                const photo = BACKSTOP_MEDIA[u.tagName] || /url\(/.test(getComputedStyle(u).backgroundImage || '');
                if (photo || ownTextAt(u, x, y)) {
                    const layer = backstopLayerFor(topEl, u);
                    if (layer && !layerPaints.has(layer)) layers.add(layer);
                    break;
                }
                if (paintsUnder(u)) break;
            }
        }
        backstopNext = (backstopNext + Math.max(k, 1)) % total;
        backstopLeft = Math.max(0, backstopLeft - Math.max(k, 1));
        if (layers.size) backstopFound = true;
        if (!backstopLeft) backstopGap = backstopFound ? BACKSTOP_GAP_MS : Math.min(backstopGap * 2, BACKSTOP_GAP_MAX_MS);
        continueBackstop();
        if (!layers.size) return;
        layers.forEach(layer => {
            if (layerRoots.has(layer) || backstopDecided.has(layer)) return;
            backstopDecided.add(layer);
            safeVisit(el => evaluateAuthoredLayer(el, 'overlay', 'backstop'), layer);
            layer.setAttribute('data-aura-backstop', '');
        });
        discardOwnMutationRecords();
    }

    // RMP-1 / RMP-2 (Session 17): a field's popup that appears while the
    // user types. ratemyprofessors.com mounts its school suggestions on
    // the first results (~1 s in), outside any form / search / combobox
    // wrapper and with no aria-controls, so the focus scan above has no
    // scope; passes and the other fast paths wait while typing, so the
    // list stayed see-through over the hero and the page's text for as
    // long as the user kept typing. While a text field has focus (typing
    // or not), added and revealed nodes are collected in the observer
    // callback with no style read and, in the next animation frame, an
    // absolute or fixed box (any z-index, mounted anywhere) that drops
    // down from the field or up from it is decided as a popover, painted
    // or not at its root (its inner list may be what paints), and kept as
    // one while it grows. Bounded per frame.
    const TYPING_POPUP_SCAN_MAX = 48;
    const TYPING_POPUP_STARTS_MAX = 64;
    const TYPING_POPUP_DEPTH = 3;
    const TYPING_POPUP_REACH = 120;
    const TYPING_POPUP_ATTRS = { class: 1, hidden: 1, style: 1, open: 1, 'aria-expanded': 1, 'aria-hidden': 1, 'data-state': 1 };
    let typingPopupStarts = [];
    let typingPopupFrame = 0;
    function focusedTextField() {
        const f = document.activeElement;
        if (!f || f === document.body || f.nodeType !== 1) return null;
        const tag = f.tagName;
        const texty = tag === 'TEXTAREA' || f.isContentEditable || f.getAttribute('role') === 'combobox'
            || (tag === 'INPUT' && /^(text|search|email|url|tel|)$/i.test(f.getAttribute('type') || ''));
        return texty ? f : null;
    }
    function settleFieldTypingPopups(records) {
        if (!fullPassCollected || !currentTheme || !H || isChromeRepaintDisabledForHost() || !focusedTextField()) return;
        for (let r = 0; r < records.length && typingPopupStarts.length < TYPING_POPUP_STARTS_MAX; r++) {
            const rec = records[r];
            if (rec.type === 'attributes') {
                if (TYPING_POPUP_ATTRS[rec.attributeName] && rec.target.nodeType === 1 && !isOwnNode(rec.target)) typingPopupStarts.push(rec.target);
                continue;
            }
            if (rec.type !== 'childList') continue;
            for (let n = 0; n < rec.addedNodes.length && typingPopupStarts.length < TYPING_POPUP_STARTS_MAX; n++) {
                const node = rec.addedNodes[n];
                if (node.nodeType === 1 && !isOwnNode(node)) typingPopupStarts.push(node);
            }
        }
        if (typingPopupStarts.length && !typingPopupFrame) typingPopupFrame = requestAnimationFrame(() => safePass(decideFieldTypingPopups));
    }
    // Drops down from the field (starts at its bottom edge, within reach)
    // or up from it, overlapping it across: not a clear button or icon
    // laid inside the field's own box.
    function dropsFromField(r, fr) {
        if (r.width < POPOVER_MIN_WIDTH || r.height < POPOVER_MIN_HEIGHT) return false;
        if (!(r.right > fr.left + 8 && r.left < fr.right - 8)) return false;
        const down = r.top >= fr.bottom - 4 && r.top <= fr.bottom + TYPING_POPUP_REACH;
        const up = r.bottom <= fr.top + 4 && r.bottom >= fr.top - TYPING_POPUP_REACH;
        return down || up;
    }
    function decideFieldTypingPopups() {
        typingPopupFrame = 0;
        const starts = typingPopupStarts;
        typingPopupStarts = [];
        const field = focusedTextField();
        if (!field || !currentTheme) return;
        let fr;
        try { fr = field.getBoundingClientRect(); } catch (e) { return; }
        const seen = new Set();
        const found = [];
        let level = starts;
        for (let depth = 0; depth <= TYPING_POPUP_DEPTH && level.length && seen.size < TYPING_POPUP_SCAN_MAX; depth++) {
            const next = [];
            for (let i = 0; i < level.length && seen.size < TYPING_POPUP_SCAN_MAX; i++) {
                const el = level[i];
                if (seen.has(el) || !el.isConnected || el === field) continue;
                seen.add(el);
                if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]) continue;
                const holds = el.contains(field);
                if (!holds && !fieldPopups.has(el)) {
                    let cs;
                    try { cs = getComputedStyle(el); } catch (e) { continue; }
                    if ((cs.position === 'absolute' || cs.position === 'fixed') && cs.display !== 'none' && cs.visibility !== 'hidden') {
                        let r = null;
                        try { r = el.getBoundingClientRect(); } catch (e) {}
                        // The popup's own root: what's inside it is its list.
                        if (r && dropsFromField(r, fr)) { found.push(el); continue; }
                    }
                } else if (fieldPopups.has(el)) {
                    found.push(el);
                    continue;
                }
                if (depth < TYPING_POPUP_DEPTH) for (let k = 0; k < el.children.length; k++) next.push(el.children[k]);
            }
            level = next;
        }
        if (!found.length) return;
        readAuthoredPaint(found);
        for (let i = 0; i < found.length; i++) {
            const el = found[i];
            fieldPopups.add(el);
            hangingPopovers.add(el);
            safeVisit(decidePopover, el);
        }
        discardOwnMutationRecords();
    }

    // Text in an element that starts a CSS animation (a cookie sheet or
    // toast sliding in): decided as it starts, the same way as added
    // nodes. A first-screen pass can miss it while it's still translated
    // below the screen, leaving its text to the pass's last step (Airbnb's
    // cookie sheet: dark text for up to 3 s, Session 8c).
    function contrastAnimatedSubtree(event) {
        if (!fullPassCollected || !currentTheme || !H || !H.effectiveBackground || isUserTyping() || isActiveSplitTheme(currentTheme)) return;
        const root = event.target;
        if (!root || root.nodeType !== 1 || !root.isConnected || isOwnNode(root)) return;
        // Once a second per element: a pulsing or repeating animation
        // restarts often, a sheet opened again later is decided again.
        const now = performance.now();
        if (now - (animatedContrastAt.get(root) || -Infinity) < 1000) return;
        animatedContrastAt.set(root, now);
        const inner = root.getElementsByTagName('*');
        if (!inner.length || inner.length + 1 > FAST_CONTRAST_MAX_ELEMENTS) return;
        const els = [root];
        for (let k = 0; k < inner.length; k++) els.push(inner[k]);
        // Its buttons first (Session 15, PS-1): a card's fill and its text
        // change in the same task, as for added nodes (settleAddedButtons).
        const buttons = els.filter(isButtonLikeElement);
        if (buttons.length && buttons.length <= FAST_BUTTON_MAX) settleButtons(buttons);
        fastContrast(els);
    }
    const animatedContrastAt = new WeakMap();

    // Decides `els` in order (all of them, or until `deadline`), then
    // writes: a write before the next decision would cost a style recalc
    // per write. Returns how many were decided.
    function fastContrast(els, deadline) {
        if (!els.length) return 0;
        const themeBg = H.parseHexColor && H.parseHexColor(currentTheme.background);
        if (!themeBg) return els.length;
        const bgCache = new WeakMap();
        const dupCache = new WeakMap();
        const out = [];
        let i = 0;
        withAnimatedIndex(() => {
            for (; i < els.length; i++) {
                if (deadline && (i & 15) === 15 && performance.now() >= deadline) break;
                const el = els[i];
                let picked = null;
                try { picked = contrastDecision(el, bgCache, dupCache); } catch (e) {}
                if (picked == null) continue;
                const bg = H.effectiveBackground(el, getComputedStyle, currentTheme.background, bgCache);
                if (!bg || ((bg.r !== themeBg.r || bg.g !== themeBg.g || bg.b !== themeBg.b) && !onSettledButton(el))) continue;
                if (!readsOnTranslucent(el, picked)) continue;
                out.push(el, picked);
            }
        });
        for (let k = 0; k < out.length; k += 2) {
            try { writeContrastColor(out[k], out[k + 1]); } catch (e) {}
        }
        // Our writes must not come back as the next batch.
        if (out.length) discardOwnMutationRecords();
        return i;
    }

    // G-17 (Session 24b): or on a control the button step has painted: its
    // fill is decided, so its text can be. Google's AI Overview source
    // chips (button.vDOt8c, the label span in Google's light gray) had
    // their theme fill from the near-screens step and kept the gray label
    // until the walk's contrast step, ~5 s later at 2x CPU.
    function onSettledButton(el) {
        const b = el.closest && el.closest('button, [role="button"], a[href]');
        return !!b && buttonPaints.has(b);
    }

    // The fast text paths write only on the bare theme. A see-through light
    // card (a white gradient under 0.5 alpha over a blur, PlayStation's
    // support tiles) isn't a fill to effectiveBackground, so it looked bare
    // and its text took the pale theme color seconds before the card was
    // themed (Session 15, PS-1). Text that wouldn't read on that paint
    // keeps the site's color until the card is decided: text never changes
    // before the fill it sits on.
    function readsOnTranslucent(el, picked) {
        return !H.readsOnTranslucentPaint || H.readsOnTranslucentPaint(picked, el, getComputedStyle, currentTheme.background);
    }

    function isOwnNode(node) {
        const id = node.id || '';
        return id.indexOf('aura-') === 0 || node.hasAttribute('data-aura-shadow') || node.hasAttribute('data-aura-iframe');
    }

    // Text whose status hue is its own: not inside a control (there it's a
    // brand color), and not a link's color. A colored span inside a card
    // link (Amazon's home deal tiles wrap the whole column in one <a>)
    // is status text; the link's own color isn't (Session 20, AMZ-9).
    function isStatusPlainText(el, tag, style) {
        if (tag === 'A' || !el.closest || el.closest(STATUS_CONTROL_SEL)) return false;
        const a = el.closest('a');
        if (!a) return true;
        try { return getComputedStyle(a).color !== style.color && !isAnchorInk(a, H.parseCssRgb(style.color)); } catch (e) { return false; }
    }

    // G-12 (Session 24b): text inside a link is link text only when it's in
    // the link's own ink. Google's light results are one <a> around the
    // whole card: the title carries the anchor's color (#1558d6, on a
    // class of its own, so Aura's `a` rule doesn't reach it) and the site
    // name and URL their own grays. Every one took the link color (or the
    // title kept Google's blue as a "status hue"): two link colors per
    // result. The anchor's ink is read as the site authored it (Aura's `a`
    // rules step aside for data-aura-probe), once per anchor and class; a
    // gray anchor (a tab, a nav label) has no link ink.
    const anchorInks = new WeakMap();
    function authoredAnchorInk(a) {
        const key = probeKey(a);
        const known = anchorInks.get(a);
        if (known && known.key === key) return known.color;
        let color = null;
        a.setAttribute('data-aura-notrans', '');
        a.setAttribute('data-aura-probe', '');
        try { color = H.parseCssRgb(getComputedStyle(a).color); } catch (e) {}
        a.removeAttribute('data-aura-probe');
        notransPending.push(a);
        anchorInks.set(a, { key, color });
        return color;
    }
    function isAnchorInk(a, fg) {
        // Link ink is chromatic: a neutral text color never needs the probe.
        if (!fg || !H.isChromaticFill(fg)) return false;
        const ink = authoredAnchorInk(a);
        return !!ink && H.isChromaticFill(ink) && Math.abs(ink.r - fg.r) <= 2 && Math.abs(ink.g - fg.g) <= 2 && Math.abs(ink.b - fg.b) <= 2;
    }
    // Decided as link ink: marked (data-aura-linkink) so the sheet's `a`
    // and `a:visited` descendant rules color it, visited or not; script
    // can't read :visited.
    const linkInkPicks = new WeakSet();
    const LINK_INK_ATTR = 'data-aura-linkink';

    // The same text twice under one parent, one copy for screen readers
    // only (Amazon's prices: span.a-offscreen, absolute at opacity 0, beside
    // the visible aria-hidden copy; elsewhere clipped to 1 px): the
    // visible one isn't a stacked label
    // and is decided (Session 20, SCR-2: a struck "$14.99" kept the
    // site's gray on themed cards).
    function hasScreenReaderTwin(el) {
        const p = el.parentElement;
        if (!p) return false;
        const text = (el.textContent || '').trim();
        for (let k = p.firstElementChild; k; k = k.nextElementSibling) {
            if (k === el || (k.textContent || '').trim() !== text) continue;
            const r = k.getBoundingClientRect();
            if (r.width <= 1 || r.height <= 1 || getComputedStyle(k).opacity === '0') return true;
        }
        return false;
    }

    // FAN-1 (Session 22): copies of a caption count as stacked only when
    // they're drawn in the same place. Fandom's community bar holds the
    // wiki's name twice on separate lines ("Minecraft Wiki" / "MINECRAFT
    // WIKI"); both were skipped and kept the site's dark purple on the
    // themed bar.
    const CONTROL_TEXT_SELECTOR = 'button, a, label, [role="button"], [role="tab"], [role="option"], [role="radio"]';
    function overlapsSameTextSibling(el, rect) {
        const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        const kids = el.parentElement ? el.parentElement.children : [];
        for (let i = 0; i < kids.length; i++) {
            const k = kids[i];
            if (k === el || String(k.textContent || '').replace(/\s+/g, ' ').trim() !== text) continue;
            let r;
            try { r = k.getBoundingClientRect(); } catch (e) { continue; }
            if (r.width < 1 || r.height < 1) continue;
            const ix = Math.min(r.right, rect.right) - Math.max(r.left, rect.left);
            const iy = Math.min(r.bottom, rect.bottom) - Math.max(r.top, rect.top);
            if (ix > 2 && iy > 2) return true;
        }
        return false;
    }

    function contrastDecision(el, effectiveBgCache, dupCache) {
        if (!el || el.nodeType !== 1 || !H || !H.hasPoorContrast || !currentTheme) return null;
        if (isActiveSplitTheme(currentTheme)) return null;
        const tag = el.tagName;
        // BRIGHT_SKIP_TAGS exists to protect native form-control CHROME
        // (the browser's own checkbox/select/OS-rendered appearance) from
        // the bright-surface-clearing pass — but this pass only ever
        // rewrites `color` on text, never a background, and a <button> is
        // just a text label sitting on an (intentionally untouched —
        // buttons are never in layoutTags and are skip-tagged everywhere
        // else too) authored background. Reusing the same list here blinds
        // this pass to exactly the common case where a button's text has no
        // color of its own, inherits Aura's light global text color via
        // normal CSS inheritance, and ends up light-on-light against the
        // button's own background that never changed (confirmed on Gmail's
        // search bar and several other buttons — general, not site-
        // specific). Still skip the rest of BRIGHT_SKIP_TAGS (INPUT/SELECT/
        // TEXTAREA/OPTION and friends): those carry native, OS-rendered, or
        // user-typed content where forcing a color is more likely to look
        // broken than helpful.
        if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[tag] && tag !== 'BUTTON') return null;
        if (buttonPaints.has(el) || buttonTextEls.has(el)) return null;
        if (meaningPaints.has(el)) return null;
        if (typeof el.className === 'string' && /icon/i.test(el.className)) return null;
        let style;
        try { style = getComputedStyle(el); } catch (e) { return null; }
        // A button whose own visible surface comes from a background-image
        // (a solid-color-simulating gradient — a common flat-button
        // technique) rather than backgroundColor is invisible to
        // effectiveBackground below: that helper only ever checks
        // backgroundColor, so it walks straight past this element to
        // whatever ancestor has a real backgroundColor next (often a
        // dialog/sheet already repainted dark by an earlier pass) and
        // judges contrast against THAT instead of the button's own actual
        // surface — dark-ancestor-vs-light-text looks fine, so nothing gets
        // fixed, leaving whatever color a previous pass forced standing
        // (confirmed as the actual cause of a "Save" button rendering
        // illegible light-on-light on reddit.com — general pattern, not
        // site-specific). We can't safely know what color an arbitrary
        // gradient actually renders without sampling, so the safe choice is
        // to leave this element alone entirely rather than guess against
        // the wrong background — matching this codebase's existing
        // philosophy elsewhere of never fighting a site's own styling when
        // a change can't be confirmed to help. Scoped to button-like
        // elements only, matching the reported bug.
        const isButtonLike = tag === 'BUTTON' || (el.getAttribute && el.getAttribute('role') === 'button');
        // Except a fade Aura repainted into the theme (Session 23: AP News'
        // "Read More", a clear-to-white fade with the site's black label,
        // left black on the dark theme): its surface is the theme's.
        if (isButtonLike && H.isGradientBackgroundImage && H.isGradientBackgroundImage(style.backgroundImage)
            && (el.style.getPropertyValue('background-image') || '').indexOf('var(--aura-') < 0) {
            return null;
        }
        // A decorative shape whose visible fill IS its own `color` via
        // `background-color: currentColor` (a common technique for
        // monochrome icon bars — confirmed on github.com's mobile-menu
        // hamburger/close toggle, three <span>s built exactly this way).
        // Rewriting `color` here for text-contrast purposes also silently
        // rewrites the element's entire visible fill, which can — and,
        // depending on the surrounding context at the moment of each
        // re-run, unpredictably will — make the shape blend into its own
        // background instead of fixing anything. Self-stabilizing: once
        // true this stays true on every future re-visit too, since
        // `currentColor` recomputes automatically whenever `color` changes,
        // so there's no stale-cache risk from skipping here.
        const rawColor = H.parseCssRgb(style.color);
        const rawBg = H.parseCssRgb(style.backgroundColor);
        if (rawColor && rawBg
            && rawColor.r === rawBg.r && rawColor.g === rawBg.g && rawColor.b === rawBg.b
            && Math.abs((rawColor.a == null ? 1 : rawColor.a) - (rawBg.a == null ? 1 : rawBg.a)) < 0.01) {
            return null;
        }
        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e2) { return null; }
        if (H.isUnpaintedForContrast && H.isUnpaintedForContrast({
            visibility: style.visibility,
            opacity: style.opacity,
            display: style.display,
            width: rect.width,
            height: rect.height,
        })) return null;
        const fg = H.parseCssRgb(style.color);
        // SM-1 (Session 22): text the site keeps invisible stays so: an
        // inline color here would outrank the #aura-hidden-ink rule.
        if (fg && fg.a < 0.05) return null;
        const bgParsed = pseudoFaceFill(el) || (H.effectiveBackground
            ? H.effectiveBackground(el, getComputedStyle, currentTheme.background, effectiveBgCache)
            : (H.parseHexColor && H.parseHexColor(currentTheme.background)));
        if (!fg || !bgParsed) return null;
        const themeBgParsed = H.parseHexColor(currentTheme.background || '#121212');
        // Session 20 (AMZ-9): a status hue that clears 3:1 but not 4.5:1
        // (Amazon's #CC0C39 "Limited time deal", its white fill stripped,
        // 3.1:1 on a navy theme) is lifted too, its hue kept. Plain text
        // only, as below.
        let statusLift = !H.hasPoorContrast(fg, bgParsed, 3.0) && H.statusTextColor
            && H.hasPoorContrast(fg, bgParsed, 4.5) && isStatusPlainText(el, tag, style)
            ? H.statusTextColor(fg, bgParsed) : null;
        // SWP-6 (Session 22): a control's muted gray label on the theme
        // background (its own surface stripped) is held to 4.5:1, as the
        // C12 control-text check does: the site's gray, 5:1 on its white,
        // read 3.2-3.3:1 on dark (Airbnb, CNN). Lifted with its hue kept
        // (a brand hue too: Airbnb's selected tab red).
        if (!statusLift && H.mutedTextLift && themeBgParsed && !H.hasPoorContrast(fg, bgParsed, 3.0)
            && bgParsed.r === themeBgParsed.r && bgParsed.g === themeBgParsed.g && bgParsed.b === themeBgParsed.b
            && el.closest && el.closest(CONTROL_TEXT_SELECTOR)) {
            statusLift = H.mutedTextLift(fg, bgParsed, 4.5, true);
        }
        // G-12 (Session 24b): inside a link only the link's own ink is link
        // text, decided even when it reads (Google's blue title kept its
        // hue on High contrast); a secondary gray on the theme background
        // is held to 4.5:1 with the theme's muted token (Google's #6c6c6c
        // snippets read 3.2:1 on Dark Mode).
        const anchor = tag === 'A' ? el : (el.closest && el.closest('a'));
        let linkInk = false;
        if (anchor) {
            try { linkInk = anchor === el || getComputedStyle(anchor).color === style.color || isAnchorInk(anchor, fg); } catch (e) {}
        }
        const themeMuted = themeMutedColor(currentTheme);
        const onThemeBg = !!themeBgParsed && bgParsed.r === themeBgParsed.r && bgParsed.g === themeBgParsed.g && bgParsed.b === themeBgParsed.b;
        const linkInkOff = linkInk && anchor !== el && onThemeBg && !el.hasAttribute(LINK_INK_ATTR)
            && getComputedStyle(anchor).color !== style.color;
        // A preset with no muted token lifts the gray to 4.5:1, hue kept.
        const secondaryShort = !linkInk && onThemeBg && H.isSecondaryInk && H.isSecondaryInk(fg) && H.hasPoorContrast(fg, bgParsed, 4.5);
        const mutedShort = secondaryShort && !!themeMuted;
        if (linkInkOff || mutedShort) statusLift = null;
        else if (secondaryShort && !statusLift && H.mutedTextLift && !H.hasPoorContrast(fg, bgParsed, 3.0)) statusLift = H.mutedTextLift(fg, bgParsed, 4.5, true);
        const minRead = controlLabelOnBrand(el, bgParsed) ? 4.5 : 3.0;
        if (!statusLift && !linkInkOff && !mutedShort && !H.hasPoorContrast(fg, bgParsed, minRead)) {
            // Dark text that reads on a fill still fading to the theme
            // (Urban Plates' white store cards) is unreadable once the
            // fade ends: decide it then.
            if (themeBgParsed && H.hasPoorContrast(fg, themeBgParsed, 3.0)
                && (bgParsed.r !== themeBgParsed.r || bgParsed.g !== themeBgParsed.g || bgParsed.b !== themeBgParsed.b)) {
                const wait = runningBackgroundTransitionMs(el);
                if (wait > 0) recheckContrastLater(el, wait);
            }
            return null;
        }
        // Text whose own color is mid-transition reads as neither end
        // (Airbnb's logo fading gray to red read #99475e and took the
        // link color): decide it once the transition ends.
        const colorWait = runningBackgroundTransitionMs(el, COLOR_TRANSITION);
        if (colorWait > 0) { recheckContrastLater(el, colorWait); return null; }
        // Last, for the few elements with poor contrast: it reads the
        // element's and its siblings' text (Session 8c: it ran first, for
        // every element, <head> and <body> included).
        if (H.isStackedDuplicateLabel && H.isStackedDuplicateLabel(el, dupCache || duplicateLabelCache) && !hasScreenReaderTwin(el) && overlapsSameTextSibling(el, rect)) return null;
        const themeText = currentTheme.text || '#ffffff';
        const themeLink = themeLinkColor(currentTheme);
        const preferred = linkInk ? themeLink : (themeMuted && H.isSecondaryInk && H.isSecondaryInk(fg) ? themeMuted : themeText);
        // A status hue (Amazon's green "In Stock", red "Only 2 left") is
        // plain text; inside a control it's a brand color and is themed
        // (Session 18: Urban Plates' green menu buttons, "Ask Target").
        const status = statusLift || (!linkInk && H.statusTextColor && isStatusPlainText(el, tag, style)
            ? H.statusTextColor(fg, bgParsed) : null);
        const picked = status ? 'rgb(' + status.r + ', ' + status.g + ', ' + status.b + ')'
            : H.pickReadableAgainstSurface
            ? H.pickReadableAgainstSurface(bgParsed, preferred, minRead)
            : preferred;
        if (!status && linkInk && anchor !== el && onThemeBg && picked === themeLink) linkInkPicks.add(el);
        else linkInkPicks.delete(el);
        // Text that would be dark on a dark theme is decided against a
        // light fill. When that fill is a site background transition still
        // running (the strip clearing Urban Plates' white store cards,
        // `transition: .3s`), the read is mid-fade: decide once it ends.
        const pickedParsed = H.parseHexColor(picked) || H.parseCssRgb(picked);
        if (pickedParsed && themeBgParsed && H.hasPoorContrast(pickedParsed, themeBgParsed, 3.0)) {
            const wait = runningBackgroundTransitionMs(el);
            if (wait > 0) { recheckContrastLater(el, wait); return null; }
        }
        const fillColor = style.webkitTextFillColor;
        const fillParsed = fillColor && fillColor !== style.color ? H.parseCssRgb(fillColor) : null;
        // In a sheet the fill is forced to the theme text even where it
        // matches `color` (Session 24, BL-3: the drawer's Checkout label
        // went black in `color` and stayed white).
        if ((fillParsed && fillParsed.a > 0) || (fillColor && fillColor === style.color && picked !== fillColor && inSheetTextScope(el))) contrastFillForced.add(el);
        else contrastFillForced.delete(el);
        if (style.textDecorationLine && style.textDecorationLine !== 'none' && style.textDecorationColor === style.color) inkDecoration.add(el);
        else inkDecoration.delete(el);
        return picked;
    }

    // A control's label on a kept brand fill reads at 4.5:1 (Session 24
    // gate: the light preset's link blue on Amazon's yellow "Sign in
    // securely", 3.6:1). Checked only on a chromatic fill.
    function controlLabelOnBrand(el, bg) {
        if (!bg || !H.isChromaticFill || !H.isChromaticFill(bg)) return false;
        try { return !!el.closest(CONTROL_INSIDE_SELECTOR); } catch (e) { return false; }
    }

    // The longest background (or, with `prop`, other) transition still
    // running on el or its ancestors (8 levels), in ms; 0 when none. With
    // `prop`, a finite keyframe animation of it counts too (Airbnb's logo
    // fades in gray to red by keyframes); a repeating one never ends and
    // is decided as it reads.
    const BACKGROUND_TRANSITION = /^background/;
    const COLOR_TRANSITION = /^(color|fill|stroke)$/;
    function animatesProperty(a, re) {
        let t, frames;
        try { t = a.effect.getComputedTiming(); frames = a.effect.getKeyframes(); } catch (e) { return false; }
        if (!(t.endTime < Infinity)) return false;
        for (let i = 0; i < frames.length; i++) {
            for (const k in frames[i]) if (re.test(k)) return true;
        }
        return false;
    }
    // One document-wide read of the running animations for a run of
    // decisions (fastContrast, Session 14): each dark text element walked
    // up to 8 ancestors calling getAnimations() on each, the same ones card
    // after card, most of the cost of deciding a page of result cards
    // (LT-1). Animations of pseudo-elements are left out, as
    // Element.getAnimations() leaves them out.
    let animatedIndex = null;
    const NO_ANIMATIONS = [];
    function withAnimatedIndex(fn) {
        let anims = NO_ANIMATIONS;
        try { anims = document.getAnimations ? document.getAnimations() : NO_ANIMATIONS; } catch (e) {}
        const index = new Map();
        for (let i = 0; i < anims.length; i++) {
            const a = anims[i];
            const fx = a.effect;
            if (a.playState !== 'running' || !fx || !fx.target || fx.pseudoElement) continue;
            let list = index.get(fx.target);
            if (!list) index.set(fx.target, list = []);
            list.push(a);
        }
        animatedIndex = index;
        try { return fn(); } finally { animatedIndex = null; }
    }

    function runningBackgroundTransitionMs(el, prop) {
        const re = prop || BACKGROUND_TRANSITION;
        let longest = 0;
        for (let n = el, d = 0; n && n.nodeType === 1 && d < 8; n = n.parentElement, d++) {
            let anims;
            if (animatedIndex) anims = animatedIndex.get(n) || NO_ANIMATIONS;
            else try { anims = n.getAnimations ? n.getAnimations() : []; } catch (e) { continue; }
            for (let i = 0; i < anims.length; i++) {
                const a = anims[i];
                if (a.playState !== 'running') continue;
                if (a.transitionProperty ? !re.test(a.transitionProperty) : !(prop && a.animationName && animatesProperty(a, re))) continue;
                const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
                const left = t && typeof t.endTime === 'number' && typeof t.localTime === 'number' ? t.endTime - t.localTime : 300;
                if (left > longest) longest = left;
            }
        }
        return Math.min(longest, 1000);
    }
    // The recheck writes its decision as the full pass would: fastContrast
    // only writes text on the bare theme background, and once the fade
    // ends this text sits on a card (Urban Plates' store list kept the
    // site's #4b5563 on the dark sidebar).
    const contrastRechecks = new Set();
    let contrastRecheckTimer = 0;
    function recheckContrastLater(el, wait) {
        contrastRechecks.add(el);
        if (contrastRecheckTimer) return;
        contrastRecheckTimer = setTimeout(() => {
            contrastRecheckTimer = 0;
            const els = Array.from(contrastRechecks).filter(e => e.isConnected);
            contrastRechecks.clear();
            if (!currentTheme || !els.length) return;
            safePass(() => {
                const bgCache = new WeakMap();
                let wrote = false;
                for (let i = 0; i < els.length; i++) {
                    // The timer serves the first fade to end; one still
                    // running waits for its own end.
                    const left = Math.max(runningBackgroundTransitionMs(els[i]), runningBackgroundTransitionMs(els[i], COLOR_TRANSITION));
                    if (left > 0) { recheckContrastLater(els[i], left); continue; }
                    let picked = null;
                    try { picked = contrastDecision(els[i], bgCache); } catch (e) {}
                    if (picked == null) continue;
                    try { writeContrastColor(els[i], picked); wrote = true; } catch (e) {}
                }
                if (wrote) discardOwnMutationRecords();
            });
        }, wait + 34);
    }

    // 3d-ter. BUTTONS AND STATEFUL CONTROLS
    // Buttons keep their own fill; their text is made readable against it
    // (H.buttonPaintDecision). A full-width neutral strip against the theme
    // is painted as a theme surface instead. Checkbox/radio/switch and
    // selected controls show their state with their own fill, which the
    // universal strip leaves alone for them (see stateNot in
    // getFullStyleSheet); H.stateControlDecision maps a neutral one so on
    // and off stay distinct. Light DOM and shadow roots both.
    // button -> { els: [written elements], surface: bool }
    const buttonPaints = new Map();
    // Elements whose text color settleButtons wrote (the button and the
    // descendants it recolored). The contrast step leaves them alone: it
    // judged a GitHub button's spans against a fill read mid-pass and
    // wrote black `color` under settleButtons' white text-fill, turning
    // the icon black (Session 8c).
    const buttonTextEls = new WeakSet();
    // element -> true (inline background written by settleStateControls)
    const stateControlModified = new Set();
    const BUTTON_MAX_PER_PASS = 400;
    const BUTTON_MAX_DESCENDANTS = 20;
    const BUTTON_CONTAINER_DEPTH = 6;
    const BUTTON_DISTINCT_MIN_CONTRAST = 1.15;
    const BUTTON_DISTINCT_MAX_CONTRAST = 1.6;
    const BUTTON_DISTINCT_MAX_MIX = 0.4;
    // How far a former light slab stands apart from what it sits on (C12).
    const SLAB_CONTRAST = 1.3;
    // Buttons whose surface/distinct fill stays on while settleButtons
    // re-decides them (the probe lifts it).
    const buttonFillKept = new Set();
    const STATE_CONTROL_MAX_NODES = 40;
    const STATE_HIGHLIGHT = 'color-mix(in srgb, var(--aura-text) 18%, var(--aura-bg))';
    const STATE_CONTROL_SELECTOR = '[role="checkbox"], [role="radio"], [role="switch"]';

    function isButtonLikeElement(el) {
        const tag = el.tagName;
        if (tag === 'BUTTON') return true;
        if (tag === 'INPUT') {
            const t = (el.getAttribute('type') || '').toLowerCase();
            return t === 'button' || t === 'submit' || t === 'reset';
        }
        return el.getAttribute('role') === 'button';
    }

    const NESTED_BUTTON_SELECTOR = 'button, input[type="button"], input[type="submit"], input[type="reset"], [role="button"]';

    function isStateControlElement(el) {
        const role = el.getAttribute('role');
        if (role === 'checkbox' || role === 'radio' || role === 'switch') return true;
        return el.hasAttribute('aria-checked') || el.getAttribute('aria-selected') === 'true' || isCurrentItem(el);
    }
    // Matches the aria-current values in stateNot.
    function isCurrentItem(el) {
        const v = el.getAttribute('aria-current');
        return v === 'page' || v === 'true' || v === 'location' || v === 'step';
    }

    // Walk visitor: nominates only (cheap attribute reads).
    function visitControlElement(el, buttons, states, slabs) {
        if (!el || el.nodeType !== 1) return;
        if (isButtonLikeElement(el) || buttonPaints.has(el)) {
            if (buttons.length < BUTTON_MAX_PER_PASS) buttons.push(el);
        }
        if (isStateControlElement(el) || stateControlModified.has(el)) states.push(el);
        else if (slabs && slabs.length < SLAB_MAX_PER_PASS && (isSlabControlElement(el) || slabControls.has(el))) slabs.push(el);
    }

    // keepFill: settleButtons re-deciding; the fill stays on (the probe
    // lifts it for the read) and is rewritten only if the decision changes.
    function releaseButtonPaint(btn, keepFill) {
        const entry = buttonPaints.get(btn);
        if (!entry) return;
        // A distinct decision doesn't depend on the text color, so its
        // paint stays on untouched while it's re-decided (lifting and
        // rewriting it every pass restyled every such button).
        if (keepFill && entry.mode === 'distinct') {
            buttonFillKept.add(btn);
            return;
        }
        for (let i = 0; i < entry.els.length; i++) {
            const el = entry.els[i];
            buttonTextEls.delete(el);
            try {
                el.style.removeProperty('color');
                el.style.removeProperty('-webkit-text-fill-color');
                if (entry.surface && el === btn && !keepFill) {
                    el.style.removeProperty('background-color');
                    el.style.removeProperty('background-image');
                }
            } catch (e) {}
        }
        if (keepFill && entry.surface) {
            entry.els = [btn];
            buttonFillKept.add(btn);
        } else {
            if (entry.layers) entry.layers.forEach(restoreControlLayer);
            buttonPaints.delete(btn);
            buttonFillKept.delete(btn);
        }
    }

    // force: read the site's paint fresh (a tap's :hover fill doesn't change
    // the class names the authored-paint cache is keyed on).
    function settleButtons(buttons, force) {
        if (!buttons.length || !currentTheme || !H || !H.buttonPaintDecision) return;
        const vw = passViewport().vw || 1;
        const themeText = currentTheme.text || '#ffffff';
        const themeBgParsed = H.parseHexColor(currentTheme.background || '#121212');
        const textParsed = H.parseHexColor(themeText);
        // The ancestors a filled button sits on are probed in the same batch
        // as the buttons (one style recalc per shadow root, not two), for
        // the buttons whose fill could need them: a neutral one, or one
        // that doesn't stand apart from the theme background. A <button>'s
        // computed fill is its authored one (the strip skips buttons). Read
        // before our writes are lifted: a read after the lift forced a
        // second style recalc per shadow root.
        const probeList = [];
        const probeIndex = new Map();
        for (let i = 0; i < buttons.length; i++) {
            const b = buttons[i];
            let cs;
            try { cs = getComputedStyle(b); } catch (e) { continue; }
            const f = H.firstGradientStop(cs.backgroundImage) || H.parseCssRgb(cs.backgroundColor);
            // A clear fill of ours (Session 18: a button that matched its
            // pill) hides the site's: its container is probed too.
            const ownClear = buttonPaints.has(b) && buttonPaints.get(b).bg === 'transparent';
            // Session 25: a translucent face (Perplexity's 6 % wash, Vimeo's
            // 8 % "Log in") is measured over what it sat on, so that's probed.
            if ((!f || f.a < FACE_MIN_ALPHA) && !ownClear) continue;
            // A distinct fill of ours stays on while the button is
            // re-decided, so the computed fill is ours, not the site's: its
            // container is probed whatever that fill looks like (Session 8d:
            // Airbnb's #222 "Accept all", lifted by the added-node path,
            // read as standing apart on the next pass and lost its lift).
            const prevEntry = buttonPaints.get(b);
            // A neutral fill is probed with its container whatever it
            // looks like: theme first, its shade is measured from what it
            // sat on (Session 18, neutralStateShade).
            if (H.fillStandsApart(f, themeBgParsed) && !(prevEntry && prevEntry.mode === 'distinct')) {
                if (!H.isNeutralFill(f)) continue;
            }
            for (let n = maskParentOf(b), d = 0; n && d < BUTTON_CONTAINER_DEPTH
                && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) {
                if (!probeIndex.has(n)) { probeIndex.set(n, buttons.length + probeList.length); probeList.push(n); }
            }
        }
        // Lift our previous writes so every read below sees the site's own
        // paint and text, then decide again (a button's fill can change).
        for (let i = 0; i < buttons.length; i++) {
            if (buttonPaints.has(buttons[i])) releaseButtonPaint(buttons[i], true);
        }
        // Our text color too, the contrast step's or a kept decision's
        // (Session 18: a theme-shaded button keeps a colored label, and a
        // pressed upvote's orange read as our black): put back before the
        // writes below, which replace it where the decision changed.
        const contrastLifted = [];
        for (let i = 0; i < buttons.length; i++) {
            const b = buttons[i];
            const ours = buttonPaints.has(b) ? buttonFillKept.has(b) : contrastModified.has(b);
            if (!ours || !(b.style.getPropertyValue('color') || b.hasAttribute(INK_ATTR))) continue;
            contrastLifted.push([b, b.style.getPropertyValue('color'), b.style.getPropertyPriority('color'),
                b.style.getPropertyValue('-webkit-text-fill-color'), b.style.getPropertyPriority('-webkit-text-fill-color'), buttonPaints.has(b),
                inkOf(b, INK_ATTR), inkOf(b, INK_FILL_ATTR)]);
            snapNextWrite(b);
            clearInk(b, true);
        }
        const allPaints = readAuthoredPaint(probeList.length ? buttons.concat(probeList) : buttons, force);
        const paints = allPaints;
        const chainPaints = allPaints;
        // Reads: each visible button's style, and the themed container.
        const seen = [];
        for (let i = 0; i < buttons.length; i++) {
            const b = buttons[i];
            if (!b.isConnected) continue;
            let style, rect;
            try { style = getComputedStyle(b); rect = b.getBoundingClientRect(); } catch (e) { continue; }
            if (style.display === 'none' || style.visibility === 'hidden' || rect.width < 1 || rect.height < 1) continue;
            const parent = b.parentElement || (b.getRootNode() && b.getRootNode().host);
            let pw = vw;
            try { if (parent) pw = parent.getBoundingClientRect().width || vw; } catch (e) {}
            const fill = H.firstGradientStop(style.backgroundImage) || H.parseCssRgb(paints[i] && paints[i].bg);
            // The fill the site authored isn't what shows (Session 10): the
            // layout strip clears a role=button <div>'s fill, the bright pass
            // an icon-only white <button>'s. Deciding the text against the
            // authored fill left black text on the theme ("Search",
            // GitHub's round "Next chapter" button).
            // Or another rule repainted it (the fade-host rule, a layer
            // paint): the text is read against what shows.
            const live = H.firstGradientStop(style.backgroundImage) || H.parseCssRgb(style.backgroundColor);
            // Our own fill kept on while re-deciding (a clear one, Session
            // 18: a button that matched its pill) isn't a strip.
            const stripped = !buttonFillKept.has(b) && !!fill && fill.a >= 0.5 && !(live && live.a >= 0.5);
            const repainted = !stripped && !buttonFillKept.has(b) && !!fill && fill.a >= 0.5 && !!live && H.fillContrast(live, fill) >= 1.5;
            // The container as themed now: the nearest ancestor that paints.
            const chain = [];
            let themed = '';
            // A fill that stands apart from the theme background and can't
            // be a surface strip is kept whatever it sits on: no walk.
            const surfaceShape = fill && rect.width / pw >= 0.8 && H.isNeutralFill(fill);
            // A dark gray on a dark theme can be a tonal step of a container
            // Aura re-themed (Session 11, CG-1b): its container is read too.
            const tonal = !!(H.isTonalStepFill && H.isTonalStepFill(fill, currentTheme.background || '#121212'));
            const keptApart = !stripped && !surfaceShape && !tonal && !!fill && H.fillStandsApart(fill, themeBgParsed);
            if (fill && fill.a >= FACE_MIN_ALPHA && (!keptApart || H.isNeutralFill(fill))) {
                for (let n = maskParentOf(b), d = 0; n && d < BUTTON_CONTAINER_DEPTH
                    && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) {
                    chain.push(n);
                }
                themed = themedPaintFrom(chain, 0);
                // A container still a neutral slab against the theme isn't
                // themed yet (Session 18: a shadow root's pass runs before
                // its host's light DOM, Reddit's white post under its
                // share and Join buttons): the theme is what it will show.
                const t = themed ? H.parseCssRgb(themed) : null;
                if (t && H.isNeutralFill(t) && H.fillAgainstTheme(t, currentTheme.background || '#121212')) themed = '';
            }
            const themedParsed = themed ? H.parseCssRgb(themed) : themeBgParsed;
            // The authored container only matters for a fill that now
            // blends into the themed one, or a strip that could become a
            // surface: only those chains are probed (deduplicated: the
            // buttons of one shadow root share most of their ancestors).
            const needsContainer = !!fill && fill.a >= 0.5 && (surfaceShape || tonal || !H.fillStandsApart(fill, themedParsed));
            seen.push({ b, i, style, rect, pw, fill, stripped, repainted, live, chain: needsContainer ? chain : [], fullChain: chain, themed, themedParsed });
        }
        const decisions = [];
        for (let s = 0; s < seen.length; s++) {
            const { b, i, style, rect, pw, fill: shownFill, stripped, repainted, live, chain, fullChain, themed, themedParsed } = seen[s];
            // The container as authored: the nearest ancestor that painted.
            let container = null;
            for (let j = 0; j < chain.length && !container; j++) {
                const p = chainPaints[probeIndex.get(chain[j])];
                const c = H.parseCssRgb(p && p.bg);
                if (c && c.a >= 0.5) container = c;
            }
            // No ancestor in reach painted: the button sat on the page's
            // own fill (Session 17, WD-1: Wordle's #3a3a3c "absent" keys
            // on its #121212 page, the gray preset's background exactly).
            // Session 25: or one it barely stood apart from (Pinterest's
            // #e5e5e0 full-width button on its white page): "no container"
            // made a wide button a surface of the page, the page color.
            if (!container && chain.length && shownFill) {
                // authoredPageFill() is null for a white page.
                const page = authoredPageFill() || { r: 255, g: 255, b: 255, a: 1 };
                if (page && (H.fillStandsApart(shownFill, page) || (shownFill.a >= 0.5 && H.lightnessStar
                    && Math.abs(H.lightnessStar(shownFill) - H.lightnessStar(page)) >= 3))) container = page;
            }
            let distinctFill = container && shownFill && themedParsed && textParsed
                ? distinctButtonFill(themedParsed, textParsed, H.fillContrast(shownFill, container)) : null;
            let d = H.buttonPaintDecision({
                fill: H.parseCssRgb(paints[i] && paints[i].bg),
                gradientStop: H.firstGradientStop(style.backgroundImage),
                text: H.parseCssRgb(style.color),
                themeBg: currentTheme.background || '#121212',
                themeText,
                widthFrac: rect.width / pw,
                container,
                themedContainer: themedParsed,
                distinctFill,
            });
            // A stripped fill that gets no fill of ours: the text sits on the
            // themed container, so it's read against that.
            if ((stripped || repainted) && (d.mode === 'none' || d.mode === 'text')) {
                d = H.buttonPaintDecision({
                    fill: repainted ? live : themedParsed,
                    text: H.parseCssRgb(style.color),
                    themeBg: currentTheme.background || '#121212',
                    themeText,
                    widthFrac: 0,
                    container: null,
                    minText: 4.5,
                });
                if (d.mode === 'surface') d = { mode: 'text', color: themeText };
            }
            // C12 (Session 13, X-21): a light neutral fill that would stay as
            // it shows (only its text decided, or nothing) is a bright slab
            // on a dark theme: it takes a theme shade apart from what it sits
            // on, and its text is picked against that shade. Brand fills keep
            // their color (isLightSlabFill is neutral-only); a gradient keeps
            // its colored stops (a brand ring) and loses only the light ones.
            // A slab fill of ours kept on while re-deciding shows our shade:
            // the site's own paint decides.
            let slabImg = null;
            const keptOn = buttonFillKept.has(b);
            const slabSrcImg = keptOn ? (paints[i] && paints[i].img) : style.backgroundImage;
            const slabSrc = keptOn ? (H.firstGradientStop(slabSrcImg) || H.parseCssRgb(paints[i] && paints[i].bg)) : live;
            if ((d.mode === 'none' || d.mode === 'text') && !stripped && !repainted && slabSrc && textParsed
                && H.isLightSlabFill && H.isLightSlabFill(slabSrc, currentTheme.background || '#121212')) {
                distinctFill = distinctButtonFill(themedParsed || themeBgParsed, textParsed, SLAB_CONTRAST);
                d = { mode: 'distinct', color: H.pickReadableAgainstSurface(distinctFill, themeText, 4.5) };
                if (slabSrcImg && slabSrcImg !== 'none') slabImg = H.recolorLightStops(slabSrcImg, distinctFill, currentTheme.background || '#121212');
            }
            // Theme first (Session 18, WD-2 / WD-3 / RD-1): a neutral
            // fill that would stay as the site's own gray (Wordle's
            // #818384 keys and #3a3a3c used keys, its #121212 header
            // boxes) takes the theme shade as far from what it sits on as
            // it was (neutralStateShade), its text picked against that;
            // one that sat on its container's own color goes clear and
            // shows the themed container, so a button never stands out
            // from a pill it matched (Reddit's vote buttons).
            // Session 24 (gate): a stripped one too (a role=button <div>
            // the sheet clears: Lichess's pool tiles), and a translucent
            // fill (rgba(46,44,40,.66)) as it showed over what it sat on.
            // Neither had a fill of its own on the theme: no shape.
            if ((d.mode === 'none' || d.mode === 'text') && !repainted && !slabImg && textParsed && !isActiveSplitTheme(currentTheme)) {
                let own = H.parseCssRgb(paints[i] && paints[i].bg);
                const ownImg = paints[i] && paints[i].img;
                // A translucent tint is judged by the color it showed (Vimeo's
                // rgba(26, 54, 93, .08) "Log in" is a light gray on its page).
                let under = null;
                let seeThrough = false;
                if (own && own.a >= FACE_MIN_ALPHA) {
                    for (let j = 0; j < fullChain.length && !under; j++) {
                        const c = paintedFill(chainPaints[probeIndex.get(fullChain[j])]);
                        if (c && c.a >= 0.5) under = c;
                    }
                    if (!under) under = authoredPageFill();
                    if (own.a < 0.99) {
                        seeThrough = true;
                        const u = under || { r: 255, g: 255, b: 255 };
                        own = { r: own.r * own.a + u.r * (1 - own.a), g: own.g * own.a + u.g * (1 - own.a), b: own.b * own.a + u.b * (1 - own.a), a: 1 };
                    }
                }
                if (own && own.a >= FACE_MIN_ALPHA && (!ownImg || ownImg === 'none') && H.isNeutralFill(own)) {
                    const themedUnder = themedParsed || themeBgParsed;
                    const shade = H.neutralStateShade({ fill: own, under, themedUnder, themeText: textParsed });
                    distinctFill = shade || themedUnder;
                    // A colored label keeps its hue (a pressed upvote's
                    // orange), its lightness stepped to read at 4.5:1 on the
                    // new shade (Urban Plates' green "Plates" read 4.1:1).
                    const ownText = H.parseCssRgb(style.color);
                    const hex = c => '#' + [c.r, c.g, c.b].map(v => ('0' + Math.round(v).toString(16)).slice(-2)).join('');
                    const hued = ownText && ownText.a >= 0.5 && !H.isNeutralFill(ownText) && H.readableLinkColor
                        ? H.readableLinkColor(hex(ownText), hex(distinctFill), 4.5) : null;
                    const keepText = hued && !H.hasPoorContrast(H.parseHexColor(hued), distinctFill, 4.5) ? hued : null;
                    // Clear shows what it sits on; a positioned button can sit
                    // over other content (Airbnb's card buttons over a
                    // title), so it takes that fill instead, never see-through.
                    const lifted = style.position === 'absolute' || style.position === 'fixed' || style.position === 'sticky';
                    d = { mode: 'distinct', color: keepText || H.pickReadableAgainstSurface(distinctFill, themeText, 4.5), bgOverride: shade || lifted ? '' : 'transparent' };
                } else if (seeThrough && (!ownImg || ownImg === 'none') && H.fillContrast(own, themedParsed || themeBgParsed) >= 1.2) {
                    // A see-through tint that showed a hue (Zoom's 10 % white
                    // dropdowns on its navy footer showed #1a1e50) keeps
                    // that color, written: left as authored it was a white
                    // wash on the themed footer, its shape gone (Session 25).
                    distinctFill = { r: Math.round(own.r), g: Math.round(own.g), b: Math.round(own.b), a: 1 };
                    d = { mode: 'distinct', color: H.pickReadableAgainstSurface(distinctFill, themeText, 4.5) };
                }
            }
            // A surface of a control's face the meaning step painted (Best
            // Buy's search button, #f1f8ff on its white shell): it shows the
            // face's shade, not the theme's page surface (Session 25).
            if (d.mode === 'surface' && textParsed && fullChain.length) {
                let host = null;
                for (let j = 0; j < fullChain.length && !host; j++) {
                    const c = H.parseCssRgb(getComputedStyle(fullChain[j]).backgroundColor);
                    if (c && c.a >= 0.5) host = fullChain[j];
                }
                if (host && meaningPaints.has(host) && themedParsed) {
                    distinctFill = themedParsed;
                    d = { mode: 'distinct', color: H.pickReadableAgainstSurface(themedParsed, themeText, 4.5), bgOverride: 'transparent' };
                }
            }
            if (d.mode === 'none') {
                if (buttonFillKept.has(b)) releaseButtonPaint(b);
                // The fill and text stay, but a band inside can still fight
                // the text (X-17 on GitHub's dark CSS).
                const authored = H.firstGradientStop(style.backgroundImage) || H.parseCssRgb(paints[i] && paints[i].bg);
                const label = H.parseCssRgb(style.color);
                const kept = authored && label ? controlLayersFor(b, rect, authored, authored, label, false) : [];
                if (kept.length) decisions.push(b, { mode: 'layers' }, [], kept);
                continue;
            }
            // Written as rgb(): the other passes parse what they read back.
            if (d.mode === 'distinct') d.bg = d.bgOverride || 'rgb(' + distinctFill.r + ', ' + distinctFill.g + ', ' + distinctFill.b + ')';
            if (slabImg) d.img = slabImg;
            const prev = buttonPaints.get(b);
            if (prev && prev.mode === 'distinct' && buttonFillKept.has(b)) {
                if (d.mode === 'distinct' && d.bg === prev.bg && d.color === prev.color) {
                    buttonFillKept.delete(b);
                    continue;
                }
                releaseButtonPaint(b);
            }
            // Descendants keep their own color (a muted subtitle) unless it
            // fails against the fill the button ends up with.
            const fill = d.mode === 'surface'
                ? H.parseHexColor(currentTheme.background || '#121212')
                : d.mode === 'distinct' ? distinctFill
                : stripped ? themedParsed
                : repainted ? live
                : (H.firstGradientStop(style.backgroundImage) || H.parseCssRgb(paints[i] && paints[i].bg));
            const els = [b];
            const layers = [];
            const themedFill = d.mode === 'surface' || d.mode === 'distinct';
            const authoredFill = H.firstGradientStop(style.backgroundImage) || H.parseCssRgb(paints[i] && paints[i].bg);
            const inner = b.querySelectorAll('*');
            // A descendant on its own fill (a blue badge in a gray button)
            // is read against that fill, not the button's; one in a box
            // the meaning step decides (still stripped when this runs
            // first) is left to it, which decides the text on its fill
            // (Session 18: Best Buy's white badge text went black on its
            // blue, in some runs).
            const ownFill = new Map();
            const fillOf = n => {
                if (!n || n === b) return null;
                if (ownFill.has(n)) return ownFill.get(n);
                let f = null;
                try { f = H.parseCssRgb(getComputedStyle(n).backgroundColor); } catch (e) {}
                let meaning = false;
                if (!(f && f.a >= 0.5) && MEANING_TAGS[n.tagName]) {
                    const box = meaningBox(n);
                    meaning = !!box && H.isMeaningSizedRect(box[0], box[1], passViewport().vw);
                }
                const out = f && f.a >= 0.5 ? f : meaning ? MEANING_BOX : fillOf(n.parentElement);
                ownFill.set(n, out);
                return out;
            };
            for (let k = 0, n = 0; k < inner.length && n < BUTTON_MAX_DESCENDANTS; k++) {
                if (inner[k] instanceof SVGElement) continue;
                n++;
                let c = null;
                try { c = H.parseCssRgb(getComputedStyle(inner[k]).color); } catch (e) {}
                // Its own fill, else what it sits on (an ancestor of it that
                // is a meaning box hands it to the meaning step).
                let own = null;
                try { own = H.parseCssRgb(getComputedStyle(inner[k]).backgroundColor); } catch (e) {}
                const under = (own && own.a >= 0.5 ? own : fillOf(inner[k].parentElement)) || fill;
                if (under === MEANING_BOX) continue;
                if (!c || !under || H.hasPoorContrast(c, under, 3.0)) els.push(inner[k]);
            }
            const label = H.parseCssRgb(d.color) || H.parseHexColor(d.color) || textParsed;
            if (authoredFill && fill && label) layers.push(...controlLayersFor(b, rect, fill, authoredFill, label, themedFill));
            decisions.push(b, d, els, layers);
        }
        // Writes after all reads (one style recalc).
        for (let i = 0; i < contrastLifted.length; i++) {
            const [b, c, cp, f, fp, held, ink, inkf] = contrastLifted[i];
            // A decision of ours released above (a key flipped to green)
            // takes its color with it.
            if (held && !buttonPaints.has(b)) continue;
            if (c) b.style.setProperty('color', c, cp);
            if (f) b.style.setProperty('-webkit-text-fill-color', f, fp);
            if (ink) setInk(b, INK_ATTR, 'color', ink);
            if (inkf) setInk(b, INK_FILL_ATTR, '-webkit-text-fill-color', inkf);
        }
        for (let i = 0; i < decisions.length; i += 4) {
            const b = decisions[i];
            const d = decisions[i + 1];
            const els = decisions[i + 2];
            const layers = decisions[i + 3];
            for (let k = 0; k < layers.length; k++) {
                const [layer, bg] = layers[k];
                if (!controlLayerPaints.has(layer)) controlLayerPaints.set(layer, [layer.style.getPropertyValue('background-color'), layer.style.getPropertyPriority('background-color')]);
                if (layer.style.getPropertyValue('background-color') !== bg) layer.style.setProperty('background-color', bg, 'important');
            }
            const surface = d.mode === 'surface' || d.mode === 'distinct';
            const bg = d.mode === 'surface' ? 'var(--aura-elevated)' : d.mode === 'distinct' ? d.bg : '';
            buttonFillKept.delete(b);
            if (bg) {
                // Snapped: the contrast step after this reads the fill
                // behind the button's text, and a site transition
                // (GitHub's `background-color .08s`) showed it a
                // half-way light fill, so it wrote black text over ours.
                if (b.style.getPropertyValue('background-color') !== bg) {
                    snapNextWrite(b);
                    b.style.setProperty('background-color', bg, 'important');
                }
                const img = d.mode === 'distinct' && d.img ? d.img : 'none';
                if (d.mode === 'distinct' && b.style.getPropertyValue('background-image') !== img) b.style.setProperty('background-image', img, 'important');
                if (d.mode === 'surface' && b.style.getPropertyValue('background-image')) b.style.removeProperty('background-image');
            } else if (buttonPaints.has(b) && buttonPaints.get(b).surface) {
                b.style.removeProperty('background-color');
                b.style.removeProperty('background-image');
            }
            for (let k = 0; k < els.length; k++) {
                els[k].style.setProperty('color', d.color, 'important');
                els[k].style.setProperty('-webkit-text-fill-color', d.color, 'important');
                buttonTextEls.add(els[k]);
            }
            const prevLayers = buttonPaints.has(b) && buttonPaints.get(b).layers;
            const nowLayers = layers.map(l => l[0]);
            if (prevLayers) prevLayers.forEach(l => { if (nowLayers.indexOf(l) < 0) restoreControlLayer(l); });
            buttonPaints.set(b, { els, surface, mode: d.mode, bg, color: d.color, layers: nowLayers });
        }
    }

    // The authored fill of an absolute, text-less child laid over the whole
    // control (a progress band, a pressed-state layer), or null. Its width
    // can be scaled to 0 (a progress band before it grows), so the height
    // and the layout width are what's measured. Our own write is lifted
    // for the read.
    const controlLayerPaints = new Map();   // layer -> saved inline background-color
    function controlFillLayer(el, cs, btnRect) {
        if (el.firstElementChild || String(el.textContent || '').trim()) return null;
        let r;
        try { r = el.getBoundingClientRect(); } catch (e) { return null; }
        if (!btnRect.height || r.height < 0.8 * btnRect.height || el.offsetWidth < 0.5 * btnRect.width) return null;
        let bg = cs.backgroundColor;
        const saved = controlLayerPaints.get(el);
        if (saved) {
            const ours = el.style.getPropertyValue('background-color');
            restoreControlLayer(el);
            try { bg = getComputedStyle(el).backgroundColor; } catch (e) {}
            el.style.setProperty('background-color', ours, 'important');
            controlLayerPaints.set(el, saved);
        }
        let c = H.parseCssRgb(bg);
        // A <div> layer's fill is cleared by the layout strip: read the
        // site's own through the probe.
        if (!(c && c.a >= 0.5)) {
            const p = readAuthoredPaint([el])[0];
            c = H.parseCssRgb(p && p.bg);
        }
        return c && c.a >= 0.5 ? c : null;
    }

    // [layer, rgb] for the fill layers inside a control (Session 10, X-17:
    // GitHub's chapter pill progress band, absolute inset 0 behind the
    // label, revealed and grown later). They follow the control: a shade
    // apart from its new fill when Aura fills it, or when the band would
    // fight the label (GitHub's dark CSS: a dark pill, light text, a
    // constant light-gray band).
    function controlLayersFor(btn, rect, fill, authoredFill, label, themedFill) {
        const out = [];
        const inner = btn.querySelectorAll('*');
        for (let k = 0, n = 0; k < inner.length && n < BUTTON_MAX_DESCENDANTS; k++) {
            if (inner[k] instanceof SVGElement) continue;
            n++;
            // Structure first (no style read): a fill layer is empty.
            if (inner[k].firstElementChild || String(inner[k].textContent || '').trim()) continue;
            let cs;
            try { cs = getComputedStyle(inner[k]); } catch (e) { continue; }
            if (cs.position !== 'absolute') continue;
            const layer = controlFillLayer(inner[k], cs, rect);
            if (!layer || !(themedFill || H.hasPoorContrast(label, layer, 3.0))) continue;
            const apart = H.fillContrast(layer, authoredFill);
            let shade = distinctButtonFill(fill, label, apart);
            // The label reads over the layer too (Session 18: a progress
            // bar on a theme-shaded chapter button took the label to
            // 3.6:1): if stepping toward the label costs it, step away.
            if (shade && H.hasPoorContrast(label, shade, 4.5)) {
                const away = H.relativeLuminance(label.r, label.g, label.b) > 0.5 ? { r: 0, g: 0, b: 0, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
                const alt = distinctButtonFill(fill, away, apart);
                if (alt && !H.hasPoorContrast(label, alt, 4.5)) shade = alt;
            }
            if (shade) out.push([inner[k], 'rgb(' + shade.r + ', ' + shade.g + ', ' + shade.b + ')']);
        }
        return out;
    }

    function restoreControlLayer(el) {
        const saved = controlLayerPaints.get(el);
        if (!saved) return;
        try {
            if (saved[0]) el.style.setProperty('background-color', saved[0], saved[1]);
            else el.style.removeProperty('background-color');
        } catch (e) {}
        controlLayerPaints.delete(el);
    }

    // The nearest of chain[from..] that paints now (its computed background),
    // memoized per node for the pass: the buttons of a page's shadow roots
    // climb through the same ancestors.
    let themedPaintMemo = new WeakMap();
    let themedPaintMemoPass = -1;
    function themedPaintFrom(chain, from) {
        if (themedPaintMemoPass !== pendingRevertReading) {
            themedPaintMemo = new WeakMap();
            themedPaintMemoPass = pendingRevertReading;
        }
        if (from >= chain.length) return '';
        const n = chain[from];
        if (themedPaintMemo.has(n)) return themedPaintMemo.get(n);
        let bg = '';
        try { bg = getComputedStyle(n).backgroundColor; } catch (e) {}
        const c = H.parseCssRgb(bg);
        const out = c && c.a >= 0.5 ? bg : themedPaintFrom(chain, from + 1);
        themedPaintMemo.set(n, out);
        return out;
    }

    // The distinct control fill: theme text mixed into the themed container
    // until it stands apart as much as the button did from its container
    // as authored (contrast clamped to 1.15..1.6): a subtle gray button
    // stays subtle, Reddit's Save stays clearly a button.
    function distinctButtonFill(themed, text, authoredContrast) {
        const target = Math.min(BUTTON_DISTINCT_MAX_CONTRAST, Math.max(BUTTON_DISTINCT_MIN_CONTRAST, authoredContrast || 0));
        let mix = null;
        for (let t = 0.04; t <= BUTTON_DISTINCT_MAX_MIX + 1e-9; t += 0.02) {
            mix = {
                r: Math.round(themed.r + (text.r - themed.r) * t),
                g: Math.round(themed.g + (text.g - themed.g) * t),
                b: Math.round(themed.b + (text.b - themed.b) * t),
                a: 1,
            };
            if (H.fillContrast(mix, themed) >= target) break;
        }
        return mix;
    }

    function revertButtonPaints() {
        Array.from(buttonPaints.keys()).forEach(b => releaseButtonPaint(b));
        buttonPaints.clear();
        buttonFillKept.clear();
    }

    function settleStateControls(controls) {
        if (!controls.length || !currentTheme || !H || !H.stateControlDecision) return;
        const themeBg = currentTheme.background || '#121212';
        const groups = [];
        const parts = [];
        for (let c = 0; c < controls.length; c++) {
            const ctrl = controls[c];
            if (!ctrl.isConnected) continue;
            const nodes = [ctrl];
            const inner = ctrl.querySelectorAll('*');
            for (let k = 0; k < inner.length && nodes.length < STATE_CONTROL_MAX_NODES; k++) nodes.push(inner[k]);
            // Lift our own earlier writes first: the state may have flipped.
            for (let k = 0; k < nodes.length; k++) {
                if (stateControlModified.has(nodes[k])) {
                    nodes[k].style.removeProperty('background-color');
                    stateControlModified.delete(nodes[k]);
                }
            }
            if (!isStateControlElement(ctrl)) continue;
            groups.push([ctrl, nodes, parts.length]);
            for (let k = 1; k < nodes.length; k++) parts.push(nodes[k]);
        }
        // The control itself isn't stripped (stateNot); the parts inside it
        // are, so their fill comes from the authored-paint probe (one batch).
        const partPaints = parts.length ? readAuthoredPaint(parts) : [];
        const writes = [];
        for (let g = 0; g < groups.length; g++) {
            const [ctrl, nodes, offset] = groups[g];
            const checked = ctrl.getAttribute('aria-checked');
            const on = checked === 'true' || checked === 'mixed' || ctrl.getAttribute('aria-selected') === 'true' || isCurrentItem(ctrl);
            // Inside a kept (brand) fill the site's own paint stays: a white
            // check mark on a purple box.
            const kept = [];
            for (let k = 0; k < nodes.length; k++) {
                const el = nodes[k];
                if (kept.some(x => x !== el && x.contains(el))) continue;
                let fill;
                try {
                    fill = H.parseCssRgb(k === 0 ? getComputedStyle(el).backgroundColor : (partPaints[offset + k - 1] || {}).bg);
                } catch (e) { continue; }
                if (!fill || fill.a < 0.5) continue;
                const d = H.stateControlDecision({ fill, on, themeBg });
                if (d === 'keep') {
                    kept.push(el);
                    // A part's own fill was stripped: put the authored one back.
                    if (k > 0) writes.push(el, 'rgba(' + fill.r + ', ' + fill.g + ', ' + fill.b + ', ' + fill.a + ')');
                } else if (d === 'highlight') {
                    writes.push(el, STATE_HIGHLIGHT);
                } else if (k === 0) {
                    writes.push(el, 'transparent');
                }
            }
        }
        for (let k = 0; k < writes.length; k += 2) {
            writes[k].style.setProperty('background-color', writes[k + 1], 'important');
            stateControlModified.add(writes[k]);
        }
    }

    // C12 (Session 13): controls that are neither a <button> nor a state
    // control, whose look is still a fill: tabs and options (Airbnb's
    // category chips, a[role=tab]), pressed toggles, labels that act as a
    // choice box (booking.com's 5…1 rating boxes).
    // C12b (Session 14, SY-1): form fields. The sheet clears a field's fill
    // and gives it the theme's text, but a light gradient on the field (old
    // form kits: white to #f6f6f6) or a white wrapper the other steps left
    // kept the white under that text (white on white).
    const SLAB_ROLES = { tab: 1, option: 1, menuitemradio: 1, menuitemcheckbox: 1, radio: 1 };
    const SLAB_FIELD_TYPES = { '': 1, text: 1, search: 1, email: 1, tel: 1, url: 1, number: 1, password: 1, date: 1 };
    function isSlabControlElement(el) {
        const tag = el.tagName;
        if (tag === 'SELECT' || tag === 'TEXTAREA') return true;
        if (tag === 'INPUT') return !!SLAB_FIELD_TYPES[(el.getAttribute('type') || '').toLowerCase()];
        const role = el.getAttribute('role');
        if (role && SLAB_ROLES[role]) return true;
        if (el.hasAttribute('aria-pressed')) return true;
        return tag === 'LABEL';
    }

    // C12 readability (Session 13, X-21, TG-4, AM-4, BK-2, CG-3). On a dark
    // theme no control is left a bright light slab, and a control's label
    // and icon are re-decided against the fill it ends up with, in the same
    // step. settleButtons owns a button's own fill; this step owns what
    // that doesn't reach, read as it shows after the button and state
    // steps:
    //   - fill layers: an empty absolute child covering the control (an
    //     Airbnb chip's gradient span, Target's "Ask Target" fill and
    //     border layers: a white center inside a brand conic ring);
    //   - a tight wrapper that paints the control (Amazon's filter button
    //     sits in a white rounded span);
    //   - the control's own fill when it isn't a button (tabs, labels).
    // A light neutral fill becomes a theme shade apart from what it sits on
    // (the theme highlight when the control is on: selected, current,
    // pressed); light gradient stops are recolored and colored ones kept.
    // Text under 4.5:1 against the result is re-picked, and image icons
    // (background-image or <img>, ≤ 48 px, drawn for the light fill) are
    // inverted. A kept brand fill (ChatGPT's blue "Chat") gets its text
    // re-picked too.
    const SLAB_MAX_PER_PASS = 300;
    const SLAB_MAX_HEIGHT = 120;
    const SLAB_WRAPPER_MAX_AREA = 6;
    const SLAB_WRAPPER_MAX_HEIGHT = 72;
    const SLAB_ICON_MAX = 48;
    const SLAB_HIGHLIGHT_MIX = 0.18;   // STATE_HIGHLIGHT's text share
    const slabControls = new WeakSet();
    const slabWrites = new Map();      // el -> { prop: [value, priority] } before our writes
    // Saves the inline value under ours and writes ours. Restored only
    // while ours is still there: another step that rewrote or released the
    // property since (settleButtons re-deciding a label) owns it now, and
    // putting back what it had before ours left a stale color (Urban
    // Plates' store list turned black, Session 13 pre-check).
    function slabSet(el, prop, value) {
        let saved = slabWrites.get(el);
        if (!saved) { saved = {}; slabWrites.set(el, saved); }
        if (!(prop in saved)) saved[prop] = [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop), value];
        else saved[prop][2] = value;
        el.style.setProperty(prop, value, 'important');
    }
    function slabRestore(el) {
        const saved = slabWrites.get(el);
        if (!saved) return;
        try {
            for (const prop in saved) {
                if (el.style.getPropertyValue(prop) !== saved[prop][2]) continue;
                if (saved[prop][0]) el.style.setProperty(prop, saved[prop][0], saved[prop][1]);
                else el.style.removeProperty(prop);
            }
        } catch (e) {}
        slabWrites.delete(el);
    }
    function invertControlIcons(root) {
        const inner = root.querySelectorAll('*');
        for (let k = 0, n = 0; k < inner.length && n < BUTTON_MAX_DESCENDANTS; k++) {
            const el = inner[k];
            if (el instanceof SVGElement || el.firstElementChild || String(el.textContent || '').trim()) continue;
            n++;
            if (el.offsetWidth > SLAB_ICON_MAX || el.offsetHeight > SLAB_ICON_MAX || !el.offsetWidth) continue;
            let img = '';
            try { img = getComputedStyle(el).backgroundImage; } catch (e) { continue; }
            if (!/url\(/.test(img) || slabWrites.has(el)) continue;
            slabSet(el, 'filter', 'invert(1) hue-rotate(180deg)');
        }
    }
    // An empty fill layer inside a selectable control (tab, option,
    // pressed or current item): Airbnb's chip spans.
    const SLAB_CONTROL_SELECTOR = '[role="tab"], [role="option"], [role="radio"], [aria-pressed], [aria-current="page"], [aria-current="true"], [aria-selected]';
    function isSlabControlLayer(el) {
        if (!el || el.firstElementChild || String(el.textContent || '').trim()) return false;
        const p = el.parentElement;
        const c = p && p.closest && p.closest(SLAB_CONTROL_SELECTOR);
        return !!c && c !== el && (c === p || c === p.parentElement);
    }
    function revertControlSlabs() {
        Array.from(slabWrites.keys()).forEach(slabRestore);
    }
    // Each control's own written elements, lifted before it's re-read.
    const slabOwned = new WeakMap();   // control -> [el, ...]
    function isOnControl(el) {
        const checked = el.getAttribute('aria-checked');
        return checked === 'true' || checked === 'mixed' || el.getAttribute('aria-selected') === 'true'
            || el.getAttribute('aria-pressed') === 'true' || isCurrentItem(el);
    }
    function slabLayersOf(ctrl, rect, vw) {
        const out = [];
        if (!isButtonLikeElement(ctrl)) out.push(ctrl);
        const inner = ctrl.querySelectorAll('*');
        for (let k = 0, n = 0; k < inner.length && n < BUTTON_MAX_DESCENDANTS; k++) {
            const el = inner[k];
            if (el instanceof SVGElement) continue;
            n++;
            if (el.firstElementChild || String(el.textContent || '').trim()) continue;
            let r;
            try { r = el.getBoundingClientRect(); } catch (e) { continue; }
            if (r.height < 0.8 * rect.height || el.offsetWidth < 0.5 * rect.width) continue;
            out.push(el);
        }
        // A wrapper that is the control's visible box: tight around it and
        // holding no other control.
        for (let w = ctrl.parentElement, d = 0; w && d < 2 && w !== document.body; w = w.parentElement, d++) {
            let r;
            try { r = w.getBoundingClientRect(); } catch (e) { break; }
            if (r.height > SLAB_WRAPPER_MAX_HEIGHT || r.width * r.height > SLAB_WRAPPER_MAX_AREA * rect.width * rect.height || r.width > 0.9 * vw) break;
            let others = 0;
            try { others = w.querySelectorAll(NESTED_BUTTON_SELECTOR).length; } catch (e) {}
            if (others > 1) break;
            out.push(w);
        }
        return out;
    }
    function settleControlSlabs(buttons, states, slabs) {
        if (!currentTheme || !H || !H.isLightSlabFill) return;
        const themeBg = currentTheme.background || '#121212';
        if (H.isThemeBackgroundLight(themeBg)) return;
        const themeText = currentTheme.text || '#ffffff';
        const textParsed = H.parseHexColor(themeText);
        const vw = passViewport().vw || 1;
        const controls = [];
        const seen = new Set();
        const add = list => { for (let i = 0; i < list.length && controls.length < SLAB_MAX_PER_PASS; i++) if (!seen.has(list[i])) { seen.add(list[i]); controls.push(list[i]); } };
        add(slabs); add(states); add(buttons);
        if (!controls.length) return;
        // Lift our earlier writes so every read sees what the site and the
        // other steps show (a control's state or fill can change).
        for (let i = 0; i < controls.length; i++) {
            const owned = slabOwned.get(controls[i]);
            if (owned) { owned.forEach(slabRestore); slabOwned.delete(controls[i]); }
        }
        const plans = [];
        for (let i = 0; i < controls.length; i++) {
            const c = controls[i];
            if (!c.isConnected) continue;
            let rect, cs;
            try { rect = c.getBoundingClientRect(); cs = getComputedStyle(c); } catch (e) { continue; }
            if (rect.width < 8 || rect.height < 8 || rect.height > SLAB_MAX_HEIGHT || cs.display === 'none' || cs.visibility === 'hidden') continue;
            const layers = slabLayersOf(c, rect, vw);
            const slabs2 = [];
            let top = c;
            const on = isOnControl(c);
            for (let k = 0; k < layers.length; k++) {
                const el = layers[k];
                let lcs;
                try { lcs = k === 0 && el === c ? cs : getComputedStyle(el); } catch (e) { continue; }
                // A selected control's own fill layer shows the highlight
                // even when another step themed it to the page color (the
                // selected chip must stand out more than the others).
                if (on && el !== c && c.contains(el) && parseFloat(lcs.opacity) > 0
                    && ((H.parseCssRgb(lcs.backgroundColor) || { a: 0 }).a >= 0.5 || H.isGradientBackgroundImage(lcs.backgroundImage))) {
                    slabs2.push([el, true, null, true]);
                    continue;
                }
                if (buttonPaints.has(el) || stateControlModified.has(el) || overlayModified.has(el) || controlLayerPaints.has(el)) continue;
                const fill = H.parseCssRgb(lcs.backgroundColor);
                const bgSlab = H.isLightSlabFill(fill, themeBg);
                const imgSlab = H.gradientHasLightSlabStop(lcs.backgroundImage, themeBg);
                if (!bgSlab && !imgSlab) continue;
                slabs2.push([el, bgSlab, imgSlab ? lcs.backgroundImage : null]);
                if (!c.contains(el)) top = el;
            }
            // A kept fill of the control's own (a brand pill) whose text the
            // sheet or the theme turned unreadable.
            let ownFill = null;
            if (!slabs2.length) {
                if (!isStateControlElement(c) && !isSlabControlElement(c)) continue;
                const f = H.parseCssRgb(cs.backgroundColor);
                if (!f || f.a < 0.5) continue;
                ownFill = f;
            }
            let shade = ownFill;
            if (!shade) {
                const chain = [];
                for (let n = maskParentOf(top), d = 0; n && d < BUTTON_CONTAINER_DEPTH && n !== document.documentElement; n = maskParentOf(n), d++) chain.push(n);
                const under = H.parseCssRgb(themedPaintFrom(chain, 0)) || H.parseHexColor(themeBg);
                shade = isOnControl(c)
                    ? { r: Math.round(under.r + (textParsed.r - under.r) * SLAB_HIGHLIGHT_MIX), g: Math.round(under.g + (textParsed.g - under.g) * SLAB_HIGHLIGHT_MIX), b: Math.round(under.b + (textParsed.b - under.b) * SLAB_HIGHLIGHT_MIX), a: 1 }
                    : distinctButtonFill(under, textParsed, SLAB_CONTRAST);
            }
            // Text and icons, read before any write (colors don't change
            // with the fills).
            const texts = [];
            const icons = [];
            const scope = top !== c && !c.contains(top) ? top : c;
            const nodes = [scope].concat(Array.from(scope.querySelectorAll('*')).slice(0, BUTTON_MAX_DESCENDANTS));
            for (let k = 0; k < nodes.length; k++) {
                const el = nodes[k];
                if (el instanceof SVGElement) continue;
                let ecs;
                try { ecs = getComputedStyle(el); } catch (e) { continue; }
                const own = Array.prototype.some.call(el.childNodes, t => t.nodeType === 3 && t.data.trim());
                if (own || el.querySelector('svg')) {
                    const col = H.parseCssRgb(ecs.webkitTextFillColor) || H.parseCssRgb(ecs.color);
                    if (col && col.a >= 0.1 && H.fillContrast(col, shade) < 4.5) texts.push(el);
                }
                if (!ownFill && !own && !el.firstElementChild) {
                    // Not <img>: a colored logo (a "G" on a sign-in button)
                    // would invert; CSS icons and sprites are UI glyphs.
                    const img = /url\(/.test(ecs.backgroundImage);
                    if (img && el.offsetWidth <= SLAB_ICON_MAX && el.offsetHeight <= SLAB_ICON_MAX && el.offsetWidth > 0) icons.push(el);
                }
            }
            plans.push([c, slabs2, shade, texts, icons]);
        }
        // Writes after all reads.
        for (let p = 0; p < plans.length; p++) {
            const [c, slabs2, shade, texts, icons] = plans[p];
            const owned = [];
            const rgb = 'rgb(' + shade.r + ', ' + shade.g + ', ' + shade.b + ')';
            for (let k = 0; k < slabs2.length; k++) {
                const [el, bgSlab, img, flat] = slabs2[k];
                if (bgSlab) slabSet(el, 'background-color', rgb);
                if (flat) slabSet(el, 'background-image', 'none');
                const recolored = img && H.recolorLightStops(img, shade, currentTheme.background || '#121212');
                if (recolored) slabSet(el, 'background-image', recolored);
                owned.push(el);
            }
            const color = H.pickReadableAgainstSurface(shade, themeText, 4.5);
            for (let k = 0; k < texts.length; k++) {
                const el = texts[k];
                slabSet(el, 'color', color);
                slabSet(el, '-webkit-text-fill-color', color);
                owned.push(el);
            }
            for (let k = 0; k < icons.length; k++) {
                slabSet(icons[k], 'filter', 'invert(1) hue-rotate(180deg)');
                owned.push(icons[k]);
            }
            if (owned.length) { slabOwned.set(c, owned); slabControls.add(c); }
        }
    }

    function revertStateControls() {
        stateControlModified.forEach(el => {
            try { el.style.removeProperty('background-color'); } catch (e) {}
        });
        stateControlModified.clear();
    }

    // 3d-meaning (Session 17, WD-1). Color that carries information: a
    // word game's tile states, status pills, heatmap levels, a carousel's
    // current dot, a calendar's today. They are small divs / list items /
    // cells colored by a class or a state attribute, so the sheet strips
    // them and no layer or control step ever looked at them (Wordle's
    // guessed rows showed bare letters; the game couldn't be played).
    // A small box whose authored fill is colored, or neutral but apart
    // from a peer's along with its state (H.meaningFillKind), is exempt
    // from the strip (data-aura-keep: the site's own fill, live) or, when
    // the site's fill wouldn't read on the theme, painted the same meaning
    // (H.meaningFillPaint: a pale tint toned dark, a neutral state as far
    // from the theme background as it was from the page). Its own text is
    // re-decided against that fill. Decided in the pass and, for state
    // flips and inserts, in the next animation frame (the flip's own
    // frame: Wordle sets data-state at the flip's midpoint).
    // FORM (Session 25): a search field's shell is often the form around
    // it (Prime Video's #33373d pill on its search panel, lost on Light).
    const MEANING_TAGS = { DIV: 1, LI: 1, TD: 1, TH: 1, A: 1, SECTION: 1, ARTICLE: 1, ASIDE: 1, FIGURE: 1, FIGCAPTION: 1, UL: 1, OL: 1, TR: 1, FORM: 1 };
    // Session 25: an inline box inside a control can be its face (NPR's
    // white play circle is a <b> in the LISTEN button on a blue card): the
    // static sheet keeps its fill, so on a light theme it sat white on the
    // themed card. Decided as a face when it fills its control.
    const INLINE_FACE_TAGS = { SPAN: 1, B: 1, I: 1 };
    function isInlineControlFace(el) {
        if (!INLINE_FACE_TAGS[el.tagName] || inlineHighlightModified.has(el) || linkFaceSpans.has(el)) return false;
        const p = el.parentElement;
        try { return !!(p && p.closest('button, a[href], [role="button"]')); } catch (e) { return false; }
    }
    const MEANING_PASS_MAX = 600;
    const MEANING_FAST_MAX = 120;
    const MEANING_PEERS_MAX = 12;
    // Boxes probed in one batch, candidates and peers: a page of distinct
    // components (Airbnb) made a 300 ms probe at 600 x 40.
    const MEANING_BATCH_MAX = 900;
    const MEANING_TEXT_NODES_MAX = 24;
    // el -> { mode, prev: [site's inline bg value, priority] | null, text }
    const meaningPaints = new Map();
    function isMeaningOwnedElsewhere(el) {
        return layerPaints.has(el) || (layerRoots.has(el) && !isLayerControlFace(el)) || overlayModified.has(el) || shellModified.has(el)
            || chromeModified.has(el) || chromeAuthoredModified.has(el) || buttonPaints.has(el)
            || stateControlModified.has(el) || maskPaints.has(el) || fadePaints.has(el)
            || isStateControlElement(el) || isOwnNode(el);
    }
    function meaningCandidate(el) {
        if (!el || el.nodeType !== 1 || !el.isConnected) return false;
        const inlineFace = isInlineControlFace(el);
        if (!MEANING_TAGS[el.tagName] && !inlineFace && !(FIELD_FACE_TAGS[el.tagName] && fieldFillCleared(el) && isFillShapedField(el))) return false;
        // A step that paints the box itself (a layer's card, a button)
        // owns it, even one the meaning step decided first.
        if (isMeaningOwnedElsewhere(el)) { if (meaningPaints.has(el)) releaseMeaningPaint(el); return false; }
        if (meaningPaints.has(el)) return true;
        const box = meaningBox(el);
        if (!box) return false;
        const vw = passViewport().vw;
        if (inlineFace) return (H.isMeaningSizedRect(box[0], box[1], vw) || (!!H.isControlFaceRect && H.isControlFaceRect(box[0], box[1], vw))) && !!meaningFaceControl(el, box);
        return H.isMeaningSizedRect(box[0], box[1], vw)
            || (!!H.isControlFaceRect && H.isControlFaceRect(box[0], box[1], vw) && !!meaningFaceControl(el, box))
            || (!!H.isControlCardRect && H.isControlCardRect(box[0], box[1], vw) && !!meaningControlOf(el, box));
    }
    // Session 24 (BL-3): the control an element is the face of: itself (a
    // link with an href, a button) or a control up to two levels above
    // whose box it fills. Toast's Checkout is a clear a.checkoutButtonAction
    // around the div that paints the orange pill.
    const CONTROL_FACE_COVER = 0.8;
    function meaningControlOf(el, box) {
        for (let n = el, d = 0; n && n.nodeType === 1 && d < 3; n = n.parentElement, d++) {
            if (n.tagName === 'A' ? n.hasAttribute('href') : isButtonLikeElement(n)) {
                if (n === el) return n;
                const w = n.offsetWidth, h = n.offsetHeight;
                return w > 0 && h > 0 && box[0] * box[1] >= CONTROL_FACE_COVER * w * h ? n : null;
            }
        }
        return null;
    }
    // The control a face belongs to: around it, or inside it (a fill that
    // wraps its link).
    function meaningFaceControl(el, box) {
        return meaningControlOf(el, box) || (controlInsideFace(el, box) || isFieldFace(el, box) ? el : null);
    }
    // Session 25 (Walmart): a text field can be its own face. Walmart's
    // header search is input.search-bar (white, radius 9999, no border) on
    // the blue bar: the field rule clears every field's fill, so it showed
    // as bare placeholder text on the themed bar. A field with a border
    // keeps its shape by the border; one shaped by its fill alone is
    // decided as a control's face.
    const FIELD_FACE_TAGS = { INPUT: 1, TEXTAREA: 1 };
    const FIELD_SIDES = ['Top', 'Right', 'Bottom', 'Left'];
    function isFillShapedField(el) {
        try { if (!el.matches(FIELD_INSIDE_SELECTOR)) return false; } catch (e) { return false; }
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return false; }
        for (let i = 0; i < FIELD_SIDES.length; i++) {
            const side = FIELD_SIDES[i];
            if (!(parseFloat(cs['border' + side + 'Width']) >= 1) || cs['border' + side + 'Style'] === 'none') continue;
            const c = H.parseCssRgb(cs['border' + side + 'Color']);
            if (c && c.a >= 0.3) return false;
        }
        return true;
    }
    // Only a face the field rule took away is given back: a field still
    // showing its own fill (the sheet blocked by the page's CSP, CSP-1)
    // keeps its shape and its own placeholder pairing.
    function fieldFillCleared(el) {
        if (meaningPaints.has(el)) return true;
        let c = null;
        try { c = H.parseCssRgb(getComputedStyle(el).backgroundColor); } catch (e) { return false; }
        return !c || c.a < 0.04;
    }
    function isFieldFace(el, box) {
        return FIELD_FACE_TAGS[el.tagName] ? isFillShapedField(el) : fieldInsideFace(el, box);
    }
    // G-13 (Session 24b): a text field's shell is its face too. Google's
    // search pill under its dark CSS is div.zGVn2e (#4d5156, radius 25)
    // around the query field, no border or shadow: stripped, the field and
    // its buttons sat on the bare page. Rounded, holding a field that
    // fills most of its height.
    function hasDropShadow(el) {
        let s = 'none';
        try { s = getComputedStyle(el).boxShadow; } catch (e) {}
        return s !== 'none' && /\d+px \d+px \d*[1-9]\d*px/.test(s.replace(/inset[^,]*/g, ''));
    }
    const FIELD_INSIDE_SELECTOR = 'textarea, input[type="text"], input[type="search"], input:not([type]), [role="combobox"], [role="searchbox"], [role="textbox"]';
    const FIELD_SHELL_DEPTH = 9;
    function fieldInsideFace(el, box) {
        if (!(parseFloat(getComputedStyle(el).borderTopLeftRadius) >= (H.CONTROL_FACE_MIN_RADIUS || 4))) return false;
        let f = null;
        try { f = el.querySelector(FIELD_INSIDE_SELECTOR); } catch (e) { return false; }
        if (!f) return false;
        // Booking's destination field is 7 levels in its shell
        // (SearchBoxFrameItem_root > ... > label > ... > input), Session 25.
        let depth = 0;
        for (let n = f.parentElement; n && n !== el && depth < FIELD_SHELL_DEPTH; n = n.parentElement) depth++;
        if (depth >= FIELD_SHELL_DEPTH) return false;
        const h = f.offsetHeight, w = f.offsetWidth;
        return h >= box[1] * 0.4 && w >= box[0] * 0.3;
    }
    // Wide faces must be rounded: a square full-width row in a link is a
    // menu row or a bar, themed as before.
    function isMeaningControlFace(box, vw, paint) {
        if (H.isMeaningSizedRect(box[0], box[1], vw)) return true;
        return parseFloat(paint && paint.radius) >= (H.CONTROL_FACE_MIN_RADIUS || 4);
    }
    // Deep enough for a face in a site's header markup: Best Buy's white
    // search shell is 13 levels under its blue bar (#0046be). At 8 the walk
    // found no fill, measured the shell from the white page, and cleared it
    // ("sat on the page's own color") on the themed bar (Session 25).
    const MEANING_UNDER_DEPTH = 24;
    const FACE_MIN_ALPHA = 0.04;
    function isClickableFace(el, paint) {
        if (!(parseFloat(paint && paint.radius) > 0)) return false;
        try { return getComputedStyle(el).cursor === 'pointer'; } catch (e) { return false; }
    }
    // A face can also wrap its control: Amazon's span.a-button (the yellow
    // fill) > span.a-button-inner > a.a-button-text.
    const CONTROL_INSIDE_SELECTOR = 'a[href], button, [role="button"], input[type="submit"], input[type="button"]';
    function controlInsideFace(el, box) {
        let c = null;
        try { c = el.querySelector(CONTROL_INSIDE_SELECTOR); } catch (e) { return false; }
        if (!c) return false;
        let depth = 0;
        for (let n = c.parentElement; n && n !== el && depth < 3; n = n.parentElement) depth++;
        if (depth >= 3) return false;
        const w = c.offsetWidth, h = c.offsetHeight;
        return w > 0 && h > 0 && w * h >= CONTROL_FACE_COVER * 0.75 * box[0] * box[1];
    }
    // Cached per class list: the top-bar pass runs on scroll.
    const chromeFaceCache = new WeakMap();
    function isChromeControlFace(el) {
        const key = typeof el.className === 'string' ? el.className : '';
        const known = chromeFaceCache.get(el);
        if (known && known.key === key) return known.face;
        const face = isControlFaceElement(el);
        chromeFaceCache.set(el, { key, face });
        return face;
    }
    function isControlFaceElement(el) {
        if (!MEANING_TAGS[el.tagName] && el.tagName !== 'SPAN') return false;
        const box = meaningBox(el);
        if (!box || !meaningFaceControl(el, box)) return false;
        if (H.isMeaningSizedRect(box[0], box[1], passViewport().vw)) return true;
        if (!H.isControlFaceRect || !H.isControlFaceRect(box[0], box[1], passViewport().vw)) return false;
        let radius = 0;
        try { radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0; } catch (e) {}
        return radius >= (H.CONTROL_FACE_MIN_RADIUS || 4);
    }
    // Layout size, not the transformed rect: a tile mid-flip (rotateX
    // -90deg, when Wordle sets its state) is 0 px tall on screen.
    function meaningBox(el) {
        if (typeof el.offsetWidth === 'number') return [el.offsetWidth, el.offsetHeight];
        try { const r = el.getBoundingClientRect(); return [r.width, r.height]; } catch (e) { return null; }
    }
    function meaningFirstClass(el) {
        const cls = typeof el.className === 'string' ? el.className.trim() : '';
        return cls ? cls.split(/\s+/)[0] : '';
    }
    // Same tag and first class (a component's base class), or for a
    // classless element its same-tag siblings.
    function meaningPeers(el) {
        const first = meaningFirstClass(el);
        const out = [];
        let list;
        try { list = first ? document.getElementsByClassName(first) : (el.parentElement ? el.parentElement.children : []); } catch (e) { return out; }
        const base = meaningBaseClasses(el);
        for (let i = 0; i < list.length && out.length < MEANING_PEERS_MAX; i++) {
            const p = list[i];
            if (p !== el && p.tagName === el.tagName && (first || !p.className) && meaningBaseClasses(p) === base) out.push(p);
        }
        return out;
    }
    // The same component in another state: the class list without its
    // state tokens (is-active, selected, pill--ok). A shared utility first
    // class (Amazon's a-section) doesn't make two components peers.
    const MEANING_STATE_CLASS = /(^|[-_])(is|has)[-_]|active|selected|current|checked|disabled|--|__?(on|off)$/i;
    function meaningBaseClasses(el) {
        const cls = typeof el.className === 'string' ? el.className.trim() : '';
        return cls ? cls.split(/\s+/).filter(t => !MEANING_STATE_CLASS.test(t)).sort().join(' ') : '';
    }
    // What a state is made of: the class list and state-like attributes
    // (data-state, data-level, aria-selected ...). Per-item ids and indexes
    // (data-asin, data-index) are not a state: product cards differing only
    // in those and in fill are not meaning (Session 17 A/B, Amazon).
    const MEANING_STATE_ATTR = /^(aria-(selected|checked|current|pressed|expanded|disabled)|data-[\w-]*(state|status|level|rank|selected|active|current|checked|variant|tone|kind|intent|color|type)|hidden)$/;
    function meaningSignature(el) {
        let sig = typeof el.className === 'string' ? el.className : '';
        const attrs = el.attributes;
        for (let i = 0; attrs && i < attrs.length; i++) {
            const n = attrs[i].name;
            if (MEANING_STATE_ATTR.test(n)) sig += '|' + n + '=' + attrs[i].value;
        }
        return sig;
    }
    function meaningFillKey(paint) {
        const c = paint && H.parseCssRgb(paint.bg);
        return c && c.a >= 0.5 ? c.r + ',' + c.g + ',' + c.b : 'none';
    }
    function releaseMeaningPaint(el) {
        const rec = meaningPaints.get(el);
        meaningPaints.delete(el);
        if (!rec) return;
        try {
            el.removeAttribute('data-aura-keep');
            // Only what is still ours is undone: a step that painted the
            // box since (a layer's card) keeps its writes.
            if (rec.wroteBg && el.style.getPropertyValue('background-color') === rec.wroteBg) {
                el.style.removeProperty('background-color');
                if (rec.prev) el.style.setProperty('background-color', rec.prev[0], rec.prev[1]);
                if (rec.bright) brightModified.add(el);
            }
            if (rec.wroteShadow && el.style.getPropertyValue('box-shadow') === rec.wroteShadow) {
                el.style.removeProperty('box-shadow');
                if (rec.prevShadow) el.style.setProperty('box-shadow', rec.prevShadow[0], rec.prevShadow[1]);
            }
            if (rec.text) {
                // The site's own inline text color comes back (a card's
                // inline `color: #fff`, Walmart's language popup), each
                // property only while it still holds our write.
                if (rec.ink && inkOf(el, INK_ATTR) === rec.ink) {
                    dropInk(el, INK_ATTR);
                    dropInk(el, INK_FILL_ATTR);
                }
                (rec.prevText || []).forEach(([p, v, pr]) => {
                    if (!rec.wroteText || el.style.getPropertyValue(p) !== rec.wroteText) return;
                    el.style.removeProperty(p);
                    if (v) el.style.setProperty(p, v, pr);
                });
            }
        } catch (e) {}
    }
    // stateKey -> decision, for the theme in force (cleared with it).
    const meaningStateDecisions = new Map();
    const MEANING_STATE_KEYS_MAX = 400;
    function revertMeaningPaints() {
        Array.from(meaningPaints.keys()).forEach(releaseMeaningPaint);
        meaningPaints.clear();
        meaningStateDecisions.clear();
    }
    // Decides `els` (candidates by meaningCandidate) in one probe batch
    // with their peers. Returns the elements it painted.
    // Whether what shows behind a face (below it in the hit-test, not its
    // own ancestors or children) is an image, a video or an image fill.
    const FACE_MEDIA_TAGS = { IMG: 1, VIDEO: 1, PICTURE: 1, CANVAS: 1, IFRAME: 1 };
    const faceOverMediaMemo = new WeakMap(); // el -> { key, v, behind }
    function faceOverMedia(el) {
        return faceBehindRead(el).v;
    }
    // Session 25: and the first box behind it that is not its own (Slack's
    // header "Get started" floats in a nav over the purple hero: the hero
    // is not its ancestor, so the face read as white on the white page).
    function faceBehind(el) {
        return faceBehindRead(el).behind;
    }
    function faceBehindRead(el) {
        const key = typeof el.className === 'string' ? el.className : '';
        const m = faceOverMediaMemo.get(el);
        if (m && m.key === key) return m;
        const v = { key, v: false, behind: null };
        faceOverMediaScan(el, v);
        faceOverMediaMemo.set(el, v);
        return v;
    }
    function faceOverMediaScan(el, out) {
        let r, stack;
        try { r = el.getBoundingClientRect(); } catch (e) { return; }
        if (!(r.width > 8 && r.height > 8)) return;
        try { stack = document.elementsFromPoint(r.left + 4, r.top + r.height / 2); } catch (e) { return; }
        let seen = 0;
        for (let i = 0; i < stack.length && seen < 4; i++) {
            const n = stack[i];
            if (n === el || el.contains(n) || n.contains(el)) continue;
            seen++;
            if (!out.behind && n !== document.body && n !== document.documentElement) out.behind = n;
            if (FACE_MEDIA_TAGS[n.tagName]) { out.v = true; return; }
            let img = 'none';
            try { img = getComputedStyle(n).backgroundImage; } catch (e) {}
            if (img && img.indexOf('url(') >= 0) { out.v = true; return; }
        }
    }
    // On a light theme the media's scrim is themed to the page color, so a
    // face as light as the page keeps its fill with a thin ring in the
    // theme's text (Vimeo's "Watch" on Light Mode), as a lifted field does.
    function mediaFaceDecision(fill, themeBg, themeText) {
        const bg = H.parseHexColor(themeBg), t = H.parseHexColor(themeText);
        if (bg && t && H.isThemeBackgroundLight(themeBg) && Math.abs(H.lightnessStar(fill) - H.lightnessStar(bg)) < 6) {
            return { mode: 'remap', bg: { r: fill.r, g: fill.g, b: fill.b, a: 1 }, shadow: '0 0 0 1px rgba(' + t.r + ', ' + t.g + ', ' + t.b + ', 0.18)' };
        }
        return { mode: 'keep' };
    }
    function settleMeaningFills(els) {
        if (!els.length || !currentTheme || !H || !H.meaningFillKind) return [];
        // Collected in the pass's visitor; a layer step may have painted
        // the box since (Walmart's language popup card): it owns it.
        els = els.filter(el => {
            if (!isMeaningOwnedElsewhere(el)) return true;
            if (meaningPaints.has(el)) releaseMeaningPaint(el);
            return false;
        });
        if (!els.length) return [];
        // Lift our own writes first: the state may have flipped. Snapped:
        // under the site's `transition: all` the text read below caught
        // our own color fading out, read as readable and went unwritten
        // (Lichess's Register button: Aura's link blue on its blue).
        const lifted = new Set();
        for (let i = 0; i < els.length; i++) {
            if (meaningPaints.has(els[i])) { snapNextWrite(els[i]); releaseMeaningPaint(els[i]); lifted.add(els[i]); }
        }
        const peerLists = els.map(meaningPeers);
        const batch = els.slice();
        const index = new Map();
        els.forEach((el, i) => index.set(el, i));
        peerLists.forEach(list => list.forEach(p => { if (!index.has(p) && batch.length < MEANING_BATCH_MAX) { index.set(p, batch.length); batch.push(p); } }));
        // A control's face, and the fills above it in the same batch (a
        // neutral face is measured from what it sat on).
        const controls = els.map(el => { const box = meaningBox(el); return box ? meaningFaceControl(el, box) : null; });
        const unders = els.map((el, i) => {
            if (!controls[i]) return null;
            const chain = [];
            for (let n = maskParentOf(el), d = 0; n && d < MEANING_UNDER_DEPTH && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) {
                if (!index.has(n)) { if (batch.length >= MEANING_BATCH_MAX) break; index.set(n, batch.length); batch.push(n); }
                chain.push(n);
            }
            return chain;
        });
        const paints = readAuthoredPaint(batch);
        const themeBg = currentTheme.background || '#121212';
        const themeText = currentTheme.text || '#FFFFFF';
        const split = isActiveSplitTheme(currentTheme);
        const pageFill = authoredPageFill();
        const vwNow = passViewport().vw;
        const painted = [];
        // The nearest authored fill above a face (what it sat on).
        const underOf = i => {
            const chain = unders[i] || [];
            for (let j = 0; j < chain.length; j++) {
                const c = paintedFill(paints[index.get(chain[j])]);
                if (c && c.a >= 0.5) return c;
            }
            return null;
        };
        for (let i = 0; i < els.length; i++) {
            const el = els[i];
            const paint = paints[i];
            if (!paint || (paint.img && paint.img !== 'none')) continue;
            // A hidden hover panel isn't showing anything yet.
            if (paint.opacity === '0') continue;
            let fill = H.parseCssRgb(paint.bg);
            let key = meaningFillKey(paint);
            let composited = false;
            // A control's translucent face (Vimeo's "SP Premieres",
            // rgba(26, 54, 93, .08) on #f6f8fa) is the color it showed
            // over what it sat on (Session 25).
            if (fill && fill.a < 0.5 && fill.a >= FACE_MIN_ALPHA && controls[i]) {
                const base = underOf(i) || pageFill || { r: 255, g: 255, b: 255, a: 1 };
                fill = { r: Math.round(base.r + (fill.r - base.r) * fill.a), g: Math.round(base.g + (fill.g - base.g) * fill.a), b: Math.round(base.b + (fill.b - base.b) * fill.a), a: 1 };
                key = fill.r + ',' + fill.g + ',' + fill.b + '|t';
                composited = true;
            }
            if (!fill || fill.a < 0.5) continue;
            const box = meaningBox(el);
            if (!box) continue;
            const sig = meaningSignature(el);
            // Same component, same state, same authored fill: the same
            // paint every time, whichever peers happen to be around
            // (Session 18, WD-3: one tile of a typed row lighter than the
            // others).
            // A clickable rounded box with no control markup (Lichess's
            // pool tiles, `div.lpool`) is a control too (Session 24 gate).
            const control = !!controls[i] || isClickableFace(el, paint);
            // A control's face is measured from what it sits on, so that is
            // part of its key (Session 25: Fox News' white nav pill, decided
            // "the page" in its hidden desktop nav on white, was reused on
            // the navy bar it moves to).
            const underNow = control ? underOf(i) : null;
            const stateKey = el.tagName + '|' + meaningBaseClasses(el) + '|' + sig + '|' + key + (control ? '|c' + (underNow ? '|' + underNow.r + ',' + underNow.g + ',' + underNow.b : '') : '');
            let decision = meaningStateDecisions.get(stateKey);
            if (!decision) {
                const peerDistinct = peerLists[i].some(p => index.has(p) && meaningFillKey(paints[index.get(p)]) !== key && meaningSignature(p) !== sig);
                const sized = control ? isMeaningControlFace(box, vwNow, paint) : H.isMeaningSizedRect(box[0], box[1], vwNow);
                let kind = H.meaningFillKind({ fill, sized, peerDistinct, control });
                if (!kind) continue;
                if (kind !== 'chromatic' && H.isControlCardRect && H.isControlCardRect(box[0], box[1], vwNow)) continue;
                // A tint of the page's own family (Reddit's community
                // #200a0b on #0e1113, RD-2) is the page, not a meaning hue.
                // A control's face in it still has its shape (Session 25:
                // Coolmath's #131b29 category chips on its #060d19 page): a
                // neutral face shade.
                if (kind === 'chromatic' && isSitePageFamily(fill, siteColorPageFill())) {
                    if (!control) continue;
                    kind = 'control';
                }
                // A control's face is measured from what it sat on, also
                // when its peers made it 'distinct' (Fox News' white topic
                // pills beside the red current one, on the navy bar).
                const under = kind === 'control' || (kind === 'distinct' && control) ? underNow : null;
                decision = H.meaningFillPaint({ fill, kind, themeBg, themeText, pageFill, under, split, inks: control ? faceInks() : null });
                if (!decision) continue;
                // G-13 (Session 24b): a field shell whose shape was its
                // drop shadow keeps one on a dark theme, where the shadow
                // doesn't show.
                if (decision.mode === 'page' && kind === 'control' && H.fieldShellShade && !H.isThemeBackgroundLight(themeBg)
                    && isFieldFace(el, box) && hasDropShadow(el)) {
                    const bg = H.fieldShellShade(themeBg, themeText);
                    if (bg) decision = { mode: 'remap', bg };
                }
                // A shell lighter than what it sits on stays lighter on a
                // light theme (phone check after S24b: Google's dark-CSS
                // pill went a darker mauve on Blush).
                // Its light CSS (a white pill shaped by its shadow on a
                // white page) lifts the same, its own shadow kept.
                if (decision.mode !== 'keep' && kind === 'control' && H.fieldShellLift && H.lightnessStar
                    && isFieldFace(el, box)) {
                    const base = under || pageFill;
                    const shadowed = decision.mode === 'page' && hasDropShadow(el);
                    const lift = shadowed || (decision.mode === 'remap' && base && base.a >= 0.5 && H.lightnessStar(fill) > H.lightnessStar(base) + 3)
                        ? H.fieldShellLift(themeBg, themeText) : null;
                    if (lift) decision = { mode: 'remap', bg: lift.bg, shadow: shadowed ? null : lift.shadow };
                }
                if (meaningStateDecisions.size < MEANING_STATE_KEYS_MAX) meaningStateDecisions.set(stateKey, decision);
            }
            // Session 25: a control face with no fill above it that lies
            // over media (Vimeo's white "Watch" pill on a card's poster and
            // gradient scrim, siblings behind it) didn't sit on the page:
            // it keeps its own fill, as a pill over a photo.
            if (decision.mode === 'page' && control && !underOf(i) && faceOverMedia(el)) decision = mediaFaceDecision(fill, themeBg, themeText);
            else if (decision.mode === 'page' && control && !underOf(i) && faceBehind(el)) {
                // What it floats over, as authored, is what it sat on.
                const over = paintedFill(readAuthoredPaint([faceBehind(el)])[0]);
                if (over && over.a >= 0.5) {
                    const d = H.meaningFillPaint({ fill, kind: 'control', themeBg, themeText, pageFill, under: over, split, inks: faceInks() });
                    if (d) decision = d;
                }
            }
            // Sat on the page's own color: the theme shows, as the page did.
            if (decision.mode === 'page') continue;
            const rec = { mode: decision.mode, prev: null, text: false, control };
            el.setAttribute('data-aura-keep', '');
            let bg = fill;
            // A kept translucent face shows the color it showed, written:
            // left as authored, Zoom's 10 % white footer chips sat on the
            // themed footer, white text on white (Session 25).
            if (decision.mode !== 'keep' || composited) {
                const v = el.style.getPropertyValue('background-color');
                if (v) rec.prev = [v, el.style.getPropertyPriority('background-color')];
                bg = decision.mode === 'keep' ? fill : decision.bg;
                if (!lifted.has(el)) snapNextWrite(el);
                el.style.setProperty('background-color', 'rgb(' + bg.r + ', ' + bg.g + ', ' + bg.b + ')', 'important');
                rec.wroteBg = el.style.getPropertyValue('background-color');
                if (decision.shadow) {
                    const sv = el.style.getPropertyValue('box-shadow');
                    if (sv) rec.prevShadow = [sv, el.style.getPropertyPriority('box-shadow')];
                    el.style.setProperty('box-shadow', decision.shadow, 'important');
                    rec.wroteShadow = el.style.getPropertyValue('box-shadow');
                }
            }
            meaningPaints.set(el, rec);
            // The bright pass's write it covers comes back on release, and
            // is the bright pass's again: left unowned, the probe read the
            // clear face as authored and the next decision dropped it
            // (Session 25: NPR's white play circle after a body class flip).
            if (brightModified.delete(el)) rec.bright = true;
            painted.push([el, bg, decision.mode]);
        }
        // The text on each fill, read after every fill is written. A
        // contrast decision made against the stripped box is lifted first.
        for (let i = 0; i < painted.length; i++) {
            const el = painted[i][0];
            if (!contrastModified.has(el)) continue;
            clearInk(el, contrastFillWritten.has(el));
            contrastFillWritten.delete(el);
            contrastModified.delete(el);
        }
        for (let i = 0; i < painted.length; i++) {
            const [el, bg, mode] = painted[i];
            let cs;
            try { cs = getComputedStyle(el); } catch (e) { continue; }
            const shown = H.parseCssRgb(cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color && /rgb/.test(cs.webkitTextFillColor) ? cs.webkitTextFillColor : cs.color);
            const text = H.meaningTextColor({ text: shown, bg, mode, themeText, control: meaningPaints.get(el).control });
            if (!text) continue;
            const css = 'rgb(' + text.r + ', ' + text.g + ', ' + text.b + ')';
            const rec = meaningPaints.get(el);
            rec.prevText = ['color', '-webkit-text-fill-color'].map(p => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
            // A rule, as the contrast step's, so a state rule mirrored over
            // it wins in the state (wikiHow's kept yellow button turns grey
            // on hover under the black written for the yellow).
            setInk(el, INK_ATTR, 'color', css);
            setInk(el, INK_FILL_ATTR, '-webkit-text-fill-color', css);
            rec.wroteText = el.style.getPropertyValue('color');
            rec.ink = inkOf(el, INK_ATTR);
            rec.text = true;
        }
        // Text nested in a painted box: the contrast step, against the
        // fill now showing.
        if (painted.length) {
            const cache = new WeakMap();
            let n = 0;
            for (let i = 0; i < painted.length && n < MEANING_TEXT_NODES_MAX * 4; i++) {
                const inner = painted[i][0].getElementsByTagName('*');
                for (let k = 0; k < inner.length && k < MEANING_TEXT_NODES_MAX; k++, n++) safeVisit(e => visitContrastElement(e, cache), inner[k]);
            }
            // Buttons on a face decided before it was painted measured
            // themselves from the bare bar (Best Buy's search button on its
            // shell took the page color): decided again on the face.
            const onFace = [];
            for (let i = 0; i < painted.length && onFace.length < MEANING_TEXT_NODES_MAX; i++) {
                if (!painted[i][0].firstElementChild) continue;
                let list;
                try { list = painted[i][0].querySelectorAll(NESTED_BUTTON_SELECTOR); } catch (e) { continue; }
                for (let k = 0; k < list.length && k < 4; k++) if (buttonPaints.has(list[k])) onFace.push(list[k]);
            }
            if (onFace.length) {
                // The faces' new fills, not this pass's memo of them clear.
                themedPaintMemo = new WeakMap();
                settleButtons(onFace);
            }
        }
        return painted.map(p => p[0]);
    }
    // Collected in page order (more than are decided), decided nearest the
    // screen first: a calendar's or a board's boxes further down the page
    // were past the first MEANING_PASS_MAX (FullCalendar, S17 corpus).
    const MEANING_COLLECT_MAX = MEANING_PASS_MAX * 4;
    // The rest of a long page's candidates (Amazon's deal badges further
    // down: which ones kept their red depended on where the page was when
    // the pass ran) are decided as they come near the screen: when a
    // scroll settles, the ones within a screen of it, MEANING_SCROLL_MAX
    // at a time.
    const MEANING_SCROLL_MAX = 120;
    const meaningLeft = new Set();
    function settleMeaningOnScroll() {
        if (!meaningLeft.size || !currentTheme) return;
        const vh = passViewport().vh || 1;
        const near = [];
        for (const el of meaningLeft) {
            if (!el.isConnected || meaningPaints.has(el)) { meaningLeft.delete(el); continue; }
            const r = el.getBoundingClientRect();
            if (r.bottom > -vh && r.top < 2 * vh) {
                near.push(el);
                if (near.length >= MEANING_SCROLL_MAX) break;
            }
        }
        if (!near.length) return;
        near.forEach(el => meaningLeft.delete(el));
        settleMeaningFills(near);
    }
    function visitMeaningCandidate(el, out) {
        if (out.length < MEANING_COLLECT_MAX && meaningCandidate(el)) out.push(el);
    }
    const MEANING_STEP_CHUNK = 40;
    function nearestScreenFirst(els, max) {
        if (els.length <= max) return els;
        const vh = passViewport().vh || 1;
        const scored = [];
        for (let i = 0; i < els.length; i++) {
            let r;
            try { r = els[i].getBoundingClientRect(); } catch (e) { continue; }
            const d = r.bottom < 0 ? -r.bottom : r.top > vh ? r.top - vh : 0;
            scored.push([d, i]);
        }
        scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        return scored.slice(0, max).map(x => els[x[1]]);
    }
    // State flips and inserts: collected in the observer callback with no
    // style read, decided in the next animation frame, before it paints.
    // Not held back while typing: a game's own keys flip tiles, and the
    // work is a bounded probe of a few small boxes.
    const MEANING_ATTRS = { class: 1, 'data-state': 1, 'aria-checked': 1, 'aria-selected': 1, 'aria-current': 1, 'aria-pressed': 1, hidden: 1 };
    let meaningStarts = [];
    let meaningStartsFirst = [];
    let meaningFrame = 0;
    function settleMeaningChanges(records) {
        // Until the first screen's text is decided (AMZ-7: on Amazon's
        // results this path ran a 571 ms frame task at 4x CPU mid first
        // pass), the pass's own meaning step covers what it collected; the
        // rest of a long page is decided as a scroll brings it near
        // (settleMeaningOnScroll). Holding these records instead cost
        // Amazon's results 2 s of meaning frames (Session 18 A/B).
        if (!fullPassCollected || !firstScreenReadable || !currentTheme || !H || !H.meaningFillKind) return;
        // Controls first, in a queue of their own (Session 25): a
        // hydration flips classes on hundreds of elements in one batch, and
        // a control past the caps waited for the next full pass (Amtrak's
        // navy "Auto Train" tab, its class set at 5 s: stripped on Light
        // Mode until ~20 s on some loads).
        const take = el => {
            if (isActionableMarkup(el)) { if (meaningStartsFirst.length < MEANING_FAST_MAX) meaningStartsFirst.push(el); }
            else if (meaningStarts.length < MEANING_FAST_MAX * 4) meaningStarts.push(el);
        };
        for (let r = 0; r < records.length; r++) {
            const rec = records[r];
            if (rec.type === 'attributes') {
                if (MEANING_ATTRS[rec.attributeName] && rec.target.nodeType === 1 && !isOwnNode(rec.target)) take(rec.target);
                continue;
            }
            if (rec.type !== 'childList') continue;
            for (let n = 0; n < rec.addedNodes.length; n++) {
                const node = rec.addedNodes[n];
                if (node.nodeType === 1 && !isOwnNode(node)) take(node);
            }
        }
        if ((meaningStarts.length || meaningStartsFirst.length) && !meaningFrame) meaningFrame = requestAnimationFrame(() => safePass(decideMeaningChanges));
    }
    function decideMeaningChanges() {
        meaningFrame = 0;
        const starts = meaningStartsFirst.concat(meaningStarts);
        meaningStarts = [];
        meaningStartsFirst = [];
        if (!currentTheme) return;
        const seen = new Set();
        const found = [];
        const consider = el => {
            if (seen.has(el) || found.length >= MEANING_FAST_MAX) return;
            seen.add(el);
            if (meaningCandidate(el)) found.push(el);
        };
        for (let i = 0; i < starts.length && found.length < MEANING_FAST_MAX; i++) {
            const el = starts[i];
            if (!el.isConnected) continue;
            consider(el);
            // A container's state restyles the boxes in it (a row marked
            // revealed); a big subtree is the pass's job.
            const inner = el.getElementsByTagName('*');
            if (inner.length > MEANING_FAST_MAX) continue;
            for (let k = 0; k < inner.length; k++) consider(inner[k]);
        }
        if (found.length) settleMeaningFills(found);
        discardOwnMutationRecords();
    }

    // 3d-ter. MASK ELEMENTS — a small absolutely positioned element painted
    // its container's color to hide a line under it: a floating label on an
    // outlined input's top border, the square that cuts a comment thread
    // line off below the last reply. Kept as authored it's a white box on a
    // light theme or a black square on a site in its own dark mode; cleared
    // (a div, or the bright pass on dark themes) the line runs through it.
    // It takes the themed color of what's behind it instead. Nominated in
    // the walk by cheap reads (position, size); the line check, the
    // authored-paint probe (the mask and its ancestors, one batch) and the
    // writes run in one step after the walk.
    // Same rule, second shape (Session 8b, G-6): a stacked cover, a
    // relative z-indexed bar inside an absolutely positioned container,
    // painted its container's color so the content it's lifted over
    // doesn't show (Google's AI Overview "Show more" backing, .zNsLfb).
    // No line check: if nothing is under it, the themed color is what
    // showed through anyway.
    // el -> [site inline background-color, priority]
    const maskPaints = new Map();
    const stackedMasks = new WeakSet();
    const MASK_MAX_PER_PASS = 120;
    const MASK_MAX_NEIGHBORS = 24;
    const MASK_ANCESTOR_DEPTH = 6;

    function maskParentOf(n) {
        return n.parentElement || (n.parentNode && n.parentNode.host) || null;
    }

    function isStackedCover(el, style) {
        const z = parseInt(style.zIndex, 10);
        if (style.position !== 'relative' || !(z > 0)) return false;
        for (let n = el.parentElement, d = 0; n && d < 2; n = n.parentElement, d++) {
            let pos = '';
            try { pos = getComputedStyle(n).position; } catch (e) { return false; }
            if (pos === 'absolute') return true;
        }
        return false;
    }

    // The longest transition (duration + delay) among els, capped at 1 s.
    function longestTransitionMs(els) {
        const ms = (v) => {
            const n = parseFloat(v);
            return isNaN(n) ? 0 : (/ms$/.test(v) ? n : n * 1000);
        };
        let longest = 0;
        for (let i = 0; i < els.length; i++) {
            let cs;
            try { cs = getComputedStyle(els[i]); } catch (e) { continue; }
            const durs = String(cs.transitionDuration || '').split(',');
            const delays = String(cs.transitionDelay || '').split(',');
            for (let j = 0; j < durs.length; j++) {
                longest = Math.max(longest, ms(durs[j].trim()) + ms((delays[j % delays.length] || '0s').trim()));
            }
        }
        return Math.min(longest, 1000);
    }

    function visitMaskElement(el, out) {
        if (out.length >= MASK_MAX_PER_PASS) return;
        if (maskPaints.has(el)) { out.push(el); return; }
        if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]) return;
        if (layerPaints.has(el) || buttonPaints.has(el) || isButtonLikeElement(el)) return;
        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        if (style.display === 'none' || style.visibility === 'hidden') return;
        if (style.position !== 'absolute') {
            if (style.position !== 'relative' || style.zIndex === 'auto') return;
            let rect;
            try { rect = el.getBoundingClientRect(); } catch (e) { return; }
            if (H.isStackedCoverShape && H.isStackedCoverShape(rect) && isStackedCover(el, style)) {
                stackedMasks.add(el);
                out.push(el);
            }
            return;
        }
        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }
        if (H.isMaskShape(rect)) out.push(el);
    }

    function visibleBorder(cs, side) {
        const st = cs['border' + side + 'Style'];
        if (!st || st === 'none' || st === 'hidden') return 0;
        const c = H.parseCssRgb(cs['border' + side + 'Color']);
        if (!c || c.a < 0.2) return 0;
        return parseFloat(cs['border' + side + 'Width']) || 0;
    }

    function maskNeighbors(el) {
        const container = el.parentNode;
        if (!container) return [];
        const list = [];
        if (container.nodeType === 1) list.push(container);
        const kids = container.children || [];
        for (let i = 0; i < kids.length && list.length < MASK_MAX_NEIGHBORS; i++) {
            if (kids[i] !== el) list.push(kids[i]);
        }
        // One level up too (Session 8c, F-4): an outlined field often draws
        // its box as a sibling of the input's wrapper (Google sign-in:
        // .Xb9hP > input + label, its outline .mIZh1c beside .Xb9hP), so the
        // line the label sits on isn't next to the label itself.
        const outer = container.nodeType === 1 ? container.parentElement : null;
        const outerKids = outer && outer !== document.body ? outer.children : [];
        for (let i = 0; i < outerKids.length && list.length < MASK_MAX_NEIGHBORS; i++) {
            if (outerKids[i] !== container) list.push(outerKids[i]);
        }
        const out = [];
        for (let i = 0; i < list.length; i++) {
            const n = list[i];
            if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[n.tagName] && n.tagName !== 'INPUT' && n.tagName !== 'TEXTAREA' && n.tagName !== 'SELECT') continue;
            let cs, r;
            try { cs = getComputedStyle(n); r = n.getBoundingClientRect(); } catch (e) { continue; }
            const bg = H.parseCssRgb(cs.backgroundColor);
            out.push({
                rect: r,
                top: visibleBorder(cs, 'Top'),
                right: visibleBorder(cs, 'Right'),
                bottom: visibleBorder(cs, 'Bottom'),
                left: visibleBorder(cs, 'Left'),
                hairline: !!(bg && bg.a >= 0.5),
            });
        }
        return out;
    }

    // A floating label beside the field that has focus (Session 8c, F-2):
    // it takes its fill on :focus and moves onto the border with a
    // transition, so where it is now says nothing (mid-field when the focus
    // settle runs; on the phone the settle after the transition didn't
    // catch it either). The fill test below still decides: only a label
    // that paints what's behind it is a mask. On blur the line check is
    // back, and a label resting inside the box is released.
    function isLabelOfFocusedField(el) {
        const active = document.activeElement;
        if (!active || active === el || active.parentElement !== el.parentElement) return false;
        const tag = active.tagName;
        return tag === 'INPUT' || tag === 'TEXTAREA' || active.isContentEditable === true;
    }

    function releaseMaskPaint(el) {
        const saved = maskPaints.get(el);
        if (!saved) return;
        try {
            if (saved[0]) el.style.setProperty('background-color', saved[0], saved[1]);
            else el.style.removeProperty('background-color');
        } catch (e) {}
        maskPaints.delete(el);
    }

    // fresh: read the authored paint again instead of the per-class cache.
    // A focus change repaints through :focus / :focus-within with no class
    // change (Urban Plates' label is transparent at rest and fills on
    // focus), so the cached rest paint said "no fill" for as long as the
    // field had focus (F-2 on the phone, found Session 8c).
    function settleMasks(cands, fresh) {
        if (!cands.length || !currentTheme || !H || !H.isMaskOverLine) return;
        const masks = [];
        for (let i = 0; i < cands.length; i++) {
            const el = cands[i];
            let rect;
            try { rect = el.isConnected ? el.getBoundingClientRect() : null; } catch (e) { rect = null; }
            if (rect && (stackedMasks.has(el)
                ? H.isStackedCoverShape(rect) && !layerPaints.has(el) && isStackedCover(el, getComputedStyle(el))
                : H.isMaskShape(rect) && (isLabelOfFocusedField(el) || H.isMaskOverLine(rect, maskNeighbors(el))))) masks.push(el);
            else releaseMaskPaint(el);
        }
        if (!masks.length) return;
        const chains = masks.map(el => {
            const chain = [];
            for (let n = maskParentOf(el), d = 0; n && d < MASK_ANCESTOR_DEPTH
                && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) chain.push(n);
            return chain;
        });
        const own = readAuthoredPaint(masks, fresh);
        const flat = [].concat(...chains);
        const ancestorPaint = flat.length ? readAuthoredPaint(flat, fresh) : [];
        const writes = [];
        for (let i = 0, k = 0; i < masks.length; k += chains[i].length, i++) {
            const chain = chains[i];
            let behind = null;
            for (let j = 0; j < chain.length && !behind; j++) {
                const c = H.parseCssRgb(ancestorPaint[k + j] && ancestorPaint[k + j].bg);
                if (c && c.a >= 0.5) behind = c;
            }
            if (!H.isMaskFill(H.parseCssRgb(own[i] && own[i].bg), behind)) {
                releaseMaskPaint(masks[i]);
                continue;
            }
            // What's behind it now, themed: the nearest ancestor that paints
            // (a layer the engine painted, a kept card), else the page.
            let color = 'var(--aura-bg)';
            for (let j = 0; j < chain.length; j++) {
                let bg = '';
                try { bg = getComputedStyle(chain[j]).backgroundColor; } catch (e) { continue; }
                const c = H.parseCssRgb(bg);
                if (c && c.a >= 0.5) { color = bg; break; }
            }
            writes.push(masks[i], color);
        }
        for (let i = 0; i < writes.length; i += 2) {
            const el = writes[i];
            if (!maskPaints.has(el)) {
                maskPaints.set(el, [el.style.getPropertyValue('background-color'), el.style.getPropertyPriority('background-color')]);
            }
            if (el.style.getPropertyValue('background-color') !== writes[i + 1]
                || el.style.getPropertyPriority('background-color') !== 'important') {
                el.style.setProperty('background-color', writes[i + 1], 'important');
            }
        }
    }

    // 3d-quater. BLENDED MEDIA — product photos multiplied onto a light tile
    // (Amazon): the white of the shot drops out into the tile's gray. With
    // the tile stripped on a dark theme they multiply with the dark page
    // and turn nearly black. The sheet has always set `img { mix-blend-mode:
    // normal }`; a blend on a wrapper around the photo (a div, <picture>)
    // gets the same here, so the photo shows on its own white background
    // like a bare <img>. Light themes keep the blend (it still drops out
    // into a light page, as with Aura off).
    // Session 20 (AMZ-9): text too. Amazon's home deal tiles multiply
    // their whole text column (title, red "41% off" badge, "Limited time
    // deal") onto the stripped #f7f7f7 tile: on a dark page white text
    // became the page color and the red badge near-black. Multiplied onto
    // a dark page, no text reads. A box with neither (a tint layer over a
    // photo) keeps its blend.
    const blendNeutralized = new Set();
    const DARKENING_BLENDS = { multiply: 1, darken: 1, 'color-burn': 1 };
    const BLEND_MEDIA_SELECTOR = 'img, picture, video, canvas, svg';

    function visitBlendElement(el) {
        if (blendNeutralized.has(el)) {
            if (!currentTheme || (H.isThemeBackgroundLight && H.isThemeBackgroundLight(currentTheme.background || '#121212'))) {
                try { el.style.removeProperty('mix-blend-mode'); } catch (e) {}
                blendNeutralized.delete(el);
            }
            return;
        }
        if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName] && el.tagName !== 'SVG') return;
        let mode;
        try { mode = getComputedStyle(el).mixBlendMode; } catch (e) { return; }
        if (!DARKENING_BLENDS[mode]) return;
        if (H.isThemeBackgroundLight && H.isThemeBackgroundLight(currentTheme.background || '#121212')) return;
        let media = el.tagName === 'PICTURE';
        try { media = media || !!el.querySelector(BLEND_MEDIA_SELECTOR) || /\S/.test(el.textContent || ''); } catch (e) {}
        if (!media) return;
        el.style.setProperty('mix-blend-mode', 'normal', 'important');
        blendNeutralized.add(el);
    }

    function revertBlendedMedia() {
        blendNeutralized.forEach(el => { try { el.style.removeProperty('mix-blend-mode'); } catch (e) {} });
        blendNeutralized.clear();
    }

    function revertMaskPaints() {
        Array.from(maskPaints.keys()).forEach(releaseMaskPaint);
        maskPaints.clear();
        revertBorderPaints();
    }

    // 3d-ter-bis. SUBTLE LIGHT BORDERS (Session 8b, F-3) — a card's light
    // hairline (#e9e9e9 on #fff) is a bright line once the card is themed
    // dark: the white lines up Urban Plates' checkout card. A border that
    // barely differs from the authored fill it edges takes --aura-border.
    // Dark themes only (on a light theme the authored line still reads);
    // controls keep theirs (an input's outline is its shape). Nominated by
    // cheap reads in the walk, decided in one probe batch after it.
    const borderPaints = new Map();      // el -> [site inline border-color, priority]
    const authoredBorders = new WeakMap(); // el -> { key: probeKey, color: the site's border (parsed) }
    const BORDER_MAX_PER_PASS = 80;
    const BORDER_SIDES = ['Top', 'Right', 'Bottom', 'Left'];

    // The theme's lightness, per theme background (read in the walk).
    let borderThemeKey = null, borderThemeLight = false;
    function borderThemeIsLight() {
        const bg = (currentTheme && currentTheme.background) || '#121212';
        if (bg !== borderThemeKey) {
            borderThemeKey = bg;
            borderThemeLight = !!(H.isThemeBackgroundLight && H.isThemeBackgroundLight(bg));
        }
        return borderThemeLight;
    }
    let borderBgKey = null, borderBgRgb = null;
    function borderThemeBg() {
        const bg = (currentTheme && currentTheme.background) || '#121212';
        if (bg !== borderBgKey) { borderBgKey = bg; borderBgRgb = H.parseHexColor ? H.parseHexColor(bg) : null; }
        return borderBgRgb;
    }
    function visitBorderElement(el, out) {
        // A box-shadow ring (G-12): decided in settle against the fill it
        // edges, once per class, on a budget of its own (Google's light
        // page has more 1px borders than BORDER_MAX_PER_PASS).
        const nRings = out.nRings || 0;
        if (nRings < RING_MAX_PER_PASS && H.hasRingShadow) {
            const ring = ringPaints.get(el);
            let shadow = 'none';
            if (!ring) { try { shadow = getComputedStyle(el).boxShadow; } catch (e) {} }
            if (ring ? ring.key !== probeKey(el) : shadow !== 'none' && H.hasRingShadow(shadow)) { out.push([el, null, RING]); out.nRings = nRings + 1; }
        }
        if (out.length - (out.nRings || 0) >= BORDER_MAX_PER_PASS) return;
        if (borderPaints.has(el)) { out.push([el, null]); return; }
        // Controls keep their outline (their shape), unless it's a dark
        // line no one sees on a dark theme (Sol West's email field).
        // An <hr> is a hairline, not a control (Census' header rule).
        const control = el.tagName !== 'HR' && ((H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]) || isButtonLikeElement(el));
        if (control && !/^(INPUT|TEXTAREA|SELECT|BUTTON|A|DIV|SPAN)$/.test(el.tagName)) return;
        const themeLight = borderThemeIsLight();
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return; }
        for (let i = 0; i < 4; i++) {
            const s = BORDER_SIDES[i];
            if (cs['border' + s + 'Style'] === 'none' || !(parseFloat(cs['border' + s + 'Width']) > 0)) continue;
            // A border in the text's color (currentColor: an icon's ring)
            // is the element's shape, not a hairline.
            if (cs['border' + s + 'Color'] === cs.color) continue;
            const c = H.parseCssRgb(cs['border' + s + 'Color']);
            if (!c || c.a < 0.05) continue;
            const kind = H.themedBorderKind ? H.themedBorderKind(c, themeLight, borderThemeBg()) : null;
            // A button-like box's pale hairline on the light preset too
            // (Play2048's score box); a form control's outline is its shape,
            // unless it wouldn't show on the theme.
            const formControl = control && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName);
            if (formControl ? kind === 'dark' || kind === 'faint' : kind) { out.push([el, c]); return; }
            if (c.a < 0.5) continue;
            // Light (dark themes); the fill it's compared with is read in settle.
            if (!control && !themeLight && H.relativeLuminance(c.r, c.g, c.b) >= 0.7) { out.push([el, c]); return; }
            // A line that would stand out on the theme (G-12): settle checks
            // it was subtle on the site's own fill.
            if (!control && H.isStrongLineOnTheme && H.isStrongLineOnTheme(c, borderThemeBg())) { out.push([el, c]); return; }
        }
    }

    function releaseBorderPaint(el) {
        const saved = borderPaints.get(el);
        if (!saved) return;
        try {
            if (saved[0]) el.style.setProperty('border-color', saved[0], saved[1]);
            else el.style.removeProperty('border-color');
        } catch (e) {}
        borderPaints.delete(el);
    }

    function revertBorderPaints() {
        Array.from(borderPaints.keys()).forEach(releaseBorderPaint);
        Array.from(ringPaints.keys()).forEach(releaseRingPaint);
    }

    // Box-shadow rings (G-12, Session 24b): el -> { prev: [site inline
    // box-shadow, priority], key: probeKey when decided }.
    const ringPaints = new Map();
    const RING = 'ring';
    const RING_MAX_PER_PASS = 80;
    function releaseRingPaint(el) {
        const saved = ringPaints.get(el);
        if (!saved) return;
        try {
            if (saved.prev[0]) el.style.setProperty('box-shadow', saved.prev[0], saved.prev[1]);
            else el.style.removeProperty('box-shadow');
        } catch (e) {}
        ringPaints.delete(el);
    }
    function settleRings(rings, themeLight) {
        // A class change re-reads the site's ring: lifted first, all at once.
        const els = rings.map(r => r[0]);
        els.forEach(el => { if (ringPaints.has(el)) releaseRingPaint(el); });
        const shadows = els.map(el => { try { return getComputedStyle(el).boxShadow; } catch (e) { return 'none'; } });
        // The fill each ring edges: its own authored fill, else the nearest
        // ancestor's (as for borders).
        const chains = els.map(el => {
            const chain = [el];
            for (let n = maskParentOf(el), d = 0; n && d < MASK_ANCESTOR_DEPTH
                && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) chain.push(n);
            return chain;
        });
        const paints = readAuthoredPaint([].concat(...chains));
        for (let i = 0, k = 0; i < els.length; k += chains[i].length, i++) {
            const el = els[i];
            let fill = null;
            for (let j = 0; j < chains[i].length && !fill; j++) {
                const c = paintedFill(paints[k + j]);
                if (c && c.a >= 0.5) fill = c;
            }
            const css = H.themedRingShadow(shadows[i], themeLight, borderThemeBg(), 'var(--aura-border)', fill || { r: 255, g: 255, b: 255, a: 1 });
            if (!css || !el.isConnected) continue;
            if (!ringPaints.has(el)) ringPaints.set(el, { prev: [el.style.getPropertyValue('box-shadow'), el.style.getPropertyPriority('box-shadow')], key: null });
            ringPaints.get(el).key = probeKey(el);
            snapNextWrite(el);
            el.style.setProperty('box-shadow', css, 'important');
        }
    }

    function settleBorders(cands) {
        if (!cands.length || !currentTheme || !H || !H.isSubtleLightBorder) return;
        const themeLight = borderThemeIsLight();
        const rings = cands.filter(c => c[2] === RING);
        if (rings.length) {
            settleRings(rings, themeLight);
            cands = cands.filter(c => c[2] !== RING);
            if (!cands.length) return;
        }
        // Our own border-color is lifted for the read (a re-check of a
        // painted card reads the site's border again), unless the element's
        // class is the one its border was read with: lifting, reading and
        // re-writing every painted card cost two style recalcs a pass
        // (Session 8c, Airbnb: 50-85 ms), like the probe's cache key.
        const els = cands.map(([el]) => el);
        const borders = new Array(els.length);
        const read = [];
        els.forEach((el, i) => {
            const known = authoredBorders.get(el);
            if (known && known.key === probeKey(el)) borders[i] = known.color;
            else read.push(i);
        });
        const lifted = read.map(i => borderPaints.has(els[i]) ? els[i].style.getPropertyValue('border-color') : null);
        read.forEach((i, r) => { if (lifted[r] != null) els[i].style.removeProperty('border-color'); });
        read.forEach(i => {
            const el = els[i];
            let color = null;
            try {
                const cs = getComputedStyle(el);
                for (let k = 0; k < 4; k++) {
                    const s = BORDER_SIDES[k];
                    if (cs['border' + s + 'Style'] !== 'none' && parseFloat(cs['border' + s + 'Width']) > 0) {
                        color = cs['border' + s + 'Color'] === cs.color ? null : H.parseCssRgb(cs['border' + s + 'Color']);
                        break;
                    }
                }
            } catch (e) {}
            borders[i] = color;
            authoredBorders.set(el, { key: probeKey(el), color });
        });
        read.forEach((i, r) => { if (lifted[r] != null) els[i].style.setProperty('border-color', lifted[r], 'important'); });
        const chains = els.map(el => {
            const chain = [el];
            for (let n = maskParentOf(el), d = 0; n && d < MASK_ANCESTOR_DEPTH
                && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) chain.push(n);
            return chain;
        });
        const paints = readAuthoredPaint([].concat(...chains));
        for (let i = 0, k = 0; i < els.length; k += chains[i].length, i++) {
            const el = els[i];
            let fill = null;
            for (let j = 0; j < chains[i].length && !fill; j++) {
                const c = paintedFill(paints[k + j]);
                if (c && c.a >= 0.5) fill = c;
            }
            const kind = H.themedBorderKind ? H.themedBorderKind(borders[i], themeLight, borderThemeBg()) : null;
            const themed = kind || (!themeLight && H.isSubtleLightBorder(borders[i], fill))
                || (!!H.isSubtleSeparator && H.isSubtleSeparator(borders[i], fill) && H.isStrongLineOnTheme(borders[i], borderThemeBg()));
            if (!el.isConnected || !themed) { releaseBorderPaint(el); continue; }
            if (!borderPaints.has(el)) borderPaints.set(el, [el.style.getPropertyValue('border-color'), el.style.getPropertyPriority('border-color')]);
            if (el.style.getPropertyValue('border-color') !== 'var(--aura-border)') {
                snapNextWrite(el);
                el.style.setProperty('border-color', 'var(--aura-border)', 'important');
            }
        }
    }

    // 3d-ter-ter. STATE FILLS (Session 23, BL-1) — a field or control whose
    // fill appears only in a state the site styles: focus, a value typed,
    // autofill, open, expanded, checked. Toast's checkout fields are 0 px
    // tall until `:focus` / `:not(:placeholder-shown)` and paint white with
    // `box-shadow: 0 0 0 30px #fff inset`, which no fill rule of Aura's
    // touched: the focused field was a white box under the theme's white
    // text, over the floating label (IMG_0986-0988). Every text field is
    // decided in each pass whatever its size (its computed shadow is there
    // at 0 px), and again synchronously on focus changes, toggles and
    // state-attribute flips (the field, the wrappers holding it, its
    // siblings and labels), so the first frame in the new state is right.
    // A fill the theme's text can't read on (H.isUnreadableStateFill:
    // neutral, under 4.5:1) is cleared: an inset fill layer dropped (other
    // shadows kept), a fill made transparent (a positioned wrapper takes
    // the theme's overlay; a toggled control a neutral state shade, so its
    // state still shows), a light gradient removed. Rules the site's
    // readable sheets apply in a state are also decided ahead of time
    // (#aura-state-fills below).
    const FIELD_FILL_SELECTOR = 'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="image"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="color"]):not([type="hidden"]), textarea, select';
    const STATE_FILL_PROPS = ['box-shadow', 'background-color', 'background-image', '-webkit-text-fill-color', 'color'];
    const stateFillPaints = new Map();   // el -> { prop: [site inline value, priority] }
    const fieldFillKeys = new WeakMap(); // field -> key it was decided with
    // Fields, buttons and labels are what this decides: only media and
    // non-rendering tags are skipped.
    const STATE_FILL_SKIP_TAGS = { IMG: 1, VIDEO: 1, CANVAS: 1, IFRAME: 1, PICTURE: 1, SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, BR: 1, OPTION: 1 };
    const FOCUS_CHAIN_UP = 4;
    const FOCUS_CHAIN_MAX = 16;
    const FIELD_FILL_MAX_PER_PASS = 120;
    let stateFillTextKey = null;
    let stateFillTextRgb = null;
    function stateFillThemeText() {
        const key = currentTheme && currentTheme.text || '';
        if (key !== stateFillTextKey) { stateFillTextKey = key; stateFillTextRgb = key && H ? H.parseCssRgb(key) : null; }
        return stateFillTextRgb;
    }
    function releaseStateFill(el) {
        const saved = stateFillPaints.get(el);
        if (!saved) return;
        for (let i = 0; i < STATE_FILL_PROPS.length; i++) {
            const s = saved[STATE_FILL_PROPS[i]];
            if (!s) continue;
            try {
                if (s[0]) el.style.setProperty(STATE_FILL_PROPS[i], s[0], s[1]);
                else el.style.removeProperty(STATE_FILL_PROPS[i]);
            } catch (e) {}
        }
        stateFillPaints.delete(el);
    }
    function revertStateFills() {
        Array.from(stateFillPaints.keys()).forEach(releaseStateFill);
    }
    function writeStateFill(el, prop, value) {
        let saved = stateFillPaints.get(el);
        if (!saved) { saved = {}; stateFillPaints.set(el, saved); }
        if (!saved[prop]) saved[prop] = [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)];
        if (el.style.getPropertyValue(prop) !== value || el.style.getPropertyPriority(prop) !== 'important') el.style.setProperty(prop, value, 'important');
    }
    function focusedShellFill(el) {
        const box = meaningBox(el);
        if (!box || !(box[1] <= (H.CONTROL_FACE_MAX_HEIGHT || 72)) || !isFieldFace(el, box)) return null;
        const theme = currentTheme;
        if (!theme || !H.fieldShellShade) return null;
        const c = H.isThemeBackgroundLight(theme.background || '#121212')
            ? (H.fieldShellLift && (H.fieldShellLift(theme.background, theme.text || '#1F1F1F') || {}).bg)
            : H.fieldShellShade(theme.background || '#121212', theme.text || '#FFFFFF');
        return c ? `rgb(${c.r}, ${c.g}, ${c.b})` : null;
    }
    function stateShadeCss(fill) {
        const bg = H.parseCssRgb(currentTheme && currentTheme.background || '');
        const shade = bg && H.neutralStateShade ? H.neutralStateShade({ fill, under: null, themedUnder: bg, themeText: stateFillThemeText() }) : null;
        return shade ? `rgb(${shade.r}, ${shade.g}, ${shade.b})` : 'transparent';
    }
    // kind: 'field' (a field, or a wrapper or label of the focused one) or
    // 'control' (a control in a toggled state).
    function decideStateFill(el, kind) {
        const text = stateFillThemeText();
        if (!text || !el || el.nodeType !== 1 || isOwnNode(el)) return;
        if (STATE_FILL_SKIP_TAGS[el.tagName]) return;
        // The site's own state first (a re-decision reads it again). Under
        // a zero-duration mark: Toast's fields have `transition: all .2s`,
        // so the lifted shadow read mid-way (almost none) and was kept,
        // and the first write faded the white out instead of removing it.
        // The mark is dropped after a flush, so no transition starts later.
        const held = stateFillPaints.has(el);
        const hadMark = el.hasAttribute('data-aura-notrans');
        if (!hadMark) el.setAttribute('data-aura-notrans', '');
        try {
            releaseStateFill(el);
            decideStateFillNow(el, kind, text);
            if (held || stateFillPaints.has(el)) void getComputedStyle(el).boxShadow;
        } finally {
            if (!hadMark) el.removeAttribute('data-aura-notrans');
        }
    }
    function decideStateFillNow(el, kind, text) {
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return; }
        if (cs.display === 'none') return;
        const inset = H.parseInsetFills(cs.boxShadow);

        // A field's text is what must read on its fill: its own ink (Aura's
        // field rule makes it the theme's text unless the site overrides).
        const isField = kind === 'field' && el.matches && el.matches(FIELD_FILL_SELECTOR);
        const ink = isField ? (H.parseCssRgb(cs.webkitTextFillColor) || H.parseCssRgb(cs.color)) : null;
        const unreadable = f => H.isUnreadableStateFill(f, text) && (!ink || ink.a < 0.5 || H.isUnreadableStateFill(f, ink));
        // A fill of its own left on the field (one its own ink reads on).
        let ownFill = false;
        if (inset.fills.length) {
            if (inset.fills.some(unreadable)) writeStateFill(el, 'box-shadow', inset.rest || 'none');
            else ownFill = true;
        }
        const bg = H.parseCssRgb(cs.backgroundColor);
        if (bg && unreadable(bg)) {
            const layer = cs.position === 'fixed' || cs.position === 'absolute' || cs.position === 'sticky';
            // Session 25: a focused field's shell is still its face (Best
            // Buy's white :focus-within shell went the overlay color and
            // the field sat bare on the bar): the field-shell shade.
            const shell = kind === 'field' && !isField ? focusedShellFill(el) : null;
            writeStateFill(el, 'background-color', shell || (kind === 'control' ? stateShadeCss(bg) : layer ? 'var(--aura-overlay)' : 'transparent'));
        } else if (bg && bg.a >= 0.5) ownFill = true;
        const img = cs.backgroundImage;
        if (img && img !== 'none' && img.indexOf('url(') < 0 && H.firstGradientStop) {
            const stop = H.firstGradientStop(img);
            if (stop && unreadable(stop)) writeStateFill(el, 'background-image', 'none');
        }
        // A field with no fill of its own left keeps the site's text-fill
        // when it's `!important` (Adyen's autofill: `-webkit-text-fill-color:
        // #00112c !important`, meant for the white fill that's gone). Aura's
        // field rule sets `color`, so the text-fill is brought into line
        // with it.
        if (isField && !ownFill) {
            const fillInk = H.parseCssRgb(cs.webkitTextFillColor);
            if (fillInk && fillInk.a >= 0.5 && cs.webkitTextFillColor !== cs.color && H.fillContrast(fillInk, text) >= 4.5) {
                writeStateFill(el, '-webkit-text-fill-color', 'var(--aura-text)');
            }
        }
        // Gate (Session 23): the field's own ink must read on what's under
        // it. A site rule can beat the field rule's color (Wells Fargo's
        // #665e5c on Aura's shade) or its transparent fill (MetaFilter's
        // light-blue search under the theme's white text), and a page whose
        // CSP blocks Aura's sheets has no field rule at all (Mastodon):
        // written inline, the theme's text; on a fill it can't read on,
        // the field goes clear.
        if (isField && ink && ink.a >= 0.5) {
            const kept = ownFill && bg && bg.a >= 0.5 ? bg : (inset.fills.length && ownFill ? inset.fills[0] : null);
            const under = kept || H.parseCssRgb(currentTheme.background || '');
            if (under && H.fillContrast(ink, under) < FIELD_INK_MIN) {
                if (kept && H.fillContrast(text, kept) < FIELD_INK_MIN) {
                    writeStateFill(el, 'background-color', 'transparent');
                    if (inset.fills.length) writeStateFill(el, 'box-shadow', inset.rest || 'none');
                }
                writeStateFill(el, 'color', 'var(--aura-text)');
                writeStateFill(el, '-webkit-text-fill-color', 'var(--aura-text)');
            }
        }
    }
    const FIELD_INK_MIN = 3;
    // Every text field, whatever its size: a 0 px field (Toast's until
    // focus) already carries the fill it will show. Decided again only
    // when its class, state attributes or focus changed.
    function settleFieldFills(fields) {
        if (!fields || !fields.length || !currentTheme || !H || !H.parseInsetFills) return;
        const active = document.activeElement;
        for (let i = 0; i < fields.length && i < FIELD_FILL_MAX_PER_PASS; i++) {
            const el = fields[i];
            if (!el.isConnected) continue;
            const key = probeKey(el) + (el === active ? '|f' : '') + (el.value ? '|v' : '') + '|' + stateFillsGen;
            if (fieldFillKeys.get(el) === key) continue;
            fieldFillKeys.set(el, key);
            safeVisit(e => decideStateFill(e, 'field'), el);
        }
        discardOwnMutationRecords();
    }
    // The focused field (inside its shadow root), the wrappers holding it
    // (`:focus-within`, a focus class on a wrapper), its siblings
    // (`:focus ~ label`) and its labels. Runs in the focus event, before
    // the frame that shows the new state.
    const FOCUS_CHAIN_LATE_MS = 260;
    function decideFocusChain(target) {
        if (!target || target.nodeType !== 1 || !currentTheme || !H || !H.parseInsetFills) return;
        const els = [target];
        for (let n = target, d = 0; d < FOCUS_CHAIN_UP; d++) {
            n = n.parentElement || (n.parentNode && n.parentNode.host) || null;
            if (!n || n === document.body || n === document.documentElement) break;
            els.push(n);
        }
        const parent = target.parentElement;
        if (parent) {
            const kids = parent.children;
            for (let i = 0; i < kids.length && els.length < FOCUS_CHAIN_MAX; i++) if (els.indexOf(kids[i]) < 0) els.push(kids[i]);
        }
        try { if (target.labels) for (let i = 0; i < target.labels.length && els.length < FOCUS_CHAIN_MAX; i++) if (els.indexOf(target.labels[i]) < 0) els.push(target.labels[i]); } catch (e) {}
        for (let i = 0; i < els.length; i++) safeVisit(e => decideStateFill(e, 'field'), els[i]);
        if (target.matches && target.matches(FIELD_FILL_SELECTOR)) fieldFillKeys.delete(target);
        discardOwnMutationRecords();
    }
    // A control whose state changed without focus: a <details> opened, a
    // radio or checkbox checked (its labels and the group's), an
    // aria-expanded / -selected / -pressed or `open` flip.
    function decideToggledControls(els) {
        if (!els.length || !currentTheme || !H || !H.parseInsetFills) return;
        for (let i = 0; i < els.length && i < FOCUS_CHAIN_MAX; i++) safeVisit(e => decideStateFill(e, 'control'), els[i]);
        discardOwnMutationRecords();
    }
    function toggledControlsOf(target) {
        const out = [];
        if (!target || target.nodeType !== 1) return out;
        if (target.tagName === 'DETAILS') {
            const s = target.querySelector(':scope > summary');
            if (s) out.push(s);
            return out;
        }
        if (target.tagName === 'INPUT' && /^(radio|checkbox)$/i.test(target.type)) {
            let group = [target];
            if (target.type === 'radio' && target.name) {
                try { group = Array.from((target.form || target.getRootNode()).querySelectorAll('input[type="radio"]')).filter(r => r.name === target.name).slice(0, 8); } catch (e) {}
            }
            group.forEach(inp => {
                try { if (inp.labels) for (let i = 0; i < inp.labels.length; i++) out.push(inp.labels[i]); } catch (e) {}
                if (inp.nextElementSibling) out.push(inp.nextElementSibling);
            });
            return out;
        }
        out.push(target);
        return out;
    }
    const STATE_FLIP_ATTRS = { 'aria-expanded': 1, 'aria-selected': 1, 'aria-pressed': 1, open: 1 };
    function settleStateFlips(records) {
        if (!fullPassCollected || !currentTheme || !H || !H.parseInsetFills) return;
        const els = [];
        for (let r = 0; r < records.length && els.length < FOCUS_CHAIN_MAX; r++) {
            const rec = records[r];
            if (rec.type !== 'attributes' || !STATE_FLIP_ATTRS[rec.attributeName] || rec.target.nodeType !== 1 || isOwnNode(rec.target)) continue;
            toggledControlsOf(rec.target).forEach(e => { if (els.indexOf(e) < 0) els.push(e); });
        }
        decideToggledControls(els);
    }

    // State rules decided ahead of time (Session 23): a rule in the site's
    // readable sheets that paints a fill only in a state (`:focus`,
    // `:focus-within`, `:checked + label`, `[open] > summary`,
    // `[aria-expanded="true"]`, autofill, a sticky iOS `:hover`/`:active`)
    // with a fill the theme's text can't read on is mirrored as one rule
    // in #aura-state-fills, boosted by two IDs over Aura's sheet and the
    // site's own (an ID-scoped !important focus fill too): the state shows
    // themed from its first frame, before any event reaches Aura.
    // Cross-origin sheets (Toast's) can't be read; the focus, toggle and
    // field paths above cover those.
    const STATE_RULE_RE = /:(focus|focus-within|focus-visible|active|hover|checked|autofill|-webkit-autofill|invalid|user-invalid|placeholder-shown)\b|\[(open|aria-expanded|aria-selected|aria-pressed)\b/;
    const STATE_RULE_TEXT_RE = /:(focus|active|hover|checked|autofill|invalid|placeholder-shown)|\[(open|aria-expanded|aria-selected|aria-pressed)/;
    // Layers keep Aura's own overlay decision.
    const STATE_LAYER_SUBJECT_RE = /(^|[^\w-])(dialog|\[popover|\[role=["']?(dialog|alertdialog|menu|listbox|tooltip))/i;
    const FIELD_SUBJECT_RE = /^(input|textarea|select)\b|:(-webkit-)?autofill|:placeholder-shown/i;
    const FOCUS_STATE_RE = /:(focus|focus-within|focus-visible|autofill|-webkit-autofill|invalid|user-invalid|placeholder-shown)\b/;
    const STATE_FILLS_BUDGET_MS = 4;
    const STATE_FILLS_MAX = 700;
    const stateFillSheetScans = new WeakMap();
    const stateFillDeclMemo = new WeakMap(); // rule entry -> [theme key, css]
    let stateFillsStyleEl = null;
    let stateFillsCss = '';
    let stateFillsSig = '';
    let stateFillsGen = 0;
    let stateFillsFrame = 0;
    let stateFillsRootVars = null;
    // A variable the root doesn't define is read on an element the rule
    // targets (gate, 2nd pass: Target's accordion hover is
    // `var(--_nds-accordion-button-hover-background-color)`, set on the
    // component; read as transparent, the white hover went unmirrored).
    // Values are kept across syncs, per theme: a computed read on a page
    // still building forced a full style recalc in every sync, the whole
    // 4 ms budget on Target, one or two rules decided a slice.
    let stateFillVarMissed = false; // a variable whose target isn't rendered yet
    let stateFillVarSel = null;   // the rule being decided
    let stateFillVarCtx;          // its target's style, found on the first miss
    const stateFillVarCache = new Map();   // name -> root value
    const stateFillCtxCache = new Map();   // selector -> its target's value per name
    let stateFillVarKey = null;
    function stateFillVar(name) {
        const key = stateFillTextKey + '|' + (currentTheme && currentTheme.background || '');
        if (key !== stateFillVarKey) { stateFillVarKey = key; stateFillVarCache.clear(); stateFillCtxCache.clear(); stateFillsRootVars = null; }
        let v = stateFillVarCache.get(name);
        if (v == null) {
            if (!stateFillsRootVars) { try { stateFillsRootVars = getComputedStyle(document.documentElement); } catch (e) { return ''; } }
            try { v = stateFillsRootVars.getPropertyValue(name).trim(); } catch (e) { v = ''; }
            stateFillVarCache.set(name, v);
        }
        if (!v && stateFillVarSel) {
            let byName = stateFillCtxCache.get(stateFillVarSel);
            if (!byName) { byName = new Map(); if (stateFillCtxCache.size < 2000) stateFillCtxCache.set(stateFillVarSel, byName); }
            v = byName.get(name);
            if (v == null) {
                if (stateFillVarCtx === undefined) stateFillVarCtx = stateFillContext(stateFillVarSel);
                v = '';
                if (stateFillVarCtx) { try { v = stateFillVarCtx.getPropertyValue(name).trim(); } catch (e) {} }
                else stateFillVarMissed = true;
                // A target not rendered yet is asked again next time.
                if (stateFillVarCtx) byName.set(name, v);
            }
        }
        return v;
    }
    const STATE_PSEUDO_STRIP_RE = /::?(hover|focus-within|focus-visible|focus|active|before|after|placeholder)\b/g;
    function stateFillContext(sel) {
        const parts = sel.split(/,(?![^(]*\))/);
        for (let i = 0; i < parts.length && i < 4; i++) {
            const base = parts[i].replace(STATE_PSEUDO_STRIP_RE, '').trim();
            if (!base) continue;
            let el = null;
            try { el = document.querySelector(base); } catch (e) { continue; }
            if (el) { try { return getComputedStyle(el); } catch (e) { return null; } }
        }
        return null;
    }
    // var(--x, fallback) against the root's computed values, 4 levels.
    function resolveStateFillVars(v) {
        for (let k = 0; k < 4 && v.indexOf('var(') >= 0; k++) {
            v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (m, name, fb) => stateFillVar(name) || (fb || '').trim() || 'transparent');
        }
        return v;
    }
    const NAMED_FILLS = { white: '#ffffff', black: '#000000', whitesmoke: '#f5f5f5', ghostwhite: '#f8f8ff', snow: '#fffafa', ivory: '#fffff0', gainsboro: '#dcdcdc', lightgray: '#d3d3d3', lightgrey: '#d3d3d3', silver: '#c0c0c0' };
    function parseRuleColor(v) {
        if (!v) return null;
        v = resolveStateFillVars(v.trim());
        const m = v.match(/(rgba?|hsla?|color|oklch|oklab|lab|lch)\([^)]*\)|#[0-9a-f]{3,8}\b|\b[a-z]+\b/i);
        if (!m) return null;
        const t = m[0].toLowerCase();
        if (NAMED_FILLS[t]) return H.parseCssRgb(NAMED_FILLS[t]);
        return H.parseCssRgb(t);
    }
    function collectStateFillRule(rule, out) {
        if (rule.cssRules && rule.cssRules.length > 0) {
            for (let k = 0; k < rule.cssRules.length; k++) { try { collectStateFillRule(rule.cssRules[k], out); } catch (e) {} }
        }
        const st = rule.style;
        if (!st) return;
        const sel = rule.selectorText;
        if (!sel || !STATE_RULE_RE.test(sel)) return;
        let bg = '', bgImg = '', shadow = '', color = '', textFill = '';
        try {
            bg = st.getPropertyValue('background-color') || '';
            const short = st.getPropertyValue('background') || '';
            if (!bg && short && short.indexOf('gradient') < 0 && short.indexOf('url(') < 0) bg = short;
            bgImg = st.getPropertyValue('background-image') || (short.indexOf('gradient') >= 0 ? short : '');
            shadow = st.getPropertyValue('box-shadow') || '';
            color = st.getPropertyValue('color') || '';
            textFill = st.getPropertyValue('-webkit-text-fill-color') || '';
        } catch (e) { return; }
        if (!bg && !bgImg && !shadow && !color && !textFill) return;
        out.push([sel, bg, bgImg, shadow, color, textFill]);
    }
    // The state's text must read on the state's fill (gate, Session 23:
    // 164 hover / pressed flags across 70 sites). Aura's link blue on the
    // shade a hovered button-link gets (Discord 2.5:1, CNET 1.4:1), the
    // theme's text on a kept brand fill (Zoom's blue, GOV.UK's yellow),
    // and a state rule's own dark ink on the dark theme (USCIS, Safeway).
    const STATE_INK_MIN = 3;
    const LINK_SUBJECT_RE = /^a(?![\w-])/i;
    // `shaded`: the fill is Aura's own state shade (or the surface), which
    // the theme's text always reads on: the text goes with it, whatever
    // the subject's tag (a `.btn:hover` link keeps Aura's link blue
    // otherwise). A kept brand fill the theme's text can't read on is
    // shaded too: the theme's background as ink failed where Aura's own
    // rules had already replaced that fill (wikihow's buttons went
    // page-on-page).
    const INK_TEXT = ['color: var(--aura-text) !important', '-webkit-text-fill-color: var(--aura-text) !important'];
    // The theme's page and link colors, from the theme itself, once per
    // theme: a computed read of the root forced a full style recalc in
    // every sync (Amazon search at 4x: 40+ ms before first paint).
    let stateTokensKey = null;
    let stateTokens = null;
    function stateFillTokens() {
        if (!currentTheme) return null;
        const key = stateFillTextKey + '|' + (currentTheme.background || '');
        if (key === stateTokensKey && stateTokens) return stateTokens;
        const parse = v => v ? (H.parseCssRgb(v) || (H.parseHexColor && H.parseHexColor(v))) : null;
        const bg = parse(currentTheme.background || '');
        if (!bg) return null;
        let link = null;
        try { link = parse(themeLinkColor(currentTheme)); } catch (e) {}
        stateTokensKey = key;
        stateTokens = { key, bg, link };
        return stateTokens;
    }
    function stateInkDecls(subjects, under, shaded, c, color, textFill, text) {
        if (shaded) return INK_TEXT;
        const tokens = stateFillTokens();
        const themeBg = tokens && tokens.bg;
        if (!themeBg) return [];
        const ruleInk = parseRuleColor(textFill) || parseRuleColor(color);
        if (!under && !(ruleInk && ruleInk.a >= 0.5)) return [];
        // A kept fill the theme's text can't read on is shaded whatever
        // the rule's own ink: the element's text may be Aura's inline color,
        // decided at rest, which no sheet outranks (DMV's mint hover under
        // white, GOV.UK's yellow), and Aura's own rules may already have
        // replaced the fill the site's ink was meant for (UCLA's and
        // Polygon's white text on the light page).
        if (under && c && H.fillContrast(text, under) < STATE_INK_MIN) {
            return ['background-color: ' + stateShadeCss(c) + ' !important'].concat(INK_TEXT);
        }
        const ground = under || themeBg;
        const ink = ruleInk && ruleInk.a >= 0.5 ? ruleInk
            : subjects.some(sub => LINK_SUBJECT_RE.test(sub)) ? (tokens.link || text) : text;
        if (H.fillContrast(ink, ground) >= STATE_INK_MIN) {
            // The site's own pairing reads: it shows, fill and ink together,
            // over the color Aura chose for the rest state (DMV's blue
            // button keeps Aura's white, which its mint hover can't carry)
            // and over Aura's rules that would replace the fill.
            if (!under || !(ruleInk && ruleInk.a >= 0.5)) return [];
            const css = o => 'rgb(' + o.r + ', ' + o.g + ', ' + o.b + ')';
            return ['background-color: ' + css(under) + ' !important',
                'color: ' + css(ruleInk) + ' !important', '-webkit-text-fill-color: ' + css(ruleInk) + ' !important'];
        }
        return H.fillContrast(text, ground) >= STATE_INK_MIN ? INK_TEXT : [];
    }
    function stateFillDecls(entry, text) {
        const [sel, bg, bgImg, shadow, color, textFill] = entry;
        stateFillVarSel = sel;
        stateFillVarCtx = undefined;
        try { return stateFillDeclsIn(entry, text); } finally { stateFillVarSel = null; stateFillVarCtx = undefined; }
    }
    function stateFillDeclsIn(entry, text) {
        const [sel, bg, bgImg, shadow, color, textFill] = entry;
        const decls = [];
        // The decision is per selector of the list: its subject (the last
        // compound) says whether it's a field, a layer or a control.
        const subjects = sel.split(/,(?![^(]*\))/).map(s => s.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/).pop() || '');
        if (subjects.some(sub => STATE_LAYER_SUBJECT_RE.test(sub))) return '';
        const focusy = FOCUS_STATE_RE.test(sel);
        const fieldy = subjects.every(sub => FIELD_SUBJECT_RE.test(sub));
        const c = parseRuleColor(bg);
        let under = null, shaded = false;
        if (c && H.isUnreadableStateFill(c, text)) {
            const fill = fieldy ? 'transparent' : focusy ? 'var(--aura-surface)' : stateShadeCss(c);
            decls.push('background-color: ' + fill + ' !important');
            shaded = fill !== 'transparent';
        } else if (c && c.a >= 0.5) under = c;
        if (bgImg && bgImg.indexOf('url(') < 0) {
            const stop = H.firstGradientStop ? H.firstGradientStop(resolveStateFillVars(bgImg)) : null;
            if (stop && H.isUnreadableStateFill(stop, text)) decls.push('background-image: none !important');
        }
        if (shadow && /\binset\b/.test(shadow)) {
            const ins = H.parseInsetFills(resolveStateFillVars(shadow));
            if (ins.fills.some(f => H.isUnreadableStateFill(f, text))) decls.push('box-shadow: ' + (ins.rest || 'none') + ' !important');
        }
        // Fields keep the field path's ink decision.
        const ink = fieldy ? [] : stateInkDecls(subjects, under, shaded, c, color, textFill, text);
        decls.push(...ink);
        if (!decls.length) return '';
        // Each selector of the list on its own: a pseudo-element can't go
        // inside :is(), and one invalid part would drop the whole rule.
        const parts = sel.split(/,(?![^(]*\))/).map(s => s.trim()).filter(Boolean).map(s => {
            const m = s.match(/^(.*?)(::?(before|after))$/);
            const base = m ? m[1] : s;
            if (!base || base.indexOf('::') >= 0) return '';
            try { stateFillFrag.querySelector(base); } catch (e) { return ''; }
            // Not under the authored-paint probe, as Aura's other sheets
            // (Session 25: NPS's opened menu toggle, `var(--bs-white)`
            // mirrored as transparent, read as the site's own and its
            // face dropped by the button step).
            return ':is(' + base + '):not(#aura-sf-a):not(#aura-sf-b):not(#aura-sf-c):where(:not([data-aura-probe]))' + (m ? '::' + m[3] : '');
        }).filter(Boolean);
        if (!parts.length) return '';
        let css = parts.join(', ') + ' { ' + decls.join('; ') + '; }';
        // The text inside follows the state's ink: the tags Aura's own
        // sheet colors would keep the link blue or the theme's text.
        if (ink.length) {
            const inner = parts.filter(p => p.indexOf('::') < 0).map(p => p + ' :is(' + STATE_INNER_TEXT + ')');
            if (inner.length) css += '\n' + inner.join(', ') + ' { color: inherit !important; -webkit-text-fill-color: inherit !important; }';
        }
        return css;
    }
    // And text the contrast step gave a fill of its own (Target's link
    // span kept link blue on the hover shade). Text it colored with
    // `color` only shows the state's inherited fill already; matching
    // every [data-aura-ink] here doubled NFL's fast-scroll frame times.
    const STATE_INNER_TEXT = 'a, h1, h2, h3, h4, h5, h6, p, li, label, strong, em, b, i, small, cite, code, summary, [data-aura-inkf]';
    const stateFillFrag = typeof document !== 'undefined' ? document.createDocumentFragment() : null;
    // At most one sync every STATE_FILLS_GAP_MS: a page adding sheets as
    // it loads (Amazon: 34 syncs in 3 s at 4x, ~17 ms each) or scrolls
    // (CNN's ads) rescanned in every frame. States show on a tap, not in
    // the first frames.
    const STATE_FILLS_GAP_MS = 300;
    const STATE_FILLS_RETRY_MS = STATE_FILLS_GAP_MS;
    const STATE_FILLS_RETRIES = 8;
    let stateFillsRetry = 0;
    let stateFillsRetryAt = 0;
    let stateFillsLast = 0;
    function scheduleStateFills() {
        if (stateFillsFrame || !currentTheme) return;
        const wait = Math.max(0, stateFillsLast + STATE_FILLS_GAP_MS - performance.now());
        stateFillsFrame = setTimeout(() => requestAnimationFrame(() => {
            stateFillsFrame = 0;
            stateFillsLast = performance.now();
            safePass(syncStateFills);
        }), wait);
    }
    function syncStateFills() {
        if (!currentTheme || !document.styleSheets || !H || !H.parseInsetFills) return;
        const text = stateFillThemeText();
        if (!text) return;
        // Nothing to do when no sheet changed since the last complete sync
        // (sheets and rule counts; the theme in the memo key).
        let sig = '';
        try {
            const sheets = document.styleSheets;
            let n = 0;
            for (let i = 0; i < sheets.length; i++) { try { n += sheets[i].cssRules.length; } catch (e) {} }
            sig = sheets.length + ':' + n + '|' + stateFillTextKey + '|' + (currentTheme.background || '');
        } catch (e) {}
        // Rules waiting on a target that wasn't rendered are tried again
        // when nodes are added, at most every STATE_FILLS_RETRY_MS.
        const retryDue = stateFillsRetry > 0 && performance.now() - stateFillsRetryAt >= STATE_FILLS_RETRY_MS;
        if (sig && sig === stateFillsSig && !retryDue && (!stateFillsCss || (stateFillsStyleEl && stateFillsStyleEl.isConnected))) return;
        if (retryDue) stateFillsRetryAt = performance.now();
        const entries = [];
        const deadline = performance.now() + STATE_FILLS_BUDGET_MS;
        let unfinished = false;
        try {
            const sheets = document.styleSheets;
            for (let i = 0; i < sheets.length; i++) {
                const sheet = sheets[i];
                const owner = sheet.ownerNode;
                if (owner && owner.id && owner.id.indexOf('aura-') === 0) continue;
                let rules;
                try { rules = sheet.cssRules; } catch (e) { continue; }
                if (!rules) continue;
                const len = rules.length;
                let prev = stateFillSheetScans.get(sheet);
                if (!prev || len < prev.len) {
                    prev = { len: 0, entries: [] };
                    const t = owner && owner.localName === 'style' ? owner.textContent : '';
                    if (t && !STATE_RULE_TEXT_RE.test(t)) prev.len = len;
                    stateFillSheetScans.set(sheet, prev);
                }
                if (len > prev.len) {
                    if (performance.now() >= deadline) { unfinished = true; continue; }
                    let k = prev.len;
                    for (; k < len; k++) {
                        try { if (rules[k]) collectStateFillRule(rules[k], prev.entries); } catch (e) {}
                        if ((k & 63) === 63 && performance.now() >= deadline) { k++; break; }
                    }
                    prev.len = k;
                    if (k < len) unfinished = true;
                }
                for (let k = 0; k < prev.entries.length && entries.length < STATE_FILLS_MAX; k++) entries.push(prev.entries[k]);
            }
        } catch (e) {}
        if (unfinished) scheduleStateFills();
        const rules = [];
        const tokens = stateFillTokens();
        if (!tokens) { scheduleStateFills(); return; }
        const memoKey = tokens.key;
        // Decided within a budget too: a sheet of thousands of state rules
        // (Amazon's) cost one 300+ ms task before first paint. The rest
        // are decided in the next frames, memoized per theme.
        const declDeadline = deadline;
        let undecided = false;
        let retry = 0;
        for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            let m = stateFillDeclMemo.get(e);
            if (!m || m[0] !== memoKey) {
                if (performance.now() >= declDeadline) { undecided = true; continue; }
                stateFillVarMissed = false;
                const tries = m && m[2] ? m[2] : 0;
                m = [memoKey, stateFillDecls(e, text), tries + 1];
                // Decided again in a later sync, once its target renders
                // (a few times: most components a sheet styles never do).
                if (stateFillVarMissed && tries + 1 < STATE_FILLS_RETRIES) { m[0] = memoKey + '|retry'; retry++; }
                stateFillDeclMemo.set(e, m);
            }
            if (m[1]) rules.push(m[1]);
        }
        // Written once all are decided: each rewrite restyles the page.
        if (undecided) { scheduleStateFills(); return; }
        stateFillsSig = unfinished ? '' : sig;
        if (retry && !stateFillsRetry) stateFillsRetryAt = performance.now();
        stateFillsRetry = retry;
        const css = rules.join('\n');
        if (css === stateFillsCss && (!css || (stateFillsStyleEl && stateFillsStyleEl.isConnected))) return;
        stateFillsCss = css;
        if (!stateFillsStyleEl) {
            stateFillsStyleEl = document.createElement('style');
            stateFillsStyleEl.id = 'aura-state-fills';
        }
        stateFillsStyleEl.textContent = css;
        if (css && !stateFillsStyleEl.isConnected) (document.head || document.documentElement).appendChild(stateFillsStyleEl);
        // Fields decided before these rules saw the site's fill (an
        // autofill shadow kept with its own dark ink, which the mirror then
        // removed): decided again against what shows now.
        stateFillsGen++;
        try { settleFieldFills(document.querySelectorAll(FIELD_FILL_SELECTOR)); } catch (e) {}
    }
    function removeStateFills() {
        stateFillsCss = '';
        stateFillsSig = '';
        if (stateFillsStyleEl) stateFillsStyleEl.remove();
        revertStateFills();
    }

    // 3d-quinquies. FADES — a gradient from transparent into the color of
    // what it sits on, laid over the end of a scrolling row or of clipped
    // text (GitHub's carousel rows, Airbnb's category row, WebMD's tab row:
    // ::before/::after; Google's AI Overview "Show more" collapse: a div).
    // The strip leaves gradients alone, so a white fade stayed white on a
    // dark page; a large div fade was cleared as a layout gradient, so the
    // collapsed text ran under the "Show more" button (G-6). Same idea as
    // the mask rule: when the fade's opaque color matches the authored
    // paint behind it, repaint the gradient in the themed color of what's
    // behind it now (H.themeGradient keeps each stop's alpha). Anything
    // else (a dark text scrim over a photo) keeps its authored gradient.
    // Element fades are written inline; pseudo-element fades as rules in
    // the pseudo override sheet (document only: that sheet doesn't reach
    // into shadow roots).
    const fadePaints = new Map();        // element -> saved inline background-image
    const fadePseudoRules = new Map();   // "token::before" -> rule
    let fadeTokenCounter = 0;
    const FADE_MAX_PER_PASS = 80;
    const FADE_ANCESTOR_DEPTH = 8;

    function isFadePaint(bg, img) {
        return !!(img && img !== 'none' && H.classifyAuthoredPaint
            && H.classifyAuthoredPaint({ bg, img }, 'layer') === 'fade');
    }

    // Nominates [el, pseudo|null, img]. Pseudo-elements are read only on
    // positioned hosts: an absolutely positioned fade is laid out against
    // its host, and reading ::before/::after on every static element would
    // double the walk's style reads.
    function visitFadeElement(el, out, masksOut) {
        // Each budget gates its own half (Session 12, R-5): on a long
        // Reddit thread the empty absolute layers filled the fade budget
        // first, and the "N more replies" pseudo masks of comments loaded
        // later were never looked at.
        const fadesFull = out.length >= FADE_MAX_PER_PASS;
        if (fadesFull && !(masksOut && masksOut.length < PSEUDO_MASK_MAX_PER_PASS)) return;
        if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName] && el.tagName !== 'BUTTON') return;
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return; }
        if (fadesFull) {
            // Masks only.
        } else if (fadePaints.has(el)) {
            out.push([el, null]);
        } else if (cs.backgroundImage !== 'none' && isFadePaint(cs.backgroundColor, cs.backgroundImage)) {
            out.push([el, null]);
        } else if (cs.position === 'absolute' && !el.firstChild) {
            // An empty overlay whose gradient one of our rules hides (the
            // Google answer-card rule clears every block's background-image,
            // the AI Overview's collapse fade included): settleFades reads
            // its authored paint through the probe.
            out.push([el, null]);
        }
        if (cs.position === 'static' || el.getRootNode() !== document) return;
        for (let i = 0; i < 2; i++) {
            const pseudo = i === 0 ? '::before' : '::after';
            const token = el.getAttribute('data-aura-fade');
            if (token && pseudoMaskRules.has(token + pseudo)) { if (masksOut) masksOut.push([el, pseudo]); continue; }
            if (token && fadePseudoRules.has(token + pseudo)) { if (!fadesFull) out.push([el, pseudo]); continue; }
            let ps;
            try { ps = getComputedStyle(el, pseudo); } catch (e) { continue; }
            if (ps.content === 'none' || ps.content === 'normal') continue;
            if (ps.backgroundImage === 'none') {
                if (masksOut && masksOut.length < PSEUDO_MASK_MAX_PER_PASS && isPseudoMaskShape(ps)) masksOut.push([el, pseudo]);
                continue;
            }
            if (fadesFull || (ps.position !== 'absolute' && ps.position !== 'fixed')) continue;
            if (isFadePaint(ps.backgroundColor, ps.backgroundImage)) out.push([el, pseudo]);
        }
    }

    function writeFadePseudoRules() {
        pseudoBgRulesByToken.set('fades', Array.from(fadePseudoRules.values()).join('\n'));
        const css = Array.from(pseudoBgRulesByToken.values()).join('\n');
        const sheet = ensurePseudoBgStyleEl();
        if (sheet.textContent !== css) sheet.textContent = css;
    }

    function releaseFadeHost(el) {
        const token = el.getAttribute('data-aura-fade');
        return !!(token && fadePseudoRules.delete(token + '::host'));
    }

    function releaseFade(el, pseudo) {
        if (pseudo) {
            const token = el.getAttribute('data-aura-fade');
            return !!(token && fadePseudoRules.delete(token + pseudo));
        }
        const saved = fadePaints.get(el);
        if (!saved) return false;
        try {
            if (saved[0]) el.style.setProperty('background-image', saved[0], saved[1]);
            else el.style.removeProperty('background-image');
        } catch (e) {}
        fadePaints.delete(el);
        return false;
    }

    function settleFades(cands) {
        if (!cands.length || !currentTheme || !H || !H.gradientFadeColor) return;
        // The authored gradient: element fades are read through the probe
        // (our inline repaint is lifted); a pseudo-element's gradient is
        // read with our rule off.
        const els = [];
        const elIndex = new Map();
        const pseudos = [];
        for (let i = 0; i < cands.length; i++) {
            const [el, pseudo] = cands[i];
            if (!el.isConnected) { releaseFade(el, pseudo); continue; }
            if (pseudo) pseudos.push(i);
            else if (!elIndex.has(el)) { elIndex.set(el, els.length); els.push(el); }
        }
        let rulesChanged = false;
        const pseudoImg = new Map();
        const hostFill = new Map();
        if (pseudos.length) {
            const sheet = pseudoBgStyleEl;
            if (sheet && fadePseudoRules.size) sheet.disabled = true;
            for (const i of pseudos) {
                const [el, pseudo] = cands[i];
                let ps;
                try { ps = getComputedStyle(el, pseudo); } catch (e) { continue; }
                pseudoImg.set(i, isFadePaint(ps.backgroundColor, ps.backgroundImage) ? ps.backgroundImage : null);
                if (isButtonLikeElement(el)) {
                    try { hostFill.set(i, H.parseCssRgb(getComputedStyle(el).backgroundColor)); } catch (e) {}
                }
            }
            if (sheet) sheet.disabled = false;
        }
        const own = els.length ? readAuthoredPaint(els) : [];
        // What each fade sits on: the host for a pseudo-element, else the
        // parent, up the tree.
        const chains = cands.map(([el, pseudo]) => {
            const chain = [];
            for (let n = pseudo ? el : maskParentOf(el), d = 0; n && d < FADE_ANCESTOR_DEPTH
                && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) chain.push(n);
            return chain;
        });
        const flat = [].concat(...chains);
        const behindPaint = flat.length ? readAuthoredPaint(flat) : [];
        for (let i = 0, k = 0; i < cands.length; k += chains[i].length, i++) {
            const [el, pseudo] = cands[i];
            if (!el.isConnected) continue;
            const o = pseudo ? null : own[elIndex.get(el)];
            // A cover over the element's own fill (scroll shadows) fades
            // into that fill, which the strip removed: it sits on that.
            let selfFill = o && !isFadePaint(o.bg, o.img) && H.selfCoverFadeFill ? H.selfCoverFadeFill(o) : null;
            // Only once that fill is gone (a kept fill keeps its covers).
            if (selfFill) {
                let live = null;
                try { live = H.parseCssRgb(getComputedStyle(el).backgroundColor); } catch (e) {}
                if (live && live.a >= 0.5) selfFill = null;
            }
            const img = pseudo ? pseudoImg.get(i) : (o && (selfFill || isFadePaint(o.bg, o.img)) ? o.img : null);
            const chain = chains[i];
            // What it sits on: the nearest authored fill. A photo (a url()
            // background) first means it's a text scrim over an image, not
            // a fade into the page: kept as authored.
            let behind = selfFill;
            let onImage = false;
            for (let j = 0; j < chain.length && !behind && !onImage; j++) {
                const p = behindPaint[k + j];
                const c = H.parseCssRgb(p && p.bg);
                if (c && c.a >= 0.5) behind = c;
                else if (p && p.img && /url\(/i.test(p.img)) onImage = true;
            }
            if (!img || onImage || !H.isMaskFill(H.gradientFadeColor(img), behind)) {
                if (releaseFade(el, pseudo)) rulesChanged = true;
                if (pseudo && releaseFadeHost(el)) rulesChanged = true;
                continue;
            }
            // Fade into what's behind it now: the nearest painted node (a
            // themed layer, a kept card or button), else the page. A
            // button's own pseudo fade (Airbnb's row arrow) fades the row
            // into what's behind the button, not into the button.
            let color = 'var(--aura-bg)';
            const from = pseudo && isButtonLikeElement(el) ? 1 : 0;
            for (let j = from; j < chain.length; j++) {
                let bg = '';
                try { bg = getComputedStyle(chain[j]).backgroundColor; } catch (e) { continue; }
                const c = H.parseCssRgb(bg);
                if (c && c.a >= 0.5) { color = bg; break; }
            }
            const themed = H.themeGradient(img, color);
            if (!themed) continue;
            if (pseudo) {
                let token = el.getAttribute('data-aura-fade');
                if (!token) { token = String(++fadeTokenCounter); el.setAttribute('data-aura-fade', token); }
                const rule = `[data-aura-fade="${token}"]${pseudo} { background-image: ${themed} !important; }`;
                if (fadePseudoRules.get(token + pseudo) !== rule) { fadePseudoRules.set(token + pseudo, rule); rulesChanged = true; }
                // The control that carries the fade, filled with the fade's
                // opaque color, is the fade's solid end (Session 10, A-6:
                // Airbnb's white 20x40 row arrows; Target's white arrow disc
                // on its chip row): it takes the same color, its icon the
                // theme text. Behind the probe guard, so the site's own fill
                // stays readable to the authored-paint reads.
                const host = hostFill.get(i);
                if (host && host.a >= 0.5 && H.isMaskFill(H.gradientFadeColor(img), host)) {
                    const hostRule = `[data-aura-fade="${token}"]:where(:not([data-aura-probe])) { background-color: ${color} !important; color: var(--aura-text) !important; }`;
                    if (fadePseudoRules.get(token + '::host') !== hostRule) { fadePseudoRules.set(token + '::host', hostRule); rulesChanged = true; }
                } else if (releaseFadeHost(el)) rulesChanged = true;
            } else {
                if (!fadePaints.has(el)) fadePaints.set(el, [el.style.getPropertyValue('background-image'), el.style.getPropertyPriority('background-image')]);
                if (el.style.getPropertyValue('background-image') !== themed || el.style.getPropertyPriority('background-image') !== 'important') {
                    el.style.setProperty('background-image', themed, 'important');
                }
            }
        }
        if (rulesChanged) writeFadePseudoRules();
    }

    // Pseudo-element masks (Session 8d, R-4): the mask rule's shape as a
    // ::before/::after, which neither the strip nor the element mask rule
    // can reach. Reddit's "N more replies" row: `.more-comments-partial::
    // before { position: absolute; inset-inline-start: -24px; width: 24px;
    // height: 100%; background-color: var(--color-neutral-background) }`,
    // a strip in the page color hung beside its host to cut the parent's
    // thread line off below the curve. With iOS in dark mode that's
    // #0E1113: black squares on a colored theme. A small solid pseudo whose
    // fill matches what its host sits on is painted the themed color of
    // what's behind it now, like an element mask. Nested comments sit
    // deeper than any ancestor walk, so the page's own root fill is the
    // fallback for "what it sits on" (authoredPageFill).
    const pseudoMaskRules = new Map();   // "token::before" -> rule (shares the fade token)
    const PSEUDO_MASK_MAX_PER_PASS = 80;
    const PSEUDO_MASK_DEPTH = 12;
    function isPseudoMaskShape(ps) {
        if (ps.position !== 'absolute' || ps.display === 'none' || ps.visibility === 'hidden' || ps.opacity === '0') return false;
        const c = H.parseCssRgb(ps.backgroundColor);
        if (!c || c.a < 0.5) return false;
        const w = parseFloat(ps.width);
        const h = parseFloat(ps.height);
        return !!(H.isMaskShape && H.isMaskShape({ width: w, height: h }));
    }

    // The fill the site paints its page with (html, else body), read with
    // Aura's root paint lifted for one style read in this task; cached per
    // root class names.
    let pageFillCache = null;
    function authoredPageFill() {
        const de = document.documentElement;
        const body = document.body;
        if (!de || !body) return null;
        const key = String(de.getAttribute('class') || '') + '|' + String(body.getAttribute('class') || '');
        if (pageFillCache && pageFillCache.key === key) return pageFillCache.fill;
        const roots = [body, de];
        const props = ['background-color', 'background-image'];
        const saved = roots.map(r => props.map(p => [p, r.style.getPropertyValue(p), r.style.getPropertyPriority(p)]));
        let fill = null;
        try {
            roots.forEach(r => {
                r.setAttribute('data-aura-notrans', '');
                r.setAttribute('data-aura-rootprobe', '');
                props.forEach(p => r.style.removeProperty(p));
            });
            for (let i = 0; i < roots.length && !fill; i++) {
                const cs = getComputedStyle(roots[i]);
                const c = H.parseCssRgb(cs.backgroundColor);
                if (c && c.a >= 0.5) { fill = c; break; }
                // Session 25: a page painted by a gradient on its body
                // (Coolmath's #060d19 over html's #131b29) is that color.
                const g = H.firstGradientStop && H.firstGradientStop(cs.backgroundImage);
                if (g && g.a >= 0.5) fill = g;
            }
        } catch (e) {}
        roots.forEach((r, i) => {
            r.removeAttribute('data-aura-rootprobe');
            saved[i].forEach(([p, v, prio]) => { if (v) r.style.setProperty(p, v, prio); });
            notransPending.push(r);
        });
        if (!notransRaf) notransRaf = requestAnimationFrame(clearNotrans);
        pageFillCache = { key, fill };
        return fill;
    }

    // SITE COLORS (Session 23, RD-2 and R-6) — a fill still showing the
    // site's own page color, or a tint of its family, on the themed page.
    // Reddit masks thread lines with the page color on whatever element
    // is handy (the collapsed thread's ⊕ is `svg.uncollapse-icon …
    // bg-neutral-background`: #0e1113 on the theme, a small box where the
    // lines curve), and a community's theme paints the highlighted
    // thread's indent column and the community bar in its own dark tint
    // (#200a0b on a #0e1113 page, IMG_1026). Fills on non-layout tags,
    // custom elements, shadow roots and pseudo-elements kept those, and a
    // dark tint of a hue passed as a meaning color. Read from computed
    // style, so whatever Aura already themed never matches:
    //   - the page's color or its family (a few L* from the page, low
    //     chroma), on any element without media: it was meant to be the
    //     page, so it takes the theme's page color (a mask still masks);
    //   - a chromatic fill on a large surface (a bar across the screen, a
    //     tall column, a panel) that isn't a control, a link, a status or
    //     media: a community or brand color, themed. Logos, avatars,
    //     buttons and meaning hues (small) keep their colors;
    //   - (gate, dark themes) a dark neutral fill that no step decided
    //     (a light site's black ☰ lines, labels and panels on a dark
    //     theme; a dark site's near-black headers a few L* off its page):
    //     the neutral state shade, the button and meaning steps' rule, so
    //     the same gray on the same surface looks the same everywhere.
    const siteColorPaints = new Map();     // el -> [site inline background-color, priority, key]
    const siteColorPseudoRules = new Map(); // "token::before" -> rule
    const SITE_COLOR_MAX_PER_PASS = 200;
    const SITE_FAMILY_MAX_DL = 5;
    const SITE_FAMILY_MAX_CHROMA = 40;
    // A tile holding a logo or an icon keeps its fill (the logo was drawn
    // for it).
    const SITE_COLOR_MEDIA_SELECTOR = 'img, video, canvas, picture, iframe, object, embed, svg';
    const SITE_COLOR_SKIP_TAGS = { HTML: 1, BODY: 1, IMG: 1, VIDEO: 1, CANVAS: 1, PICTURE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, INPUT: 1, TEXTAREA: 1, SELECT: 1, OPTION: 1, BUTTON: 1, A: 1, SCRIPT: 1, STYLE: 1, LINK: 1, META: 1, PATH: 1, USE: 1, CIRCLE: 1, RECT: 1, G: 1 };
    let siteColorPage = undefined;
    let siteColorPageKey = null;
    function siteColorPageFill() {
        const key = String(document.documentElement.getAttribute('class') || '') + '|' + String(document.body ? document.body.getAttribute('class') || '' : '');
        if (key !== siteColorPageKey) { siteColorPageKey = key; siteColorPage = authoredPageFill() || { r: 255, g: 255, b: 255, a: 1 }; }
        return siteColorPage;
    }
    // Opaque fills only (a translucent black pill over a video is a scrim).
    // The family (a tint a few L* from the page) only on a dark page: on a
    // light one a pale tint is a state or a meaning (a selected tab's
    // lavender), and only the page's exact color counts.
    function isSitePageFamily(c, page) {
        if (!c || c.a < 0.95 || !page) return false;
        if (Math.max(Math.abs(c.r - page.r), Math.abs(c.g - page.g), Math.abs(c.b - page.b)) <= 8) return true;
        if (H.relativeLuminance(page.r, page.g, page.b) >= 0.2) return false;
        const chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
        return chroma <= SITE_FAMILY_MAX_CHROMA && H.lightnessStar && Math.abs(H.lightnessStar(c) - H.lightnessStar(page)) <= SITE_FAMILY_MAX_DL;
    }
    function isLargeSiteSurface(r, vw) {
        if (!r || r.width < 1 || r.height < 1) return false;
        if (r.width >= vw * 0.85 && r.height >= 24) return true;           // a bar
        if (r.height >= 120 && r.height >= r.width * 3) return true;       // a column
        return r.width * r.height >= 60000;                                // a panel
    }
    function siteColorKind(el, c, pseudo, box) {
        if (!c || c.a < 0.5) return null;
        // A fill the meaning step decided (kept, toned or shaded), or a
        // control's face (Session 24, BL-3: Toast's full-width Checkout
        // pill read as a brand bar and took the page color).
        if (!pseudo && (meaningPaints.has(el) || isControlFaceElement(el))) return null;
        const theme = H.parseCssRgb(currentTheme && currentTheme.background || '');
        if (theme && Math.max(Math.abs(c.r - theme.r), Math.abs(c.g - theme.g), Math.abs(c.b - theme.b)) <= 2) return null;
        const page = siteColorPageFill();
        // A dark site's page color takes any theme (Reddit's #0e1113 on a
        // dark or the light preset). A light site's white fills are the
        // light-surface steps' to decide: on a dark theme a white span is
        // as often an icon's ink (UC Davis' ☰ lines) as a surface, and the
        // light preset keeps a light site's own light fills (turning every
        // white card of a heavy page into the theme's page color made its
        // passes 2-3x longer, frames up to 200 ms).
        const pageDark = H.relativeLuminance(page.r, page.g, page.b) < 0.2;
        const themeDark = !!theme && H.relativeLuminance(theme.r, theme.g, theme.b) < 0.2;
        if (pageDark && isSitePageFamily(c, page)) return 'page';
        const neutral = siteNeutralShade(el, c, page, theme, themeDark, box);
        if (neutral) return neutral;
        if (pseudo || !H.isChromaticFill(c)) return null;
        const role = el.getAttribute && el.getAttribute('role');
        if (role && /^(button|link|alert|status|img|progressbar|meter|tab|option|switch|checkbox|radio)$/.test(role)) return null;
        if (isButtonLikeElement(el)) return null;
        let r;
        try { r = el.getBoundingClientRect(); } catch (e) { return null; }
        return isLargeSiteSurface(r, passViewport().vw) ? 'surface' : null;
    }
    const SITE_NEUTRAL_MAX_CHROMA = 24;
    const SITE_NEUTRAL_DARK_MAX_L = 25;    // L* of a fill on the dark theme's side
    const SITE_TINT_MIN_CHROMA = 6;        // a pale tint on the light preset
    const SITE_TINT_MIN_L = 85;
    let siteThemeShadesKey = null;
    let siteThemeShades = [];
    // The colors Aura's sheets paint with (its tokens resolved).
    function siteThemeShadeList() {
        const key = currentTheme ? [currentTheme.background, currentTheme.text].join('|') : '';
        if (key === siteThemeShadesKey) return siteThemeShades;
        siteThemeShadesKey = key;
        siteThemeShades = [];
        try {
            const rs = getComputedStyle(document.documentElement);
            ['--aura-bg', '--aura-surface', '--aura-overlay', '--aura-text'].forEach(v => {
                const c = H.parseCssRgb(rs.getPropertyValue(v).trim()) || (H.parseHexColor && H.parseHexColor(rs.getPropertyValue(v).trim()));
                if (c) siteThemeShades.push(c);
            });
        } catch (e) {}
        return siteThemeShades;
    }
    // A mix of the theme's page and text (a state shade Aura wrote) or one
    // of its tokens.
    function isThemeShade(c, theme, text) {
        const near = (a, b, d) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= d;
        if (siteThemeShadeList().some(t => near(c, t, 2))) return true;
        if (!theme || !text) return false;
        const d = [text.r - theme.r, text.g - theme.g, text.b - theme.b];
        const len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
        if (!len) return false;
        const t = Math.max(0, Math.min(1, ((c.r - theme.r) * d[0] + (c.g - theme.g) * d[1] + (c.b - theme.b) * d[2]) / len));
        return near(c, { r: theme.r + d[0] * t, g: theme.g + d[1] * t, b: theme.b + d[2] * t }, 3);
    }
    function siteNeutralShade(el, c, page, theme, themeDark, box) {
        // On the light preset a light site's whites and pale grays are
        // already the theme's side (cards, a modal's title bar), and its
        // dark fills are CTAs: only pale tints.
        if (!theme || c.a < 0.95 || !H.neutralStateShade || !H.lightnessStar) return null;
        const chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
        if (chroma > SITE_NEUTRAL_MAX_CHROMA) return null;
        const L = H.lightnessStar(c);
        // The light preset: a pale tint (Yahoo Mail's lavender section tag,
        // Ulta's and OfferUp's pink tags, Venmo's beige alert) takes the
        // shade too. Whites and pale grays stay (cards, title bars).
        if (!themeDark) {
            if (chroma < SITE_TINT_MIN_CHROMA || L < SITE_TINT_MIN_L) return null;
        } else if (L > SITE_NEUTRAL_DARK_MAX_L) return null;
        const text = stateFillThemeText();
        if (!text || isThemeShade(c, theme, text)) return null;
        if (auraWroteInlineBg(el) || stateFillPaints.has(el) || /aura/.test(el.style.getPropertyValue('background-color'))) return null;
        let themedUnder = null;
        for (let n = maskParentOf(el), d = 0; n && n.nodeType === 1 && d < 12; n = maskParentOf(n), d++) {
            let u;
            try { u = H.parseCssRgb(getComputedStyle(n).backgroundColor); } catch (e) { u = null; }
            if (u && u.a >= 0.5) { themedUnder = u; break; }
        }
        if (!themedUnder) themedUnder = theme;
        // (A pale tint differs from what it sits on by hue, not lightness.)
        if (themeDark && Math.abs(L - H.lightnessStar(themedUnder)) < 3) return null;
        // A bar or a panel is the page's (AP News' black header went a
        // mid-gray band); the shade is for what stands apart on it (a ☰
        // line, a label, a tab).
        if (themeDark) {
            let r = box;
            if (!r) { try { r = el.getBoundingClientRect(); } catch (e) {} }
            if (r && isLargeSiteSurface(r, passViewport().vw)) return 'var(--aura-bg)';
        }
        const shade = H.neutralStateShade({ fill: c, under: page, themedUnder, themeText: text }) || themedUnder;
        return 'rgb(' + [shade.r, shade.g, shade.b].map(Math.round).join(', ') + ')';
    }
    function visitSiteColorElement(el, out, noPseudo) {
        if (out.length >= SITE_COLOR_MAX_PER_PASS || !currentTheme || !H || !H.isChromaticFill) return;
        if (SITE_COLOR_SKIP_TAGS[el.tagName] || isOwnNode(el)) return;
        if (siteColorPaints.has(el)) {
            const saved = siteColorPaints.get(el);
            if (saved[2] !== probeKey(el)) out.push([el, null, true]);
            return;
        }
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return; }
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const c = H.parseCssRgb(cs.backgroundColor);
        if (c && c.a >= 0.5 && cs.backgroundImage.indexOf('url(') < 0) out.push([el, null, false]);
        // Pseudo-element columns and masks hang off positioned hosts. Not
        // in added batches: two pseudo reads per positioned node doubled
        // CNN's added-node work while scrolling; the next pass reads them.
        if (!noPseudo && cs.position !== 'static' && el.getRootNode() === document) {
            for (const p of ['::before', '::after']) {
                let ps;
                try { ps = getComputedStyle(el, p); } catch (e) { continue; }
                if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none') continue;
                const pc = H.parseCssRgb(ps.backgroundColor);
                if (pc && pc.a >= 0.5 && ps.backgroundImage === 'none') out.push([el, p, false]);
            }
        }
    }
    function releaseSiteColor(el) {
        const saved = siteColorPaints.get(el);
        if (!saved) return;
        try {
            if (saved[0]) el.style.setProperty('background-color', saved[0], saved[1]);
            else el.style.removeProperty('background-color');
        } catch (e) {}
        siteColorPaints.delete(el);
    }
    function revertSiteColors() {
        Array.from(siteColorPaints.keys()).forEach(releaseSiteColor);
        if (siteColorPseudoRules.size) {
            siteColorPseudoRules.clear();
            pseudoBgRulesByToken.delete('siteColors');
        }
    }
    function settleSiteColors(cands) {
        if (!cands.length || !currentTheme || !H || !H.isChromaticFill) return;
        let rulesChanged = false;
        for (let i = 0; i < cands.length; i++) {
            const [el, pseudo, recheck] = cands[i];
            if (!el.isConnected) { releaseSiteColor(el); continue; }
            if (recheck) releaseSiteColor(el);
            let c, box = null;
            try {
                const cs = getComputedStyle(el, pseudo || null);
                if (pseudo ? cs.backgroundImage !== 'none' : cs.backgroundImage.indexOf('url(') >= 0) continue;
                c = H.parseCssRgb(cs.backgroundColor);
                // A pseudo-element's own size (Snapchat's bottom bar is a
                // link's ::before), not its host's.
                if (pseudo) box = { width: parseFloat(cs.width) || 0, height: parseFloat(cs.height) || 0 };
            } catch (e) { continue; }
            const kind = siteColorKind(el, c, pseudo, box);
            if (!kind) continue;
            const fillCss = kind === 'page' || kind === 'surface' ? 'var(--aura-bg)' : kind;
            if (!pseudo) {
                // A logo's or icon's own tile: the media fills a good part
                // of it. A bar holding a small avatar is still a bar.
                let media = false;
                try {
                    const m = el.querySelector(SITE_COLOR_MEDIA_SELECTOR);
                    if (m) {
                        const a = el.getBoundingClientRect(), b = m.getBoundingClientRect();
                        media = b.width * b.height >= 0.3 * a.width * a.height;
                    }
                } catch (e) {}
                if (media) continue;
                siteColorPaints.set(el, [el.style.getPropertyValue('background-color'), el.style.getPropertyPriority('background-color'), probeKey(el)]);
                snapNextWrite(el);
                el.style.setProperty('background-color', fillCss, 'important');
                continue;
            }
            let tok = el.getAttribute('data-aura-fade');
            if (!tok) { tok = String(++fadeTokenCounter); el.setAttribute('data-aura-fade', tok); }
            const rule = `[data-aura-fade="${tok}"]${pseudo} { background-color: ${fillCss} !important; }`;
            if (siteColorPseudoRules.get(tok + pseudo) !== rule) { siteColorPseudoRules.set(tok + pseudo, rule); rulesChanged = true; }
        }
        if (rulesChanged) {
            pseudoBgRulesByToken.set('siteColors', Array.from(siteColorPseudoRules.values()).join('\n'));
            const css = Array.from(pseudoBgRulesByToken.values()).join('\n');
            const styleEl = ensurePseudoBgStyleEl();
            if (styleEl.textContent !== css) styleEl.textContent = css;
        }
        discardOwnMutationRecords();
    }

    function settlePseudoMasks(cands) {
        if (!cands.length || !currentTheme || !H || !H.isMaskFill) return;
        // The authored pseudo fill: read with our rules off.
        const sheet = pseudoBgStyleEl;
        if (sheet && pseudoMaskRules.size) sheet.disabled = true;
        const fills = cands.map(([el, pseudo]) => {
            let ps;
            try { ps = el.isConnected ? getComputedStyle(el, pseudo) : null; } catch (e) { ps = null; }
            return ps && ps.backgroundImage === 'none' && isPseudoMaskShape(ps) ? H.parseCssRgb(ps.backgroundColor) : null;
        });
        if (sheet) sheet.disabled = false;
        const chains = cands.map(([el]) => {
            const chain = [];
            for (let n = el, d = 0; n && d < PSEUDO_MASK_DEPTH
                && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) chain.push(n);
            return chain;
        });
        const flat = [].concat(...chains);
        const behindPaint = flat.length ? readAuthoredPaint(flat) : [];
        let page;
        let changed = false;
        for (let i = 0, k = 0; i < cands.length; k += chains[i].length, i++) {
            const [el, pseudo] = cands[i];
            const chain = chains[i];
            let behind = null;
            for (let j = 0; j < chain.length && !behind; j++) {
                const c = H.parseCssRgb(behindPaint[k + j] && behindPaint[k + j].bg);
                if (c && c.a >= 0.5) behind = c;
            }
            if (!behind) {
                if (page === undefined) page = authoredPageFill();
                behind = page;
            }
            const token = el.getAttribute('data-aura-fade');
            // Unlike an element mask, an unknown backdrop is no match: a
            // solid pseudo is a dot, a badge, a bar far more often.
            if (!fills[i] || !behind || !H.isMaskFill(fills[i], behind)) {
                if (token && pseudoMaskRules.delete(token + pseudo)) changed = true;
                continue;
            }
            let color = 'var(--aura-bg)';
            for (let j = 0; j < chain.length; j++) {
                let bg = '';
                try { bg = getComputedStyle(chain[j]).backgroundColor; } catch (e) { continue; }
                const c = H.parseCssRgb(bg);
                if (c && c.a >= 0.5) { color = bg; break; }
            }
            let tok = token;
            if (!tok) { tok = String(++fadeTokenCounter); el.setAttribute('data-aura-fade', tok); }
            const rule = `[data-aura-fade="${tok}"]${pseudo} { background-color: ${color} !important; }`;
            if (pseudoMaskRules.get(tok + pseudo) !== rule) { pseudoMaskRules.set(tok + pseudo, rule); changed = true; }
        }
        if (changed) {
            pseudoBgRulesByToken.set('pseudoMasks', Array.from(pseudoMaskRules.values()).join('\n'));
            const css = Array.from(pseudoBgRulesByToken.values()).join('\n');
            const el = ensurePseudoBgStyleEl();
            if (el.textContent !== css) el.textContent = css;
        }
    }

    // 3d-sexies. BACKGROUND IMAGES UNDER TEXT (X-10, decided Nov 14) — a
    // large text section painted with a url() background keeps it while its
    // text is themed (light on a dark theme): WebMD's drug-page hero is
    // near-white decorative art under now-white text. A decorative image
    // (flat: its pixels barely vary) is dropped so the section themes like
    // any stripped fill; a photo, or an image that can't be read (no CORS),
    // is kept with a scrim of the theme color under the text. The image is
    // sampled once per URL, off the pass (async decode).
    const bgImagePaints = new Map();     // element -> { saved: [value, priority], wrote }
    const bgImageStats = new Map();      // url -> 'pending' | { flat: bool } | null (unreadable)
    const bgImageWaiting = new Map();    // url -> Set of elements
    const BG_IMAGE_MAX_PER_PASS = 24;
    const BG_IMAGE_MIN_TEXT = 20;
    const BG_IMAGE_FLAT_MAX_SD = 14;
    const BG_IMAGE_SCRIM = 'linear-gradient(color-mix(in srgb, var(--aura-bg) 62%, transparent), color-mix(in srgb, var(--aura-bg) 62%, transparent))';
    // A quoted url keeps everything inside its quotes (a data: SVG holds
    // quotes of the other kind: xmlns='...').
    const URL_IN_BG_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/i;
    const urlInBg = m => m[1] || m[2] || m[3];

    // Image fills of bars and controls (Session 12, GM-1, GM-2), decided
    // by the same sampling: a small raster tile repeated across a bar
    // (Gmail mobile's bottom toolbar: a light 20x44 PNG strip, repeat-x, no
    // background color) and a 9-slice border image with `fill` that is a
    // control's whole surface (Gmail's account selector and arrow-shaped
    // back button). On a dark theme a light one stayed a white slab under
    // themed, light text. A light (or flat) tile is dropped, so the bar
    // themes like a stripped fill; a light border image takes the overlay
    // color, shape aside. Dark or detailed images, and light themes, keep
    // theirs.
    const imageFillKinds = new Map();    // element -> 'tile' | 'border' (absent: X-10 text section)
    const borderImageFillPaints = new Map(); // element -> { saved: [value, priority], wrote }
    const IMAGE_FILL_LIGHT_MIN = 190;    // mean luminance, 0-255
    const IMAGE_TILE_MAX_PX = 64;
    const IMAGE_FILL_MIN_WIDTH = 40;
    const IMAGE_FILL_MIN_HEIGHT = 16;
    const IMAGE_LABEL_MAX_TEXT = 120;
    const IMAGE_LABEL_MAX_HEIGHT = 120;

    function visitBackgroundImageElement(el, vh, vw, out) {
        if (out.length >= BG_IMAGE_MAX_PER_PASS) return;
        if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]) return;
        if (el === document.documentElement || el === document.body) return;
        const rec = bgImagePaints.get(el);
        let cs;
        try { cs = getComputedStyle(el); } catch (e) { return; }
        visitBorderImageFill(el, cs, out);
        const img = cs.backgroundImage;
        if (rec) {
            // Still ours: nothing to do. Rewritten by the site: decide again.
            if (img === rec.wrote) return;
            releaseBackgroundImage(el);
        }
        if (!img || img === 'none' || !URL_IN_BG_RE.test(img) || /gradient\(/i.test(img)) return;
        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }
        if (isImageTile(cs, rect)) {
            imageFillKinds.set(el, 'tile');
            out.push([el, img]);
            return;
        }
        let text = 0;
        try { text = String(el.textContent || '').trim().length; } catch (e) {}
        // A small box holding a label (Session 18, OAS-1: "sliding door"
        // tabs, a link and its span each carrying a light tab image; a
        // panel header's image gradient): its text is themed, light on a
        // dark theme, so a light flat image stays a light slab under it.
        if (text >= 1 && text <= IMAGE_LABEL_MAX_TEXT && rect.width >= IMAGE_FILL_MIN_WIDTH / 2 && rect.height >= IMAGE_FILL_MIN_HEIGHT
            && rect.height <= IMAGE_LABEL_MAX_HEIGHT && rect.width * rect.height <= vw * vh * 0.25) {
            imageFillKinds.set(el, 'label');
            out.push([el, img]);
            return;
        }
        if (rect.width < vw * 0.5 || rect.height < 80) return;
        if (text < BG_IMAGE_MIN_TEXT) return;
        imageFillKinds.delete(el);
        out.push([el, img]);
    }

    // A repeated tile no larger than IMAGE_TILE_MAX_PX across the bar it
    // fills (a sprite or an icon is no-repeat, a photo isn't a tile).
    function isImageTile(cs, rect) {
        if ((String(cs.backgroundImage).match(/url\(|gradient\(/g) || []).length !== 1 || String(cs.backgroundRepeat).split(/\s+/).every(t => t === 'no-repeat')) return false;
        if (rect.width < 120 || rect.height < IMAGE_FILL_MIN_HEIGHT) return false;
        const size = String(cs.backgroundSize).match(/([\d.]+)px/g);
        if (!size) return false;
        const w = parseFloat(size[0]);
        const h = size[1] ? parseFloat(size[1]) : w;
        return w <= IMAGE_TILE_MAX_PX && w < rect.width / 2 && h >= rect.height - 2;
    }

    function visitBorderImageFill(el, cs, out) {
        const src = cs.borderImageSource;
        const rec = borderImageFillPaints.get(el);
        if (rec) {
            if (src === rec.wrote) return;
            releaseBorderImageFill(el);
        }
        if (!src || src === 'none' || !URL_IN_BG_RE.test(src) || !/\bfill\b/.test(cs.borderImageSlice)) return;
        if (out.length >= BG_IMAGE_MAX_PER_PASS) return;
        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }
        if (rect.width < IMAGE_FILL_MIN_WIDTH || rect.height < IMAGE_FILL_MIN_HEIGHT) return;
        imageFillKinds.set(el, 'border');
        out.push([el, src]);
    }

    function releaseBorderImageFill(el) {
        const rec = borderImageFillPaints.get(el);
        if (!rec) return;
        try {
            if (rec.saved[0]) el.style.setProperty('border-image-source', rec.saved[0], rec.saved[1]);
            else el.style.removeProperty('border-image-source');
        } catch (e) {}
        borderImageFillPaints.delete(el);
    }

    function sampleBackgroundImage(url) {
        bgImageStats.set(url, 'pending');
        const done = (stats) => {
            bgImageStats.set(url, stats);
            const els = bgImageWaiting.get(url);
            bgImageWaiting.delete(url);
            if (!els || !currentTheme) return;
            els.forEach(el => { if (el.isConnected) applyBackgroundImageDecision(el, url); });
            discardOwnMutationRecords();
        };
        try {
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.onload = () => {
                let stats = null;
                try {
                    const c = document.createElement('canvas');
                    c.width = 24;
                    c.height = 24;
                    const x = c.getContext('2d');
                    x.drawImage(im, 0, 0, 24, 24);
                    const d = x.getImageData(0, 0, 24, 24).data;
                    let s = 0, s2 = 0, n = 0;
                    for (let i = 0; i < d.length; i += 4) {
                        if (d[i + 3] < 128) continue;
                        const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
                        s += l; s2 += l * l; n++;
                    }
                    if (n) {
                        const mean = s / n;
                        stats = { flat: Math.sqrt(Math.max(0, s2 / n - mean * mean)) <= BG_IMAGE_FLAT_MAX_SD, mean };
                    }
                } catch (e) { stats = null; }
                done(stats);
            };
            im.onerror = () => done(null);
            im.src = url;
        } catch (e) {
            done(null);
        }
    }

    function applyBackgroundImageDecision(el, url) {
        const stats = bgImageStats.get(url);
        if (stats === 'pending' || stats === undefined) return;
        const kind = imageFillKinds.get(el);
        if (kind) {
            // Unreadable, dark or a light theme: the site's image stays.
            const light = !!stats && stats.mean >= IMAGE_FILL_LIGHT_MIN
                && !(H.isThemeBackgroundLight && H.isThemeBackgroundLight(currentTheme.background));
            if (kind === 'border') {
                if (!light) return;
                let brec = borderImageFillPaints.get(el);
                if (!brec) {
                    brec = { saved: [el.style.getPropertyValue('border-image-source'), el.style.getPropertyPriority('border-image-source')], wrote: '' };
                    borderImageFillPaints.set(el, brec);
                }
                el.style.setProperty('border-image-source', 'linear-gradient(var(--aura-overlay), var(--aura-overlay))', 'important');
                try { brec.wrote = getComputedStyle(el).borderImageSource; } catch (e) {}
                return;
            }
            // A label's image goes only when it is light and flat (a
            // sprite sheet or an icon varies).
            if (kind === 'label' && !(light && stats.flat)) return;
            if (!light && !(stats && stats.flat)) return;
        }
        let rec = bgImagePaints.get(el);
        if (!rec) {
            rec = { saved: [el.style.getPropertyValue('background-image'), el.style.getPropertyPriority('background-image')], wrote: '' };
            bgImagePaints.set(el, rec);
        }
        let authored = '';
        try { authored = getComputedStyle(el).backgroundImage; } catch (e) { return; }
        const value = kind || (stats && stats.flat) ? 'none' : BG_IMAGE_SCRIM + ', ' + authored;
        el.style.setProperty('background-image', value, 'important');
        rec.wrote = el.style.getPropertyValue('background-image') === 'none' ? 'none' : getComputedStyle(el).backgroundImage;
    }

    function settleBackgroundImages(cands) {
        if (!cands.length || !currentTheme) return;
        for (let i = 0; i < cands.length; i++) {
            const [el, img] = cands[i];
            const m = URL_IN_BG_RE.exec(img);
            if (!m) continue;
            let url;
            try { url = new URL(urlInBg(m), document.baseURI).href; } catch (e) { continue; }
            const stats = bgImageStats.get(url);
            if (stats === undefined || stats === 'pending') {
                if (!bgImageWaiting.has(url)) bgImageWaiting.set(url, new Set());
                bgImageWaiting.get(url).add(el);
                if (stats === undefined) sampleBackgroundImage(url);
                continue;
            }
            applyBackgroundImageDecision(el, url);
        }
    }

    function releaseBackgroundImage(el) {
        const rec = bgImagePaints.get(el);
        if (!rec) return;
        try {
            if (rec.saved[0]) el.style.setProperty('background-image', rec.saved[0], rec.saved[1]);
            else el.style.removeProperty('background-image');
        } catch (e) {}
        bgImagePaints.delete(el);
    }

    function revertBackgroundImages() {
        Array.from(bgImagePaints.keys()).forEach(releaseBackgroundImage);
        Array.from(borderImageFillPaints.keys()).forEach(releaseBorderImageFill);
        imageFillKinds.clear();
        bgImageWaiting.clear();
    }

    function revertFadePaints() {
        Array.from(fadePaints.keys()).forEach(el => releaseFade(el, null));
        fadePaints.clear();
        [fadePseudoRules, pseudoMaskRules].forEach(rules => rules.forEach((rule, key) => {
            const el = document.querySelector(`[data-aura-fade="${key.replace(/::.*$/, '')}"]`);
            if (el) el.removeAttribute('data-aura-fade');
        }));
        fadePseudoRules.clear();
        pseudoMaskRules.clear();
        pageFillCache = null;
    }

    // 3e. SPA SHELL / GRADIENT SAFETY NET
    // Sites like Discord paint #app with a gradient or ID+!important fill after
    // first paint. Inline !important beats those rules; never clear photos.
    // `queue` (the sliced pre-pass, G-12 speed): the write is queued and
    // flushed per slice. Writing it here made the next element's style read
    // pay a full style recalc and layout: 2.1 s of 3.7 s on Google's light
    // results page (13,789 visits), the rest of the page left unthemed until
    // the pass ended (9-15 s at phone speed).
    function visitShellElement(el, vh, vw, queue) {
        if (!el || el.nodeType !== 1 || !H || !H.shouldClearShellBackground) return;
        if (el === document.documentElement || el === document.body) return;
        if (overlayModified.has(el) || layerPaints.has(el)) return;
        // A fill Aura painted itself (a button's theme shade, a themed fade)
        // isn't the site's shell: clearing it undid the decision a pass
        // later (Session 15, PS-1: PlayStation's tiles went theme shade ->
        // see-through -> themed fade).
        if (auraWroteInlineBg(el) || buttonPaints.has(el) || stateControlModified.has(el)) return;
        // shellModified is never reverted per-element anywhere (only wiped
        // entirely by removeTheme()) — this pass runs twice per safety-pass
        // invocation (once via the explicit rethemeOpaqueShells pre-pass,
        // once again in the main per-element walk), so for any element
        // already confirmed here, re-deriving style/rect and re-applying
        // the identical transparent fill is pure redundant work with no
        // possible different outcome. Skipping it is behavior-identical,
        // not a heuristic change.
        if (shellModified.has(el)) return;
        if (el.id === 'aura-core-engine' || el.id === 'aura-split-bg') return;
        if (el.closest && el.closest('#aura-split-bg')) return;

        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        if (style.visibility === 'hidden' || style.opacity === '0') return;
        const parsed = H.parseCssRgb(style.backgroundColor);
        const opaqueFill = !!(parsed && parsed.a >= 0.5);
        // shouldClearShellBackground only clears a fill or a gradient:
        // nothing to clear, no rect or heuristics (Session 8c).
        if (!opaqueFill && style.backgroundImage === 'none') return;

        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }

        const collapseFade = isAiOverviewCollapseFade(el);
        if (collapseFade) return;
        const info = {
            id: el.id,
            tag: el.tagName,
            width: rect.width,
            height: rect.height,
            vh,
            vw,
            overlayRoot: H.isOverlayRoot(el),
            overlayChrome: H.isOverlayChrome(el),
            backgroundImage: style.backgroundImage,
            isControl: !!(H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]),
            opaqueFill,
            collapseFade,
        };
        if (!H.shouldClearShellBackground(info)) return;
        if (queue) { queue.push(el); return; }
        clearShellBackground(el);
    }
    function clearShellBackground(el) {
        el.style.setProperty('background-color', 'transparent', 'important');
        el.style.setProperty('background-image', 'none', 'important');
        shellModified.add(el);
    }
    function shellBatchStep(items, vh, vw) {
        const queue = [];
        const flush = () => { for (let i = 0; i < queue.length; i++) { try { clearShellBackground(queue[i]); } catch (e) {} } queue.length = 0; };
        return { items, visit: el => visitShellElement(el, vh, vw, queue), flush, sliceEnd: flush };
    }

    function rethemeOpaqueShells(root, precollected) {
        if (!root || !currentTheme || !H || !H.shouldClearShellBackground) return;
        const { vh, vw } = passViewport();
        const elements = precollected || collectElements(root);
        const limit = Math.min(elements.length, WALK_SLICE);
        for (let i = 0; i < limit; i++) {
            visitShellElement(elements[i], vh, vw);
        }
    }

    // 3e. PSEUDO-ELEMENT BACKGROUND LAYERS
    // A growing design pattern (seen e.g. on wtatennis.com's `.widget.has-bg`
    // cards: `.widget.has-bg:before { position:absolute; inset/top/left:0;
    // width:100%; height:100%; background: <opaque>; z-index:-1 }`) paints a
    // card's surface via a ::before/::after pseudo-element instead of a
    // background on the element itself. The universal transparency rule
    // (getFullStyleSheet's layoutTags) can only ever match real elements —
    // there is no way to reach "whatever the ::before of any div happens to
    // be" with one static selector — so this opaque layer survives untouched
    // and sits on top of the correctly-themed content behind it, reading as
    // a leftover white panel (seen on the wtatennis.com stats leaderboard:
    // the frozen player-name column is a real element and themes correctly,
    // while the rest of the row's card background is this pseudo-element
    // and stays white).
    //
    // JS cannot set inline style on a pseudo-element, so the only way to
    // override it is a stylesheet rule. Since we don't know in advance which
    // sites/elements do this, we detect it at runtime (a pseudo-element
    // sized to closely cover its own host element, carrying an opaque fill)
    // and generate a scoped rule for just that element via a unique
    // data-aura-pbg id, appended to a dedicated stylesheet.
    //
    // The 90%-of-host-box + absolute-minimum-size gate is deliberate: it is
    // what keeps this from firing on the countless small ::before/::after
    // uses that are load-bearing UI, not decoration — custom checkbox/radio
    // fills, badges, carets, underlines, tab indicators. Those are always
    // small relative to a real container; a full-bleed card background never
    // is.
    const PSEUDO_BG_MIN_WIDTH = 80;
    const PSEUDO_BG_MIN_HEIGHT = 40;
    const PSEUDO_BG_COVERAGE = 0.9;

    function ensurePseudoBgStyleEl() {
        if (pseudoBgStyleEl && pseudoBgStyleEl.isConnected) return pseudoBgStyleEl;
        pseudoBgStyleEl = document.getElementById('aura-pseudo-overrides');
        if (!pseudoBgStyleEl) {
            pseudoBgStyleEl = document.createElement('style');
            pseudoBgStyleEl.id = 'aura-pseudo-overrides';
        }
        (document.head || document.documentElement).appendChild(pseudoBgStyleEl);
        return pseudoBgStyleEl;
    }

    // A element carrying real nav semantics (its own <nav>/role=navigation,
    // or a handful of links) might currently be closed/collapsed the first
    // time this pass ever sees it — e.g. a mobile menu sampled on initial
    // page load, long before the user ever taps the hamburger. Structural
    // signal only, deliberately state-independent (no size/visibility
    // check): used purely to decide whether this element is EVER allowed
    // into the permanent pseudoBgCleared cache below, since permanently
    // caching "not a nav panel" from a closed-state sample would freeze
    // that verdict forever and never revisit it once genuinely opened.
    function hasNavSemanticsForPseudoBg(el) {
        if (!el) return false;
        if (el.tagName === 'NAV') return true;
        if (el.getAttribute && el.getAttribute('role') === 'navigation') return true;
        try {
            if (el.querySelector && el.querySelector('nav, [role="navigation"]')) return true;
            return el.querySelectorAll('a[href]').length >= 3;
        } catch (e) { return false; }
    }

    function isInsidePinnedLayer(el) {
        for (let n = el; n && n !== document.body && n !== document.documentElement; n = maskParentOf(n)) {
            let pos = '';
            try { pos = getComputedStyle(n).position; } catch (e) { return false; }
            if (pos === 'fixed' || pos === 'sticky') return true;
        }
        return false;
    }

    // Surface fill layers (Session 11, G-9): an empty element laid over
    // its whole positioned parent inside a fixed/sticky layer is that
    // layer's surface, the element twin of the covering-pseudo rule below.
    // Google's AI Mode pill is now `span.G8GJkb` (absolute, inset 0,
    // var(--aYn2S)) instead of `.d4HWzd::before`, seven levels under the
    // fixed composer, past the layer walk's depth: it kept Google's gray
    // until a later blur pass. Decided in every pass that walks it (load,
    // mount, focus), from its authored paint.
    const surfaceFillPaints = new Set();
    const SURFACE_FILL_MIN_WIDTH = 120;
    const SURFACE_FILL_MIN_HEIGHT = 24;
    function visitSurfaceFillLayer(el, out) {
        if (el.childElementCount || surfaceFillPaints.has(el) || !(el instanceof HTMLElement)) return;
        if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName]) return;
        if (el.firstChild && String(el.textContent || '').trim()) return;
        const parent = el.parentElement;
        if (!parent || parent === document.body || parent === document.documentElement) return;
        let style, r, pr;
        try { style = getComputedStyle(el); } catch (e) { return; }
        if (style.position !== 'absolute') return;
        try { r = el.getBoundingClientRect(); pr = parent.getBoundingClientRect(); } catch (e) { return; }
        if (r.width < SURFACE_FILL_MIN_WIDTH || r.height < SURFACE_FILL_MIN_HEIGHT) return;
        if (Math.abs(r.left - pr.left) > 2 || Math.abs(r.top - pr.top) > 2
            || Math.abs(r.right - pr.right) > 2 || Math.abs(r.bottom - pr.bottom) > 2) return;
        if (isInsideControl(el) || !isInsidePinnedLayer(el)) return;
        out.push(el);
    }

    function settleSurfaceFillLayers(cands) {
        if (!cands.length || !currentTheme || !H) return;
        const paints = readAuthoredPaint(cands);
        for (let i = 0; i < cands.length; i++) {
            // A solid fill only: a translucent layer over a photo is a scrim.
            const c = paints[i] && H.parseCssRgb(paints[i].bg);
            if (!c || c.a < 0.9 || (paints[i].img && paints[i].img !== 'none')) continue;
            const st = cands[i].style;
            st.setProperty('background-color', 'var(--aura-overlay)', 'important');
            st.setProperty('background-image', 'none', 'important');
            surfaceFillPaints.add(cands[i]);
        }
    }

    function revertSurfaceFillLayers() {
        surfaceFillPaints.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
            } catch (e) {}
        });
        surfaceFillPaints.clear();
    }

    // Stacked top bars (Session 12, GM-4): a full-width bar at the top that
    // is positioned with a z-index stacks over the content after it, the
    // way an app keeps its header on top while the content scrolls under it
    // (Gmail mobile web: the banner #nav, relative z-index 5, filled by a
    // static child .ObxnS #f4f6fb; the toolbar .QFYg4, absolute z-index 1,
    // filled by #mutbt #f1f1f1; both kept in place by script, neither fixed
    // nor sticky). The strip made those fills transparent, so the list and
    // the menu showed through the header while scrolling. The bar's fill
    // (its own, or a child covering it) stays opaque in the theme color.
    // Only an opaque authored fill: a header laid over a hero stays clear.
    const STACKED_BAR_MAX_TOP_VH = 0.15;
    const STACKED_BAR_MAX_VH = 0.25;
    const STACKED_BAR_MIN_HEIGHT = 24;
    function visitStackedTopBar(el, vh, vw, out) {
        if (out.length >= 8 || stackedBarPaints.has(el) || !(el instanceof HTMLElement)) return;
        if (el === document.body || el === document.documentElement) return;
        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        if (style.position !== 'relative' && style.position !== 'absolute') return;
        if (!(parseInt(style.zIndex, 10) >= 1) || style.visibility === 'hidden') return;
        let r;
        try { r = el.getBoundingClientRect(); } catch (e) { return; }
        if (r.width < vw * 0.9 || r.height < STACKED_BAR_MIN_HEIGHT || r.height > vh * STACKED_BAR_MAX_VH) return;
        if (r.top < -2 || r.top > vh * STACKED_BAR_MAX_TOP_VH) return;
        if (isOverlayCoveringSheet(r, vh, vw) || layerPaints.has(el) || isInsidePinnedLayer(el)) return;
        // The fill: the bar's own, else a child (up to 3 levels down) that
        // covers it.
        const fills = [el];
        let node = el;
        for (let d = 0; d < 3 && node; d++) {
            let next = null;
            for (const k of node.children) {
                let kr;
                try { kr = k.getBoundingClientRect(); } catch (e) { continue; }
                if (kr.width >= r.width - 2 && kr.height >= r.height - 2) { next = k; break; }
            }
            if (next) fills.push(next);
            node = next;
        }
        out.push(fills);
    }

    function settleStackedTopBars(cands) {
        if (!cands.length || !currentTheme || !H) return;
        for (let i = 0; i < cands.length; i++) {
            const fills = cands[i];
            const paints = readAuthoredPaint(fills);
            for (let j = 0; j < fills.length; j++) {
                const p = paints[j];
                const c = p && H.parseCssRgb(p.bg);
                if (!c || c.a < 0.9 || (p.img && p.img !== 'none')) continue;
                const st = fills[j].style;
                noteSiteInlineBg(fills[j]);
                st.setProperty('background-color', 'var(--aura-bg)', 'important');
                stackedBarPaints.add(fills[j]);
                stackedBarPaints.add(fills[0]);
                break;
            }
        }
    }

    function revertStackedTopBars() {
        stackedBarPaints.forEach(el => {
            try { if (/--aura-bg/.test(el.style.getPropertyValue('background-color'))) el.style.removeProperty('background-color'); } catch (e) {}
        });
        stackedBarPaints.clear();
    }

    function visitPseudoBgElement(el, vh, vw) {
        if (!el || el.nodeType !== 1 || !H) return;
        if (pseudoBgCleared.has(el)) return;
        // Session 25: a button's face can be its ::before too (Duolingo's
        // white "I already have an account"): decided as a control's face
        // only, below.
        const isButton = el.tagName === 'BUTTON';
        if (H.BRIGHT_SKIP_TAGS && H.BRIGHT_SKIP_TAGS[el.tagName] && !isButton) return;
        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }
        // A control's pseudo face can be small (Tubi's 81 x 32 "Register"
        // pill is its link's ::before, Session 25).
        if (rect.width < PSEUDO_BG_MIN_WIDTH || rect.height < PSEUDO_BG_MIN_HEIGHT) {
            if (rect.width < 24 || rect.height < 16) return;
            if (!(el.tagName === 'A' ? el.hasAttribute('href') : isButtonLikeElement(el))) return;
        }

        let matched = null;
        for (let i = 0; i < 2; i++) {
            const pseudo = i === 0 ? '::before' : '::after';
            let pStyle;
            try { pStyle = getComputedStyle(el, pseudo); } catch (e2) { continue; }
            if (!pStyle || pStyle.content === 'none' || pStyle.content === '') continue;
            if (pStyle.display === 'none' || pStyle.visibility === 'hidden' || pStyle.opacity === '0') continue;
            if (pStyle.position !== 'absolute' && pStyle.position !== 'fixed') continue;
            const pw = parseFloat(pStyle.width);
            const ph = parseFloat(pStyle.height);
            if (!(pw >= rect.width * PSEUDO_BG_COVERAGE) || !(ph >= rect.height * PSEUDO_BG_COVERAGE)) continue;
            const parsed = H.parseCssRgb && H.parseCssRgb(pStyle.backgroundColor);
            const hasOpaqueColor = !!(parsed && parsed.a >= 0.4);
            const hasBgImage = pStyle.backgroundImage && pStyle.backgroundImage !== 'none';
            if (!hasOpaqueColor && !hasBgImage) continue;
            if (!hasOpaqueColor && isFadePaint(pStyle.backgroundColor, pStyle.backgroundImage)) continue;
            matched = pseudo;
            break;
        }
        if (!matched) return;
        // Session 24 (gate): a control painted by its pseudo-element is the
        // control's face, not a stale card layer: Duolingo's green "GET
        // STARTED" is a link whose ::before (z-index -1) is the green pill.
        // A chromatic face keeps its fill; the label reads on it.
        if (keepPseudoControlFace(el, matched) || isButton) return;
        // A small control's other pseudo fills stay as they were.
        if (rect.width < PSEUDO_BG_MIN_WIDTH || rect.height < PSEUDO_BG_MIN_HEIGHT) return;

        let token = el.getAttribute('data-aura-pbg');
        if (!token) {
            token = String(++pseudoBgCounter);
            el.setAttribute('data-aura-pbg', token);
        }

        // A nav-drawer/menu-panel that paints its own background via this
        // pseudo-element (confirmed e.g. on wtatennis.com's
        // `.main-navigation__mobile:before`, a `position:fixed` mobile menu
        // whose real background lives entirely on `::before { inset:0 }`)
        // must stay OPAQUE, not be cleared — clearing it here, correct for
        // a stale opaque card layer sitting on top of already-themed content
        // (the leaderboard-card case this pass was originally built for),
        // instead turns an open mobile menu fully see-through to the page
        // behind it.
        if (hasNavSemanticsForPseudoBg(el)) {
            const viewport = { vh: vh, vw: vw };
            const isNavPanelHost = !!(
                (H.isLikelyNavDrawer && H.isLikelyNavDrawer(el, getComputedStyle, viewport)) ||
                (H.classifyNavMenuPanelState && H.classifyNavMenuPanelState(el, getComputedStyle, viewport) === 'expanded') ||
                (H.isLikelyNavMenu && H.isLikelyNavMenu(el, getComputedStyle, viewport))
            );
            const fill = isNavPanelHost ? 'var(--aura-overlay) !important' : 'transparent !important';
            pseudoBgNavPanelHosts.add(el);
            pseudoBgRulesByToken.set(token,
                `[data-aura-pbg="${token}"]${matched} { background-color: ${fill}; background-image: none !important; }`
            );
            // Deliberately NOT added to pseudoBgCleared: a nav-shaped host
            // must be re-derived on every pass (it can open/close after
            // this visit), never permanently locked to whatever state it
            // happened to be sampled in first.
        } else {
            // Inside a fixed/sticky layer, a covering pseudo fill is that
            // layer's authored-opaque surface (Google's AI Mode composer
            // pill is `.d4HWzd::before`, inset 0, under a transparent
            // textarea): themed opaque, as the layer rule paints any
            // authored-opaque surface. Clearing it showed the answer
            // through the field (G-5). In page flow it's still a stale
            // card layer over themed content: cleared.
            const fill = isInsidePinnedLayer(el) ? 'var(--aura-overlay)' : 'transparent';
            pseudoBgRulesByToken.set(token,
                `[data-aura-pbg="${token}"]${matched} { background-color: ${fill} !important; background-image: none !important; }`
            );
            pseudoBgCleared.add(el);
        }
        pseudoBgDirty = true;
    }

    // host -> the pseudo face's fill (rgb), read by the contrast step.
    const pseudoControlFaces = new Map();
    function keepPseudoControlFace(el, pseudo) {
        const isControl = el.tagName === 'A' ? el.hasAttribute('href') : isButtonLikeElement(el);
        if (!isControl && !isControlFaceElement(el)) return false;
        let fill = null, ps = null;
        // A face we shaded is read without our rule (the token lifted for
        // the read) when its state changed.
        const token = pseudoFaceShadeKeys.has(el) ? el.getAttribute('data-aura-pbg') : null;
        if (token && pseudoFaceShadeKeys.get(el) === pseudo + '|' + (typeof el.className === 'string' ? el.className : '')) return shadePseudoControlFace(el, pseudo, null, null);
        if (token) el.removeAttribute('data-aura-pbg');
        try { ps = getComputedStyle(el, pseudo); fill = H.parseCssRgb(ps.backgroundColor); ps = { opacity: ps.opacity }; } catch (e) {}
        if (token) el.setAttribute('data-aura-pbg', token);
        if (!fill) return false;
        if (fill.a < 0.9 || !H.isChromaticFill(fill)) return shadePseudoControlFace(el, pseudo, fill, ps);
        if (pseudoBgRulesByToken.has(el.getAttribute('data-aura-pbg'))) {
            pseudoBgRulesByToken.delete(el.getAttribute('data-aura-pbg'));
            pseudoBgDirty = true;
        }
        if (!pseudoControlFaces.has(el)) pseudoFaceText.push(el);
        pseudoControlFaces.set(el, fill);
        el.setAttribute('data-aura-pface', '');
        pseudoBgDirty = true;
        return true;
    }
    // Session 25: a neutral or translucent pseudo face (Tubi's white
    // "Register" pill is the link's ::before; Duolingo's white "I already
    // have an account"; Booking's selected "Stays", a white ::before at low
    // opacity on its blue bar) takes the theme shade, as an element face
    // does: measured from what the control sat on as authored. Cleared, it
    // left a bare label on the bar; kept, a bright slab.
    const pseudoFaceShadeKeys = new WeakMap(); // host -> class list it was shaded with
    function shadePseudoControlFace(el, pseudo, fill, ps) {
        // Our rule shows now: the shade stands until the control's classes
        // change (a computed read would see our own fill).
        const key = pseudo + '|' + (typeof el.className === 'string' ? el.className : '');
        if (pseudoControlFaces.has(el) && pseudoFaceShadeKeys.get(el) === key && pseudoBgRulesByToken.has(el.getAttribute('data-aura-pbg'))) return true;
        if (!fill) return false;
        const alpha = fill.a * (parseFloat(ps && ps.opacity) || (ps && ps.opacity === '0' ? 0 : 1));
        if (!(alpha >= FACE_MIN_ALPHA) || !H.neutralStateShade || !currentTheme) return false;
        const chain = [];
        for (let n = maskParentOf(el), d = 0; n && d < MEANING_UNDER_DEPTH && n !== document.body && n !== document.documentElement; n = maskParentOf(n), d++) chain.push(n);
        const paints = chain.length ? readAuthoredPaint(chain) : [];
        let under = null;
        for (let i = 0; i < paints.length && !under; i++) {
            const c = H.parseCssRgb(paints[i] && paints[i].bg);
            if (c && c.a >= 0.5) under = c;
        }
        if (!under) under = authoredPageFill() || { r: 255, g: 255, b: 255, a: 1 };
        const own = { r: under.r + (fill.r - under.r) * alpha, g: under.g + (fill.g - under.g) * alpha, b: under.b + (fill.b - under.b) * alpha, a: 1 };
        // A tint that is still colored over its bar is a brand fill: kept
        // or cleared as before.
        if (H.isChromaticFill(own) && alpha >= 0.9) return false;
        const themeBg = H.parseHexColor(currentTheme.background || '#121212');
        const themeText = H.parseHexColor(currentTheme.text || '#FFFFFF');
        let shade = themeBg && themeText ? H.neutralStateShade({ fill: own, under, themedUnder: themeBg, themeText, inks: faceInks() }) : null;
        // Sat on the page's own color (Duolingo's white face on its white
        // page, shaped by its border): the theme shows, as the page did.
        // Pseudo fills aren't stripped, so it is cleared here, not left a
        // bright slab on a dark theme.
        const clear = !shade && themeBg;
        if (clear) shade = themeBg;
        if (!shade) return false;
        let token = el.getAttribute('data-aura-pbg');
        if (!token) {
            token = String(++pseudoBgCounter);
            el.setAttribute('data-aura-pbg', token);
        }
        const css = clear ? 'transparent' : 'rgb(' + shade.r + ', ' + shade.g + ', ' + shade.b + ')';
        pseudoBgRulesByToken.set(token, `[data-aura-pbg="${token}"]${pseudo} { background-color: ${css} !important; background-image: none !important;${clear ? '' : ' opacity: 1 !important;'} }`);
        if (!pseudoControlFaces.has(el)) pseudoFaceText.push(el);
        pseudoControlFaces.set(el, shade);
        pseudoFaceShadeKeys.set(el, key);
        el.setAttribute('data-aura-pface', '');
        pseudoBgDirty = true;
        return true;
    }
    // The label on a face just kept, decided against it when the step's
    // writes land (its text may have been decided against the page).
    let pseudoFaceText = [];
    function decidePseudoFaceText() {
        if (!pseudoFaceText.length) return;
        const hosts = pseudoFaceText;
        pseudoFaceText = [];
        const cache = new WeakMap();
        for (let i = 0; i < hosts.length; i++) {
            const host = hosts[i];
            if (!host.isConnected) continue;
            safeVisit(e => visitContrastElement(e, cache), host);
            const inner = host.getElementsByTagName('*');
            for (let k = 0; k < inner.length && k < MEANING_TEXT_NODES_MAX; k++) safeVisit(e => visitContrastElement(e, cache), inner[k]);
        }
    }
    // The pseudo face behind text, if any (one closest() per text element,
    // only on pages that have one).
    function pseudoFaceFill(el) {
        let host = null;
        if (pseudoControlFaces.size) {
            try { host = el.closest('[data-aura-pface]'); } catch (e) {}
            if (host && pseudoControlFaces.has(host)) return pseudoControlFaces.get(host);
        }
        // A control re-rendered after the step ran (Duolingo's hydration
        // replaces the link): its face read here, once per class list.
        // Only the control itself or its label one level in: this runs for
        // every text element the contrast step decides.
        const isCtl = n => n && (n.tagName === 'A' || n.tagName === 'BUTTON' || (n.getAttribute && n.getAttribute('role') === 'button'));
        const ctl = isCtl(el) ? el : isCtl(el.parentElement) ? el.parentElement : null;
        return ctl ? controlPseudoFill(ctl) : null;
    }
    const controlPseudoCache = new WeakMap(); // control -> { key, fill }
    function controlPseudoFill(ctl) {
        const key = typeof ctl.className === 'string' ? ctl.className : '';
        const known = controlPseudoCache.get(ctl);
        if (known && known.key === key) return known.fill;
        let fill = null;
        try {
            const cs = getComputedStyle(ctl);
            if (cs.position !== 'static') {
                const w = ctl.offsetWidth, h = ctl.offsetHeight;
                for (const p of ['::before', '::after']) {
                    const ps = getComputedStyle(ctl, p);
                    if (ps.content === 'none' || ps.content === 'normal' || ps.display === 'none' || ps.position !== 'absolute') continue;
                    if (!(parseFloat(ps.width) >= w * PSEUDO_BG_COVERAGE) || !(parseFloat(ps.height) >= h * PSEUDO_BG_COVERAGE)) continue;
                    const c = H.parseCssRgb(ps.backgroundColor);
                    if (c && c.a >= 0.9 && H.isChromaticFill(c)) { fill = c; break; }
                }
            }
        } catch (e) {}
        controlPseudoCache.set(ctl, { key, fill });
        return fill;
    }

    // PERF-2 (Session 21): the rules sheet is written once per pass slice
    // and when the step ends, not once per matched element. Each write
    // replaced the whole sheet and the next element's read paid a full
    // style recalc (CNN at 4x CPU: 30 recalcs, 1.3 s in one load).
    let pseudoBgDirty = false;
    function flushPseudoBgRules() {
        if (!pseudoBgDirty || !currentTheme) return;
        pseudoBgDirty = false;
        const pseudoCss = Array.from(pseudoBgRulesByToken.values()).join('\n');
        const pseudoEl = ensurePseudoBgStyleEl();
        if (pseudoEl.textContent !== pseudoCss) pseudoEl.textContent = pseudoCss;
        decidePseudoFaceText();
    }

    function clearFullBleedPseudoBackgrounds(root, precollected) {
        if (!root || !currentTheme || !H) return;
        const { vh, vw } = passViewport();
        const elements = precollected || collectElements(root);
        const limit = Math.min(elements.length, WALK_SLICE);
        for (let i = 0; i < limit; i++) {
            safeVisit(e => visitPseudoBgElement(e, vh, vw), elements[i]);
        }
        flushPseudoBgRules();
    }

    // 3f. LOADER / SPINNER BACKGROUND-IMAGE SAFETY NET
    // Some sites set a static loading-spinner GIF as an element's
    // background-image, permanently, relying on an opaque covering
    // background-color (their own button/card fill) to keep it hidden until
    // an active/loading state swaps something on top of it (seen e.g. on UC
    // Davis OASIS's login button: `#enterButtonSection` carries
    // `background-image: url(loader.circle.medium.gif)` under its own
    // translucent white `background-color`). The universal transparency
    // rule (getFullStyleSheet's layoutTags) clears background-color
    // site-wide but has no concept of background-image, so once the
    // covering color is gone, the loader asset is left permanently visible.
    // Safe to clear unconditionally: a loader/spinner asset visible at rest
    // is never desirable under any theme, regardless of what exposed it.
    // className at the time we cleared each loader. The re-check below has to
    // lift our override (two style mutations), so it only runs when the
    // site has actually changed the element's classes since.
    const loaderBgClassAtClear = new WeakMap();

    function revertLoaderBgElement(el) {
        try { el.style.removeProperty('background-image'); } catch (e) {}
        loaderBgModified.delete(el);
    }

    function visitLoaderBgElement(el) {
        if (!el || el.nodeType !== 1 || !H || !H.isLoaderBackgroundImageUrl) return;
        if (loaderBgModified.has(el)) {
            if (loaderBgClassAtClear.get(el) === el.className
                && el.style.getPropertyValue('background-image') === 'none') return;
            // Re-check: a site can reuse the same element for real content
            // later (a shimmer/loading container swapped to a real photo).
            // Our own override reads back as 'none' via computed style, so
            // lift it briefly to see the site's current underlying value.
            el.style.removeProperty('background-image');
            let underlying;
            try { underlying = getComputedStyle(el).backgroundImage; } catch (e) { underlying = null; }
            if (underlying && H.isLoaderBackgroundImageUrl(underlying)) {
                el.style.setProperty('background-image', 'none', 'important');
                loaderBgClassAtClear.set(el, el.className);
            } else {
                revertLoaderBgElement(el);
            }
            return;
        }
        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        if (!H.isLoaderBackgroundImageUrl(style.backgroundImage)) return;
        el.style.setProperty('background-image', 'none', 'important');
        loaderBgModified.add(el);
        loaderBgClassAtClear.set(el, el.className);
    }

    function clearLoaderBackgroundImages(root, precollected) {
        if (!root || !currentTheme || !H) return;
        // Re-check prior clears first — same pattern as
        // rethemeLogoContrast, so an element outside this frame's sliced walk
        // still gets revisited.
        Array.from(loaderBgModified).forEach(el => {
            if (!el || !el.isConnected) {
                loaderBgModified.delete(el);
                return;
            }
            safeVisit(visitLoaderBgElement, el);
        });
        const elements = precollected || collectElements(root);
        const limit = Math.min(elements.length, WALK_SLICE);
        for (let i = 0; i < limit; i++) {
            safeVisit(visitLoaderBgElement, elements[i]);
        }
    }

    // 3g. CONSERVATIVE LOGO / IMAGE CONTRAST
    // IMG/SVG are unconditionally skipped by every other color pass
    // (BRIGHT_SKIP_TAGS) — there is no general image-contrast capability
    // anywhere else in the engine, so a solid-color logo (e.g. a dark
    // wordmark meant for a white header) can end up nearly invisible once
    // its surroundings go dark (confirmed on wtatennis.com's
    // WTA_Logo_Core_Purple_RGB.svg, #2d0046 on black). This pass generalizes
    // that fix, gated tightly enough to never touch a photo or multi-color
    // graphic: small candidate images only, in a brand-mark position, pixel-
    // sampled via canvas and only inverted when (a) confidently near-
    // monochrome and (b) the sampled color genuinely fails contrast against
    // the current theme background. Any failure mode (no src, cross-origin
    // without permissive CORS headers throwing on getImageData, multi-color
    // sample) leaves the image completely untouched — never a guess.
    function isElementInHeaderOrNav(el) {
        try {
            return !!(el.closest && el.closest('header, nav, [role="banner"], [role="navigation"]'));
        } catch (e) { return false; }
    }

    function hasLogoClassHint(el) {
        try {
            if (/logo|brand/i.test(el.className || '')) return true;
            let p = el.parentElement;
            for (let i = 0; i < 3 && p; i++) {
                if (typeof p.className === 'string' && /logo|brand/i.test(p.className)) return true;
                p = p.parentElement;
            }
        } catch (e) {}
        return false;
    }

    function isHomeLinkImage(el) {
        try {
            const a = el.closest && el.closest('a[href]');
            if (!a) return false;
            const href = a.getAttribute('href') || '';
            if (!href) return false;
            const url = new URL(href, window.location.href);
            return url.pathname === '/' && url.origin === window.location.origin;
        } catch (e) { return false; }
    }

    let logoSampleCanvas = null;
    // Cache keyed by image src: sampled pixel stats, or null for a
    // permanently-failed sample (cross-origin/decode failure) — never
    // retried, since decode+sample has a real cost and a CORS failure will
    // never resolve differently on a later pass.
    const logoColorSampleCache = new Map();
    const logoContrastModified = new Set();
    // A logo from another origin (Wikipedia's mobile site loads its wordmark
    // from en.wikipedia.org) taints the canvas; a second copy loaded with
    // crossOrigin can be read when its server allows it (ACAO). PENDING
    // marks a src whose CORS copy is loading.
    const LOGO_SAMPLE_TAINTED = 'tainted';
    const LOGO_SAMPLE_PENDING = 'pending';

    function sampleImageDominantColor(imgEl) {
        if (!logoSampleCanvas) {
            try { logoSampleCanvas = document.createElement('canvas'); } catch (e) { return null; }
        }
        const SAMPLE = 24;
        logoSampleCanvas.width = SAMPLE;
        logoSampleCanvas.height = SAMPLE;
        let ctx;
        try { ctx = logoSampleCanvas.getContext('2d', { willReadFrequently: true }); } catch (e) { return null; }
        if (!ctx) return null;
        try {
            ctx.clearRect(0, 0, SAMPLE, SAMPLE);
            ctx.drawImage(imgEl, 0, 0, SAMPLE, SAMPLE);
            const data = ctx.getImageData(0, 0, SAMPLE, SAMPLE).data;
            let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
            let rSum = 0, gSum = 0, bSum = 0, count = 0;
            let clear = 0, ink = 0, inkR = 0, inkG = 0, inkB = 0;
            for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] < 32) { clear++; continue; } // skip near-transparent pixels
                const r = data[i], g = data[i + 1], b = data[i + 2];
                // Dark, near-gray ink (for isMostlyDarkInkLogoStats).
                if (Math.max(r, g, b) < 90 && Math.max(r, g, b) - Math.min(r, g, b) < 40) {
                    ink++; inkR += r; inkG += g; inkB += b;
                }
                if (r < rMin) rMin = r;
                if (r > rMax) rMax = r;
                if (g < gMin) gMin = g;
                if (g > gMax) gMax = g;
                if (b < bMin) bMin = b;
                if (b > bMax) bMax = b;
                rSum += r; gSum += g; bSum += b; count++;
            }
            if (count === 0) return null;
            return {
                rSpread: rMax - rMin, gSpread: gMax - gMin, bSpread: bMax - bMin,
                r: Math.round(rSum / count), g: Math.round(gSum / count), b: Math.round(bSum / count),
                transparentShare: clear / (clear + count),
                darkInkShare: ink / count,
                ink: ink ? { r: Math.round(inkR / ink), g: Math.round(inkG / ink), b: Math.round(inkB / ink) } : null,
            };
        } catch (e) {
            // Cross-origin without permissive CORS headers throws a
            // SecurityError on getImageData ("tainted canvas"): the caller
            // may retry with a CORS copy (sampleLogoViaCors).
            return e && e.name === 'SecurityError' ? LOGO_SAMPLE_TAINTED : null;
        }
    }

    function sampleLogoViaCors(src, done) {
        let img;
        try {
            img = new Image();
            img.crossOrigin = 'anonymous';
            img.decoding = 'async';
        } catch (e) { logoColorSampleCache.set(src, null); return; }
        img.onload = () => {
            const s = sampleImageDominantColor(img);
            logoColorSampleCache.set(src, s && s !== LOGO_SAMPLE_TAINTED ? s : null);
            done();
        };
        img.onerror = () => { logoColorSampleCache.set(src, null); };
        img.src = src;
    }

    function revertLogoContrastElement(el) {
        try { el.style.removeProperty('filter'); } catch (e) {}
        logoContrastModified.delete(el);
    }

    function visitLogoContrastElement(el) {
        if (!el || el.nodeType !== 1 || !H || !H.isLikelyLogoCandidateInfo || !currentTheme) return;
        if (el.tagName !== 'IMG') return;
        let rect;
        try { rect = el.getBoundingClientRect(); } catch (e) { return; }
        const info = {
            width: rect.width,
            height: rect.height,
            inHeaderOrNav: isElementInHeaderOrNav(el),
            hasLogoClassHint: hasLogoClassHint(el),
            isHomeLinkImage: isHomeLinkImage(el),
        };
        if (!H.isLikelyLogoCandidateInfo(info)) {
            // The image no longer qualifies (e.g. it grew past the
            // logo-candidate size window once its responsive layout settled)
            // — revert a prior invert instead of leaving it stuck forever.
            if (logoContrastModified.has(el)) revertLogoContrastElement(el);
            return;
        }
        if (rect.width < 1 || rect.height < 1) return;

        const src = el.currentSrc || el.src || '';
        if (!src) return;
        let sample = logoColorSampleCache.get(src);
        if (sample === LOGO_SAMPLE_PENDING) return;
        if (sample === undefined) {
            // Not decoded yet: an empty sample would be cached as a failure.
            // Decide once it has loaded.
            if (!el.complete || !el.naturalWidth) {
                if (!el.__auraLogoLoadWait) {
                    el.__auraLogoLoadWait = true;
                    el.addEventListener('load', () => {
                        el.__auraLogoLoadWait = false;
                        safeVisit(visitLogoContrastElement, el);
                    }, { once: true });
                }
                return;
            }
            sample = sampleImageDominantColor(el);
            if (sample === LOGO_SAMPLE_TAINTED) {
                logoColorSampleCache.set(src, LOGO_SAMPLE_PENDING);
                sampleLogoViaCors(src, () => safeVisit(visitLogoContrastElement, el));
                return;
            }
            logoColorSampleCache.set(src, sample);
        }
        const monochrome = !!sample && H.isNearMonochromeColorStats(sample);
        const darkInk = !!sample && !monochrome && !!sample.ink
            && !!(H.isMostlyDarkInkLogoStats && H.isMostlyDarkInkLogoStats(sample));
        if (!monochrome && !darkInk) {
            if (logoContrastModified.has(el)) revertLogoContrastElement(el);
            return;
        }

        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        // Never fight a site's own filter — unless it's our own from a
        // prior pass, in which case we need to re-derive it below (the
        // theme background may have changed since).
        if (style.filter && style.filter !== 'none' && !logoContrastModified.has(el)) return;

        const dominant = monochrome
            ? { r: sample.r, g: sample.g, b: sample.b, a: 1 }
            : { r: sample.ink.r, g: sample.ink.g, b: sample.ink.b, a: 1 };
        const bg = H.effectiveBackground
            ? H.effectiveBackground(el, getComputedStyle, currentTheme.background)
            : (H.parseHexColor && H.parseHexColor(currentTheme.background));
        if (!bg) return;
        const needsInvert = !!(H.hasPoorContrast && H.hasPoorContrast(dominant, bg, 3.0));
        if (needsInvert) {
            // A dark-ink logo's colored accent keeps its hue.
            el.style.setProperty('filter', monochrome ? 'invert(1)' : 'invert(1) hue-rotate(180deg)', 'important');
            logoContrastModified.add(el);
        } else if (logoContrastModified.has(el)) {
            revertLogoContrastElement(el);
        }
    }

    function rethemeLogoContrast(root, precollected) {
        if (!root || !currentTheme || !H) return;
        // Re-check prior inverts first — they may have grown past the
        // logo-candidate size window without being re-visited by the sliced
        // walk this frame.
        Array.from(logoContrastModified).forEach(el => {
            if (!el || !el.isConnected) {
                logoContrastModified.delete(el);
                return;
            }
            safeVisit(visitLogoContrastElement, el);
        });
        const elements = precollected || collectElements(root);
        const limit = Math.min(elements.length, WALK_SLICE);
        for (let i = 0; i < limit; i++) {
            safeVisit(visitLogoContrastElement, elements[i]);
        }
    }

    // A <span> version of the existing `mark {}` CSS rule (getFullStyleSheet)
    // — see isLikelyInlineHighlightSpanInfo's doc comment in themeHeuristics.js
    // for why the CSS rule alone can't reach this case. Same re-check-
    // modified-first pattern as visitLoaderBgElement: lift our own override
    // first so we judge the site's real current value, not the paint we
    // applied last pass (a streamed-in span can gain/lose its highlight
    // class as more content arrives).
    const inlineHighlightModified = new Set();

    function computeParentHasSiblingText(el) {
        const parent = el.parentElement;
        if (!parent) return false;
        let total = '', own = '';
        try { total = String(parent.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) { return false; }
        try { own = String(el.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) {}
        return (total.length - own.length) >= 3;
    }

    function revertInlineHighlightElement(el) {
        try {
            el.style.removeProperty('background-color');
            el.style.removeProperty('background-image');
            el.style.removeProperty('color');
            el.style.removeProperty('-webkit-text-fill-color');
        } catch (e) {}
        inlineHighlightModified.delete(el);
        linkFaceSpans.delete(el);
    }

    // className + text at the time each span was painted. An unchanged span
    // keeps its paint without the remove/re-set churn (four style mutations
    // per span per pass, which re-triggered the observer).
    const inlineHighlightKeyAtPaint = new WeakMap();
    function inlineHighlightKey(el) {
        let text = '';
        try { text = String(el.textContent || ''); } catch (e) {}
        return el.className + '|' + text;
    }

    function isLinkFaceSpan(el, ownText) {
        if (el.childElementCount > 3 || !el.firstElementChild) return false;
        if (ownText == null) {
            try { ownText = String(el.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) { return false; }
        }
        if (!ownText) return false;
        let link = null;
        try { link = el.querySelector('a[href]'); } catch (e) { return false; }
        if (!link) return false;
        let linkText = '';
        try { linkText = String(link.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) {}
        return linkText === ownText;
    }
    // What the span sat on, as authored (the probe's read of the chain),
    // and the shade a neutral face there takes.
    const linkFaceSpans = new WeakSet();
    function linkFaceSpanShade(el, fill) {
        const shade = neutralFaceShade(el, fill);
        if (shade) linkFaceSpans.add(el);
        return shade;
    }
    function neutralFaceShade(el, fill) {
        const themeBg = H.parseHexColor(currentTheme && currentTheme.background || '#121212');
        const themeText = H.parseHexColor(currentTheme && currentTheme.text || '#FFFFFF');
        if (!themeBg || !themeText || !H.neutralStateShade) return null;
        const chain = [];
        for (let n = el.parentElement; n && n.nodeType === 1 && chain.length < 8; n = n.parentElement) chain.push(n);
        let under = null;
        const paints = chain.length ? readAuthoredPaint(chain) : [];
        for (let i = 0; i < paints.length && !under; i++) {
            const c = paintedFill(paints[i]);
            if (c && c.a >= 0.5) under = c;
        }
        if (!under) under = authoredPageFill() || { r: 255, g: 255, b: 255, a: 1 };
        return H.neutralStateShade({ fill, under, themedUnder: themeBg, themeText, inks: faceInks() });
    }
    function visitInlineHighlightElement(el) {
        if (!el || el.nodeType !== 1 || el.tagName !== 'SPAN' || !H || !H.isLikelyInlineHighlightSpanInfo) return;
        if (layerPaints.has(el)) return;
        if (inlineHighlightModified.has(el)) {
            if (inlineHighlightKeyAtPaint.get(el) === inlineHighlightKey(el)
                && (el.style.getPropertyValue('background-color') === 'var(--aura-elevated)' || linkFaceSpans.has(el))) return;
            el.style.removeProperty('background-color');
            el.style.removeProperty('background-image');
            el.style.removeProperty('color');
            el.style.removeProperty('-webkit-text-fill-color');
        }
        let style;
        try { style = getComputedStyle(el); } catch (e) { return; }
        // No fill, no highlight (H.isLikelyInlineHighlightSpanInfo needs
        // alpha >= 0.15): decided before the text and ancestor reads below,
        // which ran for every span (Session 8c).
        const backgroundColor = H.parseCssRgb(style.backgroundColor);
        // An overlay (a [popover] tooltip <span>, X-18) is the overlay
        // rule's, not a highlighted word's.
        let overlay = false;
        try { overlay = !!(H.OVERLAY_SELECTOR && el.matches(H.OVERLAY_SELECTOR)); } catch (e) {}
        if (overlay || !backgroundColor || !(backgroundColor.a >= 0.15)) {
            if (inlineHighlightModified.has(el)) revertInlineHighlightElement(el);
            return;
        }
        let ownText = '';
        try { ownText = String(el.textContent || '').replace(/\s+/g, ' ').trim(); } catch (e) {}
        // Session 25: a span that is one link's face (CNBC's QuickLinks
        // chips, #edeff3 radius 4 around the link, on white) is a control's
        // face, not a highlighted word: a neutral one takes the theme shade
        // a face would, so it keeps its shape on the flat theme.
        const face = H.isNeutralFill(backgroundColor) && isLinkFaceSpan(el, ownText);
        const info = {
            tag: el.tagName,
            backgroundColor,
            ownTextLength: ownText.length,
            hasIconClassHint: typeof el.className === 'string' && /icon/i.test(el.className),
            inCodeOrPre: !!(el.closest && el.closest('pre, code')),
            inButtonControl: !!(el.closest && el.closest('button, [role="button"]')),
            parentHasSiblingText: computeParentHasSiblingText(el),
        };
        if (!face && !H.isLikelyInlineHighlightSpanInfo(info)) {
            if (inlineHighlightModified.has(el)) revertInlineHighlightElement(el);
            return;
        }
        const shade = face ? linkFaceSpanShade(el, backgroundColor) : null;
        el.style.setProperty('background-color', shade ? 'rgb(' + shade.r + ', ' + shade.g + ', ' + shade.b + ')' : 'var(--aura-elevated)', 'important');
        el.style.setProperty('background-image', 'none', 'important');
        el.style.setProperty('color', 'var(--aura-text)', 'important');
        el.style.setProperty('-webkit-text-fill-color', 'var(--aura-text)', 'important');
        inlineHighlightModified.add(el);
        inlineHighlightKeyAtPaint.set(el, inlineHighlightKey(el));
    }

    function rethemeInlineHighlights(root, precollected) {
        if (!root || !currentTheme || !H) return;
        Array.from(inlineHighlightModified).forEach(el => {
            if (!el || !el.isConnected) {
                inlineHighlightModified.delete(el);
                return;
            }
            safeVisit(visitInlineHighlightElement, el);
        });
        const elements = precollected || collectElements(root);
        const limit = Math.min(elements.length, WALK_SLICE);
        for (let i = 0; i < limit; i++) {
            safeVisit(visitInlineHighlightElement, elements[i]);
        }
    }

    // Re-appending our <style> is a childList mutation plus a full style
    // recalc, and Reddit/Google add styles constantly, so cap it at once per
    // PROMOTE_ENGINE_MIN_INTERVAL_MS.
    const PROMOTE_ENGINE_MIN_INTERVAL_MS = 2000;

    // A page whose Content-Security-Policy blocks inline <style> (Mastodon:
    // style-src with a nonce) never applies the core sheet, so every inline
    // paint that names a token (var(--aura-overlay) on a decided layer)
    // resolves to nothing and leaves that layer see-through (Session 17
    // corpus: Mastodon's search popout, its own fill written over with
    // nothing). Aura's own tokens then go inline on the root (CSSOM writes
    // aren't blocked; custom properties change no layout), so those paints
    // resolve to the theme. Only --aura-* names: the site-variable
    // overrides in the same block stay with the sheet.
    let rootTokenNames = [];
    function clearRootTokens() {
        if (!rootTokenNames.length || !document.documentElement) return;
        const de = document.documentElement.style;
        rootTokenNames.forEach(n => de.removeProperty(n));
        rootTokenNames = [];
    }
    function syncRootTokens(styleEl, css) {
        let applied = false;
        try { applied = !!(styleEl.sheet && styleEl.sheet.cssRules.length); } catch (e) { applied = true; }
        clearRootTokens();
        if (applied || !document.documentElement) return;
        const block = /:root\s*\{([^}]*)\}/.exec(css);
        if (!block) return;
        const re = /(--aura-[\w-]+)\s*:\s*([^;]+);/g;
        const de = document.documentElement.style;
        for (let m; (m = re.exec(block[1]));) {
            de.setProperty(m[1], m[2].trim());
            rootTokenNames.push(m[1]);
        }
    }
    let lastEnginePromoteAt = 0;
    function promoteEngineStylesheet() {
        const el = document.getElementById('aura-core-engine');
        if (!el || !el.parentNode) return;
        if (el.parentNode.lastElementChild === el) return;
        const now = Date.now();
        if (now - lastEnginePromoteAt < PROMOTE_ENGINE_MIN_INTERVAL_MS) return;
        lastEnginePromoteAt = now;
        el.parentNode.appendChild(el);
    }

    // Guards a single pass so a failure in one (arbitrary third-party DOM,
    // a throwing getter, a stack overflow from a pathologically deep tree,
    // etc.) can't stop the rest of the sequence
    // — and, critically, can't prevent finish() from ever resetting
    // ignoreMutations, which would otherwise silently wedge the
    // MutationObserver into ignoring all future DOM changes on the page.
    function safePass(fn) {
        try { return fn(); } catch (e) {}
    }

    // A full pass that starts while the document is still parsing walks
    // only what has arrived (Airbnb: 1300 of 5300 elements); the rest is
    // queued for the next pass, which redoes all of it. At the end of
    // parsing that pass is restarted, or the queued records dispatched,
    // without the debounce: late-parsed first-screen text (a cookie sheet
    // at the end of <body>) stayed dark until the first pass had finished
    // (Session 8c, Load-6).
    let parsePassGen = -1;
    let parseEndListening = false;
    let parseEndTask = false;

    // PERF-2 (Session 21): the observer's fast paths read styles in the
    // callback, at the end of the site's task, so their first read pays
    // the site's pending style recalc and layout; on a page whose own
    // script keeps changing the DOM that recalc is done again for the
    // frame (CNN at 4x CPU: 18 callbacks, 2.3 s of forced recalcs; style
    // 6.1 s with Aura vs 2.6 s off). A callback whose fast paths took
    // longer than HEAVY_CALLBACK_MS marks the page heavy: for
    // HEAVY_CALLBACK_HOLD_MS the records are collected and the same fast
    // paths run once per animation frame, before it paints, where the
    // read is the frame's own recalc. A light page keeps deciding in the
    // callback. Bends theme-first by one frame for a node a heavy page
    // inserts from its own animation-frame callback (it runs after ours).
    const HEAVY_CALLBACK_MS = 12;
    const HEAVY_CALLBACK_HOLD_MS = 10000;
    let heavyCallbacksUntil = 0;
    let heavyRecords = [];
    let heavyFrame = 0;
    let inHeavyFrame = false;
    let heavyFrameIdle = false;
    // SEE-1 (Session 22): elements added inside a tracked layer root (a
    // fixed bar, an open sheet) are decided with that root in this frame.
    // Apple Music inserts its frosted mini-player into the fixed player bar
    // ~4 s after load: the root was decided without it, and the recheck
    // waited for the next pass, which on a heavy page starts when the
    // current one ends (13 s later), so the player stayed see-through. A
    // root rechecked in the last 250 ms waits for the pass, as before
    // (a ticker in a sticky header mutates every frame).
    const ADDED_LAYER_MAX = 4;
    const ADDED_LAYER_GAP_MS = 250;
    const addedLayerAt = new WeakMap();
    function settleAddedInLayers(records) {
        if (!layerRoots.size) return;
        const roots = new Set();
        for (let i = 0; i < records.length && roots.size < ADDED_LAYER_MAX; i++) {
            const rec = records[i];
            if (rec.type !== 'childList' || !rec.addedNodes.length) continue;
            let el = false;
            for (let k = 0; k < rec.addedNodes.length && !el; k++) el = rec.addedNodes[k].nodeType === 1 && !isOwnNode(rec.addedNodes[k]);
            if (!el) continue;
            for (let node = rec.target, d = 0; node && d < 40; d++, node = node.parentNode || node.host) {
                if (layerRoots.has(node)) { roots.add(node); break; }
            }
        }
        if (!roots.size) return;
        const now = performance.now();
        const due = [];
        const maxH = passViewport().vh / 2;
        roots.forEach(r => {
            if (now - (addedLayerAt.get(r) || -1e9) < ADDED_LAYER_GAP_MS) { pendingLayerRecheck.add(r); return; }
            // Bars only: a sheet's inserts go through the added-node paths,
            // and re-probing a page-sized fixed shell cost 130 ms (NFL).
            let h = 0;
            try { h = r.getBoundingClientRect().height; } catch (e) {}
            if (h > maxH) { pendingLayerRecheck.add(r); return; }
            addedLayerAt.set(r, now);
            const entry = layerRoots.get(r);
            if (entry) entry.pass = -1;
            due.push(r);
        });
        if (due.length) recheckLayerRoots(due);
    }

    function runFastPaths(records) {
        // G-17 (Session 24b): the parser's last chunk, delivered once the
        // document is interactive, is the parse-end pass's (watchParseEnd).
        // Its surface steps here cost Google's results ~350 ms at 4x CPU of
        // style and layout reads, right before that pass paid them again.
        // Its text still goes to the added queue: decided in slices, it
        // reaches the screens past the pass's first four long before the
        // walk does (the queue themed Google's video rows and source cards
        // 5,000 px down by the time a quick scroll got there).
        if (parseEndTask || (parseEndListening && document.readyState === 'interactive')) {
            safePass(() => contrastAddedNodes(records));
            return;
        }
        const t0 = performance.now();
        safePass(() => settleAddedInLayers(records));
        safePass(() => contrastAddedNodes(records));
        safePass(() => settleAddedButtons(records));
        safePass(() => settleRevealedLayers(records));
        safePass(() => settleAddedSurfaces(records));
        safePass(() => settleStateFlips(records));
        // A state rule waiting on a target not rendered yet (its variable
        // is set on the component) may have one now.
        if (stateFillsRetry) scheduleStateFills();
        const t1 = performance.now();
        if (t1 - t0 > HEAVY_CALLBACK_MS) heavyCallbacksUntil = t1 + HEAVY_CALLBACK_HOLD_MS;
    }
    // AMZ-10 (Session 22): the records are kept in their callbacks' groups.
    // While the page isn't scrolling, each group is decided as its callback
    // would have been on a light page: a small batch in full (S20 did that
    // in the callback). Merged into one batch, 16 cards Amazon renders one
    // by one became one big batch, decided on screen first with the rest
    // queued behind the pass, and a scroll into them showed the site's
    // dark text (S20 24-27 low element-frames over a 14-frame scroll into
    // them at 4x, S21 102-144). While scrolling, every batch takes the
    // budgeted path, on screen first (Airbnb's flick, S21).
    function runHeavyRecords() {
        heavyFrame = 0;
        const groups = heavyRecords;
        heavyRecords = [];
        if (!currentTheme || !groups.length) return;
        inHeavyFrame = true;
        heavyFrameIdle = !isUserScrolling();
        try {
            if (heavyFrameIdle) for (let i = 0; i < groups.length; i++) runFastPaths(groups[i]);
            else runFastPaths([].concat.apply([], groups));
        } finally { inHeavyFrame = false; heavyFrameIdle = false; }
    }
    // Session 26 (FL-1): what the parser adds while the document is still
    // loading was left to the parse-end pass (every fast path is off while
    // parsing, Session 8c: run per parser batch, they forced a style
    // recalc and layout of the growing page each time). On a slow network
    // that is seconds of the site's colors: GitHub's open menu backdrop
    // (a fixed full-screen white button, parsed at 5.3 s) stayed white
    // until 13.7 s at 4x CPU, CNN's light bands ~24 s, where theming off
    // shows one color throughout. The parser's records are now collected
    // and decided once per frame, in the animation frame before it paints
    // (the reads are that frame's own recalc and layout), only the nodes
    // on or near the screen, within PARSE_FRAME_MS of rect reads; the rest
    // stays the parse-end pass's. The first rect read pays the frame's
    // layout; the budget counts from after it, and records left unread
    // carry over to the next frame (the backlog clears while the parser
    // waits on the network).
    const PARSE_FRAME_NEAR_VH = 1.5;
    const PARSE_FRAME_MS = 6;
    const PARSE_FRAME_MAX = 4000;
    const PARSE_FRAME_MIN_AREA = 0.05;
    // Regions per frame (the rest carries over): one frame deciding a
    // whole parsed chunk's regions ran 645 ms at 4x on NFL.
    const PARSE_FRAME_MAX_NEAR = 60;
    // Each parse frame's decisions are made again by the parse-end pass,
    // so they cost twice: on NFL's heavy page parsed at 4x CPU every frame
    // had new regions (+30-45 % Aura time). A document's parse frames get
    // PARSE_FRAME_BUDGET_MS of work in all, spent on the first screens as
    // they arrive; past it the page waits for the pass, as before S26.
    const PARSE_FRAME_BUDGET_MS = 300;
    let parseFrameSpent = 0;
    // Slow loads only: a page that is still parsing PARSE_FRAME_AFTER_MS
    // after its first pass collected (the user's case: the parse-end pass
    // is seconds away). On a page that parses quickly the parse-end pass
    // comes soon and the frames were pure overhead (Amazon +34 %, Google's
    // page +12 % at 4x with the frames from the start).
    const PARSE_FRAME_AFTER_MS = 1000;
    let parseRecords = [];
    let parseFrame = 0;
    function queueParseRecords(list) {
        if (parseFrameSpent >= PARSE_FRAME_BUDGET_MS || performance.now() - fullPassCollectedAt < PARSE_FRAME_AFTER_MS) return;
        for (let i = 0; i < list.length; i++) {
            const rec = list[i];
            if (rec.type === 'childList' && rec.addedNodes.length) parseRecords.push(rec);
        }
        if (parseRecords.length && !parseFrame) parseFrame = requestAnimationFrame(runParseFrame);
    }
    function runParseFrame() {
        parseFrame = 0;
        const recs = parseRecords;
        parseRecords = [];
        if (parseFrameSpent >= PARSE_FRAME_BUDGET_MS) return;
        const tStart = performance.now();
        try { decideParseFrame(recs); } finally { parseFrameSpent += performance.now() - tStart; }
    }
    function decideParseFrame(recs) {
        // A backlog left when parsing ends is still decided: the parse-end
        // pass reaches the screen seconds later on a heavy page.
        if (!currentTheme || !fullPassCollected || isUserTyping()) return;
        const vp = passViewport();
        const maxY = vp.vh * PARSE_FRAME_NEAR_VH;
        // Regions, not specks: a flash is a band, a card, a backdrop. Small
        // nodes (spans, icons, inline text) wait for the pass, as before;
        // deciding every one of them each frame of a long parse cost the
        // surface steps ~0.3 s more at 4x on Google's page.
        const minArea = vp.vw * vp.vh * PARSE_FRAME_MIN_AREA;
        const near = [];
        let t0 = 0;
        let n = 0;
        let i = 0;
        for (; i < recs.length && n < PARSE_FRAME_MAX; i++) {
            const added = recs[i].addedNodes;
            for (let k = 0; k < added.length; k++) {
                const node = added[k];
                if (node.nodeType !== 1 || !node.isConnected || isOwnNode(node)) continue;
                n++;
                let r;
                try { r = node.getBoundingClientRect(); } catch (e) { continue; }
                if (!t0) t0 = performance.now();
                if (r.bottom >= 0 && r.top <= maxY && ((r.width >= vp.vw * 0.5 && r.height >= 16) || r.width * r.height >= minArea)) near.push({ type: 'childList', target: node.parentNode, addedNodes: [node], removedNodes: [] });
            }
            if (near.length >= PARSE_FRAME_MAX_NEAR) { i++; break; }
            if (t0 && (i & 31) === 31 && performance.now() - t0 > PARSE_FRAME_MS) { i++; break; }
        }
        if (i < recs.length) {
            parseRecords = recs.slice(i).concat(parseRecords);
            if (!parseFrame) parseFrame = requestAnimationFrame(runParseFrame);
        }
        if (!near.length) return;
        // The fixed-layer reveal step isn't run here: its walk up from every
        // new node cost ~0.45 s at 4x on Google's page, and the fills a
        // parsed layer shows (backdrops, bars, cards) are the button,
        // light-surface and surface steps'.
        parseFrameDeciding = true;
        try {
            runFastPaths(near);
        } finally { parseFrameDeciding = false; }
        discardOwnMutationRecords();
    }

    function watchParseEnd(gen) {
        parsePassGen = gen;
        if (parseEndListening) return;
        parseEndListening = true;
        // G-15 (Session 24b): at the end of parsing, not at DOMContentLoaded.
        // That event is a task of its own after the deferred scripts, and
        // the frame before it painted the parser's last chunk in the site's
        // colors (Google after a tab switch: the AI Overview's white text
        // and dark fade on Blush). The records of that chunk, delivered
        // right after this listener, are the pass's (parseEndTask).
        const onState = () => {
            if (document.readyState === 'loading') return;
            document.removeEventListener('readystatechange', onState);
            parseEndListening = false;
            if (!currentTheme) return;
            const running = parsePassGen === walkGeneration;
            parsePassGen = -1;
            if (running || pendingMutationRecords.length) {
                parseEndTask = true;
                setTimeout(() => { parseEndTask = false; }, 0);
                runSafetyPasses(document.documentElement);
            }
        };
        document.addEventListener('readystatechange', onState);
    }

    function runSafetyPasses(root) {
        if (!root || !currentTheme) return;
        DBG?.passStart(root);
        cancelWalkSlices();
        pendingRevertReading++;
        const gen = walkGeneration;
        ignoreMutations = true;
        // Full-document passes only (G-17, Session 24b): moving our sheet
        // restyles every element. Google's next page of results brought
        // its own <style>, and the scoped pass for it paid a 5,400-element
        // recalc (450 ms at 4x CPU) on top of the results' own.
        if (root === document.documentElement) safePass(() => promoteEngineStylesheet());
        safePass(() => syncRootSurfaces());
        safePass(() => syncHiddenInk());
        scheduleStateFills();

        // Collected once and shared across every step below (previously each
        // of the 7 full-element walks re-queried `root.querySelectorAll('*')`
        // independently — 7 full-document scans per single reactive
        // repaint). Safe to share: none of the passes fed this array
        // structurally mutate `root`'s light-DOM subtree (verified directly
        // — they only ever write inline style/attributes); the couple that
        // DO touch the DOM tree (promoteEngineStylesheet reordering the
        // engine's own <style>, ensurePseudoBgStyleEl appending an
        // #aura-pseudo-overrides <style> to <head>) never touch elements any
        // pass below cares about.
        // A full-document pass covers every mutation queued before it
        // collects its elements (parser records from before the theme was
        // applied, for one): they must not start another pass.
        if (root === document.documentElement) {
            pendingMutationRecords = [];
            if (mutationDebounceTimer) { clearTimeout(mutationDebounceTimer); mutationDebounceTimer = null; }
        }
        nestedButtons = [];
        safePass(() => expandInlineVarBackgrounds(root));
        const elements = collectElements(root);
        if (root === document.documentElement) {
            if (!fullPassCollected) fullPassCollectedAt = performance.now();
            fullPassCollected = true;
            if (document.readyState === 'loading') watchParseEnd(gen);
        }
        const capped = elements.length > WALK_SLICE ? elements.slice(0, WALK_SLICE) : elements;
        DBG?.passElements(elements.length);
        // Shared across every isLikelyModalCard call this invocation makes
        // (visitOverlayModalWalk/
        // visitBrightElement/visitStickyElement in the element walk)
        // — see isLikelyModalCardCached's doc comment.
        const modalCardCache = new WeakMap();
        const { vh, vw } = passViewport();
        const overlaySeen = new Set();
        const iconCandidates = [];
        const popoverCandidates = [];
        const surfaceFillCandidates = [];
        const stackedBarCandidates = [];
        const buttonCandidates = [];
        const stateCandidates = [];
        const slabCandidates = [];
        const maskCandidates = [];
        const fadeCandidates = [];
        const pseudoMaskCandidates = [];
        const bgImageCandidates = [];
        const borderCandidates = [];
        const siteColorCandidates = [];
        const meaningCandidates = [];
        const iconSvgCandidates = [];
        const skipContrast = isActiveSplitTheme(currentTheme);
        const navSweep = navSignalSweep(elements);
        let effectiveBgCache = null;

        function finish() {
            if (gen !== walkGeneration) return;
            if (parsePassGen === gen) parsePassGen = -1;
            DBG?.passEnd();
            scheduleBackstop();
            safePass(() => paintGoogleImagesViewer(root));
            discardOwnMutationRecords();
            if (ignoreMutationsTimer) clearTimeout(ignoreMutationsTimer);
            ignoreMutationsTimer = setTimeout(() => {
                ignoreMutations = false;
                ignoreMutationsTimer = null;
                if (sheetPassDue) { sheetPassDue = false; scheduleSafetyPasses(); return; }
                // Mutations (including synthetic ones pushed by the
                // 'change'/'transitionend'/'toggle' listeners) that arrived
                // while this pass was running were queued, not dropped —
                // re-arm the same debounce path so they're not lost.
                // ignoreMutations is already false at this point (just
                // cleared above), so scheduleSafetyPassDispatch will
                // actually arm the timer.
                if (pendingMutationRecords.length && !mutationDebounceTimer) {
                    scheduleSafetyPassDispatch();
                }
            }, 50);
        }

        // Shadow roots and same-origin iframes first, as before (each one is
        // its own step, expanded by shadowRootSteps into sliced sub-steps).
        const steps = [];
        // Tracked layer roots the mutations landed inside of (a late donate
        // banner in a drawer, a class flip on a header's inner row) are
        // re-evaluated even when this pass is scoped below them.
        if (pendingLayerRecheck.size) {
            const recheck = Array.from(pendingLayerRecheck).filter(r => !root.contains(r));
            pendingLayerRecheck.clear();
            if (recheck.length) steps.push(() => recheckLayerRoots(recheck));
        }
        // All elements, not the capped list: fixed banners and bottom bars
        // are usually appended at the end of <body>, past the cap, yet on
        // the first screen (Airbnb's cookie sheet: element 5000 of 5341).
        // The collect step is one rect read per element.
        if (!skipContrast) steps.push(...firstScreenContrastSteps(elements, vh));
        else firstScreenReadable = true;
        for (let i = 0; i < elements.length; i++) {
            const el = elements[i];
            if (el.shadowRoot) steps.push(() => shadowRootSteps(el));
            if (el.tagName === 'IFRAME') steps.push(() => visitSameOriginIframe(el));
        }
        steps.push(
            // AMP (and other custom-element-heavy) pages route real content
            // through hyphenated tags like <amp-layout>/<i-amphtml-wrapper>
            // that the universal `div, section, ... { transparent }`
            // stylesheet rule (getFullStyleSheet's layoutTags list) can never
            // match by name. rethemeOpaqueShells extends the same "clear
            // large opaque shells" treatment to any large custom element via
            // shouldClearShellBackground / isCustomLayoutElement (SPA roots
            // like #app/#root/#__next included, since they're just elements
            // in this same walk) — without it, a site's own opaque (often
            // white) fill on one of these wrappers sits on top of the
            // correctly-themed html/body and reads as "the whole page is
            // white".
            // The per-element pre-passes run as sliced item steps (they
            // were single functions looping over every element: a 40-100 ms
            // task on a 4600-element page, the longest Aura task).
            shellBatchStep(capped, vh, vw),
            { items: capped, visit: el => visitPseudoBgElement(el, vh, vw), flush: flushPseudoBgRules, sliceEnd: flushPseudoBgRules },
            () => recheckTracked(loaderBgModified, visitLoaderBgElement),
            { items: capped, visit: visitLoaderBgElement },
            () => recheckTracked(logoContrastModified, visitLogoContrastElement),
            { items: capped, visit: visitLogoContrastElement },
            () => recheckTracked(inlineHighlightModified, visitInlineHighlightElement),
            { items: capped, visit: visitInlineHighlightElement },
            () => reopaqueOverlays(root),
            () => paintGoogleImagesViewer(root),
            () => reopaqueTopChrome(root),
            () => restoreAuthoredChromeOpacity(root),
            () => recheckTracked(navMenuPanelOpaqueModified, el => visitNavMenuPanelElement(el, vh, vw)),
            navSweep.step,
            { items: capped, visit: el => visitNavMenuPanelElement(el, vh, vw, navSweep.get) },
            () => rethemeAskAnythingComposer(root),
            () => rethemeGoogleAiChatSurface(root),
            {
                items: elements,
                visit: function (el) {
                    visitShellElement(el, vh, vw);
                    visitOverlayModalWalk(el, vh, vw, overlaySeen, modalCardCache);
                    visitBrightElement(el, vh, vw, modalCardCache);
                    visitStickyElement(el, vh, vw, modalCardCache);
                    visitPopoverElement(el, vh, vw, popoverCandidates);
                    visitFloatingIconControlElement(el, vh, vw, iconCandidates);
                    visitSurfaceFillLayer(el, surfaceFillCandidates);
                    visitStackedTopBar(el, vh, vw, stackedBarCandidates);
                    visitControlElement(el, buttonCandidates, stateCandidates, slabCandidates);
                    visitMaskElement(el, maskCandidates);
                    visitFadeElement(el, fadeCandidates, pseudoMaskCandidates);
                    visitBackgroundImageElement(el, vh, vw, bgImageCandidates);
                    visitBlendElement(el);
                    visitBorderElement(el, borderCandidates);
                    visitSiteColorElement(el, siteColorCandidates);
                    visitMeaningCandidate(el, meaningCandidates);
                    visitIconCandidate(el, iconSvgCandidates);
                },
            },
            ...smallSurfaceSteps(iconCandidates, popoverCandidates),
            () => settleSurfaceFillLayers(surfaceFillCandidates),
            () => settleStackedTopBars(stackedBarCandidates),
            () => settleButtons(buttonCandidates),
            () => settleStateControls(stateCandidates),
            // After both: it reads what they left showing.
            () => settleControlSlabs(buttonCandidates, stateCandidates, slabCandidates),
            () => settleMasks(maskCandidates),
            () => settleBorders(borderCandidates),
            () => settleFieldFills(root.querySelectorAll ? root.querySelectorAll(FIELD_FILL_SELECTOR) : []),
            () => settleSiteColors(siteColorCandidates),
            // After buttons and masks: a fade takes the themed color of
            // what's behind it, which those may have painted.
            () => settleFades(fadeCandidates),
            () => settlePseudoMasks(pseudoMaskCandidates),
            () => settleBackgroundImages(bgImageCandidates),
            // After every fill step, before contrast: text inside a
            // meaning fill is decided against it.
            // P-3 (Session 22): in chunks, one step each (Reddit's step was
            // one 456 ms task at 4x). A decision is cached per component,
            // state and fill (meaningStateDecisions) and each chunk brings
            // its elements' peers, so chunks decide alike.
            () => {
                const open = meaningCandidates.filter(el => faceDecidedGen.get(el) !== gen);
                const chosen = nearestScreenFirst(open, MEANING_PASS_MAX);
                if (chosen.length < open.length) {
                    const taken = new Set(chosen);
                    open.forEach(el => { if (!taken.has(el) && meaningLeft.size < MEANING_COLLECT_MAX) meaningLeft.add(el); });
                }
                const chunks = [];
                for (let i = 0; i < chosen.length; i += MEANING_STEP_CHUNK) {
                    const part = chosen.slice(i, i + MEANING_STEP_CHUNK);
                    chunks.push(() => { settleMeaningFills(part); });
                }
                return chunks;
            },
            // Last: nested roots are expanded as the steps above run.
            // In chunks, one step each, so a page of nested comments
            // doesn't settle hundreds of buttons in one task.
            () => {
                const list = nestedButtons;
                nestedButtons = [];
                const chunks = [];
                for (let i = 0; i < list.length; i += NESTED_BUTTON_CHUNK) {
                    const part = list.slice(i, i + NESTED_BUTTON_CHUNK);
                    chunks.push(() => settleButtons(part));
                }
                return chunks;
            }
        );
        // Contrast must run after bright/shell clears so muted spans are
        // judged against the theme background, not a still-white ancestor.
        if (!skipContrast) {
            steps.push(
                // Cache lives only for this one pass, created after every
                // background-mutating step above has already run — see
                // effectiveBackground's doc comment in themeHeuristics.js
                // for why that ordering is what makes caching safe here.
                () => { effectiveBgCache = new WeakMap(); duplicateLabelCache = new WeakMap(); },
                contrastBatchStep(elements, () => effectiveBgCache)
            );
        }
        // Last: icons read against every fill as it ends up.
        steps.push(() => { settleIcons(iconSvgCandidates); });
        runSteps(steps, finish);
        DBG?.passSync();
    }

    // 3g. NATIVE DARK MODE (opt-in, nativeDarkModeEnabled)
    // Gathers the DOM-facing signals H.classifyNativeDarkModeInfo needs —
    // see that function's doc comment for exactly what each convention
    // requires and why (GitHub Primer, Bootstrap 5.3+, Docusaurus/VitePress/
    // Daisy UI, Tailwind's class="dark" convention).
    function gatherNativeDarkModeInfo() {
        const html = document.documentElement;
        if (!html) return {};
        const dataColorMode = html.getAttribute('data-color-mode');
        const hasDarkThemeCompanion = html.hasAttribute('data-dark-theme') && html.hasAttribute('data-light-theme');
        let hasDataBsTheme = false;
        try { hasDataBsTheme = !!document.querySelector('[data-bs-theme]'); } catch (e) {}
        const dataBsTheme = html.getAttribute('data-bs-theme');
        const dataTheme = html.getAttribute('data-theme');
        let hasDarkClassEvidence = false;
        try {
            const meta = document.querySelector('meta[name="color-scheme"]');
            if (meta && /dark/i.test(meta.getAttribute('content') || '')) hasDarkClassEvidence = true;
        } catch (e) {}
        if (!hasDarkClassEvidence) {
            try { hasDarkClassEvidence = !!document.querySelector('[class*="dark:"]'); } catch (e) {}
        }
        // A small whitelist of common body-level dark-mode class names (not
        // tied to one site's exact string) — e.g. twitch.tv runs its own
        // inline bootstrap script before Aura ever loads:
        //   (localStorage.getItem("twilight.theme")==="1" || matchMedia(...).matches)
        //     && document.body.classList.add("dark-theme")
        // None of the html-level conventions above look at <body> at all.
        const BODY_DARK_CLASS_NAMES = ['dark-theme', 'dark-mode', 'theme-dark'];
        let hasBodyDarkClass = false;
        try {
            hasBodyDarkClass = !!(document.body && document.body.classList
                && BODY_DARK_CLASS_NAMES.some(c => document.body.classList.contains(c)));
        } catch (e) {}
        // Sites with a pure CSS `@media (prefers-color-scheme: dark)` dark
        // theme and no JS/DOM toggle at all (confirmed live on
        // overreacted.io: no class/data-attribute signal whatsoever, yet it
        // renders a real dark background — rgb(40,44,53) — purely from this
        // media query) are invisible to every convention check above, which
        // all look for some DOM marker. The media query itself is the only
        // signal there is to find, and only worth checking when the OS is
        // actually in dark mode right now (the media query auto-applies
        // based on that alone — there's no attribute for us to flip either
        // way, so finding this only ever means "already dark").
        let hasPrefersColorSchemeDarkCss = false;
        try {
            const osPrefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
            if (osPrefersDark) {
                outer: for (const sheet of document.styleSheets) {
                    let cssRules;
                    try { cssRules = sheet.cssRules; } catch (e2) { continue; }
                    if (!cssRules) continue;
                    for (const rule of cssRules) {
                        try {
                            if (rule.media && /prefers-color-scheme:\s*dark/i.test(rule.media.mediaText)) {
                                hasPrefersColorSchemeDarkCss = true;
                                break outer;
                            }
                        } catch (e3) {}
                    }
                }
            }
        } catch (e4) {}
        return {
            hasDataColorMode: dataColorMode != null,
            dataColorMode: dataColorMode,
            hasDarkThemeCompanion: hasDarkThemeCompanion,
            hasDataBsTheme: hasDataBsTheme,
            dataBsTheme: dataBsTheme,
            hasDataTheme: dataTheme != null,
            dataTheme: dataTheme,
            hasDarkClassEvidence: hasDarkClassEvidence,
            hasDarkClassAlready: html.classList ? html.classList.contains('dark') : false,
            hasBodyDarkClass: hasBodyDarkClass,
            hasPrefersColorSchemeDarkCss: hasPrefersColorSchemeDarkCss,
        };
    }

    function revertNativeDarkMode() {
        if (!nativeDarkModeApplied) return;
        const html = document.documentElement;
        try {
            if (html) {
                if (nativeDarkModeApplied.attr === 'class') {
                    html.classList.remove(nativeDarkModeApplied.value);
                } else if (nativeDarkModeApplied.hadAttrBefore) {
                    html.setAttribute(nativeDarkModeApplied.attr, nativeDarkModeApplied.prevValue);
                } else {
                    html.removeAttribute(nativeDarkModeApplied.attr);
                }
            }
        } catch (e) {}
        nativeDarkModeApplied = null;
    }

    // Returns true when a known native-dark-mode convention was found and
    // activated — the caller (applyTheme) uses this to decide whether to
    // skip Aura's own generic override stylesheet/JS engine entirely for
    // this page, letting the site's own (designed, complete, self-
    // consistent) dark palette do the work instead.
    function applyNativeDarkModeIfEnabled() {
        if (!H || !H.classifyNativeDarkModeInfo) return false;
        const html = document.documentElement;
        if (!html) return false;
        const info = gatherNativeDarkModeInfo();
        let result;
        try { result = H.classifyNativeDarkModeInfo(info); } catch (e) { return false; }
        if (!result) return false;
        // A known convention was recognized and the site is already dark via
        // it (nativeDarkModeApplied stays null — there's nothing for
        // revertNativeDarkMode to undo later). Success: caller skips Aura's
        // own theme entirely, without us touching any attribute/class.
        if (result.alreadyDark) return true;
        try {
            if (result.attr === 'class') {
                html.classList.add(result.value);
                nativeDarkModeApplied = { attr: 'class', value: result.value };
            } else {
                const prevValue = html.getAttribute(result.attr);
                const hadAttrBefore = prevValue !== null;
                html.setAttribute(result.attr, result.value);
                nativeDarkModeApplied = { attr: result.attr, value: result.value, hadAttrBefore: hadAttrBefore, prevValue: prevValue };
            }
            return true;
        } catch (e) {
            return false;
        }
    }

    // 4. THEME APPLICATION
    function applyTheme(theme) {
        try {
            const host = String(window.location.hostname || '');
            if (H && H.isAdNetworkHost && H.isAdNetworkHost(host)) return;
            if (H && H.isProtectedFrame && H.isProtectedFrame(host, window.location.pathname, window.top === window)) return;
        } catch (eHost) {}
        try {
            if (H && H.isAdSafeFrameContext && H.isAdSafeFrameContext()) return;
        } catch (eSafeFrame) {}
        if (!theme || theme.enabled === false) {
            lastAppliedThemeKey = '';
            removeTheme();
            writeThemeCache(null);
            return;
        }
        const themeKey = [
            theme.background, theme.text, theme.link, theme.visited || '', theme.muted || '',
            theme.backgroundType || '', theme.backgroundGradient || '',
            theme.enabled === false ? '0' : '1',
            theme.nativeDarkModeEnabled ? '1' : '0',
        ].join('|');
        if (themeKey === lastAppliedThemeKey && (document.getElementById('aura-core-engine') || nativeModeActive)) {
            return;
        }

        // Fully undo any prior paint — generic overrides OR a previous
        // native-dark-mode flip — before deciding what this call should do.
        // The two modes are mutually exclusive and must never blend
        // leftover state from one into the other.
        removeTheme(true);

        lastAppliedThemeKey = themeKey;
        currentTheme = theme;
        cancelWalkSlices();
        writeThemeCache(theme);

        // Opt-in Dark Mode toggle: prefer the site's own native dark mode
        // over Aura's palette where one is confidently detected (AMP has
        // its own dedicated, isolated path below and doesn't participate —
        // its small custom-element vocabulary has no such framework
        // convention to piggyback on). On success, the site's own CSS does
        // all the work — skip Aura's generic override stylesheet and JS
        // safety-net engine entirely for this page.
        if (!IS_AMP_CONSENT_FRAME && !IS_AMP_DOCUMENT && theme.nativeDarkModeEnabled) {
            if (applyNativeDarkModeIfEnabled()) {
                const earlyShield = document.getElementById('aura-early-shield');
                if (earlyShield) earlyShield.remove();
                removeSheetCopies();
                // No passes, meta syncs or fast contrast on the site's own
                // dark mode: they all stop on a null theme (before this,
                // the first site mutation started a full Aura pass here).
                currentTheme = null;
                nativeModeActive = true;
                return;
            }
        }

        const styleEl = document.createElement('style');
        styleEl.id = 'aura-core-engine';

        if (IS_AMP_CONSENT_FRAME) {
            // Dedicated path: no root paint, no applyBackgroundColors (which
            // forces html/body opaque unconditionally), no JS safety-net
            // engine. See getAmpConsentFrameStyleSheet.
            styleEl.textContent = getAmpConsentFrameStyleSheet(theme);
            (document.head || document.documentElement).appendChild(styleEl);
            const earlyShield = document.getElementById('aura-early-shield');
            if (earlyShield) earlyShield.remove();
            removeSheetCopies();
            return;
        }

        const css = getFullStyleSheetCached(theme, themeKey);
        styleEl.textContent = css + (IS_AMP_DOCUMENT ? getAmpDocumentOverrideCss() : '');
        // FL-2 (Session 26): a theme landing on a page already on screen
        // (a first visit whose storage read resolved after the first
        // paint, or a theme change in the app) lands at once.
        if (document.body && document.body.firstElementChild) snapDocumentTransitions();
        (document.head || document.documentElement).appendChild(styleEl);
        syncRootTokens(styleEl, css);
        rewriteSheetCopies(css);
        syncGoogleInk(theme);

        applyBackgroundColors(theme);
        syncThemeColorMetas();
        // The records queued now are this apply's own writes (sheet, root
        // styles, meta), plus parser records the full pass scheduled below
        // covers anyway; they must not start a second full pass.
        discardOwnMutationRecords();
        DBG?.cssApplied();
        const earlyShield = document.getElementById('aura-early-shield');
        if (earlyShield) earlyShield.remove();

        if (IS_AMP_DOCUMENT) {
            // Dedicated path: static CSS only — skip the general JS
            // safety-net engine entirely for AMP documents.
            return;
        }
        scheduleSafetyPasses();
    }

    // FL-2 (Session 26): every color the engine sheet changes on a painted
    // page animated through the site's own transitions (`transition: all
    // .2s` on cards and buttons, a header's `background .8s`): frames in
    // colors that are neither the site's nor the theme's. Zero duration
    // for every element for two frames, then the rule is deleted (CSSOM:
    // no mutation record reaches the observer); not `transition: none`
    // (AM-6: a transition already running keeps its end and its
    // transitionend).
    let snapRaf = 0;
    const SNAP_RULE = '*, *::before, *::after { transition-duration: 0s !important; transition-delay: 0s !important; }';
    function snapDocumentTransitions() {
        let el = document.getElementById('aura-snap');
        try {
            if (!el) {
                el = document.createElement('style');
                el.id = 'aura-snap';
                (document.head || document.documentElement).appendChild(el);
            }
            if (el.sheet && !el.sheet.cssRules.length) el.sheet.insertRule(SNAP_RULE, 0);
        } catch (e) { return; }
        if (snapRaf) cancelAnimationFrame(snapRaf);
        snapRaf = requestAnimationFrame(() => {
            snapRaf = requestAnimationFrame(() => {
                snapRaf = 0;
                const s = document.getElementById('aura-snap');
                try { while (s && s.sheet && s.sheet.cssRules.length) s.sheet.deleteRule(0); } catch (e) {}
            });
        });
    }

    // A cached theme is applied at document_start, before <body> and the
    // site's theme-color metas exist; every pass finishes those.
    function syncRootSurfaces() {
        if (!currentTheme || nativeDarkModeApplied) return;
        syncThemeColorMetas();
        if (document.body && !document.body.style.getPropertyValue('background-color')) {
            applyBackgroundColors(currentTheme);
        }
    }

    function scheduleSafetyPasses() {
        if (safetyPassesRaf) {
            try { cancelAnimationFrame(safetyPassesRaf); } catch (e) {}
            safetyPassesRaf = 0;
        }
        const run = function () {
            safetyPassesRaf = 0;
            if (currentTheme && document.documentElement) {
                runSafetyPasses(document.documentElement);
            }
        };
        // Two frames, kept (Session 8b tried one for Load-5: the first
        // slice then also paid the page's first full style/layout, a
        // 45-90 ms Aura task at load in the A/B).
        if (typeof requestAnimationFrame === 'function') {
            safetyPassesRaf = requestAnimationFrame(function () {
                safetyPassesRaf = requestAnimationFrame(run);
            });
        } else {
            setTimeout(run, 0);
        }
    }

    // keepSheetCopies: applyTheme is about to rewrite the shadow/iframe
    // copies with the new theme's sheet, so they aren't removed (removing
    // them would leave those roots unthemed until a pass re-adds them).
    function removeTheme(keepSheetCopies) {
        lastAppliedThemeKey = '';
        styleSheetCacheKey = null;
        // Passes, observers and listeners all stop on a null theme; without
        // this, mutation-triggered passes kept painting (and re-adding
        // sheet copies) with the old theme after it was turned off.
        currentTheme = null;
        nativeModeActive = false;
        fullPassCollected = false;
        restoreThemeColorMetas();
        revertNativeDarkMode();
        cancelWalkSlices();
        if (safetyPassesRaf) {
            try { cancelAnimationFrame(safetyPassesRaf); } catch (e) {}
            safetyPassesRaf = 0;
        }
        const earlyShield = document.getElementById('aura-early-shield');
        if (earlyShield) earlyShield.remove();
        removeSplitLayer();
        const styleEl = document.getElementById('aura-core-engine');
        if (styleEl) styleEl.remove();
        clearRootTokens();
        removeHiddenInk();
        removeStateFills();
        revertSiteColors();
        meaningLeft.clear();
        // Belt-and-suspenders: clear any orphan split node
        const orphanSplit = document.getElementById(SPLIT_LAYER_ID);
        if (orphanSplit) orphanSplit.remove();
        if (document.documentElement) {
            const de = document.documentElement.style;
            de.removeProperty('background-color');
            de.removeProperty('background');
            de.removeProperty('background-image');
            de.removeProperty('background-attachment');
            de.removeProperty('background-repeat');
            de.removeProperty('background-size');
            de.removeProperty('background-position');
            de.removeProperty('color-scheme');
            de.removeProperty('--aura-split-pct');
            de.removeProperty('--aura-split-dark');
            de.removeProperty('--aura-split-light');
        }
        if (document.body) {
            document.body.style.removeProperty('background-color');
            document.body.style.removeProperty('background');
            document.body.style.removeProperty('background-image');
        }
        // Revert every layer/overlay paint (restores the site's own inline
        // values).
        Array.from(layerPaints.keys()).forEach(releaseLayerPaint);
        layerPaints.clear();
        layerRoots.clear();
        pendingLayerRecheck.clear();
        // Revert near-white surfaces we cleared
        brightModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
            } catch (e) {}
        });
        brightModified.clear();
        // Revert dialog overlays we painted
        overlayModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
                el.style.removeProperty('mix-blend-mode');
                el.style.removeProperty('color');
            } catch (e) {}
        });
        overlayModified.clear();
        navMenuPanelOpaqueModified.clear();
        navMenuPanelStateHistory = new WeakMap();
        navMenuPanelPendingCollapse = new WeakMap();
        revertGoogleImagesMosaic();
        contrastModified.forEach(el => {
            try { el.style.removeProperty('color'); } catch (e) {}
        });
        contrastModified.clear();
        contrastFillWritten.forEach(el => {
            try { el.style.removeProperty('-webkit-text-fill-color'); } catch (e) {}
        });
        contrastFillWritten.clear();
        inkAttrEls.forEach(el => {
            try { dropInk(el, INK_ATTR); dropInk(el, INK_FILL_ATTR); } catch (e) {}
        });
        inkAttrEls.clear();
        if (inkStyleEl) inkStyleEl.remove();
        shellModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
            } catch (e) {}
        });
        shellModified.clear();
        chromeModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
                el.style.removeProperty('color');
            } catch (e) {}
        });
        chromeModified.clear();
        chromeOuterModified.clear();
        chromeAuthoredModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
            } catch (e) {}
        });
        chromeAuthoredModified.clear();
        if (pseudoBgStyleEl) {
            try { pseudoBgStyleEl.remove(); } catch (e) {}
            pseudoBgStyleEl = null;
        }
        pseudoBgCleared.forEach(el => {
            try { el.removeAttribute('data-aura-pbg'); } catch (e) {}
        });
        pseudoBgCleared.clear();
        pseudoBgNavPanelHosts.forEach(el => {
            try { el.removeAttribute('data-aura-pbg'); } catch (e) {}
        });
        pseudoBgNavPanelHosts.clear();
        pseudoControlFaces.forEach((fill, el) => {
            try { el.removeAttribute('data-aura-pface'); } catch (e) {}
        });
        pseudoControlFaces.clear();
        pseudoNubHosts.forEach(el => {
            try { el.removeAttribute('data-aura-pnub'); } catch (e) {}
        });
        pseudoNubHosts.clear();
        pseudoBgRulesByToken.clear();
        loaderBgModified.forEach(el => {
            try { el.style.removeProperty('background-image'); } catch (e) {}
        });
        loaderBgModified.clear();
        logoContrastModified.forEach(el => {
            try { el.style.removeProperty('filter'); } catch (e) {}
        });
        logoContrastModified.clear();
        inlineHighlightModified.forEach(el => {
            try {
                el.style.removeProperty('background-color');
                el.style.removeProperty('background-image');
                el.style.removeProperty('color');
                el.style.removeProperty('-webkit-text-fill-color');
            } catch (e) {}
        });
        inlineHighlightModified.clear();
        revertAskAnythingComposer();
        revertSurfaceFillLayers();
        revertStackedTopBars();
        revertDrawerSheets();
        revertGoogleAiChatSurface();
        revertButtonPaints();
        revertOverlayBorderImages();
        revertStateControls();
        revertMeaningPaints();
        revertIconPaints();
        revertControlSlabs();
        revertMaskPaints();
        revertFadePaints();
        revertBackgroundImages();
        revertBlendedMedia();
        // The site's own inline fills an Aura step wrote over come back.
        siteInlineBg.forEach(([v, prio], el) => { try { if (el.isConnected && !el.style.getPropertyValue('background-color')) el.style.setProperty('background-color', v, prio); } catch (e) {} });
        siteInlineBg.clear();
        if (!keepSheetCopies) removeSheetCopies();
    }

    function removeSheetCopies() {
        shadowCopyWatchers.forEach(mo => { try { mo.disconnect(); } catch (e) {} });
        shadowCopyWatchers.clear();
        auraSheetCopies.forEach(s => {
            try { s.remove(); } catch (e) {}
        });
        auraSheetCopies.clear();
        sameOriginIframeModified.clear();
    }

    // A component that re-renders with shadowRoot.innerHTML (or
    // replaceChildren) deletes our sheet copy along with its old content,
    // and the document observer never sees inside shadow roots, so the
    // content stayed unthemed (Reddit's draft sheet). Watch each shadow
    // root's direct children; put the copy back in the same microtask and
    // queue a pass scoped to the host for the new content.
    const shadowCopyWatchers = new Map();

    // A shadow root seen before the pass reaches it gets the sheet copy (and
    // its watcher) at once; so do the roots nested in it, a few levels
    // deep. One <style> per root, no per-element reads.
    const SHADOW_SHEET_NOW_DEPTH = 3;
    const SHADOW_SHEET_NOW_MAX = 64;
    function ensureShadowSheetNow(host, depth) {
        const shadow = host.shadowRoot;
        if (!shadow || !currentTheme) return;
        if (!shadow.querySelector(':scope > style[data-aura-shadow]')) {
            const style = document.createElement('style');
            style.setAttribute('data-aura-shadow', 'true');
            style.textContent = getFullStyleSheetCached(currentTheme, lastAppliedThemeKey);
            shadow.appendChild(style);
            auraSheetCopies.add(style);
        }
        watchShadowCopy(host, shadow);
        if (depth >= SHADOW_SHEET_NOW_DEPTH) return;
        let all = [];
        try { all = shadow.querySelectorAll('*'); } catch (e) {}
        for (let i = 0, n = 0; i < all.length && n < SHADOW_SHEET_NOW_MAX; i++) {
            if (all[i].shadowRoot) { n++; ensureShadowSheetNow(all[i], depth + 1); }
        }
    }

    const SHADOW_INERT_TAGS = { STYLE: 1, SCRIPT: 1, LINK: 1, TEMPLATE: 1, SLOT: 1 };
    function watchShadowCopy(host, shadow) {
        if (shadowCopyWatchers.has(shadow)) return;
        // SPAs drop shadow hosts all the time; don't keep them alive.
        if (shadowCopyWatchers.size > 500) {
            shadowCopyWatchers.forEach((mo, sr) => {
                if (!sr.host || !sr.host.isConnected) { mo.disconnect(); shadowCopyWatchers.delete(sr); }
            });
        }
        try {
            const mo = new MutationObserver((records) => {
                if (!currentTheme || !host.isConnected) return;
                // A component nested in this root that attached its own
                // shadow root after this one was themed (Reddit-style
                // nested comments hydrate later): attachShadow makes no
                // mutation the document observer sees, so theme it now
                // through a pass scoped to it (Session 8: nested cards kept
                // their white fill under themed white text).
                for (let i = 0; i < records.length; i++) {
                    const r = records[i];
                    const cands = r.type === 'attributes' ? [r.target] : r.addedNodes;
                    for (let k = 0; k < cands.length; k++) {
                        const n = cands[k];
                        if (n.nodeType === 1 && n.shadowRoot && !n.shadowRoot.querySelector(':scope > style[data-aura-shadow]')) {
                            // The sheet now, the per-element work with the
                            // pass: waiting for the pass left hydrating cards
                            // white for ~0.8 s (Load-5, Session 8b).
                            ensureShadowSheetNow(n, 0);
                            pendingMutationRecords.push({ target: n, addedNodes: [], removedNodes: [] });
                            scheduleSafetyPassDispatch();
                        }
                    }
                }
                // Session 25: content the component renders into its root
                // (LA Times' meter dialog in modality-custom-element: the
                // sheet copy stripped its white card, and no pass came, so
                // its text sat over the article) is decided by a pass
                // scoped to the host, coalesced like the document's.
                let rendered = false;
                for (let i = 0; i < records.length && !rendered; i++) {
                    const add = records[i].type === 'childList' ? records[i].addedNodes : null;
                    for (let k = 0; add && k < add.length && !rendered; k++) rendered = add[k].nodeType === 1 && !SHADOW_INERT_TAGS[add[k].tagName];
                }
                if (rendered) { pendingMutationRecords.push({ target: host, addedNodes: [], removedNodes: [] }); scheduleSafetyPassDispatch(); }
                // A layer the component opens (Session 22, Archive.org's ☰
                // menu: a class change in its shadow root) is decided in
                // the frame, as in the document; the pass never came.
                safePass(() => settleRevealedFixedLayers(records, true));
                if (shadow.querySelector(':scope > style[data-aura-shadow]')) return;
                const style = document.createElement('style');
                style.setAttribute('data-aura-shadow', 'true');
                style.textContent = getFullStyleSheetCached(currentTheme, lastAppliedThemeKey);
                shadow.appendChild(style);
                auraSheetCopies.add(style);
                mo.takeRecords();
                pendingMutationRecords.push({ target: host, addedNodes: [], removedNodes: [] });
                scheduleSafetyPassDispatch();
            });
            mo.observe(shadow, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
            shadowCopyWatchers.set(shadow, mo);
        } catch (e) {}
    }

    // A theme change rewrites every copy in the same task as the main sheet
    // (it used to wait for the next pass to reach each shadow root).
    function rewriteSheetCopies(css) {
        auraSheetCopies.forEach(s => {
            if (!s.isConnected) { auraSheetCopies.delete(s); return; }
            try { if (s.textContent !== css) s.textContent = css; } catch (e) {}
        });
    }

    // Safari tints its toolbar, the status bar and the area around the page
    // from the first theme-color meta whose media matches. Sites often ship
    // a pair split by prefers-color-scheme; each one gets the theme color,
    // or the one matching the OS appearance keeps the site's color under
    // Aura's theme (the "old theme in the bottom strip" after a switch).
    // Runs on apply and at the start of every pass (site metas parse after
    // document_start).
    function syncThemeColorMetas() {
        if (!currentTheme || nativeDarkModeApplied) return;
        const color = themeColorFor(currentTheme);
        try {
            const metas = document.querySelectorAll('meta[name="theme-color"]');
            let own = null;
            for (let i = 0; i < metas.length; i++) {
                const m = metas[i];
                if (m.id === 'aura-theme-color') { own = m; continue; }
                if (!themeColorMetaOriginals.has(m)) themeColorMetaOriginals.set(m, m.getAttribute('content'));
                if (m.getAttribute('content') !== color) m.setAttribute('content', color);
            }
            if (!own) {
                own = document.createElement('meta');
                own.id = 'aura-theme-color';
                own.setAttribute('name', 'theme-color');
                (document.head || document.documentElement).appendChild(own);
            }
            if (own.getAttribute('content') !== color) own.setAttribute('content', color);
        } catch (e) {}
    }

    function restoreThemeColorMetas() {
        themeColorMetaOriginals.forEach((value, m) => {
            try {
                if (value == null) m.removeAttribute('content');
                else m.setAttribute('content', value);
            } catch (e) {}
        });
        themeColorMetaOriginals.clear();
        const own = document.getElementById('aura-theme-color');
        if (own) own.remove();
    }

    function themeColorFor(theme) {
        if (isActiveSplitTheme(theme)) {
            return Split.parseSplitColors(theme.backgroundGradient || theme).dark;
        }
        return theme.background || '#121212';
    }

    // Per-site theme cache (themeResolve.js): written after every apply so
    // the next load of this site applies at document_start. Top frame only
    // (see injected.js readThemeCache).
    function writeThemeCache(theme) {
        if (window.top !== window || IS_AMP_CONSENT_FRAME || !Resolve || !Resolve.serializeThemeCache) return;
        try {
            const value = Resolve.serializeThemeCache(theme);
            const key = Resolve.THEME_CACHE_KEY;
            if (value == null) {
                if (window.localStorage.getItem(key) != null) window.localStorage.removeItem(key);
            } else if (window.localStorage.getItem(key) !== value) {
                window.localStorage.setItem(key, value);
            }
        } catch (e) {}
    }

    // Same-origin iframes (help panels, embedded settings, same-origin
    // widgets) get no theming at all otherwise — unlike shadow DOM, whose
    // light-DOM stylesheet doesn't inherit into shadow roots either, but has
    // the handling right above. A cross-origin iframe's contentDocument
    // throws/returns null on access (same-origin policy) — that failure is
    // caught and treated as a safe, expected no-op, not an error.
    function visitSameOriginIframe(iframeEl) {
        if (!iframeEl || !H) return;
        try {
            let host = '';
            try { host = new URL(iframeEl.src, window.location.href).hostname; } catch (e) {}
            if (host && (
                (H.isAdNetworkHost && H.isAdNetworkHost(host)) ||
                (H.isChatWidgetHost && H.isChatWidgetHost(host))
            )) {
                return;
            }
            const doc = iframeEl.contentDocument;
            if (!doc) return;
            const target = doc.head || doc.documentElement;
            if (!target) return;
            let style = doc.querySelector('style[data-aura-iframe]');
            if (!style) {
                style = doc.createElement('style');
                style.setAttribute('data-aura-iframe', 'true');
                target.appendChild(style);
            }
            style.textContent = getFullStyleSheetCached(currentTheme, lastAppliedThemeKey);
            sameOriginIframeModified.add(iframeEl);
            auraSheetCopies.add(style);
            // Deliberately just the stylesheet — an earlier version also
            // re-ran the sticky/overlay/nav-menu/top-chrome JS passes
            // against the iframe's own document here (mirroring the shadow-
            // DOM handling below), but that was never tied to a confirmed
            // bug, only spec symmetry, and it adds real per-pass cost on
            // iframe-heavy pages. Reverted after confirming other changes
            // in the same batch were causing real regressions elsewhere, to
            // remove a plausible contributor with nothing confirmed given up.
        } catch (e) {
            // Cross-origin, or the iframe document isn't in a themeable
            // state yet — safe, expected no-op.
        }
    }

    // 5. SHADOW DOM - Prevent duplicate style injections
    // Steps for one open shadow root (see runSafetyPasses): inject our
    // stylesheet, then the sticky/overlay/nav-panel/top-chrome passes over
    // its elements. Returned as separate steps so a large shadow root is
    // sliced like the light DOM instead of running in one task — Reddit
    // has hundreds of these, and walking them all synchronously on every
    // full-document pass was the main source of input lag during load.
    // nested: a shadow root inside another shadow root. Those were never
    // reached before Session 8 (their white cards kept their fill under
    // themed text); they get the sheet copy (the strip and text colors)
    // and their own nested roots, not the per-element steps, which on a
    // Reddit-sized comment tree tripled Aura's time on the hydration
    // fixture.
    // One root's steps run in order, so one cache at a time is enough.
    let shadowContrastCache = new WeakMap();
    // Buttons found in nested shadow roots during the current pass.
    let nestedButtons = [];
    const NESTED_BUTTON_CHUNK = 64;

    const SHADOW_FACES_MAX = 60;
    function shadowRootSteps(host, nested) {
        const shadow = host.shadowRoot;
        if (!shadow) return null;
        const css = getFullStyleSheetCached(currentTheme, lastAppliedThemeKey);
        const existingStyle = shadow.querySelector('style[data-aura-shadow]');
        if (existingStyle) {
            // Comparison is cheap (no layout); skip the write when
            // unchanged so an unrelated pass doesn't force a style
            // recalc in every shadow root on the page — the common
            // case, since most passes are triggered by content
            // mutations, not a theme change.
            if (existingStyle.textContent !== css) existingStyle.textContent = css;
            auraSheetCopies.add(existingStyle);
        } else {
            const style = document.createElement('style');
            style.setAttribute('data-aura-shadow', 'true');
            style.textContent = css;
            shadow.appendChild(style);
            auraSheetCopies.add(style);
        }
        watchShadowCopy(host, shadow);
        expandInlineVarBackgrounds(shadow);
        if (nested) {
            const inner = [];
            const all = shadow.querySelectorAll('*');
            for (let i = 0; i < all.length; i++) if (all[i].shadowRoot) inner.push(all[i]);
            // Buttons only (X-9, Reddit's "Save Draft?" Save: a light fill
            // with the theme's light text). Found by selector, not by the
            // per-element walk the top-level roots get (that walk tripled
            // Aura's time on the hydration fixture).
            // Collected for the whole pass and settled in one batch at its
            // end (one probe for every nested root: per-root batches cost
            // 4x the button time on the hydration fixture).
            let found = [];
            try { found = shadow.querySelectorAll(NESTED_BUTTON_SELECTOR); } catch (e) {}
            for (let i = 0; i < found.length && nestedButtons.length < BUTTON_MAX_PER_PASS; i++) {
                if (isButtonLikeElement(found[i])) nestedButtons.push(found[i]);
            }
            const fieldsN = shadow.querySelectorAll(FIELD_FILL_SELECTOR);
            const nestedColors = () => {
                const c = [];
                const all = shadow.querySelectorAll('*');
                for (let i = 0; i < all.length && i < 400; i++) safeVisit(e => visitSiteColorElement(e, c), all[i]);
                settleSiteColors(c);
            };
            return inner.map(el => () => shadowRootSteps(el, true)).concat(fieldsN.length ? [() => settleFieldFills(fieldsN)] : [], [nestedColors]);
        }

        // The universal stylesheet just injected strips background-color
        // from every layout tag inside this shadow root too — but none
        // of the JS safety-net passes (which recognize legitimate
        // sticky/fixed chrome and restore its opaque background) ever
        // see shadow-root content: querySelectorAll cannot cross a
        // shadow boundary, so collectElements(document...) never finds
        // these elements at all. Confirmed on workspace.google.com's
        // <gws-action-bar>: a position:fixed, white "Sign in / Get
        // Gmail / For work" bottom bar rendered entirely inside an open
        // shadow root goes fully transparent (universal rule strips it)
        // with nothing to ever repaint it. Re-run the sticky/fixed
        // re-opaque pass over this shadow root's own elements to
        // restore parity with the light-DOM walk.
        const { vh, vw } = passViewport();
        const shadowElements = shadow.querySelectorAll('*');
        // Shadow-scoped caches, cheap to allocate per shadow root
        // (mirrors modalCardCache/overlaySeen in runSafetyPasses,
        // just not shared across the whole page's shadow roots).
        const shadowOverlaySeen = new Set();
        const shadowModalCardCache = new WeakMap();
        const shadowIcons = [];
        const shadowPopovers = [];
        const shadowButtons = [];
        const shadowStates = [];
        const shadowMasks = [];
        const shadowFades = [];
        const shadowSiteColors = [];
        // Session 25: control faces (LA Times' teal "CONTINUE" link in its
        // meter dialog, inside modality-custom-element's shadow root): the
        // sheet copy strips the link's fill here as in the page.
        const shadowFaces = [];
        // Components nested in this root carry their own shadow roots.
        const nestedHosts = [];
        for (let i = 0; i < shadowElements.length; i++) {
            if (shadowElements[i].shadowRoot) nestedHosts.push(shadowElements[i]);
        }
        return [
            ...nestedHosts.map(el => () => shadowRootSteps(el, true)),
            {
                items: shadowElements,
                visit: function (shadowEl) {
                    safeVisit(e => visitStickyElement(e, vh, vw), shadowEl);
                    // Covers both the ARIA-role-based modal-card/nav-drawer
                    // path and the position:fixed-based one — see
                    // visitOverlayModalWalk's own doc comments. Without
                    // this, a shadow-DOM-hosted dialog/CMP (e.g. a
                    // Transcend/OneTrust consent manager rendered inside an
                    // open shadow root) has its background stripped by the
                    // universal transparency rule injected above with
                    // nothing to ever repaint it opaque — confirmed on
                    // depop.com's #transcend-consent-manager cookie banner.
                    safeVisit(e => visitOverlayModalWalk(e, vh, vw, shadowOverlaySeen, shadowModalCardCache), shadowEl);
                    safeVisit(e => visitPopoverElement(e, vh, vw, shadowPopovers), shadowEl);
                    safeVisit(e => visitFloatingIconControlElement(e, vh, vw, shadowIcons), shadowEl);
                    safeVisit(e => visitControlElement(e, shadowButtons, shadowStates), shadowEl);
                    safeVisit(e => visitMaskElement(e, shadowMasks), shadowEl);
                    safeVisit(e => visitFadeElement(e, shadowFades), shadowEl);
                    safeVisit(visitBlendElement, shadowEl);
                    safeVisit(e => visitSiteColorElement(e, shadowSiteColors), shadowEl);
                    if (shadowFaces.length < SHADOW_FACES_MAX && MEANING_TAGS[shadowEl.tagName]) safeVisit(e => { if (meaningCandidate(e)) shadowFaces.push(e); }, shadowEl);
                },
            },
            ...smallSurfaceSteps(shadowIcons, shadowPopovers),
            () => settleButtons(shadowButtons),
            () => { if (shadowFaces.length) settleMeaningFills(shadowFaces); },
            () => settleStateControls(shadowStates),
            () => settleMasks(shadowMasks),
            () => settleFieldFills(shadow.querySelectorAll(FIELD_FILL_SELECTOR)),
            () => settleSiteColors(shadowSiteColors),
            () => settleFades(shadowFades),
            // ARIA-role overlay roots (dialog/menu/listbox/aria-modal)
            // get their own direct pass too — visitOverlayModalWalk
            // above only handles the position:fixed/nav-drawer shapes,
            // while reopaqueOverlays is what actually paints a plain
            // ARIA dialog/listbox opaque (or its scrim transparent).
            () => reopaqueOverlays(shadow),
            // Nav-semantic shadow-DOM panels (Bootstrap-style
            // .navbar-collapse, WordPress/Divi dropdowns). Nav-drawer
            // parity already exists via visitOverlayModalWalk above.
            () => reopaqueExpandedNavMenuPanels(shadow, shadowElements),
            // visitStickyElement above only paints elements that are
            // themselves position:fixed/sticky — it can't help a top bar
            // that's simply the first thing in this shadow root's flow
            // at the top of the page, with no pinning CSS at all.
            // reopaqueTopChrome exists for exactly that shape in the
            // light DOM. Gate behind a cheap, single getBoundingClientRect
            // on the HOST element (not a subtree scan) so only a host
            // shaped like a top bar (near top of viewport, near full
            // width) pays for the more expensive seed scan. Mirrors
            // isTopChromeBarInfo's own geometry thresholds
            // (themeHeuristics.js) minus its tag/role requirement, since a
            // custom-element host's tag name is never literally
            // "header"/"nav".
            () => {
                let hostRect = null;
                try { hostRect = host.getBoundingClientRect(); } catch (eHostRect) {}
                const looksLikeTopBarHost = !!hostRect
                    && hostRect.width >= vw * 0.7
                    && hostRect.height >= 40 && hostRect.height <= vh * 0.55
                    && hostRect.top >= -20 && hostRect.top <= 80;
                if (looksLikeTopBarHost) reopaqueTopChrome(shadow);
            },
            // Text contrast, as in the light DOM (Session 8b, decided
            // Nov 16): the last step, after every fill above is settled,
            // sliced like the walk. Top-level roots only; nested roots get
            // the sheet and their buttons.
            ...(isActiveSplitTheme(currentTheme) ? [] : [
                () => { shadowContrastCache = new WeakMap(); },
                contrastBatchStep(shadowElements, () => shadowContrastCache),
            ]),
        ];
    }

    // REQUEST THEME UPDATE: Ask background script to sync from App Group
    async function requestThemeUpdate() {
        try {
            if (AURA_DEBUG_LOGGING) console.log("Aura Content: Requesting theme update");
            
            // Ask background script to sync from App Group
            if (typeof browser !== 'undefined' && browser.runtime && browser.runtime.sendMessage) {
                try {
                    if (AURA_DEBUG_LOGGING) console.log("Aura Content: Sending checkThemeUpdate to background script");
                    const response = await browser.runtime.sendMessage({ type: "checkThemeUpdate" });
                    if (AURA_DEBUG_LOGGING) console.log("Aura Content: Background script response:", response);
                    // The app's settings, straight from the background: apply
                    // them, and rewrite Safari's stored copy (Dec 28: a stale
                    // copy holding an old schedule kept old themes on pages).
                    if (response && response.themeData && typeof response.themeData === 'object') {
                        const td = response.themeData;
                        const theme = resolveTheme(td);
                        window.__TINT_THEME_DATA__ = td;
                        window.__TINT_THEME_DATA__._ready = true;
                        window.__TINT_THEME__ = theme;
                        applyTheme(theme);
                        try { browser.storage.local.set({ tintThemeData: td }); } catch (eSet) {}
                    }
                    return true;
                } catch (e) {
                    console.error("Aura Content: Error sending message to background:", e);
                }
            }
            
            // Fallback: Try direct native messaging
            const freshData = await tryDirectNativeSync();
            if (freshData?.globalTheme) {
                await browser.storage.local.set({ tintThemeData: freshData });
                window.__TINT_THEME_DATA__ = freshData;
                window.__TINT_THEME_DATA__._ready = true;
                window.__TINT_THEME__ = freshData.globalTheme;
                applyTheme(freshData.globalTheme);
                return true;
            }
            
            return false;
        } catch (error) {
            console.error("Aura Content: Error in requestThemeUpdate:", error);
            return false;
        }
    }

    // 6. MESSAGE LISTENER (fallback only)
    browser.runtime.onMessage.addListener((message) => {
        if (AURA_DEBUG_LOGGING) console.log("Aura Content: Message received", message);
        if (message.type === 'UPDATE_THEME' || message.type === 'THEME_UPDATED') {
            // Prefer full themeData (so we can resolve site/time-based); fall
            // back to the pre-resolved theme the background script sent.
            const themeData = message.themeData || window.__TINT_THEME_DATA__;
            if (themeData) {
                window.__TINT_THEME_DATA__ = themeData;
                window.__TINT_THEME_DATA__._ready = true;
            }
            const theme = (themeData && resolveTheme(themeData))
                || message.theme
                || message.themeData?.globalTheme;
            if (theme) {
                window.__TINT_THEME__ = theme;
                applyTheme(theme);
            }
        }
    });

    // 7. STORAGE CHANGE LISTENER - Direct application without re-fetch
    browser.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes.tintThemeData?.newValue) {
            DBG?.storageChanged();
            const newThemeData = changes.tintThemeData.newValue;
            const newTheme = resolveTheme(newThemeData);
            // No theme for this page now (none chosen, or Aura off here):
            // remove the one applied instead of keeping it.
            if (!newTheme) {
                window.__TINT_THEME_DATA__ = newThemeData;
                window.__TINT_THEME__ = null;
                applyTheme(null);
                return;
            }
            if (AURA_DEBUG_LOGGING) console.log("Aura Content: Storage changed, applying new theme");
            
            // Update coordination variables immediately
            window.__TINT_THEME_DATA__ = newThemeData;
            window.__TINT_THEME_DATA__._ready = true;
            window.__TINT_THEME__ = newTheme;
            
            // Apply theme DIRECTLY without async re-fetch
            applyTheme(newTheme);
        }
    });

    // 8. CUSTOM EVENT LISTENER - Listen for updates from injected script (attach only once)
    function attachCustomEventListener() {
        if (customEventListenerAttached) return;
        
        window.addEventListener('aura-theme-updated', (event) => {
            if (event.detail?.themeData) {
                if (AURA_DEBUG_LOGGING) console.log("Aura Content: Custom event received, applying theme");
                const newThemeData = event.detail.themeData;
                const newTheme = resolveTheme(newThemeData);
                if (!newTheme) return;
                
                window.__TINT_THEME_DATA__ = newThemeData;
                window.__TINT_THEME_DATA__._ready = true;
                window.__TINT_THEME__ = newTheme;
                
                applyTheme(newTheme);
            }
        });
        
        customEventListenerAttached = true;
    }

    // FALLBACK: Direct native messaging from content script
    async function tryDirectNativeSync() {
        try {
            if (!browser.runtime?.sendNativeMessage) return null;
            
            if (AURA_DEBUG_LOGGING) console.log("Aura Content: Trying direct native messaging");
            
            const response = await new Promise((resolve, reject) => {
                let completed = false;
                
                const timeout = setTimeout(() => {
                    if (!completed) {
                        completed = true;
                        console.warn("Aura Content: Direct native message timeout");
                        resolve(null);
                    }
                }, 2000);
                
                // Safari's documented form returns a promise; older Safari only
                // called the callback (background.js nativeMessage, Dec 28).
                let promised;
                try { promised = browser.runtime.sendNativeMessage("com.theauradevs.aura.SafariExtension", { type: "getTheme" }); } catch (eP) { promised = undefined; }
                if (promised && typeof promised.then === 'function') {
                    promised.then(r => { if (!completed) { completed = true; clearTimeout(timeout); resolve(r); } },
                        () => { if (!completed) { completed = true; clearTimeout(timeout); resolve(null); } });
                    return;
                }
                browser.runtime.sendNativeMessage(
                    "com.theauradevs.aura.SafariExtension",
                    { type: "getTheme" },
                    (response) => {
                        if (!completed) {
                            completed = true;
                            clearTimeout(timeout);
                            
                            if (browser.runtime.lastError) {
                                console.warn("Aura Content: Direct native message error:", browser.runtime.lastError.message);
                                resolve(null);
                            } else {
                                if (AURA_DEBUG_LOGGING) console.log("Aura Content: Direct native message SUCCESS");
                                resolve(response);
                            }
                        }
                    }
                );
            });
            
            if (response?.themeData?.globalTheme) {
                if (AURA_DEBUG_LOGGING) console.log("Aura Content: Got theme via direct native messaging");
                return response.themeData;
            }
        } catch (error) {
            console.error("Aura Content: Direct native messaging failed:", error);
        }
        
        return null;
    }

    function dedupeMutationTargets(records) {
        const seen = new Set();
        const out = [];
        for (let i = 0; i < records.length; i++) {
            const target = records[i].target;
            if (target && !seen.has(target)) {
                seen.add(target);
                out.push(target);
            }
        }
        return out;
    }

    // Shared debounce arm/reset, used by the MutationObserver callback below
    // and by the 'change'/'transitionend'/'toggle' listeners in init() —
    // identical behavior either way, just named once so neither caller has
    // to duplicate the timer bookkeeping.
    // 150 ms of quiet, but never more than MUTATION_MAX_WAIT_MS after the
    // first queued change (Session 8c): a menu that animates with inline
    // style writes every frame (Walmart's ☰ slide) restarted the debounce
    // on each one, so its rows kept their authored white for the whole
    // animation plus 150 ms (X-11 "white bars when the menu opens").
    // Session 8d: the cap doubles for each pass it forces in a row (300,
    // 600, 1200, 2400 ms) and resets once a pass runs after real quiet. A
    // short stream (a menu slide) still gets its pass at 300 ms; a long one
    // (Reddit-style hydration, ~3 s of mutations) got a full-document pass
    // every ~480 ms with a flat cap, about twice the Aura time, for no text
    // or surface that the end-of-stream pass doesn't fix anyway.
    const MUTATION_QUIET_MS = 150;
    const MUTATION_MAX_WAIT_MS = 300;
    let mutationFirstQueuedAt = 0;
    let mutationCappedStreak = 0;
    function scheduleSafetyPassDispatch() {
        if (ignoreMutations) return;
        const now = performance.now();
        if (mutationDebounceTimer) clearTimeout(mutationDebounceTimer);
        else mutationFirstQueuedAt = now;
        const maxWait = MUTATION_MAX_WAIT_MS * (1 << Math.min(mutationCappedStreak, 3));
        const wait = Math.max(0, Math.min(MUTATION_QUIET_MS, mutationFirstQueuedAt + maxWait - now));
        const capped = wait < MUTATION_QUIET_MS;
        mutationDebounceTimer = setTimeout(() => {
            mutationDebounceTimer = null;
            mutationCappedStreak = capped ? mutationCappedStreak + 1 : 0;
            dispatchSafetyPasses();
        }, wait);
    }

    // Shared by the 'change'/'transitionend'/'toggle' listeners in init() —
    // none of them carry a real MutationRecord, so this pushes a synthetic
    // one (real target, empty addedNodes/removedNodes) into the same
    // pendingMutationRecords queue the MutationObserver callback uses,
    // letting dispatchSafetyPasses' existing classify/scope logic handle it
    // identically to a real mutation, including correctly merging with any
    // real mutations that land in the same debounce window.
    //
    // target is event.target's PARENT, not event.target itself: for
    // 'change', event.target is the checkbox/form control, and the content
    // a CSS-only reveal shows (e.g. Wikipedia's mobile nav drawer) is its
    // sibling — only guaranteed reachable because sibling combinators
    // (~ / +) require a shared parent by definition, so scoping to the
    // parent is structurally correct, not a heuristic guess. For
    // 'transitionend'/'toggle', event.target is normally the revealed
    // element itself; scoping one level up is a small, cheap safety margin.
    // An earlier version of this forced a full-document walk instead,
    // specifically to avoid this containment question — that turned out to
    // cost real, repeated full walks on pages where these events fire often
    // (an auto-resizing textarea's height transition on every few
    // keystrokes, for example), causing visible lag/flicker. Scoping here
    // is cheap and correct, so there's no need for that trade-off.
    function queueScopedSafetyPass(event) {
        if (!currentTheme) return;
        const target = (event && event.target && event.target.nodeType === 1)
            ? (event.target.parentElement || event.target)
            : null;
        if (!target) return;
        pendingMutationRecords.push({ target, addedNodes: [], removedNodes: [] });
        scheduleSafetyPassDispatch();
    }

    // Runs on the MutationObserver's 150ms debounce. Classifies the batch
    // of records queued since the last dispatch (see pendingMutationRecords
    // — mutations arriving while a pass is running are buffered, not
    // dropped, so a burst that straddles two passes is still judged as one
    // batch here) and scopes the repaint to the mutated subtree when the
    // batch is small/localized (typing/streaming) instead of always walking
    // the full document. Any ambiguity — empty batch, a disconnected/
    // unresolvable common ancestor — falls back to the full document, which
    // is always correct; only a confidently "small and localized" batch
    // narrows the walk.
    //
    // The 'change'/'transitionend'/'toggle' listeners in init() also feed
    // this same pipeline — they push a synthetic record (real target, empty
    // addedNodes/removedNodes) into pendingMutationRecords rather than
    // bypassing scoping, so a CSS-only reveal (Wikipedia's mobile nav
    // drawer, a general SIBLING of the checkbox that reveals it) gets
    // scoped to that target's parent (guaranteed to contain any sibling-
    // combinator-revealed content) instead of forcing a full-document walk
    // on every such event — the earlier full-walk-always design caused real
    // lag/flicker on pages where this fires often (an auto-resizing
    // textarea's height transition on every few keystrokes, for example).
    function dispatchSafetyPasses() {
        const records = pendingMutationRecords;
        pendingMutationRecords = [];
        if (!currentTheme || !records.length) return;
        try {
            markDirtyLayerRoots(records).forEach(r => pendingLayerRecheck.add(r));
        } catch (e) {}
        let root = document.documentElement;
        try {
            let addedNodeCount = 0;
            let removedNodeCount = 0;
            for (let i = 0; i < records.length; i++) {
                addedNodeCount += records[i].addedNodes.length;
                removedNodeCount += records[i].removedNodes.length;
            }
            const classification = H && H.classifyMutationBatchInfo
                ? H.classifyMutationBatchInfo({ recordCount: records.length, addedNodeCount, removedNodeCount })
                : 'full';
            if (AURA_DEBUG_LOGGING) {
                // Temporary instrumentation for the Google lag/flash investigation
                // (SUBMISSION_READINESS.md items 6/7) — measures real mutation-batch
                // shapes so classifyMutationBatchInfo's thresholds can be tuned from
                // data instead of guessed. Safe to leave in behind the flag; remove
                // once that investigation concludes.
                console.log('Aura perf: mutation batch', {
                    recordCount: records.length,
                    addedNodeCount,
                    removedNodeCount,
                    classification,
                    host: String(window.location.hostname || ''),
                });
            }
            // A large batch is scoped too when it all landed inside one
            // container below <body> (Session 8c: a feed appending 200 rows,
            // a streamed answer): the common ancestor contains every change,
            // and a page-wide change resolves to <body>/<html> anyway. Only
            // a small batch may scope to <body> itself, as before.
            if (H && H.findCommonMutationAncestor) {
                const ancestor = H.findCommonMutationAncestor(
                    dedupeMutationTargets(records),
                    document.documentElement
                );
                if (ancestor && ancestor.nodeType === 1
                    && (classification === 'scoped' || ancestor !== document.body)) root = ancestor;
            }
        } catch (e) {
            root = document.documentElement;
        }
        runSafetyPasses(root);
    }

    // 9. INITIALIZATION
    async function init() {
        DBG?.registerEngine({
            sets: {
                layer: layerPaints, layerRoot: layerRoots, bright: brightModified, contrast: contrastModified,
                overlay: overlayModified, shell: shellModified,
                chrome: chromeModified, chromeOuter: chromeOuterModified,
                chromeAuthored: chromeAuthoredModified,
                navMenuPanel: navMenuPanelOpaqueModified,
                askAnything: askAnythingModified,
                pseudoBgCleared, pseudoBgNavPanel: pseudoBgNavPanelHosts, loaderBg: loaderBgModified,
                googleAiChat: googleAiChatModified, logoContrast: logoContrastModified,
                inlineHighlight: inlineHighlightModified,
                button: buttonPaints, stateControl: stateControlModified,
                mask: maskPaints, blendNeutralized,
            },
            explain: explainLayer,
        });
        // Nested ad creative frames: never theme.
        try {
            const host = String(window.location.hostname || '');
            if (H && H.isAdNetworkHost && H.isAdNetworkHost(host)) return;
            if (H && H.isProtectedFrame && H.isProtectedFrame(host, window.location.pathname, window.top === window)) return;
        } catch (eHost) {}

        // Safari runs document_start scripts after <html> exists; other
        // engines (and the harness's Chromium) can run them before it.
        if (!document.documentElement) {
            await new Promise(resolve => {
                const mo = new MutationObserver(() => {
                    if (!document.documentElement) return;
                    mo.disconnect();
                    resolve();
                });
                mo.observe(document, { childList: true });
            });
        }

        // Per-site theme cache (read by injected.js): apply it now, at
        // document_start, through the same applyTheme the storage read uses
        // below, so the first frame is already themed.
        const cachedTheme = window.__AURA_CACHED_THEME__;
        if (cachedTheme) {
            window.__TINT_THEME__ = cachedTheme;
            applyTheme(cachedTheme);
        }

        // Attach custom event listener (only once)
        attachCustomEventListener();

        // AMP documents and the AMP consent iframe use their own static-CSS
        // path (see applyTheme()) and never call into the JS engine below —
        // don't even wire up its triggers for them.
        if (!IS_AMP_DOCUMENT && !IS_AMP_CONSENT_FRAME) {
            // Set up mutation observer for Shadow DOM (only once)
            if (!mutationObserver) {
                mutationObserver = new MutationObserver((mutationsList) => {
                    // Queue-and-coalesce, not drop-while-busy: buffer even
                    // while a pass is running (ignoreMutations === true) so
                    // dispatchSafetyPasses' scoping decision reflects
                    // everything that happened, not just whatever arrives
                    // after the pass's cooldown ends. Cheap — array push,
                    // no DOM work.
                    DBG?.mutations(mutationsList);
                    if (layerPaints.size) repairRewrittenLayerPaints(mutationsList);
                    if (fullPassCollected && currentTheme && document.readyState === 'loading') queueParseRecords(mutationsList);
                    if (performance.now() < heavyCallbacksUntil) {
                        // One group per callback (AMZ-10): see runHeavyRecords.
                        heavyRecords.push(mutationsList);
                        if (!heavyFrame) heavyFrame = requestAnimationFrame(runHeavyRecords);
                    } else {
                        runFastPaths(mutationsList);
                    }
                    safePass(() => settleRevealedFixedLayers(mutationsList));
                    safePass(() => settleFieldTypingPopups(mutationsList));
                    safePass(() => settleMeaningChanges(mutationsList));
                    // Session 25: a class on <html> or <body> restyles the
                    // page (a scroll state, an open menu): reads before it
                    // are stale, as after a new sheet (the meaning step
                    // reads in the next frame).
                    for (let i = 0; i < mutationsList.length; i++) {
                        const rec = mutationsList[i];
                        if (rec.type === 'attributes' && rec.attributeName === 'class' && (rec.target === document.body || rec.target === document.documentElement)) { sheetEpoch++; break; }
                    }
                    if (mutationsList.some(r => r.type === 'childList' && r.addedNodes.length)) scheduleBackstop();
                    // SM-1: a <style> the site adds (parsed on insert) is
                    // read in the frame that first paints with it.
                    for (let i = 0; i < mutationsList.length; i++) {
                        const add = mutationsList[i].addedNodes;
                        let sheetAdded = false;
                        for (let k = 0; add && k < add.length && !sheetAdded; k++) sheetAdded = add[k].localName === 'style';
                        if (sheetAdded) { sheetEpoch++; scheduleHiddenInk(); scheduleStateFills(); break; }
                    }
                    for (let i = 0; i < mutationsList.length; i++) {
                        pendingMutationRecords.push(mutationsList[i]);
                        // A component added with its shadow root attached,
                        // or one that attached it in place and flipped a
                        // class (hydration): its sheet copy now (Load-5).
                        if (currentTheme && fullPassCollected) {
                            const rec = mutationsList[i];
                            const added = rec.type === 'attributes' ? [rec.target] : rec.addedNodes;
                            for (let k = 0; k < added.length; k++) {
                                const n = added[k];
                                if (n.nodeType === 1 && n.shadowRoot && !shadowCopyWatchers.has(n.shadowRoot)) safePass(() => ensureShadowSheetNow(n, 1));
                            }
                        }
                    }
                    scheduleSafetyPassDispatch();
                });
                mutationObserver.observe(document.documentElement, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    // 'data-state' covers Radix UI / Headless UI / Ariakit
                    // (the foundation of shadcn/ui and a large share of
                    // modern React sites) — those toggle open/closed via
                    // data-state="open"|"closed" instead of aria-expanded/
                    // class, so without it every transition-gated pass
                    // (nav-drawer, nav-menu-panel, overlay) never re-runs
                    // when one of these components opens.
                    // 'aria-current' / 'aria-pressed': a carousel's
                    // current dot, a pressed chip (meaning fills, Session 17).
                    attributeFilter: ['style', 'class', 'hidden', 'open', 'aria-expanded', 'aria-hidden', 'data-state', 'aria-checked', 'aria-selected', 'aria-current', 'aria-pressed'],
                });
                // SM-1: a stylesheet <link> is read in the frame after its
                // load event, before it paints (load doesn't bubble; the
                // capture phase still reaches here).
                document.addEventListener('load', e => {
                    const t = e.target;
                    if (currentTheme && t && t.localName === 'link') {
                        scheduleHiddenInk(); scheduleStateFills();
                        // Session 25: faces read before this sheet (their
                        // reads are stale now, sheetEpoch) are decided again.
                        // Not while parsing (the parse-end pass reads every
                        // sheet so far): NFL's sheets, loading as it parsed,
                        // started a full pass each (Aura time +50 %). One
                        // that lands while a pass runs starts one pass when
                        // it ends: its face steps read before the sheet
                        // (Vimeo's "Watch" pill waited ~1 s more).
                        if (fullPassCollected && document.readyState !== 'loading' && !parseEndListening) {
                            if (ignoreMutations) sheetPassDue = true;
                            else scheduleSafetyPasses();
                        }
                    }
                }, true);
                // A site script that rewrites its theme-color meta after
                // Aura synced it (a color-mode script resolving "auto")
                // left the site's color in Safari's tint until an
                // unrelated mutation started a pass. `content` changes
                // only on <meta> in practice, so this is near-free; the
                // site's new value becomes the one restored on theme off.
                new MutationObserver(records => {
                    if (!currentTheme || nativeDarkModeApplied) return;
                    const color = themeColorFor(currentTheme);
                    let changed = false;
                    for (let i = 0; i < records.length; i++) {
                        const m = records[i].target;
                        if (m.tagName !== 'META' || m.id === 'aura-theme-color' || m.getAttribute('name') !== 'theme-color') continue;
                        const v = m.getAttribute('content');
                        if (v === color) continue;
                        themeColorMetaOriginals.set(m, v);
                        changed = true;
                    }
                    if (changed) syncThemeColorMetas();
                }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['content'] });
            }

            // Scroll / resize: re-check only the tracked layer and overlay
            // roots (cached probes — a handful of rect reads, no document
            // walk). A header that becomes sticky on scroll does so through a
            // class/style change, which the observer already turns into a
            // pass; iOS toolbar collapse resizes the visual viewport, which
            // can flip a sheet's overlay/layer mode.
            if (!scrollListenerAttached) {
                scrollListenerAttached = true;
                const onViewportChange = () => {
                    if (!currentTheme || ignoreMutations) return;
                    if (scrollPassTimer) return;
                    scrollPassTimer = setTimeout(() => {
                        scrollPassTimer = null;
                        if (!currentTheme) return;
                        DBG?.scrollPass();
                        pendingRevertReading++;
                        if (!isChromeRepaintDisabledForHost()) {
                            safePass(() => recheckLayerRoots(Array.from(layerRoots.keys())));
                            safePass(settleMeaningOnScroll);
                        }
                        if (isGoogleImagesPage()) {
                            safePass(() => paintGoogleImagesViewer(document.documentElement));
                        }
                        // Our own writes above must not come back as a
                        // mutation batch and trigger a full pass.
                        discardOwnMutationRecords();
                    }, 200);
                };
                window.addEventListener('scroll', onViewportChange, { passive: true });
                window.addEventListener('scroll', resetBackstopGap, { passive: true });
                window.addEventListener('scroll', onScrollAhead, { passive: true });
                window.addEventListener('resize', onViewportChange, { passive: true });
                if (window.visualViewport) window.visualViewport.addEventListener('resize', onViewportChange, { passive: true });
            }

            // CSS-only reveals (checkbox/radio-hack menus, :target/:hover/
            // :focus-within accordions) toggle purely via the pseudo-class
            // engine — no attribute, no childList mutation anywhere, so the
            // MutationObserver above never fires for them. Confirmed live
            // on en.wikipedia.org's mobile nav drawer (#mw-mf-page-left): a
            // general SIBLING of the checkbox that reveals it
            // (#main-menu-input:checked ~ #mw-mf-page-left), toggled by a
            // native checkbox `checked` STATE change, which is a DOM
            // property — never an attribute mutation. 'change' catches the
            // toggle instantly, even with no CSS transition at all;
            // 'transitionend' (filtered to TRANSITIONEND_REVEAL_PROPERTIES)
            // catches the broader :hover/:focus-within/:target class that
            // uses a transition without any attribute change either. Both
            // feed queueScopedSafetyPass (see its own doc comment for why
            // this is scoped to event.target's parent, not forced full-
            // document).
            if (!changeListenerAttached) {
                changeListenerAttached = true;
                document.addEventListener('animationstart', contrastAnimatedSubtree, { capture: true, passive: true });
                document.addEventListener('pointerdown', resetBackstopGap, { capture: true, passive: true });
                document.addEventListener('change', (event) => {
                    queueScopedSafetyPass(event);
                }, { capture: true, passive: true });
            }
            if (!transitionendListenerAttached) {
                transitionendListenerAttached = true;
                document.addEventListener('transitionend', (event) => {
                    if (!currentTheme) return;
                    // Google's search-suggestions dropdown and AI composer
                    // (already the subject of unresolved, previously
                    // regression-prone lag/flicker issues — see
                    // SUBMISSION_READINESS.md items 6/7, and the dedicated
                    // low-latency repaint observer elsewhere in this file
                    // that exists specifically because the general full-
                    // document-walk pipeline has caused Google problems
                    // before) plausibly transition exactly the properties
                    // this listener watches on open/close. Excluding Google
                    // here stops this trigger from reaching an already-
                    // fragile area without touching any of that existing,
                    // explicitly off-limits code — kept even though scoping
                    // (vs. the earlier always-full-document design) already
                    // reduces the risk this was originally added against.
                    if (isGoogleHost()) return;
                    if (!TRANSITIONEND_REVEAL_PROPERTIES[event.propertyName]) return;
                    queueScopedSafetyPass(event);
                }, { capture: true, passive: true });
            }
            // The native Popover API (popover attribute, .showPopover()/
            // .hidePopover()) has no reflected content attribute for open/
            // closed state — unlike <dialog>'s "open" attribute, already
            // covered by attributeFilter above — so toggling one produces
            // no MutationRecord either, the same blind-spot class as the
            // :checked-driven menus 'change'/'transitionend' exist to catch.
            // State is exposed only via :popover-open and a dedicated
            // 'toggle' event (fired after the state change, same timing as
            // 'change'). Per spec this 'toggle' event (both <dialog>'s and
            // the Popover API's) does NOT bubble — capture:true is load-
            // bearing here, not stylistic: a bubble-phase listener on
            // document would never fire for it at all, since bubbling-up is
            // the only phase a non-bubbling event skips; the top-down
            // capture phase still reaches every element regardless.
            // Typing makes runSteps use smaller, spaced-out slices (see
            // TYPING_WINDOW_MS). keydown covers hardware and most soft
            // keyboards; 'input' catches IME/autocorrect/dictation.
            if (!userInputListenersAttached) {
                userInputListenersAttached = true;
                document.addEventListener('keydown', noteUserInput, { capture: true, passive: true });
                document.addEventListener('input', noteUserInput, { capture: true, passive: true });
            }
            if (!toggleListenerAttached) {
                toggleListenerAttached = true;
                document.addEventListener('toggle', (event) => {
                    if (currentTheme) safePass(() => decideToggledControls(toggledControlsOf(event.target)));
                    queueScopedSafetyPass(event);
                }, { capture: true, passive: true });
                // A radio or checkbox checked: its labels' state fill
                // (`:checked + label`), in the same frame (Session 23).
                document.addEventListener('change', (event) => {
                    if (!currentTheme) return;
                    const t = event.composedPath ? event.composedPath()[0] : event.target;
                    if (t && t.tagName === 'INPUT' && /^(radio|checkbox)$/i.test(t.type)) safePass(() => decideToggledControls(toggledControlsOf(t)));
                }, { capture: true, passive: true });
            }
            // Focus changes paint through :focus / :focus-within / `:focus +
            // label` rules with no mutation (Urban Plates' floating label
            // gets its white fill only while the input is focused, F-2).
            // One scoped pass per focus change, on the field's parent (the
            // label is the input's sibling), never per keystroke; plus the
            // mask rule right away on that parent's children, so a label
            // that isn't animating doesn't show the site's white for the
            // debounce.
            if (!focusListenersAttached) {
                focusListenersAttached = true;
                const onFocusChange = (event) => {
                    if (!currentTheme) return;
                    // BL-1 (Session 23): the field's own state fill, its
                    // wrappers' and labels', before the focused frame.
                    const focusTarget = event.composedPath ? event.composedPath()[0] : event.target;
                    safePass(() => decideFocusChain(focusTarget));
                    // Frameworks set their focus classes after the event
                    // (React's `Mui-focused`: Costco's floating label turns
                    // white behind white text a frame later): once more next
                    // frame, and after a short transition.
                    requestAnimationFrame(() => { if (currentTheme) safePass(() => decideFocusChain(focusTarget)); });
                    setTimeout(() => { if (currentTheme) safePass(() => decideFocusChain(focusTarget)); }, FOCUS_CHAIN_LATE_MS);
                    if (event.type === 'focusin') safePass(() => preDecideFieldPopups(event.target));
                    const parent = event.target && event.target.nodeType === 1 && event.target.parentElement;
                    if (!parent || parent === document.body || parent === document.documentElement) return;
                    const cands = [];
                    const kids = parent.children;
                    for (let i = 0; i < kids.length && i < MASK_MAX_NEIGHBORS; i++) safeVisit(e => visitMaskElement(e, cands), kids[i]);
                    if (cands.length) {
                        safePass(() => settleMasks(cands, true));
                        discardOwnMutationRecords();
                        // The label is still where it was: its move onto the
                        // border is a transition (Urban Plates: `all .3s`),
                        // longer than the scoped pass's debounce, so the line
                        // check above and that pass both see it mid-field
                        // (F-2, Session 8b). Settle again once it has landed.
                        const wait = longestTransitionMs(cands);
                        if (wait > 0) {
                            setTimeout(() => {
                                if (!currentTheme) return;
                                safePass(() => settleMasks(cands.filter(el => el.isConnected), true));
                                discardOwnMutationRecords();
                            }, wait + 34);
                        }
                    }
                    queueScopedSafetyPass(event);
                };
                document.addEventListener('focusin', onFocusChange, { capture: true, passive: true });
                document.addEventListener('focusout', onFocusChange, { capture: true, passive: true });
            }
            // A tapped control (Session 10, TG-2): iOS keeps :hover on it
            // after the tap and doesn't focus it, so a site's light
            // :hover/:active fill (Target's accordion header) appeared
            // under themed light text with no mutation and no focus event.
            // The control is re-decided once the hover has applied, and
            // again after its own transition.
            if (!tapListenerAttached) {
                tapListenerAttached = true;
                document.addEventListener('pointerup', (event) => {
                    if (!currentTheme) return;
                    const t = event.target && event.target.nodeType === 1 ? event.target : null;
                    const btn = t && t.closest ? t.closest(NESTED_BUTTON_SELECTOR) : null;
                    if (!btn) return;
                    const settle = () => {
                        if (!currentTheme || !btn.isConnected) return;
                        safePass(() => settleButtons([btn], true));
                        discardOwnMutationRecords();
                    };
                    setTimeout(() => {
                        settle();
                        const wait = longestTransitionMs([btn]);
                        if (wait > 0) setTimeout(settle, wait + 34);
                    }, 60);
                }, { capture: true, passive: true });
            }
        }

        let data = null;
        try {
            // Never wait on the stored copy for long: the background reply
            // (requestThemeUpdate) brings the app's settings anyway.
            data = await Promise.race([
                window.__AURA_STORAGE_PROMISE__ || browser.storage.local.get('tintThemeData'),
                new Promise(resolve => setTimeout(() => resolve(null), 1500)),
            ]);
        } catch (eStorage) {}
        DBG?.storageResolved();
        const td = data?.tintThemeData;
        if (td) {
            // Reconcile: same theme as the cached apply → applyTheme is a
            // no-op; changed → reapplied (and the cache rewritten); off or
            // nothing for this page → removed (and the cache deleted).
            const theme = resolveTheme(td);
            window.__TINT_THEME_DATA__ = td;
            window.__TINT_THEME_DATA__._ready = true;
            window.__TINT_THEME__ = theme;
            applyTheme(theme);
            // The stored copy may be old (the background page sleeps on iOS
            // and only syncs when woken): ask for the app's current settings
            // once per page load; a change arrives through storage.onChanged.
            if (window.top === window) requestThemeUpdate();
        } else {
            // Cold cache (fresh install, or the background page hasn't
            // written yet): ask it once, now. background.js also syncs on
            // its own load; the storage write that follows applies the theme
            // through onChanged. A merely slow read never gets here, so it
            // no longer triggers an extra native round trip.
            requestThemeUpdate();
        }

        // Re-evaluate time-based day/night every minute so themes flip at
        // boundary times without waiting for a storage sync.
        setInterval(() => {
            const td = window.__TINT_THEME_DATA__;
            if (!td?.timeBasedRule?.enabled) return;
            const next = resolveTheme(td);
            if (!next) return;
            const prev = window.__TINT_THEME__;
            if (!prev
                || prev.background !== next.background
                || prev.text !== next.text
                || prev.link !== next.link
                || (prev.visited || '') !== (next.visited || '')
                || (prev.muted || '') !== (next.muted || '')
                || prev.backgroundGradient !== next.backgroundGradient) {
                window.__TINT_THEME__ = next;
                applyTheme(next);
            }
        }, 60000);
    }

    // Safari tab focus detection - request theme update
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            requestThemeUpdate();
        }
    });

    init();
})();
