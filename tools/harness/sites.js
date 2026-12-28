// Harness site list. Mirrors TEST_SITES.md rows that a headless browser can
// check. Fields:
//   id        short name used for output folders and --sites
//   rows      TEST_SITES.md rows this covers
//   url       start URL (or resolve(page) returns one, e.g. "first post")
//   type      { selectors: [...], open?: [...] }  typing target; `open`
//             selectors are clicked first (e.g. a "Join the conversation"
//             button). First visible match wins; open shadow DOM is pierced.
//   actions   extra steps after the 5 s screenshot: [{ click }, { wait }]
//   fixture   true → served offline from fixtures/<id>.html
//   origin    fixture only: serve it from this origin instead of
//             https://fixture.aura.test (host-gated engine code runs)
// Session 24b (G-12, G-13): window.__gr in fixture-google-light and
// fixture-google-dark, after a scroll through (off-screen text is decided
// as it comes on screen).
const GOOGLE_RESULT_CHECKS = [{ wait: 2500 },
    { eval: 'window.scrollTo(0, document.documentElement.scrollHeight)' }, { wait: 900 },
    { eval: 'window.scrollTo(0, 0)' }, { wait: 900 },
    { check: { label: 'G-12 lines brighter than the theme border (of 10)', js: 'window.__gr.lines().length' } },
    { check: { label: 'G-12 results without one link color (of 4 x 3)', js: 'window.__gr.links().length' } },
    { check: { label: 'G-12 secondary text under 4.5:1 or off the muted token (of 16)', js: 'window.__gr.secondary().length' } },
    { check: { label: 'G-13 search pill without a shape', js: 'window.__gr.pill()' } },
    { check: { label: 'G-16 search pill darker than the page', js: 'window.__gr.pillDarker()' } },
    { check: { label: 'G-13 active tab underline invisible', js: 'window.__gr.underline()' } },
    { check: { label: 'detail', js: 'JSON.stringify([window.__gr.lines(), window.__gr.links(), window.__gr.secondary()])' } },
    { shot: 'results', contrast: true }];

const SITES = [
    {
        id: 'reddit-post',
        rows: ['Type-1', 'R-1', 'R-3'],
        resolve: async (page) => {
            await page.goto('https://www.reddit.com/r/iphone/', { waitUntil: 'domcontentloaded', timeout: 30000 });
            const href = await page.locator('a[href*="/comments/"]').first().getAttribute('href', { timeout: 15000 });
            return new URL(href, 'https://www.reddit.com').href;
        },
        type: {
            open: ['comment-composer-host', 'faceplate-tracker[noun="comment_composer"]', 'button:has-text("Join the conversation")'],
            selectors: ['shreddit-composer [contenteditable="true"]', 'div[contenteditable="true"]', 'textarea[name="comment"]', 'textarea', 'input[type="search"]', 'input[name="q"]'],
        },
    },
    { id: 'reddit-sub', rows: ['R-2', 'Load-1'], url: 'https://www.reddit.com/r/iphone/' },
    {
        id: 'google-search',
        rows: ['Type-3', 'G-1'],
        url: 'https://www.google.com/search?q=what+is+ashwagandha',
        type: { selectors: ['textarea[name="q"]', 'input[name="q"]'] },
    },
    {
        id: 'google-aimode',
        rows: ['Type-2', 'G-2'],
        url: 'https://www.google.com/search?udm=50&q=why+is+the+sky+blue',
        type: { selectors: ['textarea[aria-label*="Ask"]', 'div[contenteditable="true"]', 'textarea'] },
    },
    { id: 'google-images', rows: ['G-3'], url: 'https://www.google.com/search?q=golden+gate+bridge&udm=2' },
    {
        id: 'wikipedia',
        rows: ['W-1', 'W-2', 'Load-2'],
        url: 'https://en.m.wikipedia.org/wiki/Golden_Gate_Bridge',
        actions: [{ click: '#mw-mf-main-menu-button, label[for="main-menu-input"]' }, { wait: 3000 }, { shot: 'menu' }],
    },
    {
        id: 'fandom',
        rows: ['W-3'],
        url: 'https://starwars.fandom.com/wiki/Luke_Skywalker',
        actions: [{ click: '.mobile-global-navigation__button, [data-tracking-label="menu"]' }, { wait: 1500 }, { shot: 'menu' }],
    },
    { id: 'airbnb-login', rows: ['A-1', 'A-3'], url: 'https://www.airbnb.com/login' },
    { id: 'airbnb-explore', rows: ['A-2', 'A-3'], url: 'https://www.airbnb.com/' },
    { id: 'amazon', rows: ['B-1', 'X-1'], url: 'https://www.amazon.com/s?k=usb+c+cable' },
    { id: 'github', rows: ['B-1', 'X-1', 'X-5'], url: 'https://github.com/', actions: [{ click: 'button[aria-label="Toggle navigation"], .HeaderMenu-toggle-bar' }, { wait: 1000 }, { shot: 'menu' }] },
    { id: 'youtube', rows: ['X-1'], url: 'https://m.youtube.com/' },
    { id: 'x', rows: ['X-1'], url: 'https://x.com/' },
    { id: 'fox5', rows: ['X-2'], url: 'https://fox5sandiego.com/' },
    // Nov 14 phone findings (record with --har record, see RELEASE_PLAN Session 8).
    { id: 'webmd', rows: ['X-8', 'X-10', 'Load-4'], url: 'https://www.webmd.com/vitamins-supplements/alpha-gpc' },
    { id: 'urbanplates', rows: ['F-2', 'U-1'], url: 'https://urbanplates.com/menu/' },
    { id: 'walmart', rows: ['X-6', 'X-11'], url: 'https://www.walmart.com/', actions: [{ click: 'button[aria-label*="Menu" i], [data-automation-id="hamburger-menu"]' }, { wait: 1000 }, { shot: 'menu' }] },
    { id: 'gmaps', rows: ['X-3'], url: 'https://www.google.com/maps' },

    // Offline fixtures (always available, also inside a no-network sandbox).
    {
        id: 'fixture-hydration',
        rows: ['Type-1 (synthetic)'],
        fixture: true,
        type: { selectors: ['#composer'] },
    },
    // Session 4 layer/overlay shapes (see each file's header comment).
    { id: 'fixture-wiki-drawer', rows: ['W-1 (synthetic)'], fixture: true },
    { id: 'fixture-airbnb-explore', rows: ['A-2', 'A-3 (synthetic)'], fixture: true },
    { id: 'fixture-airbnb-login', rows: ['A-1', 'A-3 (synthetic)'], fixture: true },
    { id: 'fixture-shadow-bars', rows: ['R-1', 'R-2 (synthetic)'], fixture: true },
    // Session 5B small surfaces.
    { id: 'fixture-airbnb-chips', rows: ['A-4 (synthetic)'], fixture: true },
    { id: 'fixture-popover', rows: ['X-6 (synthetic)'], fixture: true },
    { id: 'fixture-bearbottom-fit', rows: ['B-2 (synthetic)'], fixture: true },
    // Session 6.
    { id: 'fixture-theme-color', rows: ['Load-3 (synthetic)'], fixture: true },
    {
        id: 'fixture-google-aimode',
        rows: ['Type-2', 'G-1', 'G-2', 'G-5', 'G-6', 'G-7 (from the live DOM, Session 8)'],
        fixture: true,
        origin: 'https://www.google.com',
        type: { selectors: ['textarea[aria-label="Ask anything"]'] },
        actions: [{ click: 'textarea[aria-label="Ask anything"]' }, { wait: 600 }, { shot: 'focus', contrast: true }],
    },
    // Session 8c: Google's dark CSS (what a phone in iOS dark mode gets).
    { id: 'fixture-google-dark', rows: ['G-6 (dark CSS, read in Chrome)', 'G-12', 'G-13'], fixture: true, origin: 'https://www.google.com', actions: GOOGLE_RESULT_CHECKS },
    { id: 'fixture-late-text', rows: ['Load-1 (synthetic, text colors)'], fixture: true },
    {
        id: 'fixture-google-aimode-deep',
        rows: ['Type-2', 'G-2 (synthetic)'],
        fixture: true,
        origin: 'https://www.google.com',
        type: { selectors: ['textarea[aria-label="Ask anything"]'] },
    },
    { id: 'fixture-buttons', rows: ['B-1', 'X-6', 'R-3 (synthetic)'], fixture: true },
    { id: 'fixture-forms', rows: ['F-1 (synthetic)'], fixture: true, origin: 'https://docs.google.com' },
    // Session 7.
    { id: 'fixture-promo-sheet', rows: ['G-4 (synthetic)'], fixture: true, origin: 'https://www.google.com' },
    { id: 'fixture-blend', rows: ['B-3 (synthetic)'], fixture: true },
    {
        id: 'fixture-github-chrome', rows: ['X-7 (synthetic)'], fixture: true, origin: 'https://github.com',
        actions: [{ click: 'button[aria-label="Toggle navigation"]' }, { wait: 800 }, { shot: 'menu' }],
    },
    { id: 'fixture-masks', rows: ['F-2', 'R-4 (synthetic)'], fixture: true, actions: [{ click: '#fn' }, { wait: 600 }, { shot: 'focus', contrast: true }] },
    { id: 'fixture-portal-banner', rows: ['W-5 (synthetic)'], fixture: true, origin: 'https://www.wikipedia.org' },
    // Session 8 (from the live DOM read in Chrome; see each file's header).
    { id: 'fixture-fades', rows: ['X-8'], fixture: true, origin: 'https://github.com' },
    { id: 'fixture-webmd', rows: ['X-8', 'X-10', 'Load-4'], fixture: true, origin: 'https://www.webmd.com' },
    {
        id: 'fixture-walmart-menu', rows: ['X-11'], fixture: true, origin: 'https://www.walmart.com',
        actions: [{ click: '#menu' }, { wait: 800 }, { shot: 'menu', contrast: true }],
    },
    // Session 8b (phone-shaped live DOM, Playwright + iPhone 15 profile).
    {
        id: 'fixture-urbanplates', rows: ['F-2', 'F-3', 'U-1'], fixture: true, origin: 'https://urbanplates.com',
        actions: [
            { eval: "(() => { const L = document.querySelector('.listboxLabelVisualLabel'); window.__upLight = 0; const t1 = performance.now(); const tick = () => { if (/rgba?\\(247, 248, 244/.test(getComputedStyle(L).backgroundColor)) window.__upLight++; if (performance.now() - t1 < 1500) requestAnimationFrame(tick); }; queueMicrotask(() => requestAnimationFrame(tick)); })()" },
            { click: '#zip' }, { wait: 700 }, { check: { label: 'U-1 frames with the site\'s near-white label fill after focus (fade read mid-way)', js: 'window.__upLight' } },
            { shot: 'focus', contrast: true },
            { type: 'qqq' }, { wait: 800 }, { shot: 'dropdown', contrast: true },
            { click: '#plates' }, { wait: 500 }, { eval: "document.getElementById('page').scrollTop = 160" }, { wait: 800 }, { shot: 'category', contrast: true },
        ],
    },
    { id: 'fixture-walmart-popup', rows: ['X-12'], fixture: true, origin: 'https://www.walmart.com' },
    // Session 10 (Nov 20 phone findings).
    {
        id: 'fixture-reveal', rows: ['TG-1', 'A-5', 'AM-1'], fixture: true,
        actions: [
            { eval: 'window.scrollTo(0, 700)' }, { wait: 1200 }, { shot: 'revealed', contrast: true },
            { eval: 'window.scrollTo(0, 0)' }, { wait: 400 }, { click: '#q' }, { type: 'test' }, { wait: 800 }, { shot: 'typed', contrast: true },
        ],
    },
    {
        id: 'fixture-controls', rows: ['A-6', 'X-17', 'X-18', 'BK-1', 'TG-2'], fixture: true,
        actions: [{ wait: 2500 }, { shot: 'settled', contrast: true }, { hover: '#label-info' }, { eval: "document.getElementById('label-info').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))" }, { wait: 600 }, { shot: 'tapped', contrast: true }],
    },
    // Session 11 (Nov 21 phone results): first interaction (C5), scrims (C10),
    // drawer tokens (C7). `firstInteraction` opens, closes and reopens; both
    // opens must paint the same, from their first frame (run.js).
    {
        id: 'fixture-google-composer', rows: ['G-9', 'G-10'], fixture: true, origin: 'https://www.google.com',
        actions: [{ wait: 600 }, { shot: 'rest', contrast: true }],
        firstInteraction: { open: [{ click: 'textarea.ITIRGe' }], close: [{ blur: true }], early: 120, late: 1200 },
    },
    {
        id: 'fixture-chatgpt-drawer', rows: ['CG-1'], fixture: true, origin: 'https://chatgpt.com',
        firstInteraction: { open: [{ click: '#open' }], close: [{ eval: 'window.closeDrawer()' }], early: 250, late: 1400 },
    },
    // Session 12: fixtures rebuilt from phone-shaped reads (Nov 22).
    {
        id: 'fixture-chatgpt-phone', rows: ['CG-1', 'CG-2'], fixture: true, origin: 'https://chatgpt.com',
        actions: [{ wait: 2800 },
            { check: { label: 'CG-2 frames with the band black after it shows', js: "window.__band.length ? window.__band.filter(c => c === 'rgb(0, 0, 0)').length : 'not shown'" } },
            { shot: 'home', contrast: true },
            { click: '#open' }, { wait: 120 },
            { check: { label: 'CG-1a labels not the text color mid-slide', js: "(() => { const ref = getComputedStyle(document.querySelector('#ds-sidebar .txt')).webkitTextFillColor; return [...document.querySelectorAll('#ds-sidebar .lbl')].filter(l => getComputedStyle(l).webkitTextFillColor !== ref).length; })()" } },
            { wait: 1200 },
            { check: { label: 'CG-1b drawer parts left #212121 (P3 oklch tokens)', js: "[...document.querySelectorAll('#ds-sidebar, #ds-sidebar *')].filter(e => window.__rgb(getComputedStyle(e).backgroundColor) === 'rgb(33, 33, 33)').length" } },
            // On a colored theme (IMG_0815); on a neutral dark one #303030 is a fitting step.
            { check: { label: 'CG-1b gray circles (#303030) on a colored theme', js: "(() => { const d = window.__rgb(getComputedStyle(document.getElementById('ds-sidebar')).backgroundColor).match(/\\d+/g).map(Number); if (Math.max(...d) - Math.min(...d) < 12) return 0; return [...document.querySelectorAll('#ds-sidebar .round')].filter(e => window.__rgb(getComputedStyle(e).backgroundColor) === 'rgb(48, 48, 48)').length; })()" } },
            { check: { label: 'CG-3 Chat pill lost its fill or unreadable', js: "(() => { const a = document.querySelector('.foot a.chat'); const cs = getComputedStyle(a); const bg = window.__rgb(cs.backgroundColor); return bg === 'transparent' || window.__cr(cs.webkitTextFillColor, cs.backgroundColor) < 4.5 ? 1 : 0; })()" } },
            { shot: 'drawer', contrast: true }],
        firstInteraction: { setup: [{ eval: 'window.closeDrawer()' }, { wait: 600 }], open: [{ click: '#open' }], close: [{ eval: 'window.closeDrawer()' }], early: 120, late: 1400 },
    },
    {
        id: 'fixture-reddit-late', rows: ['R-4', 'R-5'], fixture: true,
        actions: [{ wait: 3500 },
            { check: { label: 'R-5 late masks in the page color, first 6 frames after the insert (mask-frames)', js: 'window.__r5Frames' } },
            { check: { label: 'R-5 "more replies" masks left in the page color', js: "[...document.querySelectorAll('.more')].filter(m => getComputedStyle(m, '::before').backgroundColor === 'rgb(14, 17, 19)').length" } },
            { shot: 'loaded', contrast: true }],
    },
    {
        id: 'fixture-boot-screen', rows: ['KR-1'], fixture: true,
        actions: [{ wait: 2400 },
            { check: { label: 'KR-1 boot layer stops left navy (Safari bar source)', js: "window.__bootFrames.filter(f => /rgb\\((11, 21, 38|5, 10, 20|3, 7, 15)\\)/.test(f)).length" } },
            { shot: 'game', contrast: true }],
    },
    {
        id: 'fixture-google-long', rows: ['G-9', 'G-11'], fixture: true, origin: 'https://www.google.com',
        actions: [{ wait: 2500 },
            { check: { label: 'G-9 composer band left Google gray after load', js: "/rgb\\(34, 36, 42\\)/.test(getComputedStyle(document.querySelector('.Zze5V')).backgroundImage) ? 1 : 0" } },
            { shot: 'rest', contrast: true }],
        firstInteraction: { open: [{ click: 'textarea.ITIRGe' }], close: [{ blur: true }], early: 120, late: 1200 },
    },
    {
        id: 'fixture-gmail-mobile', rows: ['GM-1', 'GM-2', 'GM-3', 'GM-4'], fixture: true, origin: 'https://mail.google.com',
        actions: [{ wait: 2000 },
            { check: { label: 'GM-1 menu account selectors still light image buttons', js: "[...document.querySelectorAll('.laQMJf')].filter(b => /url\\(/.test(getComputedStyle(b).borderImageSource)).length" } },
            { check: { label: 'GM-2 bottom toolbar strip left light', js: "/url\\(/.test(getComputedStyle(document.getElementById('mutbb')).backgroundImage) ? 1 : 0" } },
            { shot: 'menu', contrast: true },
            { eval: 'scrollTo(0, 300)' }, { wait: 500 },
            { check: { label: 'GM-4 header fills see-through after a scroll', js: "['.ObxnS', '#mutbt'].filter(s => { const m = getComputedStyle(document.querySelector(s)).backgroundColor.match(/[\\d.]+/g); return !m || (m[3] !== undefined && +m[3] < .5); }).length" } },
            { shot: 'scrolled', contrast: true },
            { eval: 'scrollTo(0, 0); window.showCv()' }, { wait: 900 },
            { check: { label: 'GM-1 back button still a light image button', js: "/url\\(/.test(getComputedStyle(document.querySelector('.bk')).borderImageSource) ? 1 : 0" } },
            { click: '.dt' }, { wait: 900 },
            // Session 25: the chip keeps its face now (a theme shade) and
            // Gmail's own label on it, so the To: value is read for contrast
            // on the fill it shows over, not matched to the Date: color.
            { check: { label: 'GM-3 To: value under 4.5:1 on its fill', js: "(() => { const p = s => (s.match(/[\\d.]+/g) || []).map(Number); const L = c => { const v = c.slice(0, 3).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }; const t = document.querySelector('.ruizcc'); let bg = null; for (let e = t; e && !bg; e = e.parentElement) { const c = p(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] >= 0.5)) bg = c; } bg = bg || [255, 255, 255]; const a = L(p(getComputedStyle(t).color)), b = L(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5 ? 0 : 1; })()" } },
            { shot: 'details', contrast: true }],
    },
    {
        id: 'fixture-search-toggle', rows: ['AM-1', 'DP-1'], fixture: true,
        actions: [{ click: '#nav-search-keywords' }, { type: 'usb c' }, { wait: 900 }, { shot: 'typed', contrast: true },
            // AM-1 on the phone: the keyboard shrinks the viewport, typing goes on.
            { viewport: { width: 393, height: 400 } }, { wait: 400 }, { type: 'h' }, { wait: 1200 },
            { check: { label: 'AM-1 dropdown see-through, first 8 frames after the first keystroke', js: 'window.__am1Frames' } },
            { check: { label: 'AM-1 dropdown see-through with the keyboard up', js: "getComputedStyle(document.getElementById('suggestions2')).backgroundColor === 'rgba(0, 0, 0, 0)' ? 1 : 0" } },
            { shot: 'keyboard', contrast: true }],
    },
    // Session 13: C12 readability (from the Nov 23 phone-shaped reads).
    {
        id: 'fixture-readability', rows: ['X-21', 'TG-4', 'AM-4'], fixture: true,
        actions: [{ wait: 2500 },
            { check: { label: 'X-21 chip fill layers left light (Airbnb tabs)', js: "[document.documentElement, document.body].some(e => window.__light(getComputedStyle(e).backgroundColor)) ? 0 : ([...document.querySelectorAll('a[role=tab] .pkf3m1a')].filter(e => +getComputedStyle(e).opacity > 0 && window.__lightStops(getComputedStyle(e).backgroundImage)).length)" } },
            { check: { label: 'X-21 Ask Target layers left light', js: "[document.documentElement, document.body].some(e => window.__light(getComputedStyle(e).backgroundColor)) ? 0 : ([...document.querySelectorAll('.ask .layer')].filter(e => window.__light(getComputedStyle(e).backgroundColor) || window.__lightStops(getComputedStyle(e).backgroundImage)).length)" } },
            { check: { label: 'X-21 Ask Target brand ring lost', js: "/conic-gradient/.test(getComputedStyle(document.querySelector('.ask .borderLayer')).backgroundImage) ? 0 : 1" } },
            { check: { label: 'TG-4 chips/disc left light slabs', js: "[document.documentElement, document.body].some(e => window.__light(getComputedStyle(e).backgroundColor)) ? 0 : ([...document.querySelectorAll('#chips button')].filter(e => window.__light(getComputedStyle(e).backgroundColor)).length)" } },
            { check: { label: 'A-6 inserted carousel arrow/fade white, first 6 frames', js: '[document.documentElement, document.body].some(e => window.__light(getComputedStyle(e).backgroundColor)) ? 0 : (window.__a6Frames)' } },
            { check: { label: 'A-5 photo pill see-through (fill alpha < .5)', js: "(() => { const m = getComputedStyle(document.querySelector('.rl50dte')).backgroundColor.match(/[\\d.]+/g); return !m || (m.length > 3 && +m[3] < .5) ? 1 : 0; })()" } },
            { check: { label: 'AM-4 filter glyph dark on a dark box', js: "(() => { const w = getComputedStyle(document.getElementById('amz')).backgroundColor; const dark = !window.__light(w); return dark && getComputedStyle(document.querySelector('.filter-icon')).filter === 'none' ? 1 : 0; })()" } },
            { shot: 'settled', contrast: true }],
    },
    // Session 14: LT-1 late content (from the Nov 27 phone-shaped reads of
    // Amazon search and Airbnb). Each scroll to the end loads the next batch.
    {
        id: 'fixture-infinite-scroll', rows: ['LT-1'], fixture: true,
        actions: [{ wait: 2500 },
            ...[0, 1, 2, 3, 4].flatMap(() => [{ eval: 'scrollTo(0, document.documentElement.scrollHeight)' }, { wait: 1200 }]),
            { check: { label: 'LT-1 batches loaded (of 5)', js: '5 - window.__ltBatches.length' } },
            { check: { label: 'LT-1 low-contrast text on screen in the first 6 frames after each insert (batch-frames)', js: 'window.__ltFrames' } },
            { check: { label: 'LT-1 low-contrast text below the fold from frame 3 on (batch-frames)', js: 'window.__ltOffFrames' } },
            { check: { label: 'LT-1 batches still low-contrast 1 s after the insert', js: 'window.__ltLate' } },
            { check: { label: 'LT-1/AM-5 white buttons on screen in the first 6 frames after each insert (batch-frames)', js: 'window.__ltSlabFrames' } },
            { wait: 1500 }, { eval: 'window.__ltIdle()' }, { wait: 2000 },
            { check: { label: 'SCR-2 idle insert at the end: frames with low-contrast text on screen, first 6 (idle-frames)', js: "window.__ltBatches.length < 6 ? 99 : window.__ltIdleFrames" } },
            { check: { label: 'SCR-2 idle insert still low-contrast 1 s after', js: "(window.__ltBatches[5] || {}).late == null ? 99 : window.__ltBatches[5].late" } },
            { eval: 'JSON.stringify(window.__ltBatches)' },

            { shot: 'scrolled-in', contrast: true }],
    },
    // Session 14: C12b form fields (SY-1, generic shapes) and AM-5.
    {
        id: 'fixture-fields', rows: ['SY-1', 'AM-5'], fixture: true,
        actions: [{ wait: 2000 },
            { check: { label: 'SY-1 field text under 4.5:1 on what it shows (f1-f6)', js: "[document.documentElement, document.body].some(e => window.__light(getComputedStyle(e).backgroundColor)) ? 0 : [...document.querySelectorAll('select, input.f6, textarea.f6, a.f5 span:first-child')].filter(e => { const cs = getComputedStyle(e); const own = e.tagName !== 'SELECT' && e.tagName !== 'SPAN' && !e.value; const ps = own ? getComputedStyle(e, '::placeholder') : cs; return window.__cr(ps.color, window.__fill(e)) < (own ? 3 : 4.5); }).length" } },
            { check: { label: 'SY-1 light fills left on fields and field wrappers', js: "[document.documentElement, document.body].some(e => window.__light(getComputedStyle(e).backgroundColor)) ? 0 : [...document.querySelectorAll('select, .wrap3, a.f5, input.f6, textarea.f6')].filter(e => { const cs = getComputedStyle(e); return window.__light(cs.backgroundColor) || window.__lightStops(cs.backgroundImage); }).length" } },
            { check: { label: 'AM-5 See options: light wrapper or text under 4.5:1', js: "(() => { if ([document.documentElement, document.body].some(e => window.__light(getComputedStyle(e).backgroundColor))) return 0; const a = document.querySelector('.a-button-text'); const slab = [a, a.parentElement, a.parentElement.parentElement].some(e => window.__light(getComputedStyle(e).backgroundColor)); return (slab ? 1 : 0) + (window.__cr(getComputedStyle(a).color, window.__fill(a)) < 4.5 ? 1 : 0); })()" } },
            { shot: 'settled', contrast: true }],
    },
    // Session 15: AM-6 Amazon ☰ (built on first open, closed by class flip +
    // transitionend, reopened by a tap at the ☰). The page drives itself.
    {
        id: 'fixture-amazon-menu', rows: ['AM-6'], fixture: true, origin: 'https://www.amazon.com',
        actions: [{ wait: 7200 },
            { check: { label: 'AM-6 first open: frames with the drawer on screen and no opaque fill (of 12)', js: 'window.__am.openFrames' } },
            { check: { label: 'AM-6 after the close: the menu still covers the ☰', js: 'window.__am.blocked' } },
            { check: { label: 'AM-6 after the close: the X still on the page', js: 'window.__am.xLeft' } },
            { check: { label: 'AM-6 a tap at the ☰ does not reopen the menu', js: '1 - window.__am.reopened' } },
            { check: { label: 'AM-6 reopen: frames with the drawer on screen and no opaque fill (of 12)', js: 'window.__am.reopened ? window.__am.reopenFrames : 12' } },
            { check: { label: 'AM-6 after the second close: the menu still covers the ☰', js: 'window.__am.blocked2' } },
            { shot: 'closed', contrast: true }],
    },
    // Session 15: PS-1 PlayStation Support cards (translucent white gradient
    // tiles at load, faded in, inserted) and the bright photo hero.
    {
        id: 'fixture-playstation-support', rows: ['PS-1'], fixture: true, origin: 'https://www.playstation.com',
        actions: [{ wait: 500 },
            { check: { label: 'PS-1 light text on a light card, frames (first 12 + 0.5/1/2 s): cards at load (A)', js: 'window.__ps.lowA' } },
            { check: { label: 'PS-1 same, cards faded in (B)', js: 'window.__ps.lowB' } },
            { check: { label: 'PS-1 same, cards inserted (C)', js: 'window.__ps.lowC' } },
            { check: { label: 'PS-1 card fill changes after its themed one (self-undo)', js: 'window.__flipsAfter()' } },
            { check: { label: 'PS-1 hero bright image without the scrim (at 1.5 s, at 3 s; of 2)', js: 'window.__ps.hero1500 + window.__ps.hero3000' } },
            { eval: 'JSON.stringify(window.__ps.fills[0].seq) + JSON.stringify(window.__ps.fills[2].seq) + JSON.stringify(window.__ps.fills[4].seq)' },
            { shot: 'settled', contrast: true }],
    },
    // Session 15: CG-5/CG-1b/CG-4, the drawer bands with Safari's computed
    // style (custom properties not listed), bands mounted per open.
    {
        id: 'fixture-chatgpt-bands', rows: ['CG-5', 'CG-1b', 'CG-4'], fixture: true, origin: 'https://chatgpt.com',
        actions: [{ wait: 2500 },
            { check: { label: 'CG-1b frames with a band in ChatGPT gray while the drawer is open: first open', js: "document.getElementById('aura-core-engine') ? window.__cg.open1 : 0" } },
            { check: { label: 'CG-5 same, reopen (bands mounted again)', js: "!document.getElementById('aura-core-engine') ? 0 : window.__cg.opens < 2 ? 99 : window.__cg.open2" } },
            { shot: 'open', contrast: true }],
    },
    // Session 16: SW-1, a late marketing popup whose fixed panel sits in a
    // 0 px role="dialog" wrapper (the dialog's paint covers nothing).
    {
        id: 'fixture-vip-popup', rows: ['SW-1'], fixture: true,
        actions: [{ wait: 4000 },
            { check: { label: 'SW-1 popup frames with no opaque fill, first 12 after the insert', js: 'window.__vip.inserted ? window.__vip.frames : 99' } },
            { check: { label: 'SW-1 popup with no opaque fill at 0.5 / 1 / 2 s (of 3)', js: 'window.__vip.at500 + window.__vip.at1000 + window.__vip.at2000' } },
            { shot: 'popup', contrast: true }],
    },
    // Session 16: LH-1/LH-2, a portal's late sheet and dialogs (markup
    // guessed from the screenshots; Safari computed style emulated).
    {
        id: 'fixture-portal-dialogs', rows: ['LH-1', 'LH-2'], fixture: true,
        actions: [{ wait: 5000 },
            { check: { label: 'LH-1 A address sheet (role root with no box): bare-text frames, first 12 + 0.5/1/2 s', js: "window.__lh.A == null ? 99 : window.__lh.A + window.__lh.ALate" } },
            { check: { label: 'LH-2 B welcome dialog (same shape): bare-text frames', js: "window.__lh.B == null ? 99 : window.__lh.B + window.__lh.BLate" } },
            { check: { label: 'LH-2 C thank-you sheet (absolute, no role): bare-text frames', js: "window.__lh.C == null ? 99 : window.__lh.C + window.__lh.CLate" } },
            { check: { label: 'LH-2 D alert (fixed, role=alertdialog): bare-text frames', js: "window.__lh.D == null ? 99 : window.__lh.D + window.__lh.DLate" } },
            { shot: 'dialogs', contrast: true }],
    },
    // Session 17: WD-1, a word game's tiles colored by a state attribute
    // (rows restored from localStorage after load, a row revealed by
    // flips that set data-state mid-animation).
    {
        id: 'fixture-wordle-board', rows: ['WD-1', 'WD-2', 'WD-3', 'WD-5'], fixture: true,
        actions: [{ wait: 5500 },
            { check: { label: 'WD-1 restored rows: tiles without their meaning at 0.2 s and 2 s (of 20)', js: "window.__wd.restore200 == null || window.__wd.restore2000 == null ? 99 : window.__wd.restore200 + window.__wd.restore2000" } },
            { check: { label: 'WD-1 revealed row: frames without the meaning, first 6 after each flip (of 30)', js: "window.__wd.flips < 5 ? 99 : window.__wd.flipFrames" } },
            { check: { label: 'WD-1 revealed row, 1 s after the last flip (of 5)', js: "window.__wd.flipLate == null ? 99 : window.__wd.flipLate" } },
            { check: { label: 'WD-1 keyboard: used keys lost or blending, 1 s after the last flip (of 12)', js: "window.__wd.keysLate == null ? 99 : window.__wd.keysLate" } },
            { wait: 1500 },
            { check: { label: 'WD-3 neutral fills left as the site gray, or unused = used key (of 40)', js: 'window.__wd.neutralFaults()' } },
            { check: { label: 'WD-3 typed row: frames where its tiles differ, first 8 after each letter (of 40)', js: 'window.__wd.popFrames == null ? 99 : window.__wd.popFrames' } },
            { check: { label: 'WD-3 typed row: tile-frames with a fill of its own (of 200)', js: 'window.__wd.popOwnFill == null ? 99 : window.__wd.popOwnFill' } },
            { check: { label: 'WD-2 header boxes standing out from the bar (of 3)', js: 'window.__wd.headerFaults()' } },
            { check: { label: 'WD-6 unused keys with letters under 4.5:1 or dark on a dark page', js: 'window.__wd.unusedKeyTextFaults()' } },
            { check: { label: 'WD-5 toast: first 8 frames see-through or unreadable (of 8)', js: 'window.__wd.toastLate == null ? 99 : window.__wd.toastLate' } },
            { shot: 'board', contrast: true }],
    },
    // Session 18: WD-4, a games drawer: a clear covering section whose
    // sliding child holds the fill, inserted on the menu tap.
    {
        id: 'fixture-games-drawer', rows: ['WD-4'], fixture: true,
        actions: [{ wait: 1500 }, { click: '#menu' }, { wait: 1200 },
            { check: { label: 'WD-4 drawer text over the board, first 8 frames after the tap (of 8)', js: 'window.__gd.frames == null ? 99 : window.__gd.frames' } },
            // On S17 only the backstop (the safety net, a hit-test sweep
            // spread over frames) caught it: in Chromium in frame 1 here,
            // after 1.4 s on the live page, never on the phone (IMG_0927).
            { check: { label: 'WD-4 drawer left to the backstop, not decided by the layer steps (of 1)', js: "document.querySelector('section.NavDrawer-module_overlayNav[data-aura-backstop]') ? 1 : 0" } },
            { shot: 'drawer', contrast: true }],
    },
    // Session 18: RD-1, vote pills: buttons the pill's own gray, clear
    // buttons, one post in a shadow root, a press.
    {
        id: 'fixture-vote-pills', rows: ['RD-1'], fixture: true,
        actions: [{ wait: 2200 },
            { check: { label: 'RD-1 vote circles or pills of one kind that differ, settled (of 30)', js: 'window.__vp.faults()' } },
            { wait: 1200 },
            { check: { label: 'RD-1 pressed vote: frames with a circle, first 6 after the press (of 6)', js: 'window.__vp.pressFrames == null ? 99 : window.__vp.pressFrames' } },
            { shot: 'feed', contrast: true }],
    },
    // Session 19: GG-1, Google's AI Overview with a photo: a scrim into
    // the page color over the photo and "Show more" on its solid end.
    {
        id: 'fixture-google-aio-photo', rows: ['GG-1'], fixture: true,
        actions: [{ wait: 3200 },
            { check: { label: 'GG-1 frames to 3 s where the band or scrim end is the photo or not the page color', js: 'window.__gg.frames < 10 ? 99 : window.__gg.badFrames' } },
            { check: { label: 'GG-1 settled faults (of 2)', js: 'window.__gg.faults()' } },
            { shot: 'aio', contrast: true }],
    },
    // Session 19: AMZ-8, Amazon's white "More like this" pill on a
    // product photo, expanded by a class flip a moment after load.
    {
        id: 'fixture-photo-pill', rows: ['AMZ-8'], fixture: true,
        actions: [{ wait: 3700 },
            { check: { label: 'AMZ-8 frames in the 1 s after the expand with a pill label under 4.5:1', js: 'window.__pp.frames < 10 ? 99 : window.__pp.badFrames' } },
            { wait: 4800 },
            { check: { label: 'AMZ-8 first 6 frames after the idle append with a see-through pill on screen', js: 'window.__pp.appendFrames < 6 ? 99 : window.__pp.appendBad' } },
            { check: { label: 'AMZ-8 see-through pills + expanded labels under 4.5:1, settled (of 40 + 6)', js: 'window.__pp.faults()' } },
            { check: { label: 'AMZ-8 frames from the first expand with an expanded pill see-through', js: 'window.__pp.expandedClearFrames' } },
            { shot: 'pills', contrast: true }],
    },
    // Session 22: SM-1, twins the site keeps transparent (Apple Music's
    // full-card links, a late CSS-in-JS twin; gradient text and a plain
    // link as guards).
    {
        id: 'fixture-hidden-twin', rows: ['SM-1'], fixture: true,
        actions: [{ wait: 3000 },
            { check: { label: 'SM-1 card-link twins drawn with visible ink (of 3)', js: 'window.__ht.twins()' } },
            { check: { label: 'SM-1 first 6 frames of the late card with its twin drawn', js: 'window.__ht.lateBadFrames' } },
            { check: { label: 'SM-1 guards with no ink (gradient text, plain link; of 2)', js: 'window.__ht.guards()' } },
            { shot: 'twins', contrast: true }],
    },
    // Session 22: SM-1, AMC's native selects laid over their labels.
    {
        id: 'fixture-select-label', rows: ['SM-1'], fixture: true,
        actions: [{ wait: 2500 },
            { check: { label: 'SM-1 selects over their label drawn with visible ink (of 5)', js: 'window.__sl.twins()' } },
            { check: { label: 'SM-1 plain select with no ink (of 1)', js: 'window.__sl.guard()' } },
            { shot: 'filters', contrast: true }],
    },
    // Session 22: SEE-1, Apple Music's frosted ☰ panel and the frosted
    // mini-player swapped in with a hydration batch.
    {
        id: 'fixture-frosted-menu', rows: ['SEE-1'], fixture: true,
        actions: [{ wait: 3500 },
            { check: { label: 'SEE-1 first 6 frames of the swapped-in player see-through', js: 'window.__fm.playerBad' } },
            { eval: "document.getElementById('menu').click()" }, { wait: 1200 },
            { check: { label: 'SEE-1 first 10 frames of the open menu see-through', js: 'window.__fm.menuBad' } },
            { check: { label: 'SEE-1 open menu and player see-through, settled (of 2)', js: 'window.__fm.menuNow() + window.__fm.playerNow()' } },
            { shot: 'menu', contrast: true }],
    },
    // Session 22 sweep: seven layer shapes Aura left see-through (TIME,
    // Archive.org, Tumblr, Kayak, HuffPost twice, Google News).
    {
        id: 'fixture-stacked-layers', rows: ['SEE-2'], fixture: true,
        actions: [{ wait: 3500 },
            { eval: "document.getElementById('tMenu').click()" },
            { eval: "document.getElementById('aHost').shadowRoot.getElementById('b').click()" },
            { eval: "document.getElementById('gOpen').click()" }, { wait: 1500 },
            { check: { label: 'SEE-2 layers with text on no opaque fill, settled (of 8)', js: 'window.__sl22.layers()' } },
            { check: { label: 'SEE-2 frames of the toaster on screen with no fill (first 30)', js: 'window.__sl22.toastBad' } },
            { shot: 'layers', contrast: true }],
    },
    // Session 22 final sweep: Stanford's fixed pull quote under the page's
    // z-index 10 sections, Zoom's drawer opened by aria-hidden alone.
    {
        id: 'fixture-backdrop-curtain', rows: ['SEE-2'], fixture: true,
        actions: [{ wait: 3000 },
            { eval: 'window.__bc22.toCurtain()' }, { wait: 1200 },
            { check: { label: 'SEE-2 curtain cards over the fixed quote with no fill (-1: quote not fixed)', js: 'window.__bc22.curtainBad()' } },
            { eval: 'scrollTo(0, 0)' }, { wait: 600 },
            { eval: "document.getElementById('zBurger').click()" }, { wait: 1200 },
            { check: { label: 'SEE-2 frames of the open drawer with no fill (first 20)', js: 'window.__bc22.drawerBad' } },
            { shot: 'drawer', contrast: true }],
    },
    // Session 20: AMZ-9, Amazon's home deal badges in a multiply-blended
    // column on a stripped tile, below the first screen (scrolled to),
    // and a second card inserted at 1.5 s.
    {
        id: 'fixture-deal-badge', rows: ['AMZ-9'], fixture: true,
        actions: [{ wait: 2000 }, { eval: "document.querySelector('.a-cardui').scrollIntoView()" }, { wait: 1500 },
            { check: { label: 'AMZ-9 badge text under 4.5:1 on the badge as shown (of 8)', js: 'window.__db.badgeText()' } },
            { check: { label: 'AMZ-9 badge not red as shown (of 8)', js: 'window.__db.badgeRed()' } },
            { check: { label: 'AMZ-9 "Limited time deal" under 4.5:1 as shown (of 8)', js: 'window.__db.label()' } },
            { shot: 'deals', contrast: true }],
    },
    // Session 18: OAS-1, light image tabs and a gradient header kept
    // under recolored text.
    {
        id: 'fixture-sliding-tabs', rows: ['OAS-1'], fixture: true,
        actions: [{ wait: 3000 },
            { check: { label: 'OAS-1 tab and panel header labels under 3:1 on their fill (of 5)', js: 'window.__st.faults()' } },
            { shot: 'tabs', contrast: true }],
    },
    // Session 17: WD-1's class, RMP-3's dots: carousel dots (active one
    // moving), status pills, a heatmap and a calendar.
    {
        id: 'fixture-meaning-colors', rows: ['WD-1', 'RMP-3'], fixture: true,
        actions: [{ wait: 6500 },
            { check: { label: 'Dots: frames without visible, distinct dots, first 6 after each move (of 24)', js: "window.__mc.flips < 4 ? 99 : window.__mc.dotFrames" } },
            { check: { label: 'Dots settled (of 6)', js: 'window.__mc.dotFaults()' } },
            { check: { label: 'Status pills (of 4 + 4 distinct)', js: 'window.__mc.pillFaults()' } },
            { check: { label: 'Heatmap cells (of 70 + 5 distinct levels)', js: 'window.__mc.heatFaults()' } },
            { check: { label: 'Calendar today / booked (of 4)', js: 'window.__mc.calFaults()' } },
            { shot: 'widgets', contrast: true }],
    },
    // Session 17: RMP-1 / RMP-2, lists that appear while typing: a portal
    // list (z-index auto, painted on its inner list) and a react-select
    // menu. Typed with the real keyboard.
    {
        id: 'fixture-typing-popups', rows: ['RMP-1', 'RMP-2'], fixture: true,
        actions: [{ wait: 1500 }, { click: '#school' }, { type: 'uni' }, { wait: 2200 },
            { check: { label: 'RMP-1 portal suggestions: frames with bare item text, first 12 after each render', js: "window.__tp.aMounts < 1 ? 99 : window.__tp.aFrames" } },
            { check: { label: 'RMP-1 portal suggestions 1.5 s after the last render', js: "window.__tp.aLate == null ? 99 : window.__tp.aLate" } },
            { shot: 'school', contrast: true },
            { click: '#courseInput' }, { type: 'eec' }, { wait: 2000 },
            { check: { label: 'RMP-2 custom select menu: frames with bare option text, first 12 after each render', js: "window.__tp.bMounts < 1 ? 99 : window.__tp.bFrames" } },
            { check: { label: 'RMP-2 custom select menu 1.5 s after the last render', js: "window.__tp.bLate == null ? 99 : window.__tp.bLate" } },
            { shot: 'course', contrast: true }],
    },
    // Session 17 corpus: a page whose Content-Security-Policy blocks inline
    // <style> (Mastodon) never applies Aura's sheet; an inline token paint
    // (the typing-popup path's var(--aura-overlay)) then resolved to
    // nothing and the site's own popout fill went see-through.
    {
        id: 'fixture-csp-tokens', rows: ['CSP-1'], fixture: true,
        headers: { 'Content-Security-Policy': "style-src 'nonce-aura17'" },
        actions: [{ wait: 1500 }, { click: '#q' }, { type: 'cat' }, { wait: 1500 },
            { check: { label: 'CSP-1 search popout see-through (fill alpha < 0.9) after typing', js: 'window.__csp.clear()' } },
            { shot: 'popout', contrast: true }],
    },
    // Session 17: C9, one-color icons that don't read on a dark theme
    // (SW-3, RMP-3), and a two-color logo that keeps its colors.
    {
        id: 'fixture-icons', rows: ['SW-3', 'RMP-3', 'C9'], fixture: true,
        actions: [{ wait: 2500 },
            { check: { label: 'C9 one-color icons under 3:1 (of 5)', js: 'window.__ic.low()' } },
            { check: { label: 'C9 two-color logo changed (of 2)', js: 'window.__ic.logo()' } },
            { shot: 'icons', contrast: true }],
    },
    {
        id: 'fixture-github-menu', rows: ['X-16'], fixture: true, origin: 'https://github.com',
        firstInteraction: { open: [{ click: '#toggle' }], close: [{ click: '#toggle' }], early: 60, late: 1000 },
    },
    // Session 23 (BL-1, BL-2): Toast's focused-field fill (an inset
    // box-shadow), its late checkout separator, and the other state shapes.
    {
        id: 'fixture-field-states', rows: ['BL-1', 'BL-2'], fixture: true, origin: 'https://order.burgerlounge.com',
        actions: [{ wait: 2500 }, { eval: 'window.__fs.run()' }, { wait: 6500 },
            { check: { label: 'BL-1 fields with text on a light fill or covered label, first frame after focus (of 12)', js: 'window.__fs.firstTotal' } },
            { check: { label: 'BL-1 the same, settled (of 12)', js: 'window.__fs.settledTotal' } },
            { check: { label: 'BL-1 filled / autofill fields on a light fill, unfocused (of 3)', js: 'window.__fs.unfocused' } },
            { check: { label: 'BL-2 checkout separators light (of 2)', js: 'window.__fs.sep' } },
            { check: { label: 'detail', js: 'JSON.stringify([window.__fs.first, window.__fs.settled])' } },
            { shot: 'states', contrast: true }],
    },
    // Session 24 (BL-3): Toast's cart drawer Checkout CTA (a brand fill on a
    // div inside a transparent link, from a cross-origin sheet) and the
    // other control shapes around it.
    {
        id: 'fixture-brand-cta', rows: ['BL-3'], fixture: true, origin: 'https://order.burgerlounge.com',
        actions: [{ wait: 3000 },
            { check: { label: 'BL-3 brand fills that lost their hue (of 8)', js: 'window.__bc.lostHue().length' } },
            { check: { label: 'BL-3 labels under 4.5:1 on their fill (of 13)', js: 'window.__bc.unreadable().length' } },
            { check: { label: 'BL-3 controls with no shape (of 11)', js: 'window.__bc.shapeless().length' } },
            { check: { label: 'detail', js: 'JSON.stringify([window.__bc.lostHue(), window.__bc.unreadable(), window.__bc.shapeless()])' } },
            { shot: 'drawer', contrast: true }],
    },
    // Session 25: neutral pills and fields on themed bars (Walmart, Best
    // Buy, Vimeo, Wells Fargo), early (1.2 s) and settled (5 s).
    {
        id: 'fixture-bar-faces', rows: ['BF-1'], fixture: true, origin: 'https://www.walmart.com',
        actions: [{ wait: 5000 },
            { check: { label: 'BF-1 controls with no shape at 1.2 s (of 17)', js: '(window.__bf.early || []).length' } },
            { check: { label: 'BF-1 controls with no shape at 5 s (of 19)', js: 'window.__bf.shapeless().length' } },
            { check: { label: 'detail', js: 'JSON.stringify([window.__bf.early, window.__bf.shapeless()]) + " " + window.__bf.detail()' } },
            { shot: 'bars', contrast: true }],
    },
    // Session 25 (FS-1): faces on gradients, floating over a hero, inset
    // rings, inline faces, form shells, see-through chips, and a shadow
    // root built at once (the detector's deep-page flags).
    {
        id: 'fixture-face-shapes', rows: ['FS-1'], fixture: true, origin: 'https://slack.com',
        actions: [{ wait: 5000 },
            { check: { label: 'FS-1 controls with no shape at 1.2 s (of 8)', js: '(window.__fs.early || []).length' } },
            { check: { label: 'FS-1 controls with no shape at 5 s (of 9)', js: 'window.__fs.shapeless().length' } },
            { check: { label: 'FS-1 labels under 4.5:1 on their face (of 4)', js: 'window.__fs.unread().length' } },
            { check: { label: 'FS-1 brand pill in a fixed bar lost its hue (of 1)', js: 'window.__fs.hueLost()' } },
            { check: { label: 'FS-1 frames with the shadow-root card see-through (of 30)', js: 'window.__fs.m1Frames < 0 ? 99 : window.__fs.m1Frames' } },
            { check: { label: 'detail', js: 'JSON.stringify([window.__fs.early, window.__fs.shapeless(), window.__fs.unread(), window.__fs.m1Frames]) + " " + window.__fs.detail()' } },
            { shot: 'faces', contrast: true }],
    },
    // Session 24b (G-12, G-13): Google with its own dark theme off (light
    // CSS) and on (dark CSS, fixture-google-dark): the same checks.
    {
        id: 'fixture-google-light', rows: ['G-12', 'G-13'], fixture: true, origin: 'https://www.google.com',
        actions: GOOGLE_RESULT_CHECKS,
    },
    // Session 24b (G-14): the AI Overview "Show more" band, sampled for 6 s.
    {
        id: 'fixture-google-showmore', rows: ['G-14'], fixture: true, origin: 'https://www.google.com',
        actions: [{ wait: 6500 },
            { check: { label: 'G-14 Show more band samples (button or backing off the page color)', js: 'window.__sm.bands()' } },
            { check: { label: 'G-14 pill without its ring', js: 'window.__sm.ring()' } },
            { check: { label: 'detail', js: 'window.__sm.detail()' } },
            { shot: 'more', contrast: true }],
    },
    // Session 24b (W-6): Wikipedia's banner-close tooltip (OOUI popup).
    {
        id: 'fixture-wiki-donate', rows: ['W-6'], fixture: true, origin: 'https://en.wikipedia.org',
        actions: [{ wait: 1000 },
            { check: { label: 'W-6 donate tooltip see-through at 2.5 s', js: 'window.__wd.seeThrough()' } },
            { wait: 1500 },
            { check: { label: 'W-6 donate tooltip see-through at 4 s', js: 'window.__wd.seeThrough()' } },
            { check: { label: 'W-6 donate tooltip text under 4.5:1', js: 'window.__wd.unreadable()' } },
            { shot: 'tooltip', contrast: true }],
    },
    // Session 24b (UCD-1): UC Davis's fixed scroll-progress bar, plus a
    // top-edge bar, a track with a fill and a neutral bar.
    {
        id: 'fixture-progress-bar', rows: ['UCD-1'], fixture: true, origin: 'https://www.ucdavis.edu',
        actions: [{ wait: 2500 }, { eval: 'window.scrollTo(0, 1500)' }, { wait: 1200 },
            { check: { label: 'UCD-1 colored bars that lost their hue (of 3)', js: 'window.__pb.lostHue().length' } },
            { check: { label: 'UCD-1 bars painted in the page color (of 5)', js: 'window.__pb.pageColored().length' } },
            { check: { label: 'UCD-1 bars whose height changed (of 5)', js: 'window.__pb.resized().length' } },
            { check: { label: 'detail', js: 'window.__pb.detail() + " " + JSON.stringify([window.__pb.lostHue(), window.__pb.pageColored()])' } },
            { shot: 'scrolled', contrast: true }],
    },
    // Session 23 (RD-2, R-6): Reddit's highlighted-thread column and
    // community bar in the community's color, by every route, and page-
    // colored masks over thread lines (element, svg, shadow root, pseudo,
    // late rows).
    {
        id: 'fixture-community-theme', rows: ['RD-2', 'R-6'], fixture: true, origin: 'https://www.reddit.com',
        actions: [{ wait: 1500 },
            { check: { label: 'RD-2/R-6 fills in the site\'s page or community color at 1.5 s (of 9 + late)', js: 'window.__ct.bad()' } },
            { wait: 6500 },
            { check: { label: 'RD-2/R-6 the same at 8 s, late rows included (of 17)', js: 'window.__ct.bad()' } },
            { check: { label: 'which', js: 'window.__ct.which()' } },
            { check: { label: 'kept colors lost (avatar, Open App, badge; of 3)', js: 'window.__ct.kept()' } },
            { shot: 'thread', contrast: true }],
    },
    // Session 23 gate: a state's text on the state's fill (the forced
    // :hover / :active failures): three hovered, one attribute state.
    {
        id: 'fixture-state-ink', rows: ['BL-1'], fixture: true, origin: 'https://www.example.com',
        actions: [{ wait: 2500 },
            { hover: '#s1' }, { wait: 400 }, { eval: "window.__si.add('s1')" },
            { hover: '#s2' }, { wait: 400 }, { eval: "window.__si.add('s2')" },
            { hover: '#s4' }, { wait: 400 }, { eval: "window.__si.add('s4')" },
            { hover: '#s5' }, { wait: 400 }, { eval: "window.__si.add('s5s')" },
            { wait: 2500 }, { hover: '#s6' }, { wait: 400 }, { eval: "window.__si.add('s6')" },
            { eval: 'window.__si.run()' }, { wait: 1000 }, { eval: "window.__si.add('s3p')" },
            { check: { label: 'state text under 3:1 on the state\'s fill (of 6)', js: 'window.__si.bad()' } },
            { check: { label: 'which', js: 'window.__si.which()' } },
            { shot: 'states', contrast: true }],
    },
    // Session 26 (FL-1): content the parser adds mid-load, a fixed white
    // backdrop and a light band. A flash.js fixture: streamed at its
    // <!--aura-chunk--> marks, frame-counted from pixels (interim cells).
    { id: 'fixture-flash-parse', rows: ['FL-1'], fixture: true, origin: 'https://github.com' },
    // Session 26 (FL-2): a first visit's theme landing on a painted page
    // whose colors have transitions (flash.js, --storage-ms 300).
    { id: 'fixture-flash-transition', rows: ['FL-2'], fixture: true },
    {
        id: 'fixture-logo-cors', rows: ['Wikipedia logo (Dec 28)'], fixture: true, origin: 'https://en.m.wikipedia.org',
        actions: [{ wait: 2500 },
            { check: { label: 'Logos dark on a dark header or inverted on a light one (cross-origin, late)', js: 'window.__lc.bad().length' } },
            { check: { label: 'Logo with no CORS access changed (must stay untouched)', js: 'window.__lc.nocorsTouched()' } },
            { check: { label: 'Opaque dark picture in a logo spot changed (must stay untouched)', js: 'window.__lc.photoTouched()' } },
            { check: { label: 'detail', js: 'JSON.stringify(window.__lc.bad())' } }],
    },
];

// Session 8c: every saved snapshot (snapshot.js) is a site, served offline
// from the page's own origin and path.
const fs = require('fs');
const path = require('path');
const SNAP_DIR = path.join(__dirname, 'snapshots');
try {
    fs.readdirSync(SNAP_DIR).filter(f => f.endsWith('.json')).forEach(f => {
        const m = JSON.parse(fs.readFileSync(path.join(SNAP_DIR, f), 'utf8'));
        if (!fs.existsSync(path.join(SNAP_DIR, m.name + '.html'))) return;
        SITES.push({ id: 'snapshot-' + m.name, rows: ['8c-audit'], snapshot: path.join(SNAP_DIR, m.name + '.html'), origin: m.origin, path: m.path || '/', scheme: m.scheme, actions: m.actions });
    });
} catch (e) {}

module.exports = SITES;
