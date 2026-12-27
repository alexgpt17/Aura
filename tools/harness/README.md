# Aura harness

Measures and screenshots the extension engine in WebKit (Safari's engine) without a phone.

```sh
cd tools/harness
npm install && npx playwright install webkit   # once
node run.js                                    # everything: all sites × unthemed/dark/light
```

The output goes to `out/<timestamp>/`: `report.md`, `results.json`, screenshots and paint dumps.

## How it works
- **Injection.** The scripts are injected from `manifest.json` in manifest order, at document start, in every frame, matching what Safari does. Each script runs in its own function scope, which approximates Safari's isolated world.
- **Debug hooks.** `auraDebug.js` isn't loaded. `probe.js` implements the same `AuraDebug` hooks and records them.
- **Extension API stubs.** `browser.storage.local` returns the theme after 5 ms, the same as a warm Safari cache. `runtime.*` calls are no-ops.
- **Timing attribution.** Aura's `setTimeout`/`setInterval`/`requestAnimationFrame`/`MutationObserver` are swapped for timed wrappers. Every Aura task is timed, including work scheduled after an `await`.
- **Sub-pass timing.** content.js's `safePass` is patched in memory to time each step. The file on disk is never changed.
- **Device.** Playwright's `iPhone 15 Pro` profile: viewport, Safari user agent, touch.

## What a run records
| Scenario | What happens | Metrics |
|---|---|---|
| `visual` | Load, then screenshot at the load event (`load`), at load + 5 s (`5s`), and after scrolling 3 screens (`scrolled`). Then the site's `actions`, e.g. opening a menu (`menu`). | Aura ms, longest Aura task, passes (full-document vs scoped), longest frame gap, time to CSS applied, time to settled, layout Δ, and paint dumps at +5 s and after scrolling |
| `typing` | Types at 85 ms/key from the moment the input appears until navigation + 5 s, waits until 9 s, then types 30 more keys | Keystroke → next frame latency (p50/p95/max) for the first 4 s and for the settled page, plus Aura work while typing |

- **Layout Δ.** With Aura's sheets on vs. off on the same page (document and shadow copies), how many visible elements moved or resized by more than 1 px. It must be 0.
- **Settled.** The end of the first pass that has no other pass within 1 s after it.

## Options
```
--sites a,b          ids from sites.js (default: all live sites; fixtures only when named)
--themes none,dark,light
--scenarios visual,typing
--repeat N           N loads each; the report shows the median
--har record|replay  record each load to har/<site>.har, or replay offline (default: replay if a HAR exists, else live)
--browser webkit|chromium
--headed             show the browser (helps when a site blocks headless)
--label name         suffix for the output folder
--no-shots
--compare out/A out/B   before/after table plus a per-element paint diff
--keep-storage       localStorage (Aura's per-site theme cache) carries over between
                     loads of the same site and theme; with --repeat, the first load
                     is the cold one and medians use the warm loads only
--scenarios switch   theme-change check (see below)
--scenarios settings the app's native Dark Mode and per-site Disabled switches (see below)
--scheme light|dark  the page's prefers-color-scheme (Session 8c). An iPhone in dark mode
                     gets sites' dark CSS (Google decides on the server); before 8c every
                     run saw only the light CSS
--cpu N              CPU throttling (CDP, Chromium only): 4 ≈ phone speed for Aura's tasks
```
Environment variables:
- `AURA_EXT_DIR=<Resources dir>` runs another copy of the engine. For A/B runs, point it at a `git worktree` of an older commit.
- `AURA_HARNESS_BROWSER_PATH` sets a custom browser binary.
- `AURA_HARNESS_STORAGE_MS=<ms>` delays the stubbed storage read (see Load flash).
- `AURA_HARNESS_DUMP_INLINE=1` adds each element's inline style and `data-aura-*` marks to the paint dumps (finds which pass wrote a paint; debug only, it changes the dump format).
- `AURA_HARNESS_TIMELINE=1` records the color timeline (see below). Off by default: it captures a stack per Aura style write, which slows the engine.
- `AURA_HARNESS_TEXT=1` (Session 8c, Load-6): every 100 ms to 8 s, the text in a 9 × 18 grid is checked against the first opaque fill behind it. `results.json` → `textSettle`: `settledMs` (last sample with more low-contrast text than the end state), `lowMs` (low elements × time: the exposure to unreadable text), `peakLow`, `finalLow`, and a `trace` naming the first low element at each change.
- `AURA_HARNESS_WATCH=<exact text>` (debug): logs the color, nearest fill, position and inline style of the element with that text every 100 ms and on each change (`results.json` → `watch`). It slows the page enough to hide some races.
- `AURA_HARNESS_SAFARI_CS=1` (Session 20): runs the page under Safari's computed style (custom properties readable by name, not listed; `safari-cs.js`, CG-1b).
- `AURA_HARNESS_TRACE=1` (debug): saves a Chromium timeline trace of the first 6 s next to the results (style recalcs and layouts with the JS stack that forced them).

`results.json` → `subPasses` times each sliced step per element, with the slowest element (`maxEl`) and when it ran (`maxAt`).

## Snapshots (`tools/harness/snapshots/`, Session 8c, gitignored)
`node snapshot.js` (outside the sandbox: it needs the network; ask first) loads each listed site with the iPhone 15 Pro profile in **dark** scheme, waits 7 s, scrolls, runs view-only actions, then freezes the page: stylesheets inlined (with `@import`s and adopted sheets), scripts and `on*` attributes removed, images/video/iframes replaced by gray boxes, shadow roots serialized, custom elements defined (sites hide `:not(:defined)`). Each becomes a site `snapshot-<name>` (offline; every request but the document is aborted). They are real DOM and CSS, but frozen: no hydration, no site JS. Captured Nov 18: airbnb, wikipedia, google-signin(-focus), reddit-post, urbanplates, github, youtube, ucdavis-registrar, skycrypt, walmart (a captcha page).

## Typical session loop
```sh
node run.js --har record --label baseline   # first time: snapshot the sites
# …change content.js…
node run.js --har replay --label fix --repeat 3
node run.js --compare out/<baseline> out/<fix>
```
Replays use the same DOM every time, so paint diffs and timings compare like for like.

## Limits
- **Not the real extension.** This doesn't run Safari's extension runtime, its real injection timing (Preload Top Hit, cold extension), or background.js. Use the Simulator for those (see RELEASE_PLAN.md).
- **Not phone speed.** A Mac is roughly 2–3× faster than an iPhone. Compare runs with each other, not with what you feel on the phone.
- **Logged-out pages only.** Reddit's logged-out comment box may need a login. The typing scenario then falls back to the first editable it finds, which is recorded as `typingTarget`.
- **The fixtures are synthetic.** They work offline, for engine A/B runs. Each file's header comment says what it models:
  - `fixture-hydration`: Reddit's hydration (~300 shadow roots, ~4 s of hydration, a comment box).
  - `fixture-wiki-drawer`: Wikipedia's `#mw-mf-page-left` drawer, opened by its checkbox, with a donate banner inserted 2.5 s later (W-1).
  - `fixture-airbnb-explore`: fixed header + full-width search pill + chips, and a 3-item bottom tab bar; a class flip and a full `style` rewrite test persistence (A-2, A-3).
  - `fixture-airbnb-login`: login form, dark translucent backdrop, and a role-less 87% × 57% cookie card (A-1, A-3).
  - `fixture-shadow-bars`: Reddit-shaped sticky custom elements whose painted surface is a plain div inside their shadow root (R-1, R-2).
  - `fixture-airbnb-chips`: `a[role=tab]` > transparent 28×28 absolute span > emoji `<video>` (A-4); a chat launcher (transparent square wrapper around a round button); photo controls with a dark scrim and a white disc.
  - `fixture-popover`: a role-less, absolute, z-indexed white tooltip with an arrow over an order timeline, inserted after 1 s (X-6); a transparent caption and badge row as controls.
  - `fixture-bearbottom-fit`: `.ff-backdrop` (fixed, 55% black) > `.ff-modal` (`role=dialog`, white, 76vh), opened after 1 s (B-2 regression guard).
  - `fixture-theme-color`: two `media=`-split site theme-color metas, inline html + sheet body backgrounds, a short page (the bottom of the screen is the canvas), a shadow host and a same-origin iframe (Load-3, theme switch).
  - `fixture-late-text`: post cards whose text is in `div`/`span` with authored dark colors, hydrated into the viewport every 100 ms for ~2.5 s, plus 1500 off-screen rows (6-1, text colors catching up).
  - `fixture-buttons`: Walmart full-width white strip and "Give feedback", Airbnb chips/badge/pill, Amazon gradient "Add to Cart", a Reddit-style draft sheet in a shadow root that re-renders with `innerHTML` (B-1, X-6, R-3).
  - `fixture-forms`: served as `docs.google.com`. `div[role=checkbox|radio|switch]` whose state is their own fill, `[aria-selected]` tabs, and the "Autosave your work" dialog (F-1).
  - `fixture-google-aimode`: served as `www.google.com`. AI Overview with the "Show more" fade, an AI Mode answer card that streams, and a fixed composer bar > pill > textarea that mutates on every keystroke (Type-2, G-1, G-2). The Session 5 engine hangs on it (see RELEASE_PLAN Session 6). Session 7 (G-5): a sticky top bar and the composer inside `#rso`, and a fixed band under the composer painted with a gradient only.
  - `fixture-google-aimode-deep`: the same with the answer card 9 divs deep, like real Google. Use it for typing before/after.

  - `fixture-promo-sheet` (Session 7): served as `www.google.com`. Google's "Keep things dark while you browse" app promo: a role-less fixed bottom sheet at z-index 2000 (G-4).
  - `fixture-portal-banner` (Session 7): served as `www.wikipedia.org`. The portal's wordmark and language list, with a fixed fundraising banner at z-index 100000 inserted after 1 s (W-5).
  - `fixture-masks` (Session 7): floating labels on outlined inputs (`<label>`, `<span>`, `<div>`), and Reddit-style thread connectors in a shadow root on a site-dark section, with a square that masks the thread line (F-2, R-4).
  - `fixture-blend` (Session 7): product photos on light tiles with `mix-blend-mode: multiply`/`darken` on a wrapper div or `<picture>`, one bare multiply `<img>`, and a blended photo on a large text card (B-3).
  - `fixture-github-chrome` (Session 7): served as `github.com`. A static theme-color meta that a site script rewrites 1.5 s after load, a ☰ menu that opens a fixed full-screen panel, and Primer's own dark mode (`data-color-mode` + companions) for the native switch (X-7, X-5).

  - `fixture-google-aimode` (rebuilt Session 8 from the live DOM read in Chrome): the AI Overview collapse (clip box, an absolute fade div, the "Show more" pill on an opaque z-indexed backing, no `aria-controls`), the answer card, the sticky top bar, the composer as Google builds it (fixed wrapper; the pill's fill is `.d4HWzd::before`; a gradient band behind it), and Google's page dim (`.lgo9kc`: fixed, `#000`, `opacity: 0` → `.6` while the composer is focused). Action `focus` clicks the composer (G-5, G-6, G-7, Type-2).
  - `fixture-fades` (Session 8, served as `github.com`): GitHub's carousel-row `::before`/`::after` edge fades, Airbnb's row arrow (a white button whose `::before` is the fade), an element fade over clipped text, and a dark text scrim over a photo that must stay (X-8).
  - `fixture-webmd` (Session 8, served as `www.webmd.com`): the drug-page hero (a near-white decorative image, `img/deco-light.png`, under dark text), the tab row's `::before`/`::after` fades, a section of text on a photo (`img/photo.png`), a fixed top bar and a fixed bottom ad wrapper, no theme-color meta (X-8, X-10, Load-4).
  - `fixture-walmart-menu` (Session 8, served as `www.walmart.com`): sticky blue bars, the ☰ drawer as Walmart builds it (the page wrapper slides with an inline `transform` + `transition`, a `role=dialog` nav is appended, its rows arrive ~190 ms later, 41 elements with `color`/`all` transitions); it opens itself at 2.0 s and closes at 3.8 s, inside the color timeline (X-11).
  - `fixture-masks` (Session 8 addition): a floating label whose white fill exists only under `input:focus + label` (Urban Plates); action `focus` clicks the field (F-2).
  - `fixture-airbnb-chips` (Session 8 addition): Airbnb's category pills, `a[role=tab]` > two absolute gradient fill spans + a relative label (X-9).

  - `fixture-google-aimode` (Session 8b addition, G-6): a second "Show more" collapse, the "uc davis" entity-panel summary, inserted at 1.2 s; its fade ends at the button's top edge and the next heading runs under the pill, so only `.zNsLfb` (relative, z 2, page color, inside the absolute `.lACQkd`) hides it. Built from the phone screenshot on Session 8's desktop parts (a guess: Google answers Playwright with its /sorry captcha).
  - `fixture-buttons` (Session 8b addition, X-9): a Save/Discard pair two shadow roots deep, Save's text `color: inherit` (a guess: Reddit's composer needs a login).
  - `fixture-masks` covers F-2's label shape; `fixture-urbanplates` (Session 8b, served as `urbanplates.com`, from the phone-shaped live DOM) covers it on the real component: the page scrolls in `#page`; `<listbox-input>` (role=combobox) with the floating label (`transition: all .3s`, fill only under `:focus +`) and the `role=listbox` dropdown (opacity transition); the checkout card (`border: 1px solid #e9e9e9`) under a frosted sticky bar (transparent + `backdrop-filter`); the "Plates" category in a non-modal open `<dialog>` with a sticky header. Actions: focus, type, open the category (F-2, F-3, U-1).
  - `fixture-walmart-popup` (Session 8b, served as `www.walmart.com`, desktop Chrome at 500 px): the "Spanish / Español" popup, an absolute layer with no z-index hung below a 48 px anchor > `.BaseHighlight` (arrow = its `::before`) > a `#001e60` card, inserted at 1 s (X-12).
  - `fixture-airbnb-chips` (Session 8b addition, A-5, phone-shaped live DOM): a listing photo with the frosted "Guest favorite" pill (`rgba(255,255,255,.8)` + blur) in a transparent absolute layer, and a "Prices include all fees" pill (same build, a guess).

  - Session 8d (rebuilt from walmart.com read live in Chrome; the dark-scheme `snapshots/walmart.html` is Walmart's bot check): `fixture-walmart-popup` adds the real "Spanish / Español" popup, hung off the ☰ inside the sticky header, its card filled by an inline `background: var(--color-core-blue-160)`, with a class flip at 2.5 s that makes the engine re-read it (X-12); `fixture-walmart-menu`'s first two drawer rows are white buttons (`button.bg-white`, a pill with `transition: all .1s`) (X-11). `fixture-masks` adds Reddit's dark-CSS corner mask, a `::before` beside the "more replies" row (R-4).

  A fixture can be served from a real site's origin with `origin` in sites.js, so host-gated engine code (SITE_FIXES, Google passes) runs. Fixtures can reference images in `fixtures/img/` (served with their image type).

## First interaction (`firstInteraction` in sites.js, Session 11, C5)
In the visual scenario, after the site's actions: `open` → paint of the visible elements at `+early` ms and `+late` ms (and the Safari tint candidates) → `close` → `open` again → the same dumps → `close`. `results.json` → `firstInteraction`: `early` / `late` (elements that paint differently on the first open than on the second), `flash` (first open, early vs late: a color that changes after the layer shows) and `tintMatch`. All must be 0 / yes. Full dumps go to `--paint-first1.json` / `--paint-first2.json`, so `--compare` diffs them too. Steps take `click`, `focus`, `blur`, `type`, `eval`, `wait`.

Session 11 fixtures:
  - `fixture-google-composer` (served as `www.google.com`, G-9, G-10): AI Mode's composer from the live read: the pill fill is now a real element (`span.G8GJkb`, absolute, inset 0, `var(--aYn2S)`), seven levels under the fixed composer, with an opacity burst on open; the page dim is `div.umNuof[hidden]` beside the pill box (`hsl(from #22242a h s l / .6)`); re-rendered at 1.2 s. Opens by focusing the field.
  - `fixture-chatgpt-drawer` (served as `chatgpt.com`, CG-1): the ☰ drawer stays mounted while closed (`role=complementary`, `inert`, hidden, off screen), slides in for 500 ms, and only then gets `role=dialog`; its bands are empty spans filled with the drawer's own token; re-rendered at 1.5 s.
  - `fixture-github-menu` (served as `github.com`, X-16): the ☰ is a class flip on the header that reveals a fixed full-screen white backdrop button.
  - `fixture-search-toggle` (AM-1, DP-1): Amazon's mobile suggestions inside a `role="search"` form, inserted on typing; Depop's Buy/Sell toggle (a light gradient thumb under z-indexed grid links).
Theme `purple` (the app's Purple preset) shows a site's own grays that the dark preset hides.

## Theme switch (`--scenarios switch`)
Loads with the run's theme (A), switches storage to the other theme (B) live, reloads with B in storage, then turns the theme off live and reloads. Session 8 (Load-4): then turns A on live (no reload) and reloads with A, so the live apply after an unthemed load can be compared with a themed load; every step also lists the fixed/sticky boxes at the top and bottom edges (the Safari tint candidates). At each step it dumps every surface that can carry a theme color: computed html/body background, `color-scheme`, every theme-color meta, the shield, the main sheet, each shadow-root and iframe sheet copy (by the `--aura-bg` it was built with), the theme cache key, and the mean color of the screen's bottom 60 px. `report.md` has one table per site.

## App switches (`--scenarios settings`)
From a themed load: native Dark Mode on (live), a site mutation (a late fixed banner), a reload with native on, native off (live), then this site set to "Disabled" (live) and a reload. Same per-step table as the theme switch, plus the page's `data-color-mode` and the number of light-DOM elements carrying an Aura inline paint.

## Safari tint candidates (`results.json` → `tint`)
Recorded in the visual scenario at +5 s and after each action `shot`: the theme-color metas, the html/body background, and every visible fixed/sticky box that touches the top or bottom edge (with its `::before`/`::after`). That's everything Safari can tint its status bar and toolbar from; which one it actually uses is phone-only.

## Paint dumps
One row per element: `[node, background-color, color, background-image (+ " blend:<mode>" when mix-blend-mode isn't normal, " op:<n>" when opacity isn't 1, and each painted ::before/::after)]`. `›` marks shadow-root depth. Dumps are taken at +5 s, after each action `shot` (`--paint-<shot>.json`) and after scrolling; `--compare` diffs all of them.

## Low-contrast text (`results.json` → `lowContrast`, Session 8)
At +5 s (and after an action with `contrast: true`): every visible text node in the viewport (open shadow roots too) whose color is under 3:1 against the fill it sits on. The fill is composited bottom to top through the element's ancestors: background color, gradient (stops averaged), url() image (pixels averaged), covering `::before`/`::after`, and earlier absolutely positioned siblings that cover the text (fill layers `elementsFromPoint` can't see, being `pointer-events: none`), each weighted by its opacity. Run it with `--themes none` too: what's low unthemed is the site's own design. The `gray` theme (the app's Gray preset: dark with a light `#64D2FF` link) catches link-colored text on light fills.

## Actions and history
Before Session 8, run.js called `page.goBack()` after a site's actions unconditionally. On a fixture (whose only history entry before it is `about:blank`) that left the rest of the load (load metrics, pass list, the after-scroll dump) on a blank page. Session 7's `fixture-github-chrome` load numbers came from that blank page. It now goes back only if an action navigated.

## Color timeline (`AURA_HARNESS_TIMELINE=1`)
Samples the computed color/background of what's on screen (a 12 × 24 grid of points through `elementsFromPoint`, open shadow roots pierced) every 100 ms for 6 s, and records every Aura inline color/background write with its Aura call chain. `report.md` lists each visible change after the first full pass and the write that caused it ("site" when no Aura write precedes it).

## Bright flashes (`AURA_HARNESS_FLASH=1`, Session 8b, Load-5)
After every frame (rAF, then a message, so it reads what the frame showed) until 30 s: a 9 × 18 grid of points through `elementsFromPoint` (open shadow roots pierced); every element whose own background is bright (alpha ≥ .5, relative luminance ≥ .6) is counted for that frame. `results.json` → `flash`: the elements that were bright in at least one frame but aren't at the end (on a dark theme, a white flash), with first/last ms, frame count, a background/`all` transition if any, and whether Aura painted it in the end. `report.md` splits them into load / actions / scroll (marks set by run.js). Opt-in: a few ms per frame skews the timing metrics. Read it with a dark theme.

## Actions
`sites.js` actions: `{ click: selector }`, `{ wait: ms }`, `{ shot: name, contrast: true }`, and (Session 8b) `{ type: 'text' }` (keyboard into the focused element) and `{ eval: 'js' }` (e.g. scroll an inner scroller).

## Load flash
`AURA_HARNESS_STORAGE_MS=<ms>` delays the stubbed `storage.local.get` (default 5 ms, a warm cache) to model a cold extension process. `results.json` → `themeTiming` has `firstPaint`, `storageResolved` and `cssApplied`; the report's "Unthemed ms" column is `cssApplied − firstPaint` (0 when the sheet landed first): how long the page showed without Aura's stylesheet. With the theme cache, measure the second load: `--keep-storage --repeat 3`.

Note: Chromium runs init scripts before `<html>` exists; Safari runs document_start scripts after it. The engine waits for `<html>` either way.

## Live corpus (`corpus.js`, Session 17; 330 sites since Session 21)
`node corpus.js --run new:dark,new:light --sites a,b --workers 3 --out out/<name>` drives each site through load, a scroll and a fast flick, the search field, the ☰ menu and any popup that shows on its own, with every detector in each state, and writes `results.jsonl` plus a triage table and a performance table (Aura's time and longest task at load and while scrolling, frame time). `--run none` is theming off, for Aura-caused counts and performance deltas. `AURA_SWEEP=1` keeps it view only (no select fields, accordions or Escape key). Outside the sandbox only (live sites); signed out; nothing is submitted, accepted or dismissed.

## See-through layers and control text (Session 22)
- **`seethrough.js`** (corpus `see` per state, except `flick`): fixed and sticky boxes, open ARIA overlays and covering absolute sheets with visible text are compared across three screenshots: the page (A), the page with everything outside those layers `visibility: hidden` (B, through `adoptedStyleSheets`, so the engine's observer sees no mutation), and the page again (A2). A layer is see-through when, inside its own text boxes, enough pixels that A and A2 agree on have an edge in A that B lacks: page detail behind the layer. A frosted layer blurs those edges away; a flat translucent tint has none. Proven on music.apple.com: theming off 0 (frosted), S21 menu and card twin flagged, S22 0.
- **Text over text** also reads form controls: a `<select>`'s selected option or an input's value isn't a text node, so a control with visible ink and no fill of its own over another element's glyphs counts (AMC's transparent selects over their labels: off 0, S21 4, S22 0).
- `corpus.js` relaunches a browser the system killed (memory pressure) and reruns that job once. Use `--workers 2` on this Mac (8 GB RAM).

## States, site colors, deep pages and forms (Session 23)
- **`states.js`** (corpus `stateCheck` per state; with `AURA_GATE=1` also the `fields`, `deepFields` states):
  - Rules: every readable state rule (document, open shadow roots, adopted sheets: `:focus`, `:focus-within`, `:focus-visible`, `:active`, `:hover`, `:checked`, autofill, `:invalid`, `:disabled`, `:placeholder-shown`, `[aria-expanded]`, `[aria-selected]`, `[open]`) that sets a fill, text color, text fill, border, box-shadow or outline is counted.
  - Forced states: the elements those rules name, plus visible controls, get `:hover`, `:active`, `:focus-within` and `:focus-visible` at once through CDP `CSS.forcePseudoState`. No event reaches the page, so Aura's runtime focus and tap paths don't run, only what its sheets decided ahead of time.
  - Focus: every visible text field gets a real `focus()`, one at a time. Nothing is ever typed.
  - Checked after transitions: the text against the fill under it (inset spread shadows count) under 3:1; a light fill under light text on dark themes; a field whose fill covers its floating label.
  - A forced target that already fails at rest isn't counted (`restFails`): off-screen text Aura hasn't decided yet was being blamed on the state.
  - Proven on Toast (S22 flags the focused fields, S23 0).
- **`sitecolor.js`** (corpus `siteColor` per state): screenshot cells off the line from the theme's background to its text, excluding media, logos and avatars, grouped into regions:
  - a neutral region of 6+ cells;
  - a chromatic bar, column or panel.
  - Each is mapped to the opaque element or pseudo-element painting it (translucent scrims don't count), with its border or inset shadow named.
  - Theming off returns 0.
  - Proven on `fixture-community-theme` and on Reddit's ⊕ masks (S22 flags them, S23 0).
- **Deep pages:** one level below the home page (an article, product, listing, recipe or thread).
  - The first job's choice is pinned for the site's other modes, and kept in `results.jsonl` (`deepHref`) for resumed runs, so off, dark and light read the same article.
  - Then `deep` (the detectors), `deepFields` (states), `deepBottom` (after scrolling to the end) and `deepMore` (after opening comments or "more" to read them, view only).
- **Corpus additions:** 53 form pages (`f-*`) and 10 comment-thread pages (`t-*`).
  - Form pages: restaurant ordering, sign-in and sign-up pages (focus only), newsletter and contact forms, airline, hotel and rental search, store locators, carts a URL opens.
  - Thread pages: Reddit through its signed-out pages, Lobsters, Slashdot, MetaFilter, Tildes, DEV, Guardian comments.
- **`AURA_GATE=1`:** every detector in every state, with shorter waits.
  - Seed `results.jsonl` with an earlier run's `off:none` rows to rerun only the themed modes. The deep-page pins come with them.
  - Triage element by element against theming off. Every gate flag needs a rerun before it counts.
- **Second pass (Dec 23):**
  - Each state flag carries `inl`, the depth of an inline `!important` color on the failing text (-1 for none, 0 for the text itself), and `by`, the element painting the fill (`[inline]` when its fill is inline). Read these before choosing a fix.
  - Field checks skip what already fails before the focus, as forced states skip rest failures.
  - The text color read is the text fill unless its alpha is under 0.3. A regex on `, 0)` had read black fills as transparent.
  - Text over text reads a linear gradient's color at the hit point, for the four axis directions, instead of its stops' average. Gradient elements aren't cached by element.

## Session 24 additions (BL-3, themes)
- **`shape.js`** (corpus `shape` per state, except `flick`): each visible control on screen (a button, a link with a box, `[role=button]`, a submit input, a `summary`, or a clickable rounded box with a fill) is sampled in three rings of screenshot pixels: just inside its edges (away from the label), on its edge, and just outside it (top and bottom only for a wide control, whose ends can touch its sheet's edge). A control has a shape when its inside stands apart from its outside (CIE76 ΔE ≥ 5) or its edge does (≥ 8). Controls are matched with theming off by tag, id, classes, label and order, in the same state:
  - **lost (fill):** theming off its fill stood apart, theming on it has no shape;
  - **lost (outline):** theming off only a border showed, theming on none does;
  - **chromatic → neutral:** a fill with LCh chroma ≥ 30 shows under 10 (listed, not gated: neutral states and Aura's state shade are by design).
  - `node corpus.js --table <dir>` prints the shape table after the others. Proven on `fixture-brand-cta`: S23 flags the Checkout pill (lost fill, chromatic → neutral) and the "Add items" pill (lost outline); S24 0.
  - The pixel detectors share one screenshot per state (a heavy page's screenshot takes seconds: CNN 5 s).
- **`AURA_NO_STATES=1`:** the corpus skips the forced-state detector (the slow part); run it on flagged sites afterwards.
- **Second-origin sheets:** a fixture can link `https://cdn.fixture-sheets.test/<name>.css`, served from `fixtures/` with no CORS header, so CSSOM can't read it (Toast's CloudFront sheets). `fixture-brand-cta` uses it.
- **`states.js`** reads colors in other functions (`oklch()` from a state rule's `color-mix(in oklch, …)`) through a canvas; they had read as no fill.
- **`presets.js`:** every preset in `src/constants/presetThemes.js` (or `--ids`) on five live pages, dark and light schemes: small screenshots, text and control contrast, see-through layers; `sheet.html` shows them side by side.
- **`sidebyside.js`:** Google's sign-in page in its native dark and light themes next to Wikipedia, a news site and a shop under Dark Mode and Light Mode (Google Search answers automated browsers with a captcha).
- **Theme tokens:** a harness theme may carry `visited` and `muted` (optional, as the app's presets do).

## Flashes, speed and fixture A/B (Session 26)
- **`flash.js`** counts color flashes from pixels. Every frame the compositor paints is captured from the navigation on (CDP screencast) and cut into 32 px cells; each cell's color is the mode of its pixels, and its history a list of segments (a new one past ΔE 8). Per page and navigation: interim cells and frames (a color between a cell's first and last), flip-backs, unthemed first frames, time to the final colors, and the cells that are interim only with Aura (same round, theming off), each with its sequence.
  ```
  node flash.js --sites cnn,snapshot-google-phone-dark --engines off,s25=<Resources dir>,new
                [--themes dark,light,purple] [--scheme dark] [--net fast3g|slow3g|none] [--cpu 4]
                [--navs load,reload,nav,back] [--rounds 2] [--secs 20]
                [--chunks 4 --gap 1500] [--storage-ms 300] [--watch <selector>] [--keep-frames]
  node flash.js --table out/<dir>
  node flash.js --cells out/<dir>:<site>:<nav>:<engine>:<theme>[:<round>]
  ```
  Snapshots and fixtures are streamed from a local HTTPS server (self-signed, `out/.stream-cert`) in `--chunks` parts `--gap` ms apart, through `route.continue({ url })`, so the page keeps its real origin; a fixture can mark its own cuts with `<!--aura-chunk-->`. Live loads vary a lot from load to load (consent dialogs, ads, carousels): use streamed snapshots for A/B and two or more rounds. Fixtures: `fixture-flash-parse` (FL-1), `fixture-flash-transition` (FL-2, with `--storage-ms 300`).
- **`speed.js`**: S22's speed method. Interleaved rounds, 4x CPU, iPhone 15 Pro: Aura ms to load + 5 s, longest Aura task, FCP, longest frame gap, full passes (rooted at `<html>`). `node speed.js --sites nfl,cnn --engines off,s24b=<dir>,new --rounds 3`; `--table out/<dir>`.
- **`abcheck.js`**: two run.js outputs side by side on the quality gates (fixture checks, layout Δ, low-contrast text, controls, icons, slabs): `node abcheck.js out/A out/B`.
