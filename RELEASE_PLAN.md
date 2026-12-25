# Aura — Release Plan (ship by Nov 23, 2026)
Status legend: [ ] todo · [x] done · [~] partial. Update at the end of every session.
Workflow (from Nov 4): you say "continue with Session N" → I read this file, measure with `tools/harness` before and after the fix, update this file, and give you a short on-phone visual check list. The on-device HUD (auraDebug.js) stays in Debug builds for spot checks, but no session depends on it.
Repo: `~/Developer/Aura` is the only copy (the iCloud Desktop copy was retired Oct 24).

## Root causes found in Session 1 (summary — full evidence in "Root-cause details" at the end of this file)
1. **Input lag** — each mutation batch re-runs ~15 passes over the page. Scope usually collapses to `<html>` (common ancestor of unrelated + Aura's own style mutations). Several passes are O(n²) (`textContent` / `querySelectorAll('a[href]')` per element). Some passes mutate every run, re-triggering themselves. The scroll handler does full unsliced walks. On Google, `body:has()` CSS and observers rewrite every element of the AI answer card per mutation.
2. **Load flash** — everything but the html/body shield waits on async `storage.local.get` (read twice). Safari injects `document_start` scripts late with Preload Top Hit / cold extension. Cold-cache fallback takes 100 ms + a native round trip. The shield is hard-coded dark (wrong for light themes). background.js may rewrite storage every 5 s (unstable key order).
3. **Google parity** — the universal transparency rule strips Google's surfaces and ~600 lines of JS rebuild them. Decision: fix the lag sources first. Token mode (Google uses ~58 `:root` color variables) is a fallback only.
4. **Reddit sticky bars** — the sticky repaint is skipped (likely the child-coverage < 0.5 rule or shadow DOM). The existing selector is an unverified guess; get the real one via the debug inspector.
5. **Light buttons** — the `color: revert` rule reverts to *UA* colors (light under forced dark scheme). The contrast safety net never runs in shadow DOM, ignores background-image, and skips gradient buttons.
6. **Wikipedia drawer** — `#mw-mf-page-left` is fixed and ≥75% vw → treated as a "covering sheet". Once `.donate-banner` renders, it qualifies as the "inner card", so the drawer gets inline `transparent !important` and is never repainted (`visitStickyElement` scrim branch; same in `visitOverlayModalWalk`).
7. **Light themes** — dark shield, `--aura-border` is white-alpha, several fills assume dark.
8. **Layers & overlays: geometry guessing instead of authored paint** (added Oct 23; covers #4, #6, and Airbnb) — the universal rule strips every layout background before any JS runs, so the sticky/overlay passes can't see whether the original was opaque. They guess from geometry (child coverage, covering-sheet size, "inner card" shape). See "8. Layers & overlays" in Root-cause details.

## Baseline results (on device, Oct 23)
- **Approximate.** Until Oct 24 the app was built from `~/Developer/Aura` while edits went to the Desktop copy, so these results came from `b74bc54` + the Oct 7 edits, not `0d47537`. The Oct 7 edits are in `git stash@{0}` and `~/Developer/Aura-oct7-uncommitted.patch`; not applied.
- Wikipedia sidebar still turns transparent (expected; now fixed by the Session 4 layer engine).
- Input lag on Reddit and Google AI Overview: noticeable but not severe. Still a priority.
- Airbnb (new, not seen before; unclear when it appeared):
  1. Login: the cookie popup renders as a centered box that looks cut off. Only the text column is opaque, and the login form shows at the card's edges.
  2. Explore: the header touches the search bar, and page content shows through the header/search bar while scrolling.
  3. The bottom tab bar is transparent.
- All three Airbnb bugs trace to root cause #8, not to Airbnb-specific code.

## Nov 5 phone findings (after Session 4)
DOM read live in Chrome where noted. "Pre-S4" means the screenshot was taken before the Session 4 build.
- **Bearbottom "Find my size"** (pre-S4): the page's color swatches show through the panel.
  - DOM: `.ff-backdrop` (role-less, fixed, z-index 100000, `rgba(0,0,0,.55)`) contains `.ff-modal` (`[role=dialog][aria-modal]`, white, full width × 76% of the height).
  - The old covering-sheet "scrim" path cleared both. **Fixed by Session 4**; B-2 passed on the phone Nov 5.
- **Airbnb category chips** (on the S4 build): a square theme-colored box around each emoji.
  - DOM: the emoji `<video>` sits in a transparent 28×28 `position:absolute` span inside a clickable `a[role=tab]`. `isLikelyFloatingIconControl` matches it, so `visitFloatingIconControlElement` paints `--aura-overlay`.
  - A remaining paint-by-shape pass. **Fixed in 5B**; A-4 passed on the phone Nov 5.
- **Bearbottom chat launcher** (pre-S4): a square box around a round button. Same category. **Fixed in 5B**; passed on the phone Nov 5.
- **Wikipedia "Banner logo"**: a bordered alt-text box where the banner image should be. Not reproduced in 5B; W-4 passed on the phone Nov 5.
- **Walmart "Spanish/Español now available" tooltip** (pre-S4): transparent body over the order timeline.
  - A non-ARIA, absolutely positioned popover; no pass handled that shape. **Fixed in 5B**; X-6 passed on the phone Nov 5.
- **Walmart "See more shipping activity" and "Give feedback"** (pre-S4): a full-width white `<button>` strip and a white button with light text. Buttons. **Fixed in Session 6** (harness); phone check pending (X-6).
- **Google Forms checkboxes** (pre-S4): `div[role=checkbox|radio]` show their state through the box's background, which the universal rule strips. Unchecked boxes show white; a checked box blends into the background. **Fixed in Session 6** (harness, `fixture-forms`); phone check pending (F-1).
- **Google Forms "Autosave your work" dialog** (pre-S4): only the top of the card is painted, and the text overlaps the form.
  - Same "inner card" path Session 4 replaced. **Expected fixed**; re-check (F-1).
  - `docs.google.com` matched `isGoogleHost()` and the google.com SITE_FIXES. **Scoped away in Session 6.**

## Nov 13 phone findings (Session 6 build)
Your build of the uncommitted Session 6 tree, dark + light. Screenshots: `~/Downloads/IMG_0666…0675.PNG` (this build) and `IMG_0648…0658.PNG` (older builds, casual, last week).
- **Passed:**
  - Load-1/2: no unthemed frame, text colors right in the first frame.
  - Load-3: the bottom strip and toolbar switch to the new theme right away, so (a) is fixed.
  - F-1 Google Forms; B-1 / X-6 buttons.
  - AI Mode typing: input lag very low; the send and attach buttons are visible.
  - Regression rows all fine: Type-1, R-1/R-2, W-1..W-3, A-1..A-4, B-2, X-1..X-3.
  - urbanplates.com: works well overall.
- **Not passed / new** (fix by category; TEST_SITES row in brackets):
  1. **AI Mode composer text field transparent** [G-5, Type-2] (IMG_0675, 0674): answer text shows through the field; typed text and buttons are fine. The AI Mode sticky top bar (G logo + chevron) is also transparent, with text scrolling under it, and the fixed band under the composer is dark gray instead of the theme color.
  2. **Google "Keep things dark while you browse" bottom sheet transparent** over the results and AI Overview [G-4] (IMG_0666).
  3. **wikipedia.org portal fundraising banner transparent** (light theme): banner text over the language list; the WIKIPEDIA wordmark looks white on the light background [W-5] (IMG_0669).
  4. **R-3 "Save Draft?" sheet:** themed and readable, but the backdrop is solid theme color instead of a dimmed scrim. Discard is dark and Save blends into the theme; both should keep a fill that stands apart from the sheet, as with Aura off. [R-3, criteria updated]
  5. **Amazon product photos nearly black** on a dark theme [B-3] (IMG_0672 vs Aura off 0673). Likely cause: `mix-blend-mode: multiply` images over a tile that is now dark.
  6. **Reddit black squares at the "N more replies" thread connectors**, light and brown themes [R-4] (IMG_0668, 0667). Not known when they first appeared.
  7. **github.com (Aura on): Safari's status bar and toolbar stay white** while the page and menu are dark [X-7] (IMG_0670, 0671).
  8. **Floating-label inputs** [F-2] (urbanplates checkout; also seen on other sites). Before this build the label text sat on the input's top border line; now a small white box sits over the label and reaches into the border. Likely shape: a label whose authored background masks the border line, now kept as authored white. Item 6 may be the same category (an element that paints its container's color to hide a line). The "text shifted down" you saw on other sites before this build is most likely this shape.
  9. **X-4 and X-5: decided Nov 13, fix both** (see "Found, not fixed" in Session 6).
- **Older-build screenshots, not confirmed on this build** ("look a little different" now): go on the next phone check, not fixed blind.
  - Walmart menu: white "Language" / "Country" rows with light text (IMG_0650).
  - Airbnb: white search pill and chips with low-contrast text, white edge fade on the category row (IMG_0648).
  - Urban Plates: sticky "Beverages" bar, checkout panel and cookie banner transparent (IMG_0656, 0657, 0655).

## Nov 14 phone findings (Session 7 build)
Your build of the uncommitted Session 7 tree, dark + light. Screenshots: `~/Downloads/IMG_0677…0694.PNG`.
- **Passed, no regressions seen:** R-4 Reddit squares, B-3 Amazon photos, X-5 native Dark Mode ("working quite well"), X-4, Airbnb search pill, all regression rows.
- **Not seen:** G-4 and W-5 (you weren't sure where to look; TEST_SITES now says when they appear).
- **Still failing / new** (fix by category; TEST_SITES row in brackets):
  1. **AI Mode composer field still transparent** [G-5] (IMG_0683, 0682, 0684). The Session 7 fixture guessed the shape wrong (composer inside `#rso`); needs the real DOM.
  2. **No tint behind the expanded composer** [G-7] (Aura off: IMG_0686, 0685). With Aura off the page behind an expanded composer is dimmed, which tells you to tap out of it; themed, there's no dimming. Hypothesis: a black full-screen layer dimmed with CSS `opacity`: its fill reads as opaque black, the overlay rule paints it `--aura-overlay` (= theme bg), and at reduced opacity over a theme page it's invisible. `readAuthoredPaint` doesn't read `opacity`.
  3. **AI Overview "Show more"** [G-6] (themed IMG_0687 vs Aura off IMG_0688): the collapsed text should fade into the background behind an opaque button; themed, the text runs under a see-through button. Likely the expander/fade marks (`markGoogleAiOverview`, `GOOGLE_AI_EXPANDER_SELECTOR`) no longer match. **The most important item.**
  4. **White edge fades** [X-8], dark themes: GitHub carousel rows (IMG_0677; Aura off 0678), Airbnb "Inspiration" category row (IMG_0681), WebMD tab row's right edge (IMG_0690, 0691). Gradient overlays (an element or `::before`/`::after`) outside fixed/sticky roots, so 7-1's gradient repaint never runs on them.
  5. **Light buttons/chips with light text** [X-9]: Reddit "Save Draft?" Save is white with light theme text (IMG_0689); Airbnb category chips are white pills with link-colored text (IMG_0681). You suspect more sites. Causes to check: `H.effectiveBackground` ignores background-image (gradient pills); button text in nested shadow roots/slots that `settleButtons` doesn't reach.
  6. **F-2 still failing on dark:** Urban Plates' focused First Name label is a white box (IMG_0680; light theme fine, IMG_0679). Likely `:focus-within` CSS gives it the white fill and moves it with no DOM mutation, so no pass re-evaluates it (no focus listener exists).
  7. **WebMD hero unreadable** [X-10] (IMG_0691, 0693, 0694; Aura off IMG_0692): a light decorative background image is kept and the text is themed light. **Decided Nov 14: drop decorative background images on large text sections and theme the section; keep photos and give their text a dark scrim.**
  8. **Safari tint:** X-7 GitHub status bar/toolbar still keep site colors. New [Load-4]: theme off → reload → theme on live, the bottom bar stays white until a reload (WebMD, IMG_0693).
  9. **Urban Plates "Beverages" sticky bar still see-through** [U-1]; **Walmart "switch to another country" popup transparent** [X-11].
  10. **Walmart ☰ menu flash** [X-11]: opening/closing the menu briefly flashes the top bar and the menu before it settles. Likely the debounced pass painting after the class toggle.
- **Decided Nov 14, changed Nov 15:** no HAR recording or HUD inspects (the Debug/WebKit steps aren't practical). Session 8 reads the live DOM through Claude in Chrome instead, and builds fixtures from that and the screenshots.

## Nov 16 phone findings (Session 8 build)
Your build of the uncommitted Session 8 tree, dark (incl. a green and a gray preset) + light. Screenshots: `~/Downloads/IMG_0702…0709.PNG`.
- **Passed:** Google AI Mode (G-5 composer, G-7 tint, Type-2: "fully ready"), the AI Overview in general, X-8 fades, X-10 WebMD, X-11 ☰ menu flash, X-9 Airbnb chips, and every other row not listed below. Typing on Google and Reddit: at most very slight lag ("might be placebo").
- **Still failing / new** (TEST_SITES row in brackets):
  1. **Google "Show more" still see-through** [G-6] (IMG_0709, the "uc davis" entity panel): text runs under a see-through button with no fade, and text below the button shows through too. Now on every search tested, though the correct fade was seen a couple of times. Session 8's fix came from desktop Chrome's DOM; the phone's markup (or timing) differs.
  2. **Reddit "Save Draft?" Save** [X-9/R-3] (IMG_0708): near-white fill, white text (invisible); Discard fine. Likely: the button sits in a nested shadow root, which since 8-2 gets only the sheet copy, so `settleButtons` never reaches it.
  3. **Urban Plates focused label still a white box** [F-2] (IMG_0706 "First Name", IMG_0703 "Search by city or zip"): white text on white, dark theme. Session 8's focusin path doesn't take on the real page.
  4. **Urban Plates sticky bars see-through** [U-1] (IMG_0704: the "Plates" category bar over "Chicken Tender Plate"; the top header area in IMG_0703/0706).
  5. **Urban Plates popups transparent** [F-3, new]: "No suggested addresses found" dropdown with the restaurant list showing through (IMG_0703); the "Enter First Name, Last Name, Email, Phone" validation bar over "Guest Checkout" (IMG_0705). Also thin white vertical lines up the card's edges (IMG_0705/0706).
  6. **Walmart "Spanish / Español" popup see-through** [X-12, new] (IMG_0707), over "How do you want your items?". Same family as the country popup (8-7).
  7. **Airbnb photo pills see-through** [A-5, new] (IMG_0702): "Guest favorite" and "Prices include all fees" on listing photos. Known since Session 6 (divs, stripped).
  8. **Original-color flash on load** [Load-1]: sometimes, repeat visits too, Airbnb especially. The per-site theme cache (Session 6) should theme the first frame, so: a cache miss, Safari injecting after first paint, or site CSS beating the cached sheet briefly.
  9. **White flashes over buttons/text on dark themes** [Load-5, new]: during load, when new content appears, and on tap / opening menus. Likely the site's own CSS transitions animating from the authored white to Aura's paint (sheet apply, the site's class toggles, JS writes not snapped) and surfaces only Aura's JS paints, which wait for the debounced pass. Needs a per-frame background metric before fixing.
- **Decided Nov 16:** (1) contrast pass inside shadow roots: yes, if Reddit/hydration typing holds; (2) keep the blended-button change; (3) U-1 and the popups in Session 8b.

## Nov 19 phone findings (Session 8c build)
Your build of the uncommitted 8c tree, iOS in dark mode; green theme on Google, Reddit and Walmart, black theme on Gmail. Screenshots: `~/Downloads/IMG_0728…0731` (first pass) and `IMG_0739…0748` (second pass). The numbers below are the files as saved (the second pass's numbering in the hand-off was shifted).
- **Passed:** G-6 "Show more" (the Safari gradient-stop cause confirmed); F-2 Urban Plates field labels; lag better (Airbnb and the earlier sites).
- **Still failing / new** (fix by category; TEST_SITES row in brackets):

| Row | Site | What the phone shows | Screenshot |
|---|---|---|---|
| R-4 | Reddit post | Black squares at the "N more replies" thread-connector corners, and at the "+" expand nodes. You asked what kind of element this is and which other sites it would hit. | 0741 (+ 0728, 0730, 0731) |
| X-12 | Walmart home | "Spanish / Español now available!" popover is transparent: its text overlaps "How do you want your items?"; the arrow is a dark-blue diamond. | 0742 |
| X-11 | Walmart ☰ menu | While the drawer opens, the "English" row and the "language and currency" pill flash white (light text on white). | 0743 |
| GM-1 (new) | Gmail mobile web | Light buttons on the dark theme: the arrow-shaped "Primary" back button (white, text nearly invisible) and the account selector at the top of the menu. | 0747, 0745 |
| GM-2 (new) | Gmail menu | A light strip at the bottom of the menu, holding a second white account selector. | 0746, 0745 |
| GM-3 (new) | Gmail, opened email | With Details expanded, the "To:" value is invisible on the black theme. | 0748 |
| GM-4 (new) | Gmail | The sticky header (app banner + toolbar) is sometimes transparent: the list or menu scrolls visibly under it. Not known how often or why. | 0744, 0746 |
| G-8 (new, low) | Google AI Mode | With the composer focused, the strip below it (the "uc davis" search-pill bar) is dark gray, not the theme. The dim tint over the page is right. You are happy with AI Mode overall: fix only if low-risk. | 0739 (focused) vs 0740 (unfocused, fine) |

- ~~**Two ab4 regressions** (Session 8c A/B) to explain before committing 8c: fixture-hydration Aura ms ~2×, fixture-walmart-menu light 100 ms dark text.~~ Explained in 8d (debounce backoff; Walmart's own color fade).
- **Deadline:** Session 9 (release) Nov 21–22, deadline Nov 23. If Gmail runs long, it goes on a v1.0.1 list instead of blocking the release (your call).

## Nov 18 phone findings (Session 8b build)
Your build of the uncommitted 8b tree (committed at the start of 8c as `00a063a`). Screenshots: `~/Downloads/IMG_0710…0726.PNG`; 0710–0712 and 0717/0718 (gray theme) were taken before the 8b build.
- **Passed:** Urban Plates sticky headers (U-1).
- **Still failing / new** (TEST_SITES row in brackets):
  1. **Google "Show more" a big regression** [G-6]: a white fade and a white bar under the button (IMG_0719, AI Overview), or a gray band over the text and a dark bar (IMG_0725, entity panel). Target: Google's own dark mode (IMG_0726), the text fading into the page color.
  2. **Labels in outlined fields** [F-4, new; F-2]: the outline runs through the label on accounts.google.com ("Email or phone", "Enter your password": IMG_0720, 0721); a white box behind the label at Urban Plates checkout ("First Name": IMG_0723).
  3. **Walmart ☰ menu** [X-11]: white bars still flash over the text when it opens.
  4. **Text stays black for 2–3 s** [Load-6, new] on content-heavy sites (airbnb.com) on dark themes.
  5. **Reddit "Save Draft?" Save** [X-9/R-3] (IMG_0722): light text on a light button.
  6. **Airbnb "Guest favorite" pills** [A-5] (IMG_0724).
  7. Before 8b, gray theme: white scroll-edge fades on a table (registrar.ucdavis.edu, IMG_0710) [X-14]; light-yellow header bars with white text (appointments.ucdavis.edu, IMG_0711/0712) [X-13]; see-through header (sky.shiiyu.moe, IMG_0717/0718) [X-15].
- **Asked for:** fix G-6 and both label shapes; then a self-directed audit of the whole engine with the emphasis on lag and delay.

## Dec 13 phone findings (S17 build; screenshots IMG_0918–0931 in ~/Downloads, a dark green preset unless noted)
- **The priority changed: theme everything** (user, Dec 13). S17 kept too many of the sites' own colors. A site's color stays only where theming it would break the page: a covering layer would be see-through, text or an icon couldn't be read, or a hue carries meaning the theme can't show otherwise (Wordle's green and yellow, status reds and greens, charts, logos, photos). Gray, near-black and other neutral fills are always themed, even when they mark a state. Neutral fills that mark different states get distinct theme shades in the same light-to-dark order. The same element in the same state looks the same every time. Wordle looked better in S16; the aim is S16's look plus the hues. Per-site rules are allowed if necessary, but a general fix comes first (user, Dec 13).
- **WD-4 Wordle's ☰ menu is see-through (IMG_0927). The worst finding.** The NYT Games drawer's promo ("Year in Games Lookback"), "NEWS" and the game links are drawn straight over the board and keyboard, with no fill.
- **WD-5 Wordle's "Not in word list" toast is see-through (IMG_0928, 0929).** Its text sits directly on the first row's tiles; its fill was stripped.
- **AMZ-7 Amazon's first screen is slow to theme (IMG_0918 → 0919).** After load, text keeps Amazon's own dark color on the themed dark cards for about 2 s, then themes. After that, scrolling and new content theme in time. Text must come first. Open question: did S16 have this too? (S17 added the meaning, icon and backstop work and +15 % load time.)
  - Minor, same pages: the green "Arrives before Christmas" turns white once themed. Text whose color shows a status should keep its hue at a readable lightness.
- **WD-3 Wordle's colors are over-kept and inconsistent (IMG_0926, 0929–0931).**
  - Keyboard keys keep the site's light gray (`#818384`, unused) and dark gray (used, absent) instead of theme shades.
  - In a typed, not yet submitted row, one tile sometimes gets a lighter fill and the others don't: the middle W in IMG_0931, the fourth tile "G" in IMG_0929; the same WWWWW row has none filled in IMG_0930. Likely decided mid "pop" animation, or from a sibling difference on a value that's there only for a moment.
  - Submitted tiles are right (green and yellow show, absent tiles themed): keep that.
- **WD-2 Wordle's header boxes stay near-black (IMG_0926):** the ☰ box and the hint / stats / help / settings box. Carried from Dec 11. Theme them.
- **RD-1 Reddit "bubbles" (IMG_0920, 0922, 0923).** Lighter circles behind some vote up/down arrows and not others; they vary between posts and between loads. The user doesn't remember them before S17 (not sure). Suspects: S17's meaning step (vote buttons carry `aria-pressed`, added to the observer filter and to state detection), the "buttons standing apart stay apart" rule, the backstop. Reddit blocks Playwright.
- **OAS-1 UC Davis OASIS (signed-in student portal; IMG_0925 theming off, 0924 themed).** The "Totals" panel header keeps its light blue gradient while its text is recolored light: unreadable. The nav tabs keep their light yellow tab images with salmon text: low contrast. The class: light decorative image or gradient fills kept under recolored text. **The screenshots show personal records: never record their content (names, IDs, courses, grades) anywhere. Model the shape only.**

## Dec 11 phone findings (S15 or S16 build, the user isn't sure which; screenshots IMG_0880–0881 and IMG_0891–0894 in ~/Downloads, a dark preset)
- **Deadline moved one week, to Dec 18** (user, Dec 11: finals). The user can't build until they're off the airport hotspot.
- **WD-1 nytimes.com Wordle: the guessed rows lose their colors (IMG_0880; 0881 is the expected look, probably with theming off: confirm).** On the dark gray preset, the three guessed rows show bare letters on the page background with no tile fills. The gray "absent", yellow "present" and green "correct" are gone, so the game can't be played. The on-screen keyboard keeps its colors (keys are `<button>`s, which take the button path). User: "a more unique issue which should be treated as an engine-wide fix and not specific to wordle".
  - Lead from the code (Dec 11 read, unverified live): tiles are `<div>`s, so the static sheet strips their fill (`layoutTags` → `background-color: transparent !important`). The path that wins an authored fill back, `H.isLikelyAuthoredSurfaceInfo`, refuses any element with a sibling of the same class (`hasSiblingWithSameClass`, themeHeuristics.js ~1389). Every tile in a row shares its class, so none is restored. The tiles' state also arrives late: `data-state` flips mid flip-animation after each guess, and from localStorage at load.
  - The class: **color that carries information** is erased. That covers game tiles, status and score badges, calendar or heatmap cells, carousel dots, chart legends, tags and rating bars. These are often repeated siblings, often small, often chromatic, and often switched by state attributes.
- **WD-2 same page, header (IMG_0880):** the ☰ box and the hint / stats / help / settings group show as near-black rectangles (Wordle's own fill) on the theme header. That's the site's own colors on a themed bar. "Subscribe" turned theme-link blue with no pill. Minor next to WD-1.
- **RMP-1 ratemyprofessors.com home: the school / professor search dropdown is see-through (IMG_0891, 0892).** While typing, the suggestion list ("University of California Davis · Davis, CA · Go to school page", …) is drawn with no fill over the hero photo and the page under it. It overlaps "I'd like to look up a professor by name", "I want to find a professor at a different school" and "Advertisement". Text over text, unreadable. It's the S16 rule ("a layer that covers content is never see-through"), in a dropdown that appears **while typing**.
  - Leads (code read, unverified): passes and the LT-1 queue wait while typing (`TYPING_WINDOW_MS` 600 ms). The C5b field-popup path (`preDecideFieldPopups`) scans the field's `form` / `role=search` / `combobox` wrapper and its `aria-controls` / `aria-owns` once per focus, ≤ 200 nodes. It nominates only `absolute` / `fixed` boxes with a z-index whose authored paint is opaque at focus. A list mounted after focus, outside that wrapper, with `z-index: auto`, or painted on an inner element is missed.
- **RMP-2 same site, "Add Rating" (IMG_0893): the course dropdown is see-through.** The options are drawn over the "This is an online course" checkbox and the rating cards below. Also the field's box runs off the right edge: check with theming off whether that's the site's own (a layout change by Aura would be a blocker).
- **RMP-3 same site, "Join the RMP family" sign-up modal (IMG_0894):**
  - The close X and the password eye are dark on the dark modal (C9 icon contrast; the third site after SW-3).
  - The carousel's next arrow is dark on a gray column (the arrow button's area painted as a lighter slab).
  - The carousel's dots show as one gray square under "Rate anonymously" (the indicator lost its dots: WD-1's class).
  - The modal itself is opaque (S16 class OK here).
- **The user's ask:** RMP/Wordle-style surprises shouldn't happen in front of users. Cover a much wider range of sites, and audit the engine, architecture and app for holes. No code changes this pass (Dec 11): findings and the Session 17 prompt only.

## Dec 11 audit: holes in the engine, architecture and testing (read-only; to verify in Session 17)
1. **Fail-unsafe by design.** At `document_start` the static sheet makes every `div, main, section, article, header, nav, aside, ul, ol, li, footer, figure, figcaption, table…td, th, form, fieldset, a` background transparent (content.js ~933). Every fill a page needs must be won back by one of many shape heuristics: layer roots, popovers, field popups, sticky bars, buttons, state controls, authored surfaces, drawer sheets, light slabs. A shape no heuristic recognizes is see-through (SW-1, LH-1/2, RMP-1/2) or loses meaning (WD-1, RMP-3 dots). Every phone blocker since Session 13 is this class: AM-6, PS-1, LT-1, SW-1, LH, RMP, WD. Adding shapes one at a time won't end it.
   - **Recommended direction:** an invariant backstop, not another shape. After each decision batch (and in the first frame for inserts), check what's on screen:
     - (a) a text box overlapping another text box with no opaque fill between them: give the covering layer a theme fill;
     - (b) an element whose authored fill was stripped while being chromatic, or differing from its same-class siblings: restore it (contrast-adjusted).
   - These are the harness detectors ("text over text", readability) moved into the engine, bounded by time and element budgets. Weigh it against the cost, and A/B it.
2. **Exclusions with collateral damage.** Each guard against over-painting quietly removes a whole class from restoration:
   - `hasSiblingWithSameClass` (repeated items: WD-1);
   - the minimum sizes (`AUTHORED_SURFACE_MIN_SIZE`, `POPOVER_MIN_*`, `NUB_MAX_SIZE`);
   - `BRIGHT_SKIP_TAGS`, `isInsideControl`, `isSearchChrome`, `isOverlayChrome` (SW-1 was this);
   - `z-index: auto`;
   - the "covering sheet" and "decoy" size cuts.
   Audit each one: what does it exclude, and is there a test that it doesn't exclude something meaningful?
3. **Timing gaps.**
   - Passes and the late-content queue wait while typing (600 ms window), and autocomplete appears exactly then (RMP-1).
   - Hard caps silently drop work past them (`FAST_FIXED_SCAN_MAX` 32, `FAST_FIXED_MAX_ROOTS` 8, `FAST_SURFACE_MAX` 160, `FIELD_POPUP_SCAN_MAX` 200 / `FIELD_POPUP_MAX` 4, `ADDED_CONTRAST_MAX` 8,000, `LAYER_MAX_NODES` 48, `MEDIA_SCAN_MAX` 6, …). What happens to the rest: queued, or dropped until the next full pass (seconds later on a big page)?
4. **State changes the observer can't see.**
   - The `attributeFilter` is `style, class, hidden, open, aria-expanded, aria-hidden, data-state, aria-checked, aria-selected`.
   - Missed: other `data-*` / `aria-*` attributes, an ancestor's change restyling descendants, `:hover` / `:focus-within` / `:checked` / `:has()` rules, stylesheet inserts or toggles (a site's own theme switch), media-query flips, and the CSS animations that set state mid-way (WD-1's flip).
   - Does a re-decision cover the element whose paint changed, or only the mutated node?
5. **Silent failure.** About 107 empty `catch (e) {}` blocks in content.js, and no error reporting from the phone. An exception mid-step skips the rest of that step for the page, with no trace (the debug HUD shows only what it measures).
6. **One 9,000-line content script with many overlapping passes and caches:** `layerRoots`, `layerPaints`, `fieldPopups`, `mediaLayers`, `hangingPopovers`, drawer sheets, button paints, fades, masks. The release / repaint interplay has caused regressions: PS-1's self-undo, CG-5's release, U-1 found only by the A/B. Each new path interacts with all the others.
7. **Testing that mostly re-checks old bugs.**
   - 61 offline pages, most of them fixtures built after a bug was found; Chromium only, with Safari differences emulated one at a time (custom properties in computed style, P3).
   - Detectors run at load and scroll states. They don't run in the states users reach by interacting: typing into search, opening selects and pickers, playing a game, opening carousels and accordions, logged-in app pages.
   - The live sweeps so far were small (10 sites).
   - Nothing measures broad coverage: which kinds of sites and components have ever been checked.
8. **Already-dark sites get the full strip and repaint** (Wordle in its own dark mode, IMG_0881). On a dark theme the visible gain is small and the risk is full. Option for the user, not a decision: a lighter touch (retint the page background and text, strip only light fills) when the authored page is already dark and the theme is dark. Ask before building.
9. **Content-blocker side effects.** Aura's Annoyances list blocks consent managers (`termly.io`), which changes page flows: the Sol popup appears only on the phone. The blocker list audit is still pending (S14 carry). Which rules can hide content, change script order, or break sign-in, checkout or captcha?
10. **Frames and embeds.** The manifest runs in all frames at `document_start`. Same-origin iframes get a themed style; ad frames are skipped. Cross-origin embeds (payment, captcha, maps, video, comment widgets) are themed independently or not at all, so they can come out inconsistent. Untested.
11. **Per-site code still exists:** `SITE_FIXES` (6 entries, e.g. google.com's `.gb_A`) and `getUniversalTransparencyExcludeNot(hostname)`. Class names change without notice. Check they're still needed and still match.
12. **App and extension side, never audited:**
    - background.js (307 lines);
    - theme storage and cache (old theme shown after a change, Load-3 / Load-4);
    - the theme resolver and split theme;
    - the Swift app (FocusFilter extension, content blocker reloads, App Group storage);
    - failure modes when storage is empty or corrupt, or the extension is disabled mid-page;
    - Private Browsing; pages restored from the back/forward cache (pageshow); prerendered pages (Preload Top Hit).

## Dec 1 phone findings (S15 build; screenshots IMG_0882–0889 in ~/Downloads, a dark gray preset unless noted)
- **Most of the Session 15 phone checklist looked good** (user, Dec 1; rows not itemized).
- **CG-5 ChatGPT ☰, still failing at the bottom** (IMG_0889, a navy dark preset): the header band is themed now, but the lower part of the drawer is not. From under "Log in" down through the "Chat" / gear row, a fade runs from the theme into ChatGPT's gray, and the bottom band stays gray. The emulated fixture (`fixture-chatgpt-bands`) passes, so it is missing whatever paints that fade and band on the phone. Lead, unverified: the fade is a gradient built from the drawer's color token, and the S15 fallback only repaints leaves whose flat `background-color` equals the drawer fill.
- **New: see-through popups, sheets and dialogs** (found paying rent; user: "issues like these really shouldn't be popping up on any website"):
  - **SW-1 solatwestvillage.com, "Get on the VIP List" popup on load (IMG_0882).** The popup has no fill. Its heading, email field, SUBMIT / NO THANKS and consent text are drawn straight over the hero photo; its own photo panel (the pool) sits on top of the page; its orange logo overlaps the announcement banner. No scrim. Before the popup (IMG_0883) the home page looks right.
  - **SW-2 same site, bottom bar (IMG_0883):** the CALL cell is see-through (the hero photo shows through it, blue "CALL" on the photo) while the APPLY NOW cell next to it is themed.
  - **SW-3 same site, ☰ menu (IMG_0884):** mostly right. The close X is dark navy on the dark menu, and the RESOURCES / RESIDENTS icons are dark on dark. The announcement banner stays the site's light-blue gradient with blue text (readable, but the site's own colors on a dark theme).
  - **LH-1 landmark.homebody.com (the resident services portal, signed in), "Local Services" (IMG_0886):** an address form (name, phone, address and unit fields, "Please enter a valid address", "Done") has no fill and is drawn over the page under it (greeting, savings and wallet line, a card-linking promo, a service provider card). Three layers of text blend together; nothing is readable.
  - **LH-2 same page, then "Thank you" / "Welcome!" dialogs (IMG_0885):** two dialogs, both without a fill, drawn over the address form and the page. A dim backdrop is there, but it covers only the middle of the screen (not the header). The dialog's "I agree" and "OK" are the only controls you can make out.
  - Not known yet: whether these look normal with theming off, and whether the content blocker matters (see the BB-1 lesson). Leads, unverified: the portal's bottom tab bar and "Done" header look like an Ionic app: `ion-modal` / `ion-alert` paint their panels inside shadow roots through `--background` / `--ion-background-color` custom properties. That would be both the shadow-root gap (deferred pseudo masks in shadow roots are the same family) and the Safari custom-property behavior found in CG-1b. The Sol popup may be a light panel cleared as a light surface without being recognized as a layer (late-inserted, positioned inside a fixed wrapper).
- **Personal data:** these screenshots show the user's name and account details. Docs and fixtures describe structure only.

## Nov 28 phone findings (S14 build; screenshots IMG_0868–0876 in ~/Downloads, a green dark preset unless noted)
- **LT-1 better.** "Loading/scrolling felt a lot better/good"; Airbnb looked good; "the late content thing seems like a win". No regressions noticed. The user will test it more.
- **AM-6 Amazon ☰ menu (new; it breaks the site, so it's a release blocker).**
  1. First open (IMG_0868): the menu takes a few seconds to load in. It starts transparent and looks wider: the drawer's text and its light gray section bars are drawn straight over the search page, with no fill under them.
  2. Loaded (0869): the drawer is themed. The X sits right of the drawer in a blue square (X-20).
  3. After tapping X (0870): an X stays on the page over the ☰, top left, with a blue box. **The menu can't be opened again.**
  - **Content blocker ruled out (user, Nov 28):** the stuck X still happens with the blocker off.
  - **Aura causes it (user, Nov 28):** with theming off the menu opens, closes and reopens normally.
  - Not known yet: whether S13 does the same (the Amazon menu was never phone-checked, X-20 "not checked yet").
  - Leads, unverified:
    - (a) The transparent first open may be S14's new light-surface step on added nodes (`brightAdded` → `visitBrightElement`). It may clear the late-built drawer's white canvas before the overlay/drawer logic gives it an opaque fill. S13 sent batches over 300 elements to the pass.
    - (b) The stuck X probably covers the ☰, which would explain why taps can't reopen the menu. Something keeps Amazon's close layer (`#hmenu-container` / `.hmenu-close-icon`, or the canvas background Aura themes as a scrim since S11) showing after Amazon hides it. Candidates: an inline style or mark that wins over Amazon's closed state, or a kept/re-shown layer from the revealed-layer and late-surface steps.
  - The section bars (light gray, full drawer width) are a light slab on the dark drawer: minor, same family as C12.
- **PS-1 PlayStation Support (new; first frames).** The "Account & Security" support page (playstation.com support, Account & Security tab).
  1. On load (IMG_0873): the hero is still PlayStation's bright blue-to-white gradient and the category cards are white, but their text already has the theme's pale color. Unreadable ("Account Recovery", "Login and password"). Safari's bottom bar is white.
  2. Then (0874): darker. The cards are a see-through gray and the hero is dimmed.
  3. Finally (0875): the settled, correct look. Dark green cards with readable text, dark hero, green toolbar.
  - Same rule as LT-1: text must never change before the fill it sits on. Either both change in the same frame, or the text waits.
  - Leads:
    - The sheet's text color applies at once, while the card fills and the hero gradient are decided later (a pass, or a wait for the site's background transition, which S13 added).
    - The gray middle step looks like a fill animating (the site's `transition` on the cards) or a two-step decision (cards first, gradient later).
- **CG-5 / CG-1b / CG-4 ChatGPT ☰, settled state (screenshots, not the recording).**
  - Dark theme (IMG_0871): the drawer's middle is themed. The header band (behind "ChatGPT" and search) and the bottom band (behind "Chat" and the gear, with a gradient fade above it) stay ChatGPT's dark gray. Safari's bottom bar is black while the page is green (CG-4).
  - Light theme (0876): the bottom band is dark gray under a fade from the cream theme, and the gear is invisible (dark on dark). "Log in" is a mid-gray button with white text, low. Safari's bottom bar is dark gray-brown (CG-4).
  - Aura off (0872): the drawer is a uniform `#212121`, and the toolbar is black and matches the page.
  - So on the phone the drawer's header and footer bands are still the site's color on both themes. Safari's toolbar follows the footer band (the bottom-most opaque paint). Chromium with P3 emulated themes those bands (S13, S14), so the phone takes a CSS path Chromium doesn't. Candidates: Safari-only branches (`@supports (-webkit-touch-callout: none)`, `-webkit-` gradients), `env(safe-area-inset-bottom)` sizes (0 in Chromium), `dvh`, `backdrop-filter`.
- **CG-3 ✅** "Chat" is a blue pill with white text on both the dark and light theme (0871, 0876).
- **Not reported this time:** SY-1 (Sony fields), AM-5 ("See options"), and the S13 untested list.

## Nov 27 phone findings (S13 + 13b build)
- **LT-1 late content (user: #1 priority).** On content-heavy pages, content that loads while scrolling shows the site's own dark text for 1–2 s before the theme takes over. Amazon search (IMG_0861 mid-load → 0862 themed), Airbnb explore. "Doesn't have that premium feel."
  - Likely cause, to verify: `contrastAddedNodes` gives up on a whole batch over 300 elements (`FAST_CONTRAST_MAX_ELEMENTS`), so a page of result cards waits for the 150 ms debounced pass and its sliced walks. `fastContrast` writes only on the bare theme background. `settleAddedButtons` caps at 24 and `settleAddedSurfaces` at 160.
  - The harness's text-settle metric (`AURA_HARNESS_TEXT`) and `fixture-late-text` measure load, not infinite scroll.
- **CG-5 / CG-1b ChatGPT drawer.** ☰ opens with ChatGPT's dark fade, flashes the theme color (IMG_0858, mid-slide), then the bottom band behind "Chat" and the gear goes back to dark gray with the gradient (0859). The S13 P3 fix doesn't hold on the phone, and a revert sits on top of it.
- **CG-4.** With the drawer open, Safari's bottom toolbar is darker than the theme. With Aura off it matches the page, so Aura causes it (themed scrim or the drawer's bottom band as Safari's tint source?).
- **AM-5.** Amazon "See options": a white button with pale mint text (IMG_0861/0862).
- **SY-1** (noted Nov 27): account.sony.com white `<select>`s with pale text (C12b).
- **Airbnb looks fine** (chips, photo pills, fade): only LT-1 remains there.

## Engine principles (Oct 23 — apply to every fix from here on)
- **Fixed/sticky layers** (headers, toolbars, tab bars, search bars, sidebars): if the original was opaque, the themed one is opaque, including after scroll, resize, and late-loading content. Decide from the **authored paint**, never from geometry.
- **Overlays** (modals, cookie/consent, dropdowns, drawers): backdrop and card are handled separately (dark translucent scrim kept, opaque card painted, transparent wrapper left alone). Never clipped.
- **Layout**: theming never changes spacing or size. Enforced by a jest test plus the HUD layout diff.
- Per-site overrides only for genuine exceptions confirmed with HUD inspect.

## Baseline
- [x] Uncommitted work reviewed in Session 1 and committed locally as the pre-release baseline (not pushed); extension jest tests green.
- Decisions:
  - Scheduler change approved.
  - Google: fix lag sources first; token mode only as fallback.
  - Cuts: niche passes, time-based rule, Native Dark Mode (only if no shipping UI exposes it).
  - Split themes are kept.

## Schedule (re-dated Nov 13: deadline moved to Nov 23; re-dated Dec 11 to Dec 18; re-dated Dec 15: upload Dec 22, see "Plan after the Dec 15 phone check"; re-planned Dec 16, see "Plan after the Dec 16 phone check"; Dec 17 blockers, see "Plan after the Dec 17 phone check"; Dec 22 blockers, release moves to S24, see "Plan after the Dec 22 phone findings"; Dec 23 BL-3 and themes, release moves to S25, see "Plan after the Dec 23 phone check")
| Session | Date | Scope |
|---|---|---|
| 2 | Oct 23 ✓ | Debug HUD + inspect + quick wins (committed Nov 4 as `57b516a`) |
| 3 | Nov 4 ✓ | Test harness + input lag |
| 4 | Nov 4–5 ✓ | **Layer & overlay engine**: absorbs the old Session 6 Wikipedia/Reddit items (code + harness done; on-device check pending) |
| 5 | Nov 5 ✓ | Small surfaces (5B) + load flash / light base (5A); phone check passed Nov 5; committed as `96f28c1` |
| 6 | Nov 5 ✓ (pulled forward from Nov 7) | Theme cache + old-theme back layer + late text colors + buttons/controls + Google AI lag; phone check Nov 13 mostly passed; committed as `05121ac` at the start of Session 7 |
| 7 | Nov 13 ✓ | Session 6 committed (`05121ac`); Nov 13 phone findings 1–9 incl. X-4 and X-5; phone check Nov 14 passed |
| 8 | Nov 15 ✓ | Nov 14 phone findings (Google AI first), live DOM read through Claude in Chrome; phone check Nov 16 (AI Mode passed); commit at the start of 8b |
| — | Nov 16 ✓ | Phone check of Session 8: Google AI Mode passed; G-6, X-9 Reddit, F-2 still failing; new popups/flash rows (see "Nov 16 phone findings") |
| 8b | Nov 17 ✓ (code + A/B; phone check next, then commit) | Commit Session 8; G-6 from phone-shaped DOM, Reddit Save (nested shadow), shadow-root contrast, Urban Plates (F-2, U-1, F-3), Walmart popups, Airbnb photo pills, white flashes, load flash |
| — | Nov 18 ✓ | Phone check of 8b: only U-1 passed; G-6 a regression; labels, Walmart menu, Load-6 (see "Nov 18 phone findings") |
| 8c | Nov 18–19 (code + A/B; phone check next, then commit) | Commit 8b; dark-scheme harness and snapshots; G-6 under Google's dark CSS and Safari's gradient forms; label masks (F-4, F-2); lag audit (Load-6) |
| — | Nov 19 ✓ | Partial phone check of 8c: G-6 passed, lag better, R-4 failing |
| — | Nov 19 ✓ | Second phone check of 8c: F-2 passed; R-4, X-11, X-12 still failing; new Gmail rows GM-1…GM-4 and G-8 (see "Nov 19 phone findings") |
| 8d | Nov 19 ✓, committed Nov 20 | ab4 regressions explained, 8c committed (`32e79a8`); X-12 inline var() fills + pseudo arrows; X-11 buttons settled before the next frame; R-4 pseudo-element masks; Gmail and G-8 deferred to v1.0.1 |
| — | Nov 20 ✓ | Phone check of 8d: all passed (R-4, X-11, X-12, Airbnb Accept all, regression sweep: Google AI Mode, Airbnb, Wikipedia, GitHub, Urban Plates, F-2/F-4) |
| 9 | Nov 21–22 | Regression + App Store submission |
| — | Nov 23 | Deadline (moved: Dec 18, then Dec 22) |
| 20 | Dec 15–16 ✓ | AMZ-9, AMZ-8, SCR-2, PERF-1 (see "Session 20 prompt"); committed `a954055`; phone check Dec 16 passed; new Load-7 (SEL-1, Type-4 also happen with theming off) |
| 21 | Dec 16 ✓ | PERF-2 (3 fixes, committed `8426d3e` as Session 21a) and the site sweep (330 sites, 274 reached; 8 theming and 5 performance clusters ranked for S22). 10-site phone spot check after. |
| — | Dec 17 ✓ | Phone check of S21: load, smoothness, typing and most spot-check sites passed; blockers SM-1 (smudged text) and SEE-1 (see-through menu); TB-1, AMZ-10, FAN-1, SOFI-1, NFL slower (see "Plan after the Dec 17 phone check") |
| 22 | Dec 17–18 ✓ | SM-1 and SEE-1 fixed in the engine; 333-site rerun: 0 Aura-caused text over text and see-through layers (every flag rerun with theming off). TB-1, AMZ-10, FAN-1, SWP-6, SWP-7, SOFI-1 (override); P-2, P-3 (P-1 dropped). Full fixture A/B vs S21: layout Δ 0, detectors not up. Phone check after (see TEST_SITES "Phone check after Session 22") |
| — | Dec 19–22 ✓ | Partial phone check of S22 (what was tested looked good; the rest moves to after S23). Real-use blockers BL-1 (a focused field turns white, typed text invisible; Toast checkout) and RD-2 (Reddit blocks in the community's own color), plus BL-2 and R-6 (see "Plan after the Dec 22 phone findings") |
| 23 | Dec 22–23 ✓ | BL-1, RD-2, R-6 fixed in the engine (fixtures fail on S22, pass now); BL-2 covered, not reproduced. New coverage: state and site-color detectors, deep pages, 53 form and 10 thread pages, the dark scheme on every run. Second pass (Dec 23): Aura's text colors became rules that state rules outrank, component variables resolved, borders and pale tints themed on both presets, first-screen site colors. Gate (dark / light), first pass → second pass: state failures 40 / 60 → 20 / 21 (forced combinations, a rule cap, late elements), site colors 34 / 29 → 24 / 13 (mostly kept by design), text over text 3 / 10 → 3 / 4, see-through 3 / 1 (unproven). Fixture A/B vs S22: checks better or equal, layout Δ 0; speed at or below S23's first pass. Committed Dec 23 on the user's word (the gate isn't zero; each leftover is listed). Phone check Dec 23: looks good so far; BL-3 (see "Dec 23 phone findings") (see TEST_SITES "Phone check after Session 23") |
| — | Dec 23 ✓ | Partial phone check of S23: "looks pretty good"; CNN and NFL no different from Aura off. New BL-3 (Toast cart's orange Checkout pill painted over, no shape) and the theme goal: Dark Mode and Light Mode to match Google's, many more presets (see "Plan after the Dec 23 phone check") |
| 24 | Dec 23 ✓ | BL-3 fixed in the engine (a control's face keeps its brand fill, its label reads at 4.5:1, faint outlines take the theme border; `fixture-brand-cta` fails on S23, passes now); also Amazon's, Duolingo's and Lichess's shapes. New "control lost its shape" detector on the full corpus (no deep pages): dark / light sites flagged 63 / 79 → 56 / 61 after the rerun, chromatic → neutral 52 / 41 → 19 / 20; not zero (neutral pills on themed bars, elements the pass never reaches). Dark Mode and Light Mode set to Google's (measured on Google's sign-in page; Search walls Playwright), optional visited and muted tokens; 28 new presets (59), readability test, 6 old presets fixed; one preset source with the Swift copies generated. Fixture A/B vs S23: better or equal, layout Δ 0; Aura time at or below S23, NFL after-scroll frames higher (noisy). Committed Dec 24 on the user's word with the gate not at zero (see "Session 24") |
| — | Dec 24 ✓ | Partial phone check of S24: most sites fine. Google with its own "Dark theme" off (light CSS) looks wrong under Aura: white separator lines, Google's light-theme blue on titles (G-12); the search pill may lose its shape (G-13); a UC Davis progress bar covers text (UCD-1). See "Plan after the Dec 24 phone check" |
| 24b | Dec 24 ✓ | G-12, G-13 from the phone's own markup (both Google states); UCD-1 read live. Fixtures fail on S24 and pass; A/B better or equal; speed even to +1–2 % on real pages (see "Session 24b (Dec 24)"). Short phone check next |
| — | Dec 25 ✓ | Phone check of the S24b build (third round, `9c2fe2a`): quick pass over the S24b and S24 lists, "didn't see any issues". Walmart's search button still shows as plain text ("not that bad"). The user: still fix that class, since BL-3 on Burger Lounge showed how serious it gets. Session 25 prompt written |
| 25 | from Dec 25 | Part 1: controls that lose their shape to zero (neutral pills on themed bars, elements the pass never reaches; Notes for S25). Part 2, only if part 1 is at zero: release prep (full A/B, Release minify, version, notes, privacy page). Archive and upload (user) |
| — | Dec 23–24 | Buffer: one review round-trip |

- **Cut:**
  - the Google token-mode prototype (it was fallback-only)
  - the Minerva and Reddit per-site rules (replaced by the Session 4 general rule)
  - the "dark surfaces left behind on light themes" check (post-release)
- **Deferred:** the native-dark-mode stylesheet scan cache.

## Session 2 — Debug HUD + measure (unblocks every other fix) — code done Oct 23, device measurements pending
- [x] `auraDebug.js` (loaded before content.js). The Release build replaces it with a no-op stub via an Xcode Run Script phase (Release config only). content.js calls `DBG?.x()` hooks, so there's zero cost when stubbed.
- [x] Enable per tab by appending `#aura-debug` to the URL (remembered in sessionStorage).
- [x] HUD overlay (screenshot-able):
  - script-start time vs `responseEnd`/`domInteractive`
  - storage-resolved time and CSS-applied time
  - passes/sec, last pass ms, root (`html` vs scoped), element count
  - mutation records/sec (own vs site)
  - scroll passes
  - storage.onChanged count
- [x] Inspect mode: tap an element to see:
  - tag/id/classes and the shadow host chain
  - computed position/bg/color, plus the **authored** bg (what the site painted before Aura)
  - which Aura sets touched it
  - which sticky skip rule fired (`stickySkipReason`)
- [x] Layout diff: compare fixed/sticky/overlay element rects with Aura's sheets on vs off; report deltas > 1 px.
- [x] Low-risk quick wins:
  - Dedupe `storage.get`: content.js reuses injected.js's promise.
  - Stable-key compare in background.js.
  - Stop remove/set churn in the inline-highlight and loader passes.
  - Write the pseudo-bg sheet only when its text changes.
  - Run `promoteEngineStylesheet` only when our sheet isn't last, at most once per 2 s.
- Implementation notes:
  - The HUD host is `display: contents` inside a closed shadow root, so the engine never paints it.
  - Inspect's authored paint is a debug-only probe (disable Aura's sheets + lift our inline props on that one element). The production probe is Session 4.
  - `stickyInfoFor()` was extracted from `visitStickyElement`; `stickySkipReason()` is in themeHeuristics.js with one test per reason.
  - Release stub: the Xcode phase "Stub auraDebug.js (Release)" on the extension target fails the build if the file isn't found. Script sandboxing is off for that target only.
- Test: Reddit + Google AI Mode with the HUD. Report passes/sec while idle and while typing. Before/after numbers go in this file.
- Measurements: **superseded** by the harness (Nov 4). Device HUD numbers below were never collected.
  | Page | Idle passes/s (10 s avg) | Typing passes/s | Sync max ms | Site/own mut/s | onChanged in 30 s |
  |---|---|---|---|---|---|
  | Reddit post | | | | | |
  | Google AI Mode | | | | | |
- Inspect findings (fill in): Reddit top/subreddit bar, Airbnb header/pill/tab bar/cookie card, Wikipedia `#mw-mf-page-left`: authored verdict + `stickySkip` + rules line. Airbnb explore layout diff result.


## Test harness (Nov 4) — `tools/harness/`, see its README
- `npm run harness` (or `cd tools/harness && node run.js`) loads every TEST_SITES site in Playwright WebKit with an iPhone 15 Pro profile, unthemed + dark + light.
  - **Injection:** Aura's scripts in manifest order, document_start, all frames; storage/runtime stubbed.
  - **Screenshots:** load, +5 s, after scrolling, plus menus.
  - **Load metrics:** Aura task time, longest task, passes (full-doc vs scoped), frame gaps, time to CSS applied / settled, Aura-caused layout Δ.
  - **Typing:** keystroke → next frame latency in the first 4 s and on the settled page.
  - Output: `out/<stamp>/report.md`.
- **Snapshots:** `--har record` saves every load; `--har replay` reruns them offline with identical DOM. `--compare A B` prints before/after plus a per-element paint diff.
- **A/B:** `AURA_EXT_DIR=<Resources of a worktree>` runs an older engine.
- **Fixture:** `fixture-hydration` is an offline, deterministic, Reddit-shaped page (~300 shadow roots, ~4 s of hydration, a comment box). It's for engine A/B runs where the network isn't available.
- **Simulator:** `tools/harness/sim.sh build|install|theme dark|light|off|shots` runs the real extension in Simulator Safari and takes screenshots.
- **Not yet run against live sites** (see Session 3 notes): the environment I run in can't start WebKit or reach the internet.

## Session 3 — Input lag (Blocker 1) — done Nov 4
- **Cause (measured):** on a full-document pass, `handleShadowDOM` ran synchronously over every shadow root. That included `reopaqueExpandedContentPanels` per root, which is O(n²) because of `textContent` per element.
  - During hydration, mutations land everywhere, so scope = `<html>` and every pass pays for all shadow roots in one task. That produced 200–260 ms tasks on the fixture (more on a phone and on real Reddit).
  - After hydration, passes are scoped and cheap. That matches "bad for the first 3–4 s, then fine".
- [x] Cut `reopaqueExpandedContentPanels` (approved cut). It was 80% of pass time on the fixture. The A/B paint diff shows the only change is rows inside shadow roots that it had painted theme-bg on a theme-bg page (false positives, no visible difference).
- [x] Time-budget the whole pass: `runSafetyPasses` is now a step queue (`runSteps`).
  - Slices of 8 ms each, every slice its own task.
  - While typing (key/input in the last 600 ms), slices drop to 3 ms with 16 ms gaps.
  - Each shadow root expands into its own sliced steps (`shadowRootSteps`, replacing `handleShadowDOM`).
- [x] Exclude Aura's own writes: `takeRecords()` at the end of every slice, every pass and the scroll handler. Records queued at the end of our own task are exactly our writes, so they no longer widen scope or re-trigger passes.
- [x] Typing detection (`keydown`/`input`, capture, passive) feeds the slice budget. A separate typing-guard deferral turned out unnecessary: typing p95 now equals unthemed.
- [ ] Scope by added nodes. **Deferred:** full-document passes are now harmless to input, and this touches every pass's root handling. Revisit if live harness runs show long load-time CPU.
- [x] Scroll handler tracked-only. Done in Session 4.
- [ ] Remaining approved cuts (in-place nav panels, inline highlights, logo inversion, loader images, time-based day/night). **Not done:** each cost < 3 ms per pass on the fixture after slicing, so they no longer cause lag. Cutting them removes visible behavior that I couldn't verify visually here.
- [x] Gate nav-drawer classification to fixed/sticky. Done in Session 4.
- [x] ~~Cut Native Dark Mode~~ → **kept**: verified Oct 23 that SafariScreen's "Dark Mode" switch sets `nativeDarkModeEnabled`. Include it in the Session 9 regression pass.
- **Numbers** (fixture-hydration, Chromium headless on an idle Mac, median of 3 loads, dark theme; light is within ±10%). Before = `57b516a` via a git worktree (`AURA_EXT_DIR`), same machine, same run:
  | Metric | Unthemed | Before (`57b516a`) | After |
  |---|---|---|---|
  | Longest Aura task during load | – | 245 ms | 15 ms |
  | Aura time, nav → load + 5 s | – | 519 ms | 143 ms |
  | Tasks ≥ 50 ms | – | 2 | 0 |
  | Longest frame gap during load | 17–33 ms | 233 ms | 33 ms |
  | Typing, first 4 s: p50 / p95 / max | 23 / 30 / 42 | 25 / 43 / 196 | 28 / 35 / 40 |
  | Typing, settled: p50 / p95 / max | 25 / 33 / 33 | 25 / 32 / 35 | 24 / 34 / 34 |
  | Aura-caused layout Δ | – | 0 | 0 |
  - Mac numbers. A phone is ~2–3× slower, so the before case is roughly 0.5 s stalls on device, which matches "5–6 words of lag".
- **On-device check (Nov 4, your build of `6b0b644`):**
  - Reddit early typing: **much better**.
  - Google AI Mode typing: **better, but still slightly slow** → follow-up in Session 6 (Google-only lag sources below are untouched: `body:has()` SITE_FIX rules, the dedicated Google repaint observer, and the composer passes on keystrokes).
  - booking.com (the removed content-panel pass's target): **looks good**.
  - Wikipedia drawer still goes transparent after ~3 s: expected; that's Session 4.
- **Signing (Nov 4):** the Apple Development certificate expired Nov 4, 11:08 AM PT, and Xcode replaced it. The new team profiles are valid for only 7 days, which usually means a free (Personal Team) account. **Before Session 9 (submission), confirm the paid Developer Program membership for team `4JV5Y33KJB` is active and that a valid Apple Distribution certificate exists.**
- **Simulator:** `sim.sh` is written, but the Debug build failed at the dSYM step with "No space left on device". The Mac had 40 MB free; my 2.4 GB scratch build was deleted, leaving 2.4 GB. A full RN Simulator build needs more than that.
- **Harness fix:** typing runs whose keydowns don't pair 1:1 with sent keys are now flagged INVALID and left out of medians. 2 of the 3 old-engine light runs showed negative latencies before this.
- **Still needed:** live Reddit/Google numbers from `npm run harness -- --sites reddit-post,google-aimode --repeat 3` with WebKit. Then the full-site regression run. Both need a machine where Playwright WebKit can start and reach the internet.

## Session 4 — Layer & overlay engine (root cause 8; absorbs old Session 6 Wikipedia/Reddit) — done Nov 4, on-device check pending
- [x] Probe primitive `readAuthoredPaint(els)` (content.js section 3c-bis):
  - The universal rule, the white-inline rule, the SPA-root rule and the static ARIA-overlay rule get `:where(:not([data-aura-probe]))` (zero specificity). Shadow-root and iframe copies get it too (same sheet).
  - A batch is flagged with `data-aura-probe` + `data-aura-notrans` (`transition: none`), read in one recalc, and unflagged in the same task. `data-aura-notrans` comes off on the next frame.
  - Aura's own inline background writes (any pass) are lifted for the read and put back. The site's own inline paint is saved before the engine's first write.
  - Cached per element by `className`; a class/style mutation inside a tracked root forces a re-read for that root.
  - No mutation records: `data-aura-*` isn't in the attributeFilter, and lifted inline writes happen inside a slice (discarded).
- [x] Pure verdict `classifyAuthoredPaint(paint, mode)` in themeHeuristics.js (14 jest cases): `opaque` (alpha ≥ 0.5, or any tint behind a backdrop blur), `scrim` (overlay mode: dark, 0.05 < alpha < 0.95, no blur), `clear`.
- [x] Fixed/sticky rule. `visitStickyElement` hands every visible fixed/sticky element to `evaluateAuthoredLayer`:
  - It probes the root plus descendants to depth 3 (overlay: 6) that are ≥ 40% of its width (overlay: 30%), skipping controls/media and nested fixed/sticky elements (those are their own roots). It also looks inside a host's open shadow root (Reddit's bars).
  - It paints the first authored-opaque node per branch (`--aura-bg`; overlay `--aura-overlay`) and stops there. It never paints an authored-transparent node.
  - `stickySkipReason` keeps only identity/visibility vetoes (skip-tag, masked, hidden, overlay-chrome, AMP, zero-size). The full-viewport, covering-sheet, too-tall, z-index ≥ 2000, child-coverage and child-opaque-coverage vetoes are gone. A fixed covering sheet goes through the overlay rule instead.
  - `reopaqueTopChrome` no longer paints or clears fixed/sticky bars or anything inside them (the layer engine owns them); its fixed-inner branch and `findFixedChromeDescendant` are removed.
- [x] Persistence:
  - Scroll + resize (window and visualViewport), 200 ms throttle: re-check tracked roots only, using cached probes. `reopaqueStickyFixed` and the full-document `reopaqueTopChrome` scroll walk are removed.
  - Class change: the root is marked dirty and re-probed on the next pass, even when that pass is scoped below the root.
  - Style rewrite: the observer callback puts the paint back in the same microtask, saves the site's new inline paint, and marks the root dirty.
  - New nodes inside a tracked root (the donate banner) re-evaluate the root.
- [x] Overlay rule, replacing `isOverlayCoveringSheet → paintOverlayScrimAsTransparent → findInnerModalCard`:
  - `reopaqueOverlays`: a covering ARIA overlay goes through the rule; the wrapper gets explicit `transparent` because the static CSS paints it. Kept from the old path: if nothing in an ARIA overlay is authored-opaque, it keeps the flat sheet. **Smaller ARIA menus/listboxes/popovers keep the old flat `--aura-overlay` sheet** (decided: their real surface is often an unstyled ancestor popup outside the root; Google suggestions are the risk).
  - `visitOverlayModalWalk`: the non-ARIA fixed covering sheet, the modal card, and the expanded nav drawer all go through the rule.
  - The z-index ≥ 1000 modal-card veto stays (fox5-class shells). Nav drawers stay exempt from it.
  - `paintOverlayScrimAsTransparent`, `paintModalCardSheet` and `revertGrownModalCards` are removed. Google Images' viewer keeps its own opaque sheet.
- [x] Nav-drawer classification is gated to fixed/sticky. **The collapsed → expanded transition gate is removed** (with `navDrawerStateHistory`): its job was to stop link-rich ambient chrome being painted on shape alone (store.hypixel.net). The authored rule already leaves a transparent link row unpainted, and the gate was what left Airbnb's header unpainted (it classifies as an "expanded drawer"). wtatennis.com stays excluded by host.
- [x] Layout invariance: `__tests__/layoutInvariance.test.js` (in `test:engine`).
  - It scans content.js/injected.js/splitTheme.js generated CSS and every `setProperty`, plus direct `.style.x =` and `cssText` writes, for padding/margin/size/inset/border(-width/-style)/display/position/transform/flex/grid/gap/font metrics/box-sizing/zoom.
  - Allowlist: the Wikipedia `.infobox/.navbox/...` 1px border (Minerva already draws 1px; only the color changes), and the split-theme `html::before` layer.
  - Found and fixed one real case: `border: none` on Wikipedia's footer Codex buttons shrank them by the border width. It is now `border-color: transparent`.
- [ ] Per-site rules: none added. The unverified Reddit `shreddit-subreddit-header` SITE_FIX is **kept** until R-2 is checked on device. The general rule now covers that shape (fixture-shadow-bars), so remove it if R-2 passes without it. Then the wtatennis/github host exclusions are the only layer exceptions.
- Unused now (kept, still unit-tested; delete in a cleanup): `findInnerModalCard`, `findInnerDialogPanel`, `isLikelyNonAriaFullscreenPanel`, `isNavDrawerOpenTransition` (the menu-panel pass still uses it), `childCoverage`-era docs in themeHeuristics.js.
- **Harness:** four new offline fixtures (see tools/harness/README.md): `fixture-wiki-drawer`, `fixture-airbnb-explore`, `fixture-airbnb-login`, `fixture-shadow-bars`. Also a second paint dump after scrolling (`paint-scrolled`), and `--compare` lists up to 60 differing elements.
- **Numbers** (Chromium headless, idle Mac, median of 3, dark; light within noise). Before = `c23baa1` via git worktree + `AURA_EXT_DIR`, same run:
  | Fixture | Layer state, before → after (dark and light) | Longest Aura task (median) | Aura ms load+5 s | Aura ms during scroll | Layout Δ |
  |---|---|---|---|---|---|
  | wiki-drawer | drawer cleared at open (~1.0 s) and stays cleared; a menu section painted as "inner card" → drawer opaque from open through banner + scroll | 10 → 11 | 43 → 47 | 8.0 → 2.1 | 0 → 0 |
  | airbnb-explore | header + tab bar transparent (listing text visible through the header) → both opaque, including after the class flip and the full `style` rewrite | 11 → 10 | 38 → 44 | 15.4 → 3.3 | 0 → 0 |
  | airbnb-login | card cleared, only `.copy` painted, backdrop cleared, tab bar transparent → whole card opaque, backdrop kept at 45%, tab bar opaque | 13 → 12 | 34 → 32 | 1.1 → 1.2 | 0 → 0 |
  | shadow-bars | host painted (by geometry) → surface inside the shadow root painted; same look | 9 → 10 | 25 → 22 | 6.7 → 2.8 | 0 → 0 |
  | hydration | unchanged look (see paint diff) | 15 → 15 | 141 → 133 | 28.2 → 20.4 | 0 → 0 |
  - Typing on hydration, first 4 s p50/p95/max: 25/32/35 → 26/35/47 (dark), 28/35/51 → 26/34/36 (light). Settled is unchanged. 0 keys over 100 ms either way.
  - Tasks ≥ 50 ms: 0 in every median run. One of 18 new-engine hydration loads (the first themed load of the batch) had a single 55 ms task outside every timed sub-pass. 6 + 6 extra loads per engine didn't reproduce it (top tasks 12–16 ms for both engines).
- **Paint diff, every element that paints differently** (before → after, dark and light, at +5 s and after scroll):
  - explore `div.hdr`, `nav.tabbar`: transparent → theme bg. The fix.
  - login `nav.tabbar`, `div.cookie-card`: transparent → theme bg; `div.cookie-scrim`: transparent → authored `rgba(0,0,0,.45)`; `div.copy`: theme bg → transparent (now inside the opaque card). The fix.
  - wiki `ul.menu-section`: theme bg → transparent. It was the old "inner card"; it now sits inside the painted drawer. The drawer itself flips in the old engine (see the per-frame timeline), so at the +5 s sample both happened to read opaque.
  - hydration `reddit-header.bar` (sticky host, no paint of its own): theme bg → transparent. Its sticky white `nav` inside the shadow root is painted in both, so it looks the same.
  - shadow-bars `top-header`, `subreddit-bar` (hosts): theme bg → transparent; `›div.wrap`, `›div.row` (their real white surfaces): transparent → theme bg. Same look; the paint now sits on the surface the site painted.
  - Everything else: 0 differences (7417 hydration elements, all unthemed runs).
- Known gaps:
  - A layer painted via one of the CSS variables Aura hijacks to `transparent` (`--background-color-neutral-subtle`) probes as transparent.
  - A cookie card inserted after load is transparent for one debounce (~150 ms) before the pass paints it. This is pre-existing and goes with Session 5.
- Test: TEST_SITES A-1..A-3, R-1, R-2, W-1, W-3, X-2 (curtain must not return), dark + light; HUD layout diff = 0 on Airbnb explore. HUD inspect now shows `authoredLayer` (opaque/scrim/clear), `layerRoot` (mode/source) and `layerPaint`.
- **On-device check Nov 5: all Session 4 rows pass.**

## Session 5 — Small surfaces + load flash + light-theme base (Blocker 2, 7) — done Nov 5, on-device check passed
Session 4 committed first as `9c5f68f` (the A/B baseline). Session 5 committed Nov 5 as `96f28c1` at the start of Session 6.
- **On-device check Nov 5: all Session 5 rows pass** — A-4, B-2, X-6, W-4, Load-1/2/3, dark + light, plus the light-theme borders and photo close/share scrims. No HUD load timings were recorded, because no load flashed during the check.
### 5B — Small surfaces
- [x] Floating icon controls decide by authored paint (content.js 3d-bis):
  - `isLikelyFloatingIconControl` only nominates. The element goes through `evaluateAuthoredLayer(el, 'overlay', 'icon')`:
    - a dark translucent scrim keeps its authored color
    - an opaque fill becomes `--aura-overlay`
    - a transparent element is never painted; an authored-opaque child (a round button) is painted instead
  - A fixed/sticky element the layer rule already owns is left to it. That was the chat launcher's square: the sticky rule left the transparent wrapper alone, then the icon pass painted it.
  - Fixes the Airbnb emoji boxes. The old inline-write path and `floatingIconControlModified` are gone.
- [x] Non-ARIA positioned popovers (`visitPopoverElement` → `smallSurfaceSteps`):
  - Nominated: `position:absolute`, z-index not `auto`, at least 40×24, not a covering sheet, not ARIA/search chrome/ad.
  - Decided: a root the site painted opaque or with a dark scrim goes through the overlay rule. A transparent one is never painted (caption and badge wrappers stay as they are).
  - Cost: the walk's existing style read; one batched probe per pass for all nominees (icons + popovers), cached by class. Light DOM and shadow roots both.
  - Tooltip arrows: in overlay mode, a small (≤ 24 px) absolute, empty child painted the **same authored color** as the card it sits on is painted with the card (`addOverlayNubs`). A pseudo-element (`::before` border triangle) arrow is not reachable and stays the site's color.
- [x] Engine: `evaluateAuthoredLayer` probes the root first and skips the descendant walk when the root is authored-opaque (same result, fewer probes). Icon/popover roots that paint nothing aren't kept in `layerRoots`, so scroll re-checks stay small.
- [x] Audit of the other shape-based opaque paints:
  - `reopaqueTopChrome` outer paint: a non-fixed top bar is painted only when the site painted it opaque. A header the site left transparent (laid over a hero) stays transparent, and its insides are left to the universal rule. The inner `!important`-surface paint also needs the probe to agree.
  - `restoreAuthoredChromeOpacity`: the `!important` stylesheet scan only nominates; one batched probe per pass confirms. It catches `background: url(…) !important` (a transparent color that passed the text filter) and later or more-specific site rules that win.
  - `visitNavMenuPanelElement` (in-place menus): the collapsed → expanded gate still decides when the panel counts as open. What gets painted is the overlay rule's call (source `navpanel`), like a drawer. A panel that is already a fixed/sticky root is left to that rule.
  - `paintOverlaySheet` for small ARIA menus/listboxes/popovers: **kept**. Their real surface is often an unstyled popup ancestor outside the ARIA root. Moving them would leave a stripped popup with only a highlighted row painted (the Google suggestions risk; same reason as Session 4). The covering-ARIA path already uses the rule.
- [~] Wikipedia "Banner logo" box: **not reproduced.** In Chrome (where Aura doesn't run), I forced both mobile fundraising banners live in the US on Nov 5 (`B2627_110303_en6C_m_p1_lg`, `B2627_110502_en6C_m_p2_sm`, campaign `WMF_FR_FY2627_en6C_m_0701`). Neither has an element labeled "Banner logo"; their Wikimedia logo is an inline `<svg class="frb-wmf-identity-logo skin-invert">`, and the donate-drawer gif has `alt=""`. Needs from the phone: HUD inspect of the box (tag, class, src), and whether it also shows with Aura off for that site. New TEST_SITES row W-4. **W-4 passed on the phone Nov 5** (no box). Keep W-4 in the Session 9 regression pass in case the banner campaign rotates back.
- [x] Fixtures: `fixture-airbnb-chips`, `fixture-popover`, `fixture-bearbottom-fit` (see tools/harness/README.md).
- **Paint diff vs `9c5f68f`** (all 8 fixtures, dark + light, +5 s and after scroll). Every element that paints differently:
  - chips `span.ico` ×4: theme bg → transparent (the A-4 fix).
  - chips `div.chat` (transparent square wrapper): theme bg → transparent. Its round `div.bubble` is painted in both.
  - chips `span.close` (authored `rgba(0,0,0,.5)` scrim): theme bg → authored scrim, white text.
  - chips `span.share` (light only): text `#222` → theme text. The background is the same in both: before, the shape pass painted the background without the text.
  - popover `div.tip`: transparent → theme overlay; `span.arrow`: white → theme overlay (the X-6 fix).
  - wiki `nav.navigation-drawer` (+5 s only): theme bg → transparent. It's an in-flow wrapper the site leaves transparent, which the top-chrome pass painted by shape; it sits on the themed page either way. The drawer itself is unchanged.
  - Everything else: 0 differences (hydration 7417 elements, explore, login, shadow-bars, bearbottom). Bearbottom B-2 was already correct on `9c5f68f`.
- **Timing:** the Mac was busy during every run (Safari + WindowServer; load average 7–13), so these are noisy.
  - Order-alternated hydration, median of 4: longest Aura task dark 22.5 → 18.7 ms, light 21.1 → 15.6 ms; Aura ms dark 201 → 232, light 194 → 162. Both engines had single 42–63 ms outliers. Tasks ≥ 50 ms: 1 in 24 new-engine loads, 0 in 24 old-engine loads; same pattern as the Session 4 note.
  - Small fixtures: longest task 9–14 ms on both engines; scroll re-check 0.5–4.5 ms on both.
  - Layout Δ 0 on every load.
  - **Rerun the A/B on an idle Mac before Session 9 (submission).**
### 5A — Theme load flash + light-theme base
- [x] Cause, as far as the harness can measure. Harness addition: `AURA_HARNESS_STORAGE_MS` delays storage; `firstPaint` is recorded.
  | Storage latency | 5 ms | 50 ms | 200 ms | 500 ms |
  |---|---|---|---|---|
  | Storage resolved → CSS applied (Aura's own work) | 0.7–1.2 ms | 1.5–2.3 ms | 2.1–4.3 ms | 2.0–4.1 ms |
  | Page on screen without Aura CSS (hydration, explore) | 0 ms | 0–9 ms | 151–159 ms | 444–461 ms |
  - Aura's own work after storage is ≤ 4 ms. The flash is the time before storage resolves (or before injection), and that's only visible on the phone.
  - **Phone check (Debug build, `#aura-debug`)**: on a flashing load, read the HUD's script-start vs `responseEnd`, storage-resolved and CSS-applied.
    - Late script start → late injection (Preload Top Hit / extension wake); nothing in-page can fix it.
    - Long script-start → storage gap → slow storage; only a synchronous theme source fixes it (decision below).
- [ ] ~~Static `aura-base.css`~~ → **not done.** It still waits for the theme from storage, so per the table it saves at most ~4 ms. Worth doing only together with a synchronous theme source (decision below).
- [x] Light-theme shield → **decided Nov 5: option (c), a per-site theme cache in the page's `localStorage`.** Built in Session 6 (item 6-0).
  - Rejected: (a) keep the shield dark (light-theme users flash dark); (b) follow `prefers-color-scheme` (worse for dark-theme users on a light OS).
  - Accepted costs:
    - a site's first visit behaves like today
    - after a theme change, each site shows the old theme once, on its first load
    - stale keys stay in sites' storage
  - The "site can read the key" concern doesn't matter in practice: Aura's injected styles and `data-aura-*` attributes already show sites that Aura is running.
- [x] Cold cache: background already syncs on its own load (`background.js:253`). content.js's fixed 100 ms `requestThemeUpdate()` timer is gone. content now asks once, right after its storage read, only when storage is empty. A slow read, or a site with the theme turned off, no longer costs a native round trip.
- [x] `--aura-border` is black-alpha (`rgba(0,0,0,.15)`) on light themes. Elevation tokens were already flat `var(--aura-bg)`, so they're theme-aware.
- Test: TEST_SITES "Load" rows (cold-launch Safari, Preload Top Hit), dark + light, with the HUD numbers above. A-4, B-2, X-6, W-4.

## Session 6 — Theme cache (Blocker 2) + Google AI Overview / AI Mode (Blocker 3) + buttons (Blocker 5) — done Nov 5, phone check Nov 13: mostly passed (see "Nov 13 phone findings")
Session 5 committed first as `96f28c1` (the A/B baseline, worktree `../Aura-s5`). Session 6 is **not committed** until the phone check.
- **What the user sees on load (Nov 5):** (a) after a theme change, the old theme stays in the back layer, usually the strip at the bottom of the screen; (b) some text colors catch up 1–2 s after the rest.

### 6-0 (a) Old theme in the back layer
- [x] Harness: `--scenarios switch` (theme A → storage switched to B live → reload with B → theme off live → reload) dumps every surface that carries a theme color, plus the mean color of the screen's bottom 60 px. New fixture `fixture-theme-color` (two `media=` theme-color metas, inline html + sheet body backgrounds, a short page, a shadow host, a same-origin iframe).
- **Surfaces and what held the old theme** (before the fix):
  | Surface | Live A → B | Theme off |
  |---|---|---|
  | html/body inline + sheet, `color-scheme`, shield | B at +0 ms | removed |
  | `<meta name="theme-color">` | **only the first meta** got B. The site's `media="(prefers-color-scheme: dark)"` meta kept the site's own color, and Safari tints the toolbar / status bar / the area around the page from the meta matching the OS appearance | **kept Aura's color**; nothing restored the site's value |
  | Shadow-root sheet copies | **A until the next pass reached each root** (`removeTheme` used `document.querySelectorAll`, which can't see into shadow roots) | **re-added with A** |
  | Same-origin iframe copies | A until the next pass | **re-added with A** |
  | Split `html::before` / `#aura-split-bg` | not used (split themes are off) | – |
  - Root cause of the "re-added" rows: `removeTheme` never cleared `currentTheme`, so mutation-triggered passes kept painting with the old theme after the theme was turned off.
  - **Most likely the phone's bottom strip: the theme-color meta.** With iOS in dark mode, Safari tints from the site's dark-media meta, which never got Aura's color. On a light theme it stays the site's dark color, which reads as "the old dark theme at the bottom".
- [x] Fix: one apply/remove path in content.js.
  - `applyTheme` / `removeTheme` own every surface: the sheet, html/body inline paint, the shield, **every** theme-color meta (each site meta saved and restored on remove; an Aura meta when the site has none), and shadow + iframe copies (tracked in a set, rewritten in the same task on a theme change, removed on theme off).
  - Every pass re-syncs metas the site adds after document_start.
  - `removeTheme` clears `currentTheme`.
  - injected.js no longer paints anything on `onChanged`; it owns only the shield and the shared storage read.
  - After: every surface is B at +0 ms on a live change and on reload; theme off restores the site's metas and leaves no copies.
- **Only the phone can confirm** whether Safari re-samples its toolbar / bottom-strip tint after a live meta change (WebKit tracks theme-color changes; Safari's own sampling is out of reach of the harness).
- [x] Shadow roots that re-render with `innerHTML` deleted Aura's sheet copy, and nothing re-added it, because the document observer can't see into shadow roots. Found on the Reddit-style draft sheet in `fixture-buttons`: the whole sheet stayed white with invisible text (R-3). Now a direct-children observer per shadow root puts the copy back in the same microtask and queues a pass scoped to the host.

### 6-0 Per-site theme cache (option c)
- [x] `themeResolve.js`: `serializeThemeCache` / `parseThemeCache`.
  - Stores exactly the fields `applyTheme` keys on, so a cached apply and the storage apply build the same sheet.
  - Validation: version 1, ≤ 2 KB, colors must be hex/rgb, the gradient ≤ 512 chars of a safe charset, the id ≤ 64 chars.
  - Never cached: theme off, native dark mode.
  - 4 jest cases (round-trip, gradient, never-cache, junk/oversize/injection).
- [x] **injected.js** reads `localStorage.__aura` synchronously (top frame only, try/catch).
  - The shield uses the cached background and `color-scheme`; with no cache (first visit) it follows `prefers-color-scheme`.
  - Ad / SafeFrame / AMP frames bail first, as before.
  - **Top frame only** because a frame's SafeFrame status is known only after its own scripts run, and an iframe shares the key with its origin.
- [x] **content.js** applies the cached theme through the same `applyTheme` at document_start (manifest order runs it right after injected.js). That makes it the shared CSS builder: no builder move needed.
  - Observers and listeners now attach before the storage await.
  - Storage reconciles through the same call: same key → no-op; changed → reapply + rewrite the key; off / nothing for this page → `removeTheme` + delete the key.
  - The key is written after each apply, only when it changed; never for theme off, native dark, AMP consent, or iframes.
- [x] Engine waits for `<html>` before applying. Safari runs document_start scripts after it exists; Chromium (the harness) doesn't.
- [x] Harness: `--keep-storage` (localStorage carries over; with `--repeat`, medians use the warm loads) and an "Unthemed ms" column (`cssApplied − firstPaint`).
- **Numbers** (second load, cache warm; median of the warm loads; dark and light alike):
  | Storage latency | Unthemed window, Session 5 → Session 6 |
  |---|---|
  | 200 ms | hydration 160–164 → **0**, explore 142–144 → **0** |
  | 500 ms | hydration 462–464 → **0**, explore 449–453 → **0** |
- Paint diff, cache-applied vs storage-applied load (same engine, every fixture, dark + light, +5 s and after scroll): **0 differences** (52 of 52 dumps).
- Costs as planned: a site's first visit behaves as before (shield in the OS appearance's colors); after a theme change each site shows the old theme once, on its first load; stale keys stay in sites' storage.

### 6-1 Time to fully themed (b)
- [x] Harness: `AURA_HARNESS_TIMELINE=1`.
  - Records every Aura inline color/background write with its Aura call chain.
  - Samples what's on screen every 100 ms for 6 s (12 × 24 point grid via `elementsFromPoint`, shadow roots pierced).
  - Reports each visible change after the first full pass and the write that caused it.
  - The first version scanned the whole document each sample and delayed Aura's own passes by seconds, so the grid replaced it.
- [x] New fixture `fixture-late-text`: post cards whose text is in `div`/`span` with authored dark colors (the sheet recolors `p`/`li`/`h1–6`/…, not `div`/`span`), hydrated into the viewport every 100 ms for ~2.5 s, plus 1500 off-screen rows. hydration / wiki-drawer / explore didn't show the shape (0 late Aura changes on Session 5).
- **Which passes wrote late colors** (Session 5, late-text, dark): `visitContrastElement` ×20, all visible text in the hydrated cards, at **4.98 s** (CSS applied at 0.09 s). Two causes:
  1. **`isStackedDuplicateLabel` was O(n²)**: every element re-read every sibling's `textContent`. A 1500-row list cost the contrast walk ~2.4 s of the 2.9 s Aura total, so the first full pass ended at ~4.7 s.
  2. **The 150 ms trailing debounce starves passes during hydration**: with mutations less than 150 ms apart, no pass runs until the page goes quiet, so hydrated text keeps the site's colors until then.
- [x] Fixes, by category:
  - The duplicate-label check counts each parent's child texts once per pass (a per-pass cache; jest: same answers with and without it). On late-text, Aura CPU drops 2.7–3.2 s → 0.62–0.68 s, and the first full pass ends at ~1.0 s instead of ~4.7 s.
  - **Fast contrast for added nodes**:
    - Where: the observer callback, i.e. before the next frame, so new text never shows a wrong color.
    - Scope: added subtrees of ≤ 300 elements, read all then write.
    - Writes only text that sits straight on the theme background (under an authored surface, the pass's bright/shell steps may still change the background, so that text waits: one change, not two).
    - Skipped while typing and until the first full pass has collected its elements (everything parsed before then is in that pass; running earlier forced style recalcs of the half-built page: a 25–30 ms task on cache-applied loads).
  - The per-element pre-passes (shells, pseudo-backgrounds, loader images, logo contrast, inline highlights, nav-menu panels) now run as sliced item steps. `rethemeOpaqueShells` alone was a single 40–100 ms task on late-text, the longest Aura task, in both engines.
  - A full-document pass drops the mutation records queued before it collects (attaching the observer before storage resolves had added a second, body-wide pass on every load). `applyTheme` discards its own writes' records.
  - Tried and dropped (no measured benefit or too costly):
    - batching contrast reads before writes (no change)
    - a 300 ms max-wait on the debounce: same 0 late changes as the fast path, but 2.5× Aura CPU on hydration (156 → 462 ms)
    - viewport-first ordering and moving rules into the sheet: not needed once the above landed
- **Time to fully themed after** (new engine, dark + light): **0 visible color changes after the first full pass** on late-text, hydration, explore, buttons, forms. The one remaining change in both engines is the wiki drawer, painted the moment it opens at 1 s: a user action, ≤ 1 sample.
- **Known gap:** hydrated *surfaces* (not text) still wait for the debounce, as before.

### Buttons (Blocker 5) + stateful controls
- [x] `H.buttonPaintDecision` (themeHeuristics.js, 8 jest cases):
  - a button's visible fill is its gradient's first stop if it has one (it paints over the background color, which on a `<button>` is often the UA's ButtonFace), else its authored background color
  - no opaque fill → left to the contrast pass
  - a full-width (≥ 80% of the parent), neutral fill against the theme → painted as a theme surface (`--aura-elevated`), theme text
  - otherwise → the fill is kept and the text set readable against it (`color` and `-webkit-text-fill-color` on the button, and on the descendants whose own color fails against the fill, so a muted subtitle keeps its gray)
- [x] `settleButtons`, light DOM and shadow roots:
  - nominated in the walk (`button`, `[role=button]`, `input[type=button|submit|reset]`)
  - one authored-paint probe batch; writes after all reads; earlier writes lifted before each re-decision
  - reverted on remove
- [x] The `color: revert` rule is gone. It reverted dialog buttons to the UA ButtonText, which is light under a forced dark scheme.
- [x] Stateful controls:
  - CSS: the universal strip now skips `[role=checkbox|radio|switch]`, `[aria-checked]` and `[aria-selected="true"]` (`:where(:not(...))`, zero specificity). A descendant clause would make every element's match walk its ancestors on every recalc, so the parts inside a control are read from the authored-paint probe instead.
  - `H.stateControlDecision`: a brand (colored) fill is kept, with the parts inside it as authored. A neutral fill against the theme becomes a theme highlight when the control is on and transparent when off, so on and off stay distinct. "Neutral" means chroma ≤ 40, which covers pale tonal tints like Material's `#e8def8`.
  - The bright-surface pass leaves state controls alone (it was clearing the selected tab).
  - `aria-checked` / `aria-selected` were added to the observer's attributeFilter, so a toggle re-decides.
- [x] The google.com SITE_FIXES and `isGoogleHost()` are scoped to Search / Images / AI Mode: `Resolve.GOOGLE_APP_HOSTS` (docs, mail, drive, …) is excluded, and `getSiteFix` takes an `exclude` list (2 jest cases).
- Fixtures: `fixture-buttons`, `fixture-forms` (served as `docs.google.com`). Before → after, dark:
  - Walmart "See more" strip: white slab → theme surface
  - "Give feedback": white text on white → black text on white
  - "Add to Cart": white text on yellow → black
  - Reddit-style draft sheet in a shadow root: white sheet, invisible text → themed sheet, "Save" with dark text
  - Forms: checked box purple and distinct; switch track invisible → visible; selected tab looked the same as unselected → highlighted
  - Light theme keeps the authored look.
- **Not covered:**
  - The Airbnb "Guest favorite" badge and "Prices include all fees" pill are divs (not buttons); they stay stripped with theme text, as before.
  - Text inside shadow roots still gets no contrast pass, except buttons (same as before).

### Google AI Overview / AI Mode (Blocker 3)
- [x] Offline fixtures served as `www.google.com`: `fixture-google-aimode` (AI Overview with the "Show more" fade; a streaming answer card; a fixed composer bar > pill > textarea that mutates on every keystroke) and `fixture-google-aimode-deep` (the card 9 divs deep, as on real Google).
- **Found: the Session 5 engine hangs on both fixtures** (renderer at 157% CPU and half the Mac's memory within a minute).
  - Cause: the composer's outer fixed bar and inner pill each got a dedicated repaint MutationObserver. Each observer's writes land in the other's subtree, and each drains only its own records, so they re-trigger each other forever.
  - Verified: with the outer-shell paint disabled, the Session 5 engine runs normally.
  - Chromium records a style mutation even for an identical value; whether WebKit loops forever or "only" churns is phone-only. **This is the most likely source of the remaining AI Mode lag on the phone.**
- [x] Fixes:
  - `body:has(...) #islrg/#islmp` → `html[data-aura-gimg-viewer]`, set by `paintGoogleImagesViewer`.
  - The unscoped `div:has(~ div …):empty` / `div:has(> …)` → `[data-aura-ai-fade]` / `[data-aura-ai-more]`, marked by `markGoogleAiOverview`.
  - The scoped `#m-x-content div:has(> span[role="heading"])` stays.
  - Answer card: marked once (`data-aura-ai-card`), cleared by one scoped sheet rule that also covers streamed-in content. Before, a dedicated observer rewrote every div/p/li/span inline per mutation.
  - The answer-root climb stops before an ancestor that holds the composer (it used to reach `<html>` on shallow pages and clear every icon button on the page).
  - Composer: marked (`data-aura-composer`) and painted by a scoped sheet rule; its dedicated observer is gone. The composer pass is skipped while typing once the composer is marked.
  - `attachDedicatedGoogleRepaintObserver` and its helpers are deleted.
- **Typing** (deep fixture; before = the Session 5 engine with the outer-shell observer disabled, the closest runnable "before"; unthemed 12/20/21 on the shallow fixture): see the A/B table below.
- [ ] Visual parity on real Google (G-1..G-3 side by side with Aura off): phone only.

### A/B vs Session 5 (`96f28c1`)
Chromium headless, Mac moderately busy (load 2.4–4.2), 4 rounds alternating which engine runs first, medians. Old = `96f28c1` (worktree `../Aura-s5`); for the AI Mode fixture, old = the same engine with the composer's outer-shell observer disabled (the real one hangs).
| Fixture | Longest Aura task, ms (dark / light) | Aura ms, load + 5 s (dark / light) | Tasks ≥ 50 ms | Layout Δ |
|---|---|---|---|---|
| late-text | 42.7 → **29.5** / 45.9 → **28.6** | 2779 → **592** / 3094 → **581** | 1 of 8 old runs → 0 | 0 → 0 |
| hydration | 15.0 → 15.2 / 15.0 → 15.2 | 152 → 171 / 149 → 163 | 0 → 0 | 0 → 0 |
| google-aimode-deep | 10.9 → 10.5 / 10.5 → 11.4 | 203 → 207 / 212 → 225 | 0 → 0 | 0 → 0 |
| explore, login, chips, popover, bearbottom, shadow-bars, wiki-drawer, theme-color | 9–15 → 9–13 (no fixture up by more than 1.7 ms) | within −8…+12 ms | 0 → 0 | 0 → 0 |
| buttons, forms | 9.5–11 → 10–12.5 | 13–24 → 25–28 (the new button/state passes) | 0 → 0 | 0 → 0 |
- Typing, keystroke → next frame, p50 / p95 / max:
  - hydration first 4 s: dark 22/30/33 → 22/30/35, light 23/32/44 → 23/33/42; settled unchanged (25/32/32 both).
  - AI Mode (deep) first 4 s: dark 14/22/23 → 15/23/24, light 14/23/37 → 16/24/44; settled 15/22/23 → 15–16/22–23/23–24. Unthemed on the shallow fixture: 12/20/21. The real "before" is a hung page.
  - 0 keys over 100 ms in any run.
- The +10–20 ms Aura time on hydration and the small fixtures is the theme-color meta sync, the button/state passes and the shadow-copy watchers; all of it is sliced or microtask-sized.
- **Paint diff vs Session 5, every element that paints differently** (dark and light, +5 s and after scroll):
  - buttons: `button.w-strip` white slab → theme surface + theme text; `button.fb` white text → black; `button.atc` white text on yellow → black; `›div.sheet` white → theme (the shadow copy survives the re-render); `›button.save` authored `#0f1a1c` → black (now inside a themed sheet). Light: the sheet → theme light bg, Save text → black.
  - forms: checked `div.box` / `div.radio` transparent → authored purple; `div.sw` transparent → authored lavender; selected `div.tab` transparent → theme highlight (light: authored `#e8def8`). Light: unchecked boxes/radios transparent → authored white.
  - login (dark): `button.social` ×3 white text on white → theme surface + white text (Airbnb's social login buttons were unreadable).
  - explore (dark): `div.pill` (the full-width white search pill, `role=button`) transparent → theme surface; same look, it sits on the painted header. Its subtitle keeps its gray.
  - shadow-bars (dark): `›button` white text on white → black text (buttons in shadow roots now get the button pass).
  - Everything else: 0 differences (hydration 7412 elements, late-text 4696, wiki, popover, chips, bearbottom, theme-color). Head elements (`meta`, `title`) are left out of the comparison: Aura's own theme-color meta sits at a different position.
- Cache-applied vs storage-applied (same engine): 0 differences in all 52 dumps; the Session 6 numbers in 6-0 are from the final engine.

### Found, not fixed (decided Nov 13: fix both; fixed in Session 7, see 7-6)
- **Per-site "Disabled" toggle doesn't disable (X-4).** The app writes `siteThemes[host].enabled = false`; `resolveTheme` (and background.js) then fall through to the time-based or global theme, and a jest test encodes that ("disabled site theme falls through"). Fix: one line in `resolveTheme` + flip that test; the cache already deletes its key for an off theme.
- **The native "Dark Mode" switch (X-5) never takes effect.** The app and the Swift handler store `nativeDarkModeEnabled` at the top level of the theme data; content.js reads it from the resolved theme. Fix: read `themeData.nativeDarkModeEnabled`. That turns on a path that hasn't run in the field.
- Test: TEST_SITES Load-1/2/3 (updated pass criteria), B-1, X-6, F-1 (updated), R-3, Type-2/Type-3, G-1..G-3, dark + light, Google rows side by side with Aura off.

## Session 7 — Nov 13 phone findings + X-4/X-5 — done Nov 13; phone check Nov 14 passed (no regressions, see "Nov 14 phone findings"); commit at the start of Session 8
- [x] Session 6 committed as `05121ac` (the A/B baseline); worktree `../Aura-s6` replaces `../Aura-s5`. Old harness runs cleared (210 MB).
- The Nov 13 screenshots (IMG_0648…0675) aren't on this Mac (Downloads ends at IMG_0627), and Claude in Chrome wasn't connected, so no live DOM was read. Every cause below is from the engine code plus a fixture that reproduces the phone symptom on the Session 6 engine; which shape the real page has is in "Only the phone can confirm".

### 7-1 Opaque surfaces still transparent (G-4, G-5, W-5)
- [x] Fixtures: `fixture-google-aimode` extended (sticky top bar and composer inside `#rso`, a gradient-only fixed band under the composer), new `fixture-promo-sheet` and `fixture-portal-banner`. All five surfaces reproduce on Session 6: top bar, composer bar/pill/field transparent; the band keeps the site's gradient (white here, Google's dark gray under its dark CSS on the phone); promo sheet and banner transparent.
- **Why the authored-paint rule didn't paint each one** (three general causes):
  1. **Google's strip rules hid the paint from the probe.** `#rso div { transparent }` and the AI-card rule in SITE_FIXES had no probe exemption, so `readAuthoredPaint` read everything under `#rso` as transparent and the layer rule never painted it (the sticky top bar, the composer's fixed bar). The `#rso` rule also out-specified the `[data-aura-composer]` paint. Fix: the probe exemption on those rules (`:where()`, no specificity change), and the `#rso` rule skips the composer.
  2. **Gradient-only paint wasn't read.** The probe read `background-color` only; a band painted with `background-image: linear-gradient(...)` read as clear, and the strip leaves gradients alone, so the site's own color stayed. Fix: `classifyAuthoredPaint` reads the gradient's stops: all opaque → `opaque`; opaque and transparent stops → `fade`. Either way the gradient is repainted in the theme color with each stop's alpha kept (`H.themeGradient`), so a fade stays a fade. 7 jest cases.
  3. **Overlay-tier cards were skipped.** A fixed modal-card shape at z-index ≥ 1000 was released unpainted (the fox5sandiego curtain guard from before Session 4), and the sticky rule leaves modal cards to that walk: Google's app-promo sheet and Wikipedia's fundraising banner. Fix: they go through the authored-paint rule like any card (a curtain is a transparent wrapper, which the rule leaves alone). fox5's own shells stay skipped by host (`CHROME_PAINT_HOST_SKIPS`, same selectors as its SITE_FIXES entry).
- Also found: `restoreAuthoredChromeOpacity` collected `!important` background selectors from Aura's own sheets too, so Aura's paint rules nominated elements as "authored opaque". Aura's sheets are now skipped (fewer rules scanned, too).
- AI Mode typing: no Aura pass runs while typing in either engine (0 passes, ~10 ms Aura time in the first 4 s in both); numbers in the A/B below.

### 7-2 Mask elements (F-2, R-4)
- [x] `fixture-masks`: floating labels across an outlined input's top border (`<label>`, `<span>`, `<div>`), and Reddit-style thread connectors in a shadow root on a site in its own dark mode (a `border-left` thread line, curved elbows, and a 16 × 16 square painted the page's `#0e1113` that cuts the line off).
- Session 6: dark themes cleared the labels (bright pass), so the border line ran through the label text; light themes kept them white (the white box, F-2); the mask square stayed `#0e1113` on every theme (black squares, R-4).
- [x] Fix, one rule (`settleMasks`): a small absolutely positioned element (≤ 320 × 40) that a neighbor's line crosses (a visible border edge of its parent or a sibling, or a hairline element), whose authored fill matches what it sits on (the nearest authored-opaque ancestor; the page when there's none), takes the themed color of what's behind it now. Nominated in the walk (one style read), decided in one step after it (probe of the mask and its ancestors in one batch), light DOM and shadow roots. 4 jest cases.

### 7-3 Buttons and scrims in sheets (R-3)
- [x] `fixture-buttons`: the draft sheet now sits in a full-screen `role=dialog` scrim (`rgba(0,0,0,.4)` + a 2 px backdrop blur) in the shadow root, with Save/Discard stacked full width. On Session 6 this reproduces the phone: solid theme-color backdrop, Save blends into the sheet.
- Causes and fixes:
  - **Scrim:** any tint behind a backdrop blur was classified as a frosted card, so the covering backdrop was painted solid. Now a layer that covers the screen and is dark translucent stays a `scrim` even when blurred (the sheet inside is the card). A plain dark scrim already worked; whether Reddit's has a blur is phone-only.
  - **Save:** a full-width neutral button was always painted as a theme surface (the Walmart strip rule). Now a button whose authored fill stood apart from its container (contrast ≥ 1.18 or a clear hue difference) is a control, never a surface. If its kept fill would blend into the themed container, it gets a distinct fill: theme text mixed into the container until it stands apart as much as it did as authored (contrast 1.15–1.6). Discard keeps its blue.
  - Cost: the container check probes a button's ancestors only when the fill could blend (or could be a strip), in the same batch as the buttons; a distinct paint stays on across passes while unchanged.

### 7-4 Images blended onto light tiles (B-3)
- [x] `fixture-blend`. The sheet has always set `img { mix-blend-mode: normal }`, so bare blended images were fine; the near-black photos come from a blend on a **wrapper** (a div or `<picture>`) around the photo. Reproduced on Session 6.
- Picked by paint diff: neutralizing the wrapper's blend changes one property on each blended wrapper and nothing else, and matches what bare `<img>`s already get; keeping the tile's light fill would change every tile, still need the neutralize fallback for a blended photo on a large text card, and put light slabs on a dark theme. Fix (`visitBlendElement`): `multiply`/`darken`/`color-burn` on an element that contains media → `normal`, dark themes only (on a light theme the blend still drops into a light page, as with Aura off).
- The harness paint dump now records a non-normal blend mode.

### 7-5 Safari tint on github.com (X-7)
- [x] Harness: `results.json → tint` lists everything Safari can tint from (theme-color metas, html/body, fixed/sticky boxes at either edge with their pseudo-elements) at +5 s and after each action. `fixture-github-chrome` follows GitHub's logged-out mobile markup (served as github.com).
- **Found:** the observer doesn't watch `content`, so a site script that rewrites its theme-color meta after Aura synced it (GitHub's color-mode script resolving "auto" is the likely candidate) leaves the site's color as the first meta until an unrelated mutation starts a pass. In the fixture the first meta stayed `#ffffff` at +5 s on a dark page. Fix: a `content`-only observer re-syncs at once; the site's newest value is what theme-off restores. After: the theme color holds through the rewrite, a live switch and a reload; theme off restores the site's value.
- Nothing else in the fixture can tint white: html/body are the theme color, and no fixed/sticky box touches an edge until the ☰ menu opens (then it's the themed menu).

### 7-6 X-4 per-site "Disabled" / 7-7 X-5 native Dark Mode
- [x] X-4: `resolveTheme` returns a site entry even when `enabled: false`, so `applyTheme` removes the theme and deletes the cache key; returning nothing would have been ignored by the storage listener (`if (!newTheme) return`). background.js sends the disabled entry. The jest test is flipped ("turns Aura off on that site", plus never cached, plus other sites unaffected).
- [x] X-5: content.js carries `themeData.nativeDarkModeEnabled` onto the resolved theme (key, cache, apply all see it).
- **The path that had never run had a bug:** after the site's own dark mode was switched on, `currentTheme` stayed set, so the first site mutation started a full Aura pass on the natively dark page (inline theme paints with no Aura sheet); a site that was already dark also kept the meta sync running. Now native mode leaves the engine idle (`currentTheme = null`, `nativeModeActive`).
- Harness `--scenarios settings` on `fixture-github-chrome` (Primer dark palette added). Session 6: native on and site Disabled changed nothing. After:
  | Step | Page | Aura sheet | theme-color metas | Cache key | Aura inline paints |
  |---|---|---|---|---|---|
  | native on, live | site's own dark (`data-color-mode=dark`) | – | site's | deleted | 0 |
  | + a site mutation | same | – | site's | – | 0 |
  | reload, native on | same | – | site's | – | 0 |
  | native off, live | Aura theme, `data-color-mode` back to `auto` | yes | theme | written | 0 |
  | site Disabled, live | site's original | – | site's | deleted | 0 |
  | reload, Disabled | site's original, no shield | – | site's | – | 0 |

### A/B vs Session 6 (`05121ac`)
Chromium headless, offline fixtures, Mac moderately busy (load 1.4–3.7), 4 rounds alternating which engine runs first, medians. Old = `05121ac` (worktree `../Aura-s6`). The A/B was run three times (the first two found the button costs below and a self-nomination); these are the final engine's numbers.
| Fixture | Longest Aura task, ms (dark / light) | Aura ms, load + 5 s (dark / light) | Tasks ≥ 50 ms | Layout Δ |
|---|---|---|---|---|
| late-text (the longest task overall) | 30.9 → 30.4 / 31.3 → 31.3 | 648 → 654 / 595 → 595 | 0 → 0 | 0 → 0 |
| hydration | 16.9 → 15.5 / 14.0 → 15.7 | 181 → 206 / 178 → 202 | 0 → 0 | 0 → 0 |
| google-aimode / -deep | 16.3 → 11.9, 12.4 → 11.8 / 11.7 → 13.0, 11.6 → 11.1 | 221 → 208, 216 → 232 / 207 → 207, 207 → 210 | 0 → 0 | 0 → 0 |
| the other 15 fixtures | 8.8–16.8 → 9.9–13.7 (per fixture −4.4…+4.1, both directions) | −8…+9 ms | 0 → 0 | 0 → 0 |
- Where the time goes: hydration's +25 ms is `settleButtons` (≈ 14 → 20 ms dark, 14 → 33 ms light: a filled button whose fill could blend into a light theme has its ancestors probed, once per element, in the same batch as the buttons). All of it is in sliced steps; the longest task didn't move. The first A/B had hydration light at +52 ms and a +17 ms forced style recalc in `reopaqueOverlays`; fixed by the 1.18 threshold (UA-default `#efefef` buttons, contrast 1.15 on white, no longer count as standing apart), one probe batch per shadow root, reading fills before lifting our own writes, and leaving an unchanged distinct paint on.
- Typing, keystroke → next frame. The AI Mode fixtures run 0 Aura passes while typing in both engines (≈ 10–12 ms Aura time in the first 4 s, ≈ 3 ms settled, the same in both), so the three A/B runs are pooled for them (12 rounds per engine; one round with a machine stall dropped). p95 first 4 s / settled:
  - AI Mode dark 22.6 → 22.6 / 22.4 → 22.8; light 22.1 → 23.2 / 21.9 → 22.1
  - AI Mode deep dark 22.7 → 22.0 / 22.1 → 22.7; light 22.4 → 23.4 / 22.4 → 23.4
  - hydration dark 30.3 → 31.2 / 31.2 → 32.3; light 30.8 → 31.8 / 31.5 → 32.4 (2 passes while typing early in both; light has the button cost above)
  - 0 keys over 100 ms. Run-to-run swing of a single A/B was ±2.5 ms (run 2 had the new engine lower almost everywhere, run 3 higher everywhere, including settled hydration, where neither engine does any work).
  - **Not strictly ≤ Session 6:** the pooled AI Mode p95 is within −0.7…+1.1 ms, with no Aura work behind the difference. Type-2 side by side with Aura off on the phone is the real check.
- **Paint diff vs Session 6, every element that paints differently** (dark and light, +5 s and after scroll):
  - google-aimode: `div.tbar` transparent → theme (7-1, cause 1); `div.cbar` transparent → theme (cause 1); `div.cband` white gradient → theme gradient (cause 2).
  - google-aimode-deep: `div.sliver` theme → transparent. Session 6 painted it in 1 of 4 rounds (nondeterministic), the final engine in 0 of 4; it sits on the painted composer bar either way, so nothing visible changes.
  - promo-sheet: `div.promo` transparent → theme (cause 3). portal-banner: `div.frb` transparent → theme (cause 3).
  - masks: `label.fl`, `span.fl`, `div.fl` (dark: transparent → theme; light: white / transparent → theme) and `›span.mask` `#0e1113` → theme (7-2).
  - buttons: `›div.scrim` solid theme → `rgba(0,0,0,.4)`; `›div.sheet` transparent → theme; `›button.save` dark: theme (blended) → its authored `#e5ebee` with black text; light: `#e5ebee` (blended into `#f2f2f7`) → distinct `#dadade` (7-3).
  - airbnb-login (dark): `button.accept` `#222` → distinct `#404042`. The cookie card's dark "Accept all" stood apart from the white card; on the themed dark card it had blended in (7-3, same rule).
  - blend (dark): `div.mx`, `picture.mx`, `div.dk`, `div.ph` blend multiply/darken → normal (7-4).
  - Everything else: 0 differences (hydration 7412 elements, late-text, wiki, popover, chips, bearbottom, theme-color, forms, explore, shadow-bars, github-chrome).
- Engine tests: 287 (`npm run test:engine`), green. `__tests__/App.test.tsx` (the RN app) fails to parse under the default jest config, as before; it isn't part of `test:engine`.

### Only the phone can confirm
- G-5: whether real AI Mode has the top bar and composer inside `#rso` (cause 1) and the band painted with a gradient (cause 2). If any of the three still shows: HUD inspect it, then ↑ parent up to the fixed/sticky element, and send the `pos`, `authored bg … img …`, `aura sets` and `rules` lines of each step.
- G-4 / W-5: whether the promo sheet and the banner are fixed cards at z-index ≥ 1000 (cause 3). Same HUD inspect if not fixed.
- W-5 wordmark: "WIKIPEDIA looks white on the light background" isn't explained by anything here. Most likely the phone was in dark mode: the portal's own `prefers-color-scheme: dark` CSS (which follows iOS, not Aura) whitens the wordmark under a light Aura theme; Aura can't switch that media query. Check with iOS in light mode; if it's still white, HUD inspect the wordmark (tag, `src`/class, `aura sets`).
- R-4: whether Reddit's squares are this shape. If they remain, HUD inspect one square on a light theme and send: the tag/class/`shadow` lines, `pos` (it should be `absolute` and about 16×16), `now bg`/`authored bg`, `aura sets`; then ↑ parent once and send the same for the parent. If tapping the square selects the whole comment row instead of a small element, say so: the square is then a `::before`/`::after` or an SVG, which this rule doesn't cover.
- R-3: whether Reddit's backdrop has a backdrop blur (the fixed case) or is a different shape; and whether Save/Discard now read as buttons.
- B-3: whether Amazon's blend is on a wrapper (fixed) or on the `<img>` itself (already neutral before, so then the cause is something else: HUD inspect the photo's parent tile).
- X-7: which surface Safari samples. Recent Safari versions may tint from page content at the edges (fixed/sticky bars, the page background) and not only from the theme-color meta; I couldn't confirm which applies to your iOS version. If github.com still shows white, HUD inspect what sits at the very top of the page (and inside the ☰ menu) and send `pos` + `now bg`.
- X-4 / X-5: the real app → extension path (App Group → background.js → storage), which the harness stubs.

## Session 8 — Nov 14 phone findings — done Nov 15; phone check Nov 16: G-5/G-7/Type-2/X-8/X-10/X-11 menu passed; G-6, X-9 Reddit, F-2 still failing (see "Nov 16 phone findings"); commit at the start of 8b
- [x] Session 7 committed as `661dcd7` (the A/B baseline); worktree `../Aura-s7` replaces `../Aura-s6`. Old harness runs cleared.
- **Sources.** The Nov 14 screenshots (IMG_0677…0694) aren't on this Mac (Downloads ends at IMG_0627 again), so they weren't viewed; causes come from the findings text plus the live DOM read in your Chrome through Claude in Chrome (a 500 px window, Chrome's minimum width; Google served its mobile layout). **Every DOM below is desktop Chrome's**; where the phone could differ it says so.
  - Read live: Google AI Overview + AI Mode (composer, composer focused), github.com, airbnb.com (chips, Inspiration row), WebMD (`/vitamins/ai/ingredientmono-1564/alpha-gpc` 404s on desktop now; `/vitamins-supplements/alpha-gpc` is the same page), Urban Plates (order-page CSS; the checkout needs a cart, so its label rule is assumed to be the same component), Walmart (☰ open/close with a mutation recorder, the country popup).
  - Not read: **reddit.com is blocked by Claude in Chrome** ("not allowed due to safety restrictions"); R-3/X-9 Save stays on `fixture-buttons` (a guess from the Nov 13 screenshots).
- **Harness bug found and fixed:** after a site's `actions`, run.js always called `page.goBack()`; on a fixture that navigates to `about:blank`, so load metrics, pass list and the after-scroll dump came from a blank page. Session 7's `fixture-github-chrome` load numbers were from that blank page (its paint diff at +5 s was real).

### 8-1 Google AI (G-5, G-6, G-7, Type-2)
`fixture-google-aimode` rebuilt from the live DOM (Google's class names; light colors). All three reproduced on Session 7.
- **G-5 composer field see-through — two causes.**
  1. The pill's fill isn't on an element: it's `.d4HWzd::before` (absolute, inset 0, `rgb(54,56,64)` on dark, 1 px border, radius 24) under a transparent textarea. `visitPseudoBgElement` clears any covering pseudo fill (built for stale card layers in page flow). **Fix:** a covering pseudo fill inside a fixed/sticky layer is that layer's authored-opaque surface: painted `--aura-overlay`, like the layer rule paints any authored-opaque surface.
  2. The `[data-aura-composer]` SITE_FIXES rule (0,1,0) loses to the universal strip (a dozen `:not([role…])` clauses): **it hasn't painted anything since Session 6**. Session 7's fixture looked right only because its fixed bar was authored opaque; Google's wrapper `.y4VEUd` is transparent. Left dead on purpose (reviving it paints a full-width slab Google never painted); 8-1's paint follows the authored pill.
  - The band behind the pill (`.Zze5V`, a gradient from transparent to the page color) was cleared by the composer's sibling sweep; it's now themed by the fade rule (8-3), so the answer fades out above the pill as with Aura off.
- **G-6 "Show more" — two causes, both clearing the collapse fade** (`.RDmXvc`: absolute, 148 px, transparent → page color at 80 px). The button is a transparent bordered pill on `.zNsLfb` (relative, z-index 2, page color), which the strip clears.
  1. `shouldClearLayoutGradient` cleared it as a large layout gradient; its exemption keyed on `[aria-controls="m-x-content"]`/"Show more AI", which Google's expander no longer has (`div.Jzkafd[role=button][aria-expanded]`).
  2. The answer-card rule `[data-aura-ai-card] :is(div,…) { background-image: none }` also hid it: the card search anchors on "AI responses may include mistakes", which the AI Overview carries too, so `#rso` got marked.
  - **Fix (general):** a fade is never cleared as a layout gradient (`isFadeGradientInfo`, heuristics); the fade rule (8-3) themes it, reading the authored gradient through the probe even when one of our rules hides it.
- **G-7 tint** (hypothesis confirmed in Google's CSS, not in the desktop DOM): `.lgo9kc { position:fixed; inset:0; background:#000; opacity:0; visibility:hidden; z-index:1000 }`, `.lgo9kc.vKW4md { opacity:.6 }`. Read as an opaque black card and painted the theme color. **Fix:** the probe reads `opacity`; a covering dark layer's alpha × its opacity decides scrim vs card (covering only, so a card mid fade-in stays a card). Which element the phone dims with is a guess.
- **Type-2:** focusing the composer now runs one scoped pass on its parent (8-4); typing numbers in the A/B below.

### 8-2 Text on light fills (X-9)
- [x] Harness metric `lowContrast` (README): visible text under 3:1 against the fill it sits on, composited through ancestors, gradients, url() images (sampled), covering pseudo-elements and absolute fill-layer siblings, weighted by opacity. Run with `--themes none` too (the site's own design) and the new `gray` theme (the app's Gray preset: dark with a light `#64D2FF` link, the X-9 shape).
- Causes and fixes, by category:
  - **A fill layer under the text** (Airbnb chips, live: `a[role=tab]` > two `pointer-events:none` absolute spans painting the pill with a near-white gradient + a relative label; the label takes the theme link color). `H.effectiveBackground` only read `background-color` up the ancestors. Now it also reads an opaque gradient (stops averaged) and an earlier absolute sibling that paints under a positioned node. Gray: "Homes"/"Hotels" `#64d2ff` on the white pill 1.65:1 → readable.
  - **Nested shadow roots never themed** (found by the metric on `fixture-hydration`): a shadow root inside a shadow root never got Aura's sheet, so nested comment cards kept `#fff` under inherited white text (white on white). Pre-existing (Session 7 the same). Fix: nested roots get the sheet copy and their own nested roots (not the per-element steps: those tripled Aura's time on the hydration fixture); the shadow watcher now sees a nested component that attaches its shadow root later and queues a pass for it.
  - **Two passes on one surface:** the inline-highlight pass pinned a white share disc's text black, then the small-surface rule painted the disc the theme color (black on dark). The layer rule now owns what it paints.
  - **Blended buttons:** a neutral button whose fill matched its authored container blends into the themed container at any width (was full-width strips only).
- Remaining, explained: see the A/B table.

### 8-3 Edge fades (X-8)
- [x] `fixture-fades` (GitHub's row `::before`/`::after`, 64–128 px, `#fff` → transparent, z-index 1; Airbnb's row arrow, a white 20×40 button whose `::before` is the 48 px fade; an element fade over clipped text; a dark photo scrim that must stay) and WebMD's tab row in `fixture-webmd` (`.fade-w::before/::after`, `#edf0ff`, z-index 5).
- **Fix (`settleFades`):** a fade (transparent and opaque stops) whose opaque color matches the authored paint behind it is repainted in the themed color of what's behind it now (`H.themeGradient`, alpha per stop kept). Elements inline; pseudo-elements as rules in the pseudo override sheet (document only). Nominated in the walk (pseudo-elements read only on positioned hosts), decided in one batched step. A dark photo scrim doesn't match what it sits on: kept.
- A button's own pseudo fade fades into what's behind the button. Airbnb's white arrow button itself stays white in the fixture (its container is the page, unknown once themed).

### 8-4 Floating label on focus (F-2)
- [x] Urban Plates' CSS: `.listboxLabelInput:focus + .listboxLabelVisualLabel { background:#fff }` — the white fill exists only while focused, with no mutation. `fixture-masks` extended (label inside the field at rest; focus moves it onto the border with the white fill).
- **Fix:** `focusin`/`focusout` → the mask rule right away on the field's parent's children, plus one scoped pass on that parent (after the label's own transition). Never per keystroke.

### 8-5 Decorative background images (X-10, decided Nov 14)
- [x] WebMD's hero: `HEADER.drug-header` with `url(drug-monograph-cms-bg-mobile.jpg)`, cover: a **JPG**, nearly white (mean luminance 252, sd 5). "Decorative" can't come from the file type, so it comes from the pixels.
- **Fix:** a ≥ half-width, ≥ 80 px section with a url() background and ≥ 20 characters of text: its image is sampled once per URL (24×24, CORS anonymous, async). Flat (luminance sd ≤ 14) → dropped, the section themes. A photo, or an image that can't be read (no CORS) → kept, with a 62 % theme-color scrim layered over it. Fixture `fixture-webmd` (hero + a photo section).
- Phone-only: whether WebMD's image CDN answers CORS for Safari (it did for Chrome); if not, the hero gets the scrim instead of the drop.

### 8-6 Safari tint (X-7, Load-4)
- [x] Switch scenario extended with Load-4's sequence (theme off → reload → theme on live → reload) and the fixed/sticky edge boxes per step. On `fixture-github-chrome` and `fixture-webmd`, **the live apply after an unthemed reload leaves exactly the surfaces of a themed reload** (html/body, theme-color meta, edge boxes). Aura's output doesn't differ, so Load-4 rests on when Safari samples. GitHub (live): a static theme-color meta `#1e2327` while the phone shows white with Aura off, so Safari isn't tinting from the meta there; the fixed boxes at the top are hidden (`opacity:0; visibility:hidden`).
- WebMD: the fixed bottom ad slot (`#f7f7f7`, 80 px) is stripped transparent when themed (ads aren't repainted), so the bottom edge shows page content under it.

### 8-7 Transparent bars/popups (U-1, X-11 popup) — not done (out of this session's list)
- Read live: Urban Plates' bar is `DIV.menuSidebar` (sticky, `#f7f8f4`); Walmart's country popup is an absolute layer > `.BaseHighlight` (shadow) > a relative `#002d58` card with white text.

### 8-8 Walmart ☰ menu flash (X-11)
- [x] `fixture-walmart-menu` from the recorded open/close (the page wrapper slides with an inline transform + transition; a `role=dialog` nav is appended; rows ~190 ms later; 41 elements with `color`/`all` transitions). The color timeline shows **no Aura change at open or close** on either engine: the flash isn't reproduced from the desktop DOM.
- What it does show: Aura's fixes animating through the site's transitions (contrast writes on `color .15s` text, the bright pass on `all .1s` tiles, a layer paint), 6 late visible changes on Session 7. **Fix:** those writes snap (`data-aura-notrans` for one frame, as the probe does): 0 late changes.

### A/B vs Session 7 (`661dcd7`)
Chromium headless, all 22 fixtures, dark + light, visual + typing, 4 rounds alternating which engine runs first, each round started only once the 1-minute load was under 6 (it was 2.5–4.5 during the runs), medians. A first A/B was discarded: the laptop slept mid-run (load 35–115), and its round 1 paint diff found the photo-scrim bug fixed below.
- **Longest Aura task:** no regression beyond noise. late-text stays the longest: 29.6 → 30.1 (dark), 29.6 → 30.6 (light). Every other fixture 9–16 ms on both, differences in both directions (−5.0…+4.4 ms). 0 tasks ≥ 50 ms on the new engine; Session 7 had one (portal-banner dark), plus single 44 ms and 88 ms tasks in two of its runs (machine noise, not in the medians).
- **Layout Δ:** 0 on every fixture, both engines.
- **Aura ms (load + 5 s):** hydration 187 → 253 (dark), 168 → 287 (light): nested shadow roots now get the sheet (8-2). late-text 634 → 706 / 583 → 630 (+8–11 %): the fade and background-image visitors run on every element; all of it in sliced steps. fades 18 → 30, webmd 21 → 30 (the new rules doing their work). Everything else within ±8 ms.
- **Typing, p95 keystroke → next frame (first 4 s / settled):**
  | Fixture | Dark | Light |
  |---|---|---|
  | google-aimode | 27.3 → 27.0 / 26.9 → 27.6 | 27.8 → 26.1 / 27.1 → 25.4 |
  | google-aimode-deep | 27.7 → 28.1 / 27.4 → 28.4 | 28.2 → 28.4 / 28.0 → 27.6 |
  | hydration | 31.5 → 31.6 / 31.6 → 31.9 | 31.4 → 31.0 / 31.4 → 33.3 |
  - 0 keys over 100 ms. The Google fixtures run 0 Aura passes while typing in both engines (≈ 11 ms Aura time early in both, the focus pass included), so their ±1 ms is the run-to-run swing. Hydration runs 2 passes early in both; its Aura time while typing rose 160 → 246 / 174 → 266 ms (the nested-shadow sheet work), with p95 unchanged. One typing load per Google fixture per engine was invalid (typing didn't start) and is left out (3 of 4 rounds).
- **Low-contrast text (< 3:1):** hydration dark 6 → 0, webmd dark 6 → 0, airbnb-chips with the Gray preset 3 → 0 (separate run). Remaining, explained: Google's disabled send button (opacity .4, low with Aura off too: the site's own); "2 more replies" at 2.8:1 on light inside a shadow root (the contrast pass doesn't run in shadow roots: decision below); the Airbnb share glyph on dark (fixed after the metric run by 8-2's third bullet; the metric doesn't read `-webkit-text-fill-color`, so it still counts it).
- **Paint diff vs Session 7, every element that paints differently** (dark and light; +5 s, after scroll, after actions). The other 18 fixtures: 0 differences, `fixture-buttons` included (the blended-button change touched none of its buttons).
  - google-aimode: `div.RDmXvc` cleared → theme fade (G-6); `div.Zze5V` cleared → theme fade (the band, G-5); `div.d4HWzd::before` cleared → theme (the pill, G-5); after focus `div.lgo9kc.vKW4md` theme color → its authored `#000` at opacity .6 (G-7). The +5 s dump isn't comparable in one round (the streamed answer had 130 vs 133 nodes at that instant); after-focus and after-scroll are.
  - fades: GitHub rows' `::before/::after` white → theme; Airbnb arrow's `::before` white → theme (the button stays white); `div.efade` cleared → theme fade; `div.photo` photo → photo under the theme scrim (X-10: it has a caption); `div.scrim` (dark scrim on the photo) cleared → kept as authored. **Bug found by this diff and fixed:** before the fix the scrim was repainted in the theme color (a whitish wash on the light theme): a fade sitting on a url() image is now kept.
  - webmd: `header.drug-header` decorative image → none (themes); tab row `::before/::after` `#edf0ff` → theme; `div.photo-hero` photo → photo under the theme scrim.
  - masks: after focus (and after scroll, the field still focused) the label white → theme (F-2).
  - hydration: 240 nested-shadow `div.card` (two and three levels deep) white → transparent (8-2).
- Engine tests: 292 (`npm run test:engine`), green; 5 new cases (scrim × opacity, fades not cleared, fade color, fill layers / gradients in `effectiveBackground`, blended narrow buttons).

### Decisions needed (answered Nov 16: 1 yes if typing holds, 2 keep, 3 yes)
1. Contrast pass inside shadow roots (the "2 more replies" case; Session 1 root cause #5): a contrast visit per shadow element (~7,000 on the hydration fixture). Add it?
2. Keep the blended-button change (a narrow neutral button that matched its container blends into the themed one)? It changed nothing in the fixtures; real sites decide.
3. U-1 and the Walmart country popup (8-7): Session 8b (Nov 17–18)?

### Only the phone can confirm
- G-5/G-6/G-7 shapes come from desktop Chrome at 500 px: whether the phone's composer pill is also a `::before`, whether its "Show more" uses the same fade element, and which element dims the page.
- X-10: whether WebMD's image CDN answers CORS for Safari (else the hero gets the scrim, not the drop).
- X-11 flash: not reproduced; if it remains, say which bar flashes and whether it's on open, close or both.
- Load-4/X-7: Aura's surfaces are identical live vs reload; check whether scrolling after the live apply updates the bars.
- Type-1 on Reddit (nested shadow roots now get the sheet: watch for typing lag and for nested comments looking different).
- X-9 Airbnb: the arrow button at the row's right edge may still be a white square.

## Session 8b — Nov 16 phone findings — done Nov 17; not committed (phone check first)
DOM sources in order: phone-shaped markup (Playwright Chromium, iPhone 15 profile, against the live site, network outside the sandbox, asked first), then Claude in Chrome, then screenshots (marked a guess).
- [x] Session 8 committed as `67ea538` (the A/B baseline); worktree `../Aura-s8` replaces `../Aura-s7`; `tools/harness/out` cleared.
- **Sources.** Playwright's iPhone capture worked for urbanplates.com (order page, checkout with a cart, menu dialog) and airbnb.com (listing photos). Google answered both headless and headed Playwright with its `/sorry` captcha page (not worked around), so G-6 rests on **desktop** markup read in Chrome plus the screenshot. Walmart's popups: desktop markup at 500 px. Reddit: blocked in Claude in Chrome, so X-9 stays **a guess** (`fixture-buttons`).

### 8b-1 G-6 "Show more" (desktop markup + screenshot)
- Cause: the button sits on `.zNsLfb` (relative, z-index 2, page color) inside absolute `.lACQkd`. The strip clears it and no rule painted it back (the fade `.RDmXvc` was already themed by Session 8). Why it varied: on an AI Overview the fade's opaque end covers the button area, so the missing backing doesn't show; on an entity panel the text runs on under the button.
- Fix (mask category): a **stacked cover**, i.e. a relative element with z-index > 0 directly inside an absolute layer (parent or grandparent), 40+ px wide and 4–160 px tall, whose authored paint matches the page, is painted the themed page color (`isStackedCover`, `H.isStackedCoverShape`). `fixture-google-aimode` gained the entity-panel collapse (`.ent`, inserted at 1.2 s; a guess at its markup).
- Phone only: whether the phone's expander uses the same `.zNsLfb` backing (uc davis, ashwagandha).

### 8b-2 X-9 Reddit Save (a guess)
- Cause (assumed): the Save button sits two shadow roots deep. Nested roots got only Aura's sheet, so `settleButtons` never ran there, and Save's `color: inherit` gave white text on `#e5ebee`.
- Fix: buttons inside nested roots are collected while the sheet is copied, then settled once per pass in chunks of 64 (`NESTED_BUTTON_CHUNK`). This is not the full per-element steps. Settling one root at a time took hydration's settle step from 24 to 96–146 ms; the single batch made a 28 ms task, hence the chunks.

### 8b-3 Contrast pass in shadow roots (Decision 1)
- The contrast visitor now runs over top-level shadow elements as one sliced step (skipped on split themes). Typing held (A/B below), so it stays.

### 8b-4 Urban Plates (phone-shaped DOM)
- **F-2:** `span.listboxLabelVisualLabel` gets its fill (`#f7f8f4`) only under `:focus`, with `transition: all .3s`. The focus settle and the scoped pass both ran mid-transition. Now the mask rule re-runs on the field's candidates after the longest transition plus two frames (capped at 1 s).
- **U-1:** `.menuContentCategoryHeader` is sticky inside an open non-modal `<dialog>`. The sticky visitor treated anything inside a dialog as overlay chrome and skipped it. Now a sticky element is skipped only when it is itself an overlay root. The site header (`.headerInner`) isn't sticky on the phone page (`#page` scrolls under it); it is themed as before.
- **F-3 validation bar:** `.checkoutStickyPaymentButtonsWrapper.active` is sticky, transparent and has a backdrop blur. `classifyAuthoredPaint` read it as clear. Frosted glass (transparent + backdrop blur, not covering) is now a surface: painted `--aura-overlay`.
- **F-3 white lines:** `.checkoutLeft { border: 1px solid #e9e9e9 }`. New rule (dark themes only, controls and buttons excluded): a light border that barely differs from the authored fill it edges (contrast < 1.3) takes `--aura-border`. A border drawn in the text's color (an icon's ring) is left alone; the A/B's border dump caught Airbnb's tab-bar icons, fixed before the report.
- **F-3 dropdown:** `div.listboxList[role=listbox]` *is* painted (static ARIA rule). It reads as see-through because `--aura-overlay` equals `--aura-bg` in the flat themes. Decision below.

### 8b-5 Walmart popups X-12 (desktop markup at 500 px)
- Cause: an absolute, z-index:auto layer hanging off a 48 px anchor > `.BaseHighlight` > a navy card. The popover rule only looked at elements with a z-index; smallSurfaceSteps released clear roots.
- Fix: an absolute z-auto element is nominated when it hangs ≥ 16 px outside its offsetParent or sits over media in it (`hangingPopovers`); its clear roots are evaluated, not released. The card is now themed. The arrow (`.BaseHighlight::before`) stays navy (decision below).

### 8b-6 Airbnb photo pills A-5 (phone-shaped DOM)
- The pill is `rgba(255,255,255,.8)` with `blur(32px)` inside a transparent absolute layer over the photo; the strip made it clear (white text on the photo). Through 8b-5's over-media nomination plus the frosted-glass case it's now `--aura-overlay` with theme text. `fixture-airbnb-chips` gained a listing photo; the "Prices include all fees" pill is a guess.

### 8b-7 White flashes Load-5
- [x] Harness metric `AURA_HARNESS_FLASH=1` (README "Bright flashes"). After every frame until 30 s, it samples a 9×18 grid with `elementsFromPoint`, piercing shadow roots. Bright = alpha ≥ .5 and luminance ≥ .6, media skipped. It reports elements that were bright for a while and then weren't, with frames, the transition and whether Aura wrote inline.
- **Session 8 → 8b, 23 fixtures, dark:** 21 → 19 transient bright elements, **80 → 21 bright frames**. All were at load; none after actions.
  - The biggest source was hydration's nested shadow cards: white for ~54 frames, because a nested root got its sheet only at the next pass. Fixed: a nested root (≤ 3 deep, ≤ 64 per pass) gets the sheet copy and watcher as soon as its host is seen, whether by the shadow watcher or the main observer.
  - The rest are 1–2 frames before the first pass. Tried: starting the first pass one frame earlier. Reverted: that slice then paid the page's first style/layout, a 45–90 ms Aura task.
- Phone only: whether the flashes the phone shows are these (load) or something the fixtures don't have.

### 8b-8 Load flash Load-1
- Harness: on a warm load the cached theme CSS lands at 36–59 ms, before first paint (100–132 ms). A cold load or a cache miss stays unthemed until storage resolves (~330 ms with 300 ms storage latency).
- [x] Debug HUD line 3 (`#aura-debug`): `cache hit|miss: <reason> @Xms ld|int|done/<body children> css Xms fcp Yms ok|LATE <host>`. Miss reasons are not top frame, no resolver, no key, unreadable (N chars) and storage blocked. LATE means the CSS landed after first paint or the body already had content.

### A/B vs Session 8 (`67ea538`)
Chromium headless, 24 fixtures (urbanplates and walmart-popup new), dark + light, visual + typing, 4 rounds with alternating order, each run gated on 1-min load < 6 (2–4 during the runs), medians. A first A/B found two regressions (the earlier first pass, per-root nested buttons), both fixed, then re-run.
- **Longest Aura task:** no regression. late-text stays the longest at 30.2 → 30.3 (dark) and 30.5 → 30.4 (light). Other fixtures are 9–17 ms on both engines, differences both ways. airbnb-explore light had 22/18 ms in 2 of its 4 8b rounds. Three timeline reruns gave 14.3/13.6/9.6 against 11.3/11.7/16.0 on Session 8, so it's noise. 0 tasks ≥ 50 ms on either engine.
- **Layout Δ:** 0 on every fixture, both engines (and after the border fix).
- **Aura ms (load + 5 s):** hydration 285 → 306 (dark) and 284 → 326 (light), from shadow contrast and nested buttons. google-aimode(-deep) 214–219 → 228–248, from the stacked-cover visit. Everything else within about ±10 ms.
- **Typing, p95 keystroke → next frame (first 4 s / settled):**
  | Fixture | Dark | Light |
  |---|---|---|
  | google-aimode | 27.8 → 26.8 / 25.3 → 28.0 | 24.6 → 27.1 / 27.0 → 27.8 |
  | google-aimode-deep | 29.1 → 29.5 / 28.5 → 28.1 | 28.5 → 28.6 / 29.7 → 28.5 |
  | hydration | 31.1 → 29.0 / 31.9 → 30.8 | 34.4 → 32.5 / 33.2 → 32.6 |
  - 0 keys over 100 ms. The Google fixtures run 0 Aura passes while typing on both engines (Aura time 10–12 ms on both), so their ±2.5 ms is run-to-run swing. Hydration runs 2 passes early on both; its Aura time while typing rose 250 → 311 / 270 → 309 ms (shadow contrast and nested buttons), and p95 went down. One Google typing load per engine per theme was invalid (typing didn't start) and is left out.
- **Low-contrast text:** masks light 1 → 0. Others unchanged.
- **Paint diff vs Session 8:** the same 17 elements in all 4 rounds, all intended; the other fixtures show 0 differences, hydration's 7,412 elements included.
  - google-aimode: `div.zNsLfb` (×2) clear → theme page color (8b-1).
  - buttons: nested `button.save` text white → black on dark (8b-2); on light its `#e5ebee` → the theme button fill `#dadade` (the button rule treats it like any light button).
  - urbanplates: `.checkoutStickyPaymentButtonsWrapper.active` clear → theme (frosted glass); `.menuContentCategoryHeader` clear → theme (U-1); after focus on light, `span.listboxLabelVisualLabel` `#f7f8f4` → theme (F-2).
  - walmart-popup: `div.card` clear → theme (8b-5).
  - airbnb-chips: `div.pill`, `div.pill.fees` clear → theme with theme text (8b-6).
  - masks light: `›div.more` (in a shadow root) `#82959b` → black (8b-3, "2 more replies" at 2.8:1).
  - shadow-bars dark: `›span.av` white text on `#46d160` → black (8b-3: 1.9:1 → readable).
  - The `google-aimode` light and `-deep` dark +5 s dumps weren't comparable in single rounds (141/144 and 119/122 nodes at the instant of capture, in both directions).
- **Borders** (not in the paint diff, which compares bg/color/bg-image; an inline-style dump on dark): 48 elements on 13 fixtures take `--aura-border`. All of them are #e3e3e3–#eaecf0 hairlines on authored white (headers, tab bars, cards, late-text posts, the urbanplates checkout card, header and category header) plus Airbnb chips' 50 % white edge. Session 8 left them light on dark. The dump first showed 9 more: Airbnb's tab-bar icons, rings drawn with `border: 2px solid currentColor`. Fixed (a border in the text's color is skipped), re-dumped: only those went away, with 0 bg/color differences and layout Δ 0. That fix came after the A/B: one string compare per bordered side, so not re-timed.
- Engine tests: 295 (`npm run test:engine`), green. 3 new cases: stacked covers, subtle borders, frosted glass. (`effectiveBackground` now also crosses from a shadow root into its host; no case of its own.)

### Decisions needed
1. **Popups and dropdowns look see-through** (F-3 dropdown, possibly others): `--aura-overlay` equals `--aura-bg` in the flat themes, so a themed popup has no edge. Give overlays a slight elevation (e.g. 6 % toward the text color) or a `--aura-border` outline?
2. **Walmart arrow:** keep the navy pseudo-arrow on a themed card, or paint pseudo arrows with their card?
3. **Airbnb pills:** themed `--aura-overlay` (now), or keep the authored frosted glass (white at 80 %) on photos?
4. **Subtle borders:** keep the rule (dark themes only)? It touches many sites' hairlines, so it's worth a look on the phone.

### Only the phone can confirm
- G-6: the phone's expander markup (desktop-sourced).
- X-9: Reddit's real Save markup (guessed).
- X-12: the phone popup's markup (desktop at 500 px).
- Load-5: whether the phone's flashes are the load ones measured here.
- Load-1: the HUD cache line on a flash (hit/miss reason, ok/LATE, host).
- Reddit typing with the shadow-root contrast pass.

### Prompt
```
Session 8b of the Aura release work (repo ~/Developer/Aura). Read RELEASE_PLAN.md ("Nov 16 phone findings", Session 8, Session 8b), TEST_SITES.md and tools/harness/README.md. Screenshots: ~/Downloads/IMG_0702…0709.PNG — look at each before working on its item.

Setup: commit the working tree as "Session 8: Google AI composer/fades/scrim, edge fades, fill layers + nested shadow roots, focus labels, decorative bg images, snapped late writes" (the A/B baseline), remove ../Aura-s7, create ../Aura-s8 at that commit, clear tools/harness/out.

DOM sources, in this order:
1. Phone-shaped markup first: Session 8's G-6 fix was built from desktop Chrome's DOM and doesn't take on the phone. Try Playwright Chromium with an iPhone device profile (devices['iPhone 15']: UA, 390 px, touch) against the live site. That needs network outside the sandbox — ask me before the first run. Record the element's DOM, computed styles and matched rules. If a site blocks it, say so.
2. Claude in Chrome at ~390 px as a second source; say when a cause rests on desktop markup. reddit.com is blocked there. Don't sign in, submit forms or accept dialogs beyond what it takes to see the element. Urban Plates: the restaurant search field ("Search by city or zip") shows F-2 without a cart.
3. Screenshots as a last resort: build the fixture from them and mark it as a guess.

Measurement rules (unchanged): Chromium headless, offline fixtures, one fixture per shape fixed. A/B every change against Session 8 with --compare and explain every paint difference. Check uptime/load first; alternate the A/B order over ≥4 rounds and compare medians. Typing p95 swings ±2.5 ms between runs: check typingEngine before calling a difference real. Layout Δ stays 0 and npm run test:engine stays green. The longest Aura task and typing p95 don't regress; new per-element work goes through runSteps. No engine edits during a run, no harness timing while xcodebuild runs. Fix by category; no per-site rules unless the live DOM proves the general rule wrong.

Scope, in priority order:
1. G-6 Google "Show more" (IMG_0709): see-through on every search on the phone now; the correct fade was seen only a couple of times. Get the phone-shaped DOM for an AI Overview ("what is ashwagandha") and an entity panel ("uc davis"). Find why the fade and the button's container aren't painted, and why it varied (late insertion or class change missing the fade visitor, a different shape, or a fade color that doesn't match what's behind it). Rebuild fixture-google-aimode with the phone shape; keep G-5/G-7/Type-2 as they are (they passed).
2. X-9 Reddit "Save Draft?" Save (IMG_0708): white text on a near-white fill. Likely cause: nested shadow roots get only the sheet copy (shadowRootSteps(host, nested)), so settleButtons never reaches it. Confirm on a phone-shaped DOM if Playwright can load reddit; otherwise extend fixture-buttons with the sheet in a nested root (a guess). Fix: buttons in nested roots, without bringing back the full per-element steps (they tripled hydration's Aura time).
3. Contrast pass in shadow roots (decided: yes, if typing holds): the "2 more replies" case. Sliced; drop it if Reddit/hydration typing p95 regresses.
4. Urban Plates (IMG_0703–0706): F-2 focused label still a white box (why the Session 8 focusin path misses it on the real page); U-1 sticky bars (DIV.menuSidebar #f7f8f4, and the header); the address dropdown and the checkout validation bar transparent (F-3); thin white lines up the card edges.
5. Walmart popups (X-12): "Spanish / Español" (IMG_0707) and "switch to another country". Shape from Session 8: absolute layer > .BaseHighlight > relative #002d58 card.
6. Airbnb photo pills (A-5, IMG_0702): "Guest favorite" and "Prices include all fees" see-through on photos. Find what Aura off paints; fix by category (small surfaces on media).
7. White flashes on dark themes (Load-5): over buttons/text during load, when content loads in, and on tap / opening menus. First add a harness metric: per frame, in the viewport, elements whose background or text is bright for ≥1 frame on a dark theme before settling (load, added content, actions that open menus). Then find the sources — candidates: the site's CSS transitions animating from the authored paint to Aura's (the sheet apply, the site's own class toggles, JS writes not yet snapped) and surfaces that only get Aura's paint at the next debounced pass. Fix by category; report before/after counts.
8. Original-color flash on load (Load-1): sometimes, repeat visits too, Airbnb especially, although the per-site theme cache should theme the first frame. Find which: a cache miss (key, origin/redirect, storage cleared, size), Safari injecting after first paint, or site CSS beating the cached sheet until the full apply. Use the harness for what it can show; for the phone part add the smallest debug-build readout I can check without Web Inspector (e.g. cache hit + first-apply delay on the #aura-debug banner) and tell me exactly what to read off.

Report at the end: what changed with before/after numbers and every paint difference explained; per item the cause, which DOM source it rests on (phone-shaped, desktop or a guess) and what only the phone can confirm; decisions needed from me; a phone check list (site, what to look at, theme). Update RELEASE_PLAN.md (Session 8b section, session log, schedule). Don't commit 8b until I've checked it on the phone.
```

## Session 8c — Nov 18 phone findings + lag audit — done Nov 18–19; phone check Nov 19: G-6, F-2 passed, lag better; R-4, X-11, X-12 failing (see "Nov 19 phone findings")
- [x] Session 8b committed as `00a063a` (the A/B baseline); worktree `../Aura-s8b`.
- **Biggest finding: the phone gets sites' dark CSS.** iOS is in dark mode, so sites with a dark scheme send their dark CSS; Google decides on the server. Every fixture, HAR and Chrome read before 8c had the light CSS. The harness now has `--scheme dark` and `--cpu N`, and `tools/harness/snapshot.js` freezes real pages (iPhone profile, dark scheme) as offline `snapshot-*` sites (README "Snapshots"). Google was read in Claude in Chrome with macOS in dark appearance.

### 8c-1 G-6 "Show more" (Google's dark CSS read in Chrome; Safari part not reproducible here)
- DOM (dark CSS): the fade is a child, `.RDmXvc > .iIXkZe { linear-gradient(transparent 0px, #22242ae6 52px, var(--xhUGwc) 80px) }`, with `--xhUGwc: #22242a` on `:root`; the button's backing `.zNsLfb` is `var(--xhUGwc)`.
- In Chromium the engine themes this markup correctly (new `fixture-google-dark`, dark and gray themes: fade into the theme color, backing in the theme color). On the phone, neither IMG_0719 (white) nor IMG_0725 (gray) has the fade themed; the "bar" under the button is the fade's unthemed opaque end.
- Cause (the one difference left between the two engines): the gradient parser only read `rgb()`/`rgba()` stops. Safari can serialize a computed gradient's stops as written: `transparent` was skipped (the fade then read as **opaque**), hex stops like `#22242ae6` and `color(srgb …)` read as no color (the fade read as **clear**). Either way the fade rule left Google's paint. Fixed: `parseCssRgb` reads `color(srgb …)` and hex, and the stop pattern matches every form (`CSS_COLOR_RE`, `firstGradientStop`). `color(srgb …)` is also how any computed `color-mix()` serializes (Aura's own fills included), in both engines.
- Phone only: confirm on both "uc davis" and "what is ashwagandha", iPhone in dark mode (and once in light).

### 8c-2 Field labels (real DOM: accounts.google.com snapshot; Urban Plates CSS)
- **Line through the label (F-4, accounts.google.com):** the outline `.mIZh1c` and focus ring `.cXrdqd` are siblings of the label's *parent* `.Xb9hP`, so the mask rule never saw a line under `.snByac`. The rule's neighbours now include the label parent's siblings; a field's label is also a mask candidate while its sibling control has focus. Verified on the snapshot: 8b draws the line through the label, 8c shows the notch.
- **White box (F-2, Urban Plates checkout):** the label gets its fill only under `:focus`, and the authored-paint cache is keyed by class name, which focus doesn't change: the focus re-run kept reading "no fill". The focus path now reads fresh. On the real CSS the focused label now paints the theme surface on both themes (before: transparent on dark, `#f7f8f4` on light).

### 8c-3 Load-6 and lag (measured on snapshots at 1× and 4× CPU)
Text-settle metric (`AURA_HARNESS_TEXT`) and per-element step timing with the slowest element named. Causes found and fixed, in order of effect:
1. **Contrast check read the whole page's text per element.** The duplicate-label check ran first, for every element, and built `textContent` of `<head>`/`<body>`/wrappers: megabytes of inline CSS and JSON (70–150 ms single calls). Now it runs only for elements with poor contrast, and reads at most 4 kB (`boundedText`).
2. **Forced style + layout per parser chunk.** A pass started mid-parse turned on the added-nodes fast path, and each parser chunk then forced a recalc and layout of the growing page (GitHub: 30 in one 500 ms task). Off while parsing.
3. **The parse-time pass is restarted at the end of parsing** (DOMContentLoaded), instead of finishing on a third of the page and waiting for a debounced second pass.
4. **First-screen text first:** each pass decides visible text sitting on the theme background before its other steps, over *all* elements (a cookie sheet at the end of `<body>` was past the 4,000-element cap). Text in an element that starts a CSS animation (a sheet sliding in) is decided as it starts.
5. Contrast writes batched (a write then a read cost a recalc each); per-element helpers reordered so the cheap rejection comes first (floating icons, modal cards, nav panels as one O(n) sweep, ads cached, inline highlights).
6. Per-sheet cache for the `!important` background scan (15,000 rules re-read every 5 s), cache for the authored border read (two recalcs a pass on Airbnb).
7. Mutation debounce capped at 300 ms (Walmart menu: a stream of mutations kept restarting the 150 ms quiet wait), and a large batch inside one container is scoped to it.
- Also: Wikipedia's infobox SITE_FIX used `border:` shorthand, which resized the mobile infobox (layout Δ 4,697 → 0). The registrar table's white edge fades (CSS scroll shadows over the element's own fill) take the fill's theme color.
- **Correctness found by the A/Bs:** contrast overwrote `color` on a button's spans after `settleButtons` had decided them (GitHub branch button: black icon); the contrast step now leaves text `settleButtons` owns, and a button's themed fill is written without the site's transition.

### A/B vs Session 8b (`00a063a`)
ab4 finished Nov 18 23:10 (4 rounds, medians, 8b → 8c). Full numbers: `absum4.py` output in the session scratchpad; raw runs in `tools/harness/out/*ab4-r*`.
- **Better:** layout Δ 0 on every site, both schemes. Longest task is down or flat almost everywhere. Dark-text time: snapshot-airbnb dark 3350 → 0 ms, github dark 2700 → 150, urbanplates dark 1250 → 100, google-signin-focus light 700 → 100, reddit-post light 1350 → 900.
- **Explained in 8d (Nov 19) before committing:**
  - **fixture-hydration Aura ms 323 → 660 (dark) / 703 (light): the 300 ms debounce cap (item 7), not typing.** Typing p95 and Aura-while-typing are unchanged; the extra time is in the load. 8b ran 3 passes (one full pass at 2.9 s, because ~3 s of hydration mutations kept restarting the 150 ms quiet wait); 8c runs a full-document pass every ~480 ms during hydration (8 passes). Proven with a scratch copy that only removes the cap: 691 → 294 ms, 8 → 3 passes. Text exposure (`AURA_HARNESS_TEXT`) is 0 either way on this fixture, so the extra passes bought nothing there. **Fixed:** the cap doubles for each pass it forces in a row (300 → 600 → 1200 → 2400 ms) and resets after real quiet. A menu slide still gets its pass at 300 ms (walmart-menu pass list unchanged); hydration drops to 6 passes, ~465–570 ms (single runs; the 8d A/B has the medians).
  - **fixture-walmart-menu light, 100 ms dark text: harmless, the site's own color transition at load.** The one low sample is the ☰ link at ~130 ms (page load, not the menu at 2 s), colored `rgb(38,142,255)`: exactly 85 % of the way from Walmart's `#fff` to the light theme's link `rgb(0,122,255)` on every channel, i.e. mid-way through the fixture's `transition: color .15s`. 8b wrote a redundant inline `color !important` on it (which hid the fade from the sampler); 8c's contrast step correctly leaves it, since the sheet's link color is already readable. Same final color; a 150 ms fade in on load.
  - ucdavis-registrar dark lowMs 4700 → 4800 with final 1: unchanged from 8b, a known leftover.

### Decisions needed
1. **Ship the content scripts minified / without comments?** ~560 KB per frame, about 40 % comments, parsed in every frame (`all_frames: true`). Stripping costs nothing at runtime but makes Safari's Web Inspector harder to read.
2. **Subframes:** the full engine runs in every iframe except known ad/chat hosts. Theme embeds with the static sheet only (no passes/observers)? Cheaper on ad-heavy pages; embedded widgets would get less fixing.
3. Open from 8b: overlay elevation, Walmart arrow, Airbnb pills, subtle borders.

### Not reproducible here
- G-6's Safari serialization (Chromium normalizes stops): the phone confirms.
- Reddit "Save Draft?" (X-9): the logged-out iPhone page has no comment composer; still the 8b guess.
- appointments.ucdavis.edu headers (X-13), Walmart's real menu (captcha page): need a login or a real device.

## Session 8d — Nov 19 phone findings (second pass) — done Nov 19; phone check passed Nov 20; committed
- [x] Session 8c committed as `32e79a8` (the A/B baseline); worktree `../Aura-s8c`. Before committing, the two ab4 regressions were explained (see the 8c A/B section): the hydration time was the flat debounce cap (fixed with a backoff, in `32e79a8`); the walmart-menu light sample is Walmart's own 150 ms color fade (harmless).

### 8d-1 X-12 Walmart "Spanish / Español" popover (real DOM: walmart.com in Chrome at 500 px)
- DOM: the popover hangs off the ☰ button **inside the sticky blue header** (`span.bg-secondary.sticky`, z 5), not off the "How do you want your items?" row as the 8b fixture had it; the card's fill is an **inline** `style="background: var(--color-core-blue-160)"`; its arrow is `.BaseHighlight::before` (#001e60).
- Cause (general, reproduced in Chromium too): an inline `background` shorthand with a `var()` makes every background longhand a pending-substitution value. `getPropertyValue('background-color')` reads `""`, and the first longhand write blanks the whole shorthand (checked live: write then remove → transparent). So the site's fill was gone after Aura's first paint: the next probe of the layer (any class/style change nearby, which the live page makes) read "transparent", released the card, and the strip left it see-through. The fixture never re-probed. **Fix:** at the start of each pass (and per shadow root), an inline `background: var(--x[, fb])` whose variable resolves to a color is rewritten as `background-color: var(--x…)`: identical paint, token still live, and every save/probe/restore path works on it (`expandInlineVarBackgrounds`). Category: inline design-token backgrounds (React design systems).
- **Arrow:** tooltip arrows drawn as a `::before`/`::after` on the card or a wrapper around it now take the card's paint when their authored fill equals the card's (`addPseudoNubs`, overlay and popover roots, through the pseudo-override sheet; the probe lifts the marker for the read). Before: the navy diamond.
- Fixture `fixture-walmart-popup` rebuilt: the header popover (inline var fill, inline translate3d, `transition: all 0s`) plus a class flip at 2.5 s that forces the re-probe. 8c: card transparent after 2.5 s (the phone's IMG_0742); 8d: themed, arrow themed, both themes.

### 8d-2 X-11 Walmart ☰ menu flash (real DOM read the same way)
- DOM: "Language | English" is a full-width `button.bg-white` and "Country, language and currency" a white pill `button` (`border-radius: 1000px`, `transition: all .1s`); the drawer has 5 white buttons and no panel fill. The 8 fixture modeled the rows as plain text, which is why it passed.
- Cause: the sheet turns the buttons' text light at once, but their fill is decided by `settleButtons` in the debounced pass (≤ 300 ms after the rows are added): light text on white for that long. **Fix:** buttons in nodes the site just added (≤ 24 per batch) are settled in the MutationObserver callback, before the next frame (`settleAddedButtons`), with the same gates as the added-text path.
- Flash metric (`AURA_HARNESS_FLASH`, dark, rebuilt `fixture-walmart-menu`): 8c 10–11 frames white on open and 17–19 on reopen; 8d none. The 1–3 one-frame items at ~110 ms are the fixture tiles' own `transition: all .1s` at first paint, in both engines (bisected).

### 8d-3 R-4 Reddit thread connectors (dark-scheme `reddit-post` snapshot)
- **What the black squares are:** a *mask*: a small box painted the page's own color to hide part of a line. Here `.more-comments-partial::before { position: absolute; inset-inline-start: -24px; width: 24px; height: 100%; background-color: var(--color-neutral-background) }` (#0E1113 under iOS dark mode), hung beside the "N more replies" row so the parent's thread line stops at the curve. Aura's mask rule (Session 7) handles **elements** only, and the strip can't reach pseudo-elements, so it kept #0E1113: black squares on a colored theme. Reproduced on the snapshot (8c), gone in 8d.
- **Fix (category):** pseudo-element masks. The fade visitor already reads `::before`/`::after` on positioned hosts; a small (mask-sized) solid absolute pseudo whose fill matches what its host sits on is painted the themed color of what's behind it now (`settlePseudoMasks`). An unknown backdrop is no match (a solid pseudo is a dot or badge far more often). Nested comments sit deeper than the ancestor walk, so the page's own root fill is the fallback (`authoredPageFill`: Aura's root background is lifted for one read, the sheet's root background rules are guarded by `[data-aura-rootprobe]`, `color-scheme` untouched; cached per root classes).
- **Other sites with this shape:** floating labels on outlined fields (Google sign-in, Urban Plates: F-2/F-4), "—— or ——" dividers on login pages, timeline/stepper connectors (order tracking), other threaded comments. Not covered: a pseudo mask inside a shadow root (the override sheet is document-only, as for fades).
- `fixture-masks` gained the pseudo shape (8c: `#0E1113`; 8d: the theme color, both themes).

### 8d-4 Gmail GM-1…GM-4 — deferred to v1.0.1 (decided Nov 19); **moved back before release on Nov 21 (Session 12, signed-in Chrome with device toolbar)**
- Gmail serves its mobile web UI (app banner, "Primary" arrow button) only to phone user agents. Your signed-in desktop Chrome was redirected from `/mail/mu/` to the desktop UI, Claude in Chrome can't change the UA, and Playwright with an iPhone profile isn't signed in (no sign-in by me). No phone DOM, so no fix this release.
- Likely categories, for 1.0.1: GM-1/GM-2 light gradient or image buttons and a light toolbar strip (buttons/bg-image rules); GM-3 a text color the contrast step misses; GM-4 a sticky header whose fill is stripped (layer rule). Needs the mobile DOM: e.g. you open Chrome DevTools' device toolbar (iPhone) on mail.google.com/mail/mu/, then I read styles/structure only.

### 8d-5 G-8 AI Mode strip under the focused composer — deferred to v1.0.1
- Most likely an element of Google's dark CSS (`#22242a`) that becomes opaque only while the composer is focused and sits above the page dim. Neither AI Mode fixture models it; a fix would rest on a guess on a surface you're happy with, so it isn't low-risk. Needs a focused-state read of AI Mode (Chrome, macOS in Dark).

### 8d-6 Also
- Mutation debounce backoff (in `32e79a8`): see the 8c A/B section.

### A/B vs Session 8c (`32e79a8`)
ab5: 34 pages (25 fixtures, 9 snapshots), both themes. 3 rounds in `--scheme dark` and 2 in `--scheme light`, alternating engines, gated on load < 6.
- **Layout Δ:** 0 everywhere.
- **Low-contrast text:** unchanged, except one Urban Plates run (see below).
- **Longest Aura task:** no regression. Differences are within run-to-run noise (±5 ms on fixtures, ±20 ms on snapshots, both directions).
- **Typing p95:** unchanged (Google AI Mode and hydration, ±1.5 ms).
- **`fixture-hydration`:** Aura ms 461→520 (dark scheme) and 482→583 (light scheme); 5→6 passes.
  - This is the debounce backoff giving one more pass than 8c's flat cap gave in these runs. It's still well under ab4's 691 ms.
  - The longest task went down (17.8→14.7 ms).
- **Paint differences, all explained:**
  - Reddit "more replies" (4 elements): `::before` changes from #0E1113 to the themed page color. This is R-4.
  - `fixture-masks` `.more-partial::before`: the same fix, on the fixture.
  - `fixture-walmart-popup` (3 elements):
    - The country card goes from transparent to themed. This is X-12, the inline `var()` fill.
    - Both arrow `::before` pseudos go from #001E60 to the card color. These are the pseudo nubs.
  - `fixture-airbnb-login` "Accept all" #222 (dark theme): a **regression, fixed**.
    - The added-node button path decided it `distinct`, which was right. On the next pass, the first loop read our kept distinct fill as the button's own fill, skipped the container probe, and decided `none`, so the lift was lost.
    - This existing flip would hit any `distinct` button re-decided across passes. A button holding a distinct fill now always has its container probed.
    - Rechecked: lifted rgb(64,64,66) again; no other differences on the 7 affected pages.
    - ab6, a full one-round rerun in both schemes with the fix: against 8c, only the expected R-4, X-12 and masks differences plus the Airbnb heart flake remain. Layout Δ 0 everywhere.
  - Flakes in 8c too, not 8d:
    - `snapshot-airbnb` active-tab heart, pink or link blue. Airbnb's own `transition: color 300ms`. 8c flipped in 3 of 6 single-site runs.
    - `snapshot-github` two icons, black or white. Both states appear in 8b, 8c and 8d runs.
    - `snapshot-urbanplates` store-list text black in 1 of 5 8d runs, 11 low-contrast elements. ab4-r4-8c had the same 11. 2 of 40 runs overall.
  - The Walmart menu buttons (X-11) don't differ in the 5 s dump. 8c and 8d end the same; the fix is the 0-frame flash, measured separately.

### v1.0.1 list
- ~~GM-1…GM-4 Gmail mobile web~~: moved to Session 12 (release blocker, Nov 21).
- G-8 AI Mode strip under the focused composer.
- Pseudo masks and pseudo fades inside shadow roots.
- Urban Plates store-list text flake (2 of 40 harness runs, 8c and 8d alike).

## Session 9 — Regression + App Store submission (was Session 7)
- [ ] Full TEST_SITES pass (dark + light + one split preset). Fix only regressions. Includes the Nov 5 rows: B-2 Bearbottom Find my size, F-1 Google Form, X-6 Walmart order page, A-4 Airbnb chips.
- [ ] Release build: verify the debug stub was swapped in (HUD unreachable), no console noise, version/build bumped.
- [ ] Privacy:
  - App Privacy = Data Not Collected.
  - Justify `<all_urls>` in the review notes ("applies on-device CSS; no page content leaves the device").
  - Privacy policy URL is live.
  - PrivacyInfo.xcprivacy is present for each target (already done).
- [ ] Review-guideline risks for content-modifying extensions:
  - 2.1 completeness: the extension must visibly work. The reviewer steps are in SUBMISSION_READINESS.md.
  - 4.2 minimum functionality: themes, custom themes, per-site settings.
  - 5.1.1 data/permissions: explain the broad host access.
  - 2.3 accurate metadata: screenshots must show real themed Safari pages.
  - 5.2 IP: don't feature third-party branding prominently in screenshots.
  - Ad iframes: confirm the SafeFrame check is in content.js (SUBMISSION_READINESS item 1).
- [ ] Xcode:
  - Uncheck the legacy TintExtension target in the Archive scheme.
  - Archive TintApp and upload.
  - Fill in the review notes and submit.

### Session 9 progress (Nov 20)
- **Engine tests:** `npm run test:engine` 299/299.
- **Release build (read only, nothing changed):**
  - The "Stub auraDebug.js (Release)" phase runs after Resources in `TintExtension Extension`, fails the build if the file is missing, and Archive uses Release. `content.js` reaches the HUD and inspector only through `DBG` (null with the stub).
  - `AURA_DEBUG_LOGGING = false` in `content.js` and `background.js`; every `console.log` is behind it. Failure-path `console.error`/`warn` stay on. RN `src/storage.js` has 12 ungated `console.log`s (device log only; left).
  - SafeFrame: `content.js` `applyTheme()` returns in a SafeFrame ad frame and on ad-network hosts (SUBMISSION_READINESS item 1 is done).
  - Versions: every target is 1.0 (1) through `$(MARKETING_VERSION)`/`$(CURRENT_PROJECT_VERSION)`; a bump only if a build 1 was uploaded before (asked).
  - PrivacyInfo.xcprivacy in TintApp, the extension and ContentBlocker (and FocusFilter, not embedded); all `NSPrivacyTracking` false, no collected types. No network calls in the app or the extension.
- **Found:** Settings → Focus Mode ("Automatic Themes") is reachable, but FocusFilterExtension isn't embedded, so the Focus-mode mapping can't work; the time-of-day schedule does (2.1 risk; asked whether to hide the row). The live privacy page (gh-pages) still lists alexmartens1111@gmail.com; `docs/` on main has alxndr.martens@gmail.com.
- **App Store Connect drafts:** review notes, App Privacy, guideline checklist, screenshot shot list in a Claude doc (https://claude.ai/artifact/6BHrzpZnPapfMeAnKt9q8i).

### A/B vs Session 8c (`32e79a8`), release baseline (ab7)
Same 34 pages as ab5/ab6 (25 fixtures, 9 snapshots), both themes, Chromium. 2 rounds `--scheme dark` (order alternated) and 1 round `--scheme light`, gated on load < 6; plus 8c-vs-8c and 8d-vs-8d controls.
- **Layout Δ:** 0 everywhere. **Low-contrast text:** identical (the same 1 element on airbnb-chips dark, google-aimode light, ucdavis-registrar dark in both engines). **Unthemed ms:** 0–6 ms blips in both directions (noise).
- **Paint differences, all explained (identical in all three pairs, none in 8d-vs-8d):**
  - `fixture-masks` `.more-partial::before` and `snapshot-reddit-post` 4 × `faceplate-partial::before`: #0E1113 (light scheme: #FFF) → the theme's page color. R-4 pseudo masks.
  - `fixture-walmart-popup`: card `div.flex` transparent → themed (X-12 inline `var()` fill); both `.BaseHighlight::before` arrows #001E60 → card color (pseudo nubs).
  - Flake: `snapshot-airbnb` dark active-tab heart, link blue vs pink (dark r1 only; 8c-vs-8c shows the same flip). GitHub icons and the Urban Plates store list didn't flip this time.
  - `fixture-google-aimode` "DOM differs (141 vs 144)" in some pairs: the fixture's streamed answer/entity panel racing the dump; 8c-vs-8c shows it too. Not comparable, not a difference.
- **Timing:** totals per run within noise (Aura ms Σ 8c/8d: 14.9/15.2 s, 17.1/14.8 s, 16.7/15.4 s). `snapshot-airbnb` dark max task looked higher in 8d (133/221/136 vs 106/110/107); rerun 5 × alternating at load 2: 8c 108–214 (median 117), 8d 110–174 (median 139), Aura ms medians 1501/1496, settled 2926/2850. Noise. Typing p95 unchanged.
- No regressions; no engine changes this session.

## Sessions 10–15 — Nov 20/21 phone findings, category fixes, self-directed sweep (release slips to after 15)
Nov 20 phone pass (IMG_0751–0778): ~15 visible defects on Airbnb, GitHub, Google AI Mode, Amazon, ChatGPT, Target, Booking. Not user-ready; fix by category across all sites, then a self-directed sweep and a perf pass. Session 9's release checks stay done; submission happens in Session 15 (moved from 13 to 14 on Nov 21 after the findings added C9/C10, then to 15 after the S11 phone check made Gmail a blocker).

### Nov 20 findings by category
| ID | Site / screenshot | What's wrong | Category (engine cause, likely) |
|---|---|---|---|
| A-5 (still failing) | Airbnb "Prices include all fees" (0751) | Outlined pill with no fill over listing text | **C1 transparent floating layers**: a frosted/translucent pill, `rgba(255,255,255,.8)` + blur, stripped and never repainted |
| A-6 | Airbnb "Inspiration…" tab row arrows (0752 vs 0754 light) | White square arrow buttons and a white fade on a dark theme | **C3 fades** + **C2 light controls**: the row's arrow button fill and its fade gradient aren't themed (X-8 covered only the `::before` fade) |
| X-16 | GitHub ☰ first open after reload (0756/0757) | Safari top and bottom bars white on first open, themed on every later open | **C5 first-interaction lag**: the full-screen panel appears before Aura re-syncs theme-color / tint candidates; the second open hits the cached paint |
| X-17 | GitHub "Approve and merge" chapter pill (0758) | A light progress fill sweeps under white text | **C2 light controls**: an animated inner fill element (width/transform transition) keeps its light fill under themed text |
| X-18 | GitHub "Next chapter" tooltip (0758) | Dark vertical bar through the tooltip text | **C1/C3 pseudo nubs**: possibly the 8d nub fix painting a stretched pseudo. **Check 8c vs 8d first; if it's an 8d regression, it's the top fix** |
| X-19 | GitHub lower section (0758/0759) | Light grid section stays light on dark | **C4 backgrounds**: a section filled only by a background-image pattern on a light base, kept as "decorative image" |
| X-20 | GitHub X / Amazon menu X (0757, 0763) | Purple/blue square around the close button | **C6 Aura's own rule**: `:focus-visible { outline-color: var(--aura-link) }` (content.js ~1294) brands focus rings that programmatic focus triggers on touch |
| G-9 | Google AI Mode, first composer open (0762, 0765) | Strip under the composer isn't themed until reopened; composer shows Google's gray until typing | **C5 first-interaction lag**: composer and band mount or restyle on focus; Aura themes them only on a later pass |
| G-10 | Google AI Mode, sometimes (0766) | Theme-color curtain over the whole page for ~1 s after opening the composer | **C1 layers**: the page dim (`.lgo9kc`, `#000` + opacity transition) painted with the theme color mid-transition → opaque curtain |
| AM-1 | Amazon search suggestions (0769/0770/0778) | Dropdown transparent; suggestions overlap the nav text | **C1 transparent floating layers** (absolute dropdown, no z-index role) |
| AM-2 | Amazon search button (0769) | Grey square; magnifier invisible | **C2 light controls** / icon: the icon is a sprite or background-image (or dark SVG) on a themed fill |
| AM-3 | Amazon search field edges (0769) | Blue corner slivers at the left edge | **C4**: the field's border-radius / gradient border is partially themed |
| CG-1 | ChatGPT ☰ (0771/0772) | Theme flashes, then ChatGPT's own dark sidebar (#212121) and coral links take over | **C7 site's own dark CSS + late-mounted drawer**: token-based surfaces (`--sidebar-surface` etc.) beat Aura's sheet after hydration |
| TG-1 | Target sticky filter chips (0773, 0775) | White arrow disc + fade over the chips; the sticky row goes see-through over products | **C2 + C3** and **C1 sticky** |
| TG-2 | Target "Label info" accordion (0774) | Expanded/active row light (#f5f6f7) with light text | **C2 stateful fills**: an `[aria-expanded]` active-row fill isn't decided |
| TG-3 | Target "Show more" fade (0774) | Grey glow fade around the clipped text | **C3 fades** (the gradient fade of a collapsed block) |
| BK-1 | Booking "Done" (0777) | Disabled light button, light text | **C2 disabled controls**: no `:disabled` / `aria-disabled` handling exists in content.js |
| Perf | Amazon, Reddit, AI chat typing; first-load theming | Slight input lag; theme load could be faster | **C8 performance** |

### Category fixes (rules apply on every site, no per-site code)
- **C1 Transparent floating layers.** Popups, dropdowns, tooltips, frosted pills, sticky rows, page dims.
  - An absolute or fixed layer that overlaps text and has authored paint (solid, translucent, or backdrop-filter) keeps an opaque themed fill.
  - Translucent dims and scrims stay dims: never theme-color an element whose opacity is transitioning, or whose authored color is black/white at alpha.
  - Reuse the authored-paint probe and layer engine from Sessions 4/8b (`visitStickyElement`, the overlay pass, hanging-popover rules).
- **C2 Light controls on dark themes.** One decision path for every control-like element.
  - Covers buttons, chips, discs, arrows, active/expanded rows, progress fills and disabled states.
  - Rule: if the fill is light and the text or icon would be light, either theme the fill (keeping it distinct from its container) or keep the authored text color.
  - Extend `settleButtons` / `settleAddedButtons` with `:disabled` / `aria-disabled`, `[aria-expanded="true"]` / `[aria-selected]` / `[aria-current]` rows, and animated inner fill elements.
- **C3 Fades and gradients.**
  - Every gradient whose stops go to a light color, or to the page's authored background, re-targets the themed color behind it: element fades, `::before`/`::after` fades, collapsed-content "show more" fades, carousel-edge fades.
  - Generalizes `settlePseudoMasks` and the X-8 fade visitor to element gradients and to the controls that carry the fade.
- **C4 Backgrounds and patterns.** A large section whose base color is light and whose image is a repeating pattern (grid, dots) gets the theme base, with the pattern kept at reduced contrast or dropped. Field borders and gradient borders are themed in full or not at all.
- **C5 First-interaction lag.**
  - Whatever appears on the first open, focus or expand is themed in the same frame. Extend the added-node fast path (8d `settleAddedButtons`) to added layers, attribute/class flips on open (`aria-expanded`, `open`, `hidden` removal) and focus.
  - Re-sync theme-color and tint at once when a full-screen layer appears.
  - Pre-theme hidden-but-present menus during idle time so the first open is already painted.
- **C6 Focus rings.** Stop branding `:focus-visible` outlines. Keep the site's outline but swap its color only when it would be invisible on the themed background. A one-rule change.
- **C7 Sites with their own dark CSS.**
  - Read the site's design tokens on `:root` and on drawer roots (`--*-surface`, `--bg-*`) and override them with themed values at the same specificity, re-applied when the site toggles its theme class.
  - Fall back to the per-surface paint path when no tokens exist.
- **C8 Performance.**
  - Input: typing-path profile on Amazon, Reddit and ChatGPT shapes. Aim for zero Aura work per keystroke outside the edited subtree, and coalesce contrast work on input to idle time.
  - Load: measure cache-hit first paint and time to settled on snapshots. Precompute the first-screen pass from the per-site cache, and start the shadow-root slices earlier.
  - Gate: typing p95 and load must not regress on any page in A/B.
- **C9 Icon contrast (added Nov 21; RL-1, DP-2).**
  - Small icons (≲ 48 px): an inline `<svg>` whose shapes resolve to one non-`currentColor` fill/stroke, or a `mask-image`/`-webkit-mask` icon with a solid `background-color`.
  - Under 3:1 against the themed backdrop (`effectiveBg`) → the theme text color (the link color inside a link).
  - Skip multi-color marks via `svgShapesLookMultiColor` (content.js ~2919); never touch `<img>` (pass 3g owns logos); keep brand icons that already pass 3:1.
  - Small-surface pass; pure decision in `themeHeuristics.js` with unit tests; fixture + A/B.
- **C10 Scrims and dims (added Nov 21; G-10).** A dim keeps its authored alpha and opacity transition; only its color becomes a dark shade of the theme (`color-mix` of `--aura-bg` toward black). Never opaque (Nov 20 curtain), never left plain gray (Nov 21).
- **C11 Content over imagery (added Nov 22; CW-1).** A panel whose box covers a painted image, canvas or video behind it keeps a fill: a dark theme shade at its authored transparency, backdrop blur kept (the C10 color approach). Ordinary cards on plain page backgrounds are unaffected. Nearest existing rules: A-5 photo pills, F-3 frosted glass.
- **C12 Readability everywhere (added Nov 23; X-21, BK-2, TG-4, AM-4, CG-3; user emphasis).** C2 reached the cases it was shown, not all controls.
  - **Invariant:** on a dark theme, no control is a bright light slab, and no text or icon is under 4.5:1 (text) or 3:1 (icons) against what it actually sits on.
  - **Light-filled controls** (chips, rating boxes, pills, discs): take a theme shade kept distinct from the container, with the text re-decided against that shade. Brand-colored fills (red "Add to cart", blue "Join Prime") keep their color.
  - **Selected/active controls** (CG-3) keep a fill that marks them as selected.
  - **A fill the engine changes** re-decides its text and icon colors in the same step (AM-4: the fill went dark while the icon stayed dark).
  - **Harness detectors over every page, both schemes:** extend `lowContrast` to icons and to controls; add a "bright slab" detector (a control with luminance well above the theme background, on a dark theme). The detector counts go into every A/B; target 0 on the snapshots.
- **C5b Decide on show/insert (added Nov 23; AM-1, R-5, A-6).** A surface that appears late (a popover shown, rows inserted while scrolling, a carousel fade re-rendered on scroll) is decided in the MutationObserver callback before the next frame, like CG-2's `settleRevealedLayers`. Bounded per batch; never while typing. Fixtures check the first frames after the reveal, not the settled state.

### Sessions (each: live DOM read, then fix by category, then fixtures, then A/B vs the previous commit, then a phone check; commit when the user says)
- **Session 10: user-found issues, C1 + C2 + C6 (the biggest visible share).**
  - Live phone-shaped DOM for Airbnb, Amazon, Target, Booking, GitHub.
  - First, X-18 8c-vs-8d bisect. Then build fixtures that model each case, both schemes.
- **Session 11 (re-planned Nov 21): the top remaining user-visible issues.** Commit Session 10 first (baseline).
  - C5 first interaction: G-9 (mount/focus must do what blur does), CG-1a (link → text color flash; decide nav/menu links in the first pass), X-16 (GitHub first-open tint).
  - C10 scrims: G-10.
  - C7 + C3: CG-1b (ChatGPT drawer tokens, header/footer band and its gradient fade, gray circles).
  - C1: AM-1 (read Amazon's mobile markup in Chrome at ~400 px, mobile UA if needed; else ask the user for a phone Web Inspector capture); recheck AM-2/AM-3.
  - DP-1 if the S10 build doesn't already fix it.
  - Harness: the "first interaction" scenario (open → dump → close → reopen → dump; the dumps must match) and a tint probe on first open.
- **Session 12 (re-planned Nov 21): phone-truth capture, then the S11 phone failures and Gmail.** Baseline: the S11 commit (CG-2 predates S11).
  - **Why:** every S11 fix that failed on the phone (G-9, CG-1, AM-1) was built from desktop-Chrome or Playwright reads; the one built from phone-shaped markup (GitHub, X-16) held. Gmail's mobile UI needs a phone UA and a signed-in session.
  - **Capture (no Web Inspector, no Simulator: user, Nov 21; the Mac can't run the Simulator):**
    1. **Your phone screenshots** first: the ground truth for what fails and when.
    2. **Playwright iPhone profile** outside the sandbox (approved through S12): WebKit `webkit_mac14_special-2251` first (closest to Safari; it hung only inside the sandbox), else Chromium 1243. ChatGPT, Amazon; with Aura loaded where the harness can.
    3. **Claude in Chrome** for Google (Playwright gets a captcha) and for Gmail in your signed-in Chrome; the agent asks you to turn on DevTools' device toolbar (iPhone) on that tab, since Claude in Chrome can't change the UA. Gmail: structure and computed styles only, never message content, never anything that acts.
    - A read-only snippet `tools/harness/phone-dump.js` (via Playwright `page.evaluate` or Claude in Chrome's JS tool): subtree mode (classes, role/ARIA, inline style, `data-aura-*` marks, rect, computed bg / color / bg-image / mask / position / z-index / opacity / visibility / display, ::before/::after) and timeline mode (MutationObserver + per-frame paint samples for ~3 s after an action: G-11, CG-2, AM-1 flashes).
    - Fixtures must reproduce what the screenshot shows; a fixture that passes but contradicts a screenshot means the read was wrong, so the fix doesn't ship.
  - **Pages, in order:** Google AI Mode (G-9 toolbar, G-11: rest, then focus); ChatGPT (CG-1a/b, CG-2: home, then ☰); Amazon (AM-1 timeline while typing, AM-3 corners); Gmail (GM-1…4: inbox, ☰ menu top and bottom, an email with Details, scrolling).
  - **Fix by category from the reads.** Hypotheses to test, not assume: G-9 the phone toolbar is a different element than the desktop one; G-11 the pill is re-mounted/replaced on focus and loses its inline paint until the next pass; CG-1 the phone drawer mounts on open instead of sitting closed and `inert`; AM-1 `#suggestions2` is re-created per keystroke or released by a later pass; CG-2 pre-existing, a dark band or fade under the composer. Gmail (8d-4): GM-1/GM-2 light gradient/image buttons, GM-3 a missed text color, GM-4 a stripped sticky fill.
  - **Then (Nov 22 findings), after the blockers:** CW-1 (C11 panels over imagery), KR-1 (krillion's Safari bars keep the site's navy: inner scroll container, fixed edge layer or theme-color meta?), R-5 (Reddit connector masks on comments loaded after scrolling keep Reddit's dark fill). If the session runs long, these three move to Session 13.
  - Fixtures rebuilt from the phone-shaped reads (fail on S11, pass on S12); the first-interaction scenario gains a timeline/flash check. A/B vs the S11 tree, dark and light, ≥ 2 alternating rounds.
- **Session 13 (re-planned Nov 23): readability everywhere (C12) + late surfaces (C5b) + the S12 phone failures.** Baseline: the S12 commit.
  1. **C12 readability** (user emphasis):
     - phone-shaped reads of X-21 (Airbnb chips, "Ask Target"), BK-2, TG-4, AM-4, CG-3;
     - fixtures that fail on S12;
     - the C12 rules;
     - the `lowContrast` + bright-slab detectors run over all snapshots and fixtures, dark and light, before and after;
     - a live sweep of TEST_SITES with the detectors if live capture is extended.
  2. **C5b decide on show/insert:**
     - AM-1 (opaque at once);
     - R-5 (no flash on late rows);
     - A-6 (carousel fade re-rendered on scroll);
     - first-frame fixtures, each failing on S12.
  3. **CG-1b ChatGPT bands and circles:** re-read the phone drawer open (bands `.xkwynen`, token `--x38ouj3`, mask fades, circles). Find why the fixture passes while the phone fails, then fix.
  4. **C11 content over imagery:** A-5 (Airbnb photo pills, failing since Nov 16) and CW-1 together.
  5. **G-9/G-11:** only with a screen recording of the first composer open from the user; otherwise carry.
  6. **KR-1:** first-frame paint for fixed full-screen gradient layers (`fixture-boot-screen`).
  - **If time is left, else Session 14:** C9 icons (RL-1, DP-2, AM-2), TG-3, X-19, AM-3, the stacked-bar reject cache (~10 ms/load on GitHub).
- **Session 14 (re-ordered Nov 27, user: late content is #1): LT-1, then the ChatGPT drawer, then readability, then the sweep.** Baseline: S13 + 13b, committed at the start (worktree `../Aura-s13`). Prompt below ("Session 14 prompt").
  1. **LT-1 late content.** Measure first:
     - a phone-shaped infinite-scroll fixture (Amazon/Airbnb cards in batches of 10–30, innerHTML and re-render) with first-frame checks per batch;
     - a text-settle-on-scroll metric in run.js;
     - live phone-shaped reads of Amazon and Airbnb while scrolling.

     Then one general fix: viewport-first, frame-bounded chunks instead of bailing; and/or theming content near the viewport before it scrolls in; and/or reusing decisions for repeated card markup. Never while typing, no long tasks. The C8 perf pass merges into this.
  2. **ChatGPT drawer:** CG-5 (flash + revert), CG-1b (still failing on the phone), CG-4 (toolbar darker). First-interaction timeline with P3 emulated.
  3. **Readability:** C12b form fields (SY-1) and AM-5 (below).
  4. What Session 13 carried (list below), then the 13b items, then the live sweep.
  - From Session 13b (BB-1 was the content blocker hiding `<body>`; fixed in the blocker lists):
    - **Blocker list audit:** the remaining substring selectors are broad (`[class*='meter-']` also matches "parameter-"/"perimeter-"; `.message-component`, `[class*='promo-banner']`, `[class*='paywall']`). The 29-site sweep found no page-sized match, but Chromium can't see Safari-only classes. Narrow the riskiest ones, and add a blocker-on harness mode (apply the lists' hiding rules as a sheet) with a check that no rule hides more than a set share of the page.
    - **Curtain guard + detector (proposed, not built in 13b):** `fixture-curtains` (transparent click shield, fading loading mask, body-opacity pre-hide, rgba backdrop, empty fixed survey/iframe container, hidden dialog shown later, inert / pointer-events:none overlay, late z-indexed full-screen wrapper) and a run.js curtain detector (viewport grid, Aura on vs off, at first frames, +2/+5/+10 s and after actions). Build the engine-side guard and the safety-net revert only if a fixture finds an Aura-made curtain.
    - BB-1 0823's light gray button slab, if the phone still shows it.
  - **C12b form-field slabs (SY-1, Nov 27, user: same readability issue as before; first in the sweep work):**
    - account.sony.com recovery (IMG_0849/0850): the date-of-birth `<select>`s stay white with pale theme text on a dark theme.
    - Gap: the C12 rule (`settleControlSlabs`) and the harness slab/control-text detectors (`run.js` `ctrlSel`) cover buttons, tabs, options and labels, not `select`/`input`/`textarea`. The field rule in content.js's sheet makes fields transparent with theme text, yet the phone shows white (iOS native select look, or a white wrapper / `::before` / gradient: unread).
    - Steps:
      - extend both detectors to fields (fill and visible wrapper);
      - read a phone-shaped select (native appearance vs authored fill);
      - `fixture-fields` (white native select, select in a white wrapper, white gradient field, placeholder option text), failing on S13;
      - one general rule: a field Aura gives theme text sits on a fill that text reads on.
    - Sweep form pages too (sign-in, checkout, recovery entry pages; view only, nothing submitted). Sony's recovery step is behind the user's reset email: build from generic shapes plus the user's Aura-off screenshot. Check the "Go to Content" skip link and disabled "Continue" against Aura off first.
  - First: what Session 13 carried, in this order:
    - G-9/G-11 (with the recording; check Google's CSS for a `color-gamut: p3` branch first);
    - KR-1 (first-frame paint for fixed full-screen gradient layers);
    - C9 icons: RL-1, DP-2, AM-2, Amazon's "compare" icons. The new icon detector counts them.
    - TG-3, X-19, AM-3, the stacked-bar reject cache;
    - BK-2 and TG-4 if the Session 13 phone check still shows them.
  - The live sweep runs with P3 emulated (the harness default since Session 13) and the C12 detectors.
  - Live harness (iPhone 15 Pro profile, dark and light scheme, logged out, view-only) over TEST_SITES plus N-1…N-25 (~50 sites). **Live-capture approval ended with Session 12; the Session 13 prompt asks the user to extend it.**
  - Detectors: text-over-text overlap; light fill under light text / bright control areas (`lowContrast`, extended); light gradient stops; dark icons; first-open vs reopen mismatch; flash frames.
  - Triage into categories, fix the top ones, re-sweep. Then the perf pass with before/after numbers.
  - **Done in Session 14:** 1 (LT-1), 3 (C12b, AM-5). **Carried to Session 15:** 2 (needs the recording), C8 `reopaqueTopChrome` slicing (LT-1 at phone speed), field arrows (C9), Airbnb's re-mounted "All" tab, and all of 4.
- **Session 15 (re-planned Nov 28 after the S14 phone check): AM-6, then PS-1, then the ChatGPT bands, then C8 perf.** Baseline: S14, committed at the start (worktree `../Aura-s14`). Prompt below ("Session 15 prompt").
  1. **AM-6 Amazon ☰ (release blocker).** Find whether S14 caused it (live S13 vs S14), then fix it generally. Release a drawer/overlay cleanly when the site closes it; a late-built drawer gets an opaque fill from its first frame.
  2. **PS-1 first frames: text and its fill change together.** A fixture with a hero gradient and white cards whose fill has a CSS transition, inserted or styled late. First-frame checks for light text on a light fill.
  3. **CG-5 / CG-1b / CG-4 from the Nov 28 screenshots:** the drawer's header and footer bands on the phone, and Safari's toolbar tint.
  4. **C8 perf for LT-1 at phone speed:** slice `reopaqueTopChrome` (up to 220 ms/call on Amazon), back-to-back scoped passes.
  5. Then the Session 14 carry list: field arrows, Airbnb "All" tab, G-9/G-11, KR-1, C9 icons, TG-3, X-19, AM-3, the blocker list audit, the curtain detector.
  - **Done in Session 15:** 1 (AM-6), 2 (PS-1), 3 (CG-5/CG-1b; CG-4 by the phone), 4 (`reopaqueTopChrome` memoized; slicing not needed), plus U-1 (a fade read mid-way, found by the A/B and fixed). **Carried:** CG-6 (proposed, your call), the long sliced full pass on Amazon at phone speed, and all of 5.
- **Session 16 (re-planned Dec 1 after the S15 phone check): see-through layers (SW-1, LH-1, LH-2), then the ChatGPT bottom fade (CG-5), then the Sol leftovers.** Baseline: S15, committed at the start (worktree `../Aura-s15`). Prompt below ("Session 16 prompt").
  1. **See-through popups, sheets and dialogs (release blocker class).** Find out why each one has no fill (Sol live is public; the portal is signed in, so only from the user's own tab, styles only). Fix generally: any layer that covers content is opaque and readable from its first frame. A detector for text drawn over other text with no opaque fill between, run on every snapshot and fixture and a live popup sweep. Fixtures of each shape, failing on S15.
  2. **CG-5 bottom fade and band on the phone.** Extend the emulation until it reproduces IMG_0889, then fix. If it can't, ask about reading the phone directly with Safari's Web Inspector.
  3. **Sol leftovers:** SW-2 CALL cell, SW-3 dark icons and X, the light announcement banner.
  4. Then CG-6 if decided, the C8 remainder, the S14 carry list.
  - **Done in Session 16:** 1 (SW-1 and LH-1/LH-2's guessed shapes; text-over-text detector, popup sweep, two fixtures), 2 (one last guess, unverified, then stopped), 3 in part (SW-2 fixed; SW-3 icons and the banner carried with C9). **Carried:** CG-6 (after release), the C8 remainder, the S14 carry list.
- **Session 17 (re-planned Dec 11 after the Dec 11 phone findings; deadline Dec 18): information-carrying colors (WD-1), see-through dropdowns while typing (RMP-1/2), an engine-side invariant backstop, wide self-testing and a code audit.** Baseline: S16, committed at the start (worktree `../Aura-s16`). Prompt below ("Session 17 prompt").
  1. **WD-1 / RMP-3 dots: colors that carry information are never erased** (engine-wide: repeated siblings, small chromatic fills, state-attribute fills, late state flips).
  2. **RMP-1 / RMP-2: dropdowns and suggestion lists that appear while typing** are opaque from their first frame.
  3. **The invariant backstop** (audit item 1): text over text and stripped meaningful fills, checked and repaired by the engine itself, within a budget. Prototype it, A/B it, and propose shipping it or not.
  4. **C9 icon contrast** (SW-3, RMP-3 X / eye: three sites now) if it fits; WD-2 header boxes.
  5. **Wide self-testing:**
     - a live corpus of ~100 public sites by category, each with interaction scripts (focus and type into search, open a select or picker, open a menu, open a carousel or accordion, scroll);
     - every detector run in every state;
     - the findings triaged.
  6. **Code audit** (audit items 2–12): a findings list ranked by user impact; fix what's small and safe, carry the rest with reasons.
  7. Not in scope: CG-6, G-8, the C8 remainder (unless the audit makes them blockers).
  - **Done in Session 17 (Dec 12, not committed):** 1 (meaning step, WD-1 and the dots), 2 (typing-time popups, RMP-1/2), 3 (the backstop, shipped on after its cost was cut to +5 %), 4 (C9 icons), 5 (110-site corpus, before / after by state), 6 (audit A-1…A-12: five fixed, five carried, two OK). Also from the corpus: the light link color, CSP-1, meaning candidates decided on scroll. **Carried:** WD-2, CSP-1's full fix (phone check first), the S17 carry list, CG-6, G-8, the C8 remainder.
- **Session 18 (Dec 15–17): fixes from the Session 17 phone check, regression pass + release.**
  - First: the Session 17 phone check (TEST_SITES "Phone check after Session 17": Wordle and RMP first, then Mastodon, which decides CSP-1's full fix: a constructed stylesheet when the page's CSP blocks Aura's `<style>`).
  - Commit Session 17 at the start (`ios/TintApp.xcodeproj/project.pbxproj` stays out: Xcode reordering only).
  - Full A/B against `b66faa4` (pre-Session-10); full phone pass (dark, light, split), Gmail, Wordle and RMP included; the corpus rerun (`tools/harness/corpus.js`) as the wide regression check.
  - Then the remaining Session 9 submission steps: build number, Focus Mode row, privacy page email, archive, screenshots, ASC. Deadline Dec 18.

### Session 18 prompt (written Dec 13)
```
Session 18 of Aura (~/Developer/Aura). The deadline is Dec 18.
  - This session fixes what my Dec 13 phone test of Session 17 found. Session 19
    does regression and release.
  - Session 17 is in the working tree, uncommitted, on top of c93ba7a.
  - Before anything else, read RELEASE_PLAN's Session 17 section and the memory
    notes.

  My priority has changed: theme everything.
  - Session 17 kept too many of the sites' own colors. Leave a site's color only
    where theming it would break the page:
    - a covering layer would be see-through;
    - text or an icon couldn't be read;
    - a hue carries meaning the theme can't show any other way: Wordle's green
      and yellow, status reds and greens, charts, logos, photos.
  - Gray, near-black and other neutral fills are always themed, even when they
    mark a state.
  - Where neutral fills mark different states (Wordle's absent tiles, used vs
    unused keys), map them to distinct theme shades. Keep their light-to-dark
    order, so the states still tell apart.
  - The same element in the same state looks the same every time.
  - Wordle looked better in S16. Its only problem then was that green and yellow
    didn't show. Aim for S16's look plus the hues.

  Standing rules:
  - Nothing the user sees shows the site's own colors first. That includes text,
    and big pages.
  - Theming never breaks a site.
  - A covering layer is never see-through.
  - No per-site rules, and no layout change.
    (Amended Dec 13, mid-session: per-site rules are fine if necessary, but a
    general fix should be prioritized.)

  These rules are intent, not absolutes. Make the most logical decision for the
  app; when you bend a rule, say which one and why in the status. You don't need
  to ask me first.

  Dec 13 phone findings: see "Dec 13 phone findings" (WD-4, WD-5, AMZ-7, WD-3,
  WD-2, RD-1, OAS-1; screenshots IMG_0918–IMG_0931 in ~/Downloads).

  Steps
  0. Baseline. Add this prompt and the Dec 13 findings to RELEASE_PLAN and
     TEST_SITES. Commit Session 17 (everything except
     ios/TintApp.xcodeproj/project.pbxproj, Xcode reordering only), message
     summarizing RELEASE_PLAN's Session 17 section. git worktree add --detach
     ../Aura-s17 HEAD; keep ../Aura-s16. No further commits until I say so.
  1. Attribute every finding before fixing it. Compare S16, S17 and theming
     off for each:
     - Wordle live in Playwright's signed-out browser: type guesses, including
       a repeated-letter row (WWWWW) and a word not in the list, and open ☰;
       first-frame and timeline dumps across the pop and flip animations.
     - Amazon: search and product pages.
     - Reddit: read the feed's structure and computed styles in my Chrome, view
       only; then build a fixture of its vote-pill shape.
     - OASIS: build a fixture from the screenshots only.
     For each: new in S17 or older; which engine step is responsible, with the
     trace.
  2. Fix, in this order, general fixes only:
     1. See-through layers (WD-4, WD-5): why decidePopover, the layer steps and
        the backstop miss the toast and the drawer; fix the class (short-lived
        toasts over content, drawers that slide in under a header), solid from
        their first frame.
     2. AMZ-7: meaning, icons and the backstop run after the first readable
        frame, in idle slices. New harness metric "time to readable first
        screen" (per-frame sampler of on-screen text below 3:1 until it
        settles), at 4x CPU throttling. Gate: no worse than S16 on Amazon,
        Walmart, Target, Best Buy and Wikipedia.
     3. WD-3 / WD-2: rework the meaning step to theme first. Keep only chromatic
        hues, plus logos, photos and charts. Neutral state fills go to the
        theme's shade ramp, order kept, states that differed kept a set
        lightness apart. Decide by state, never from a value read
        mid-animation (end keyframe as U-1, or animationend). Same class and
        same state = same paint across siblings. The candidate set should
        shrink; measure the cost.
     4. RD-1.
     5. OAS-1.
  3. Fixtures (fail on S17, pass after, first-frame checks): update
     fixture-wordle-board (neutral fills themed and distinct, chromatic kept,
     a typed row the same across the pop, the toast solid); add a games-drawer
     fixture, a vote-pill fixture with aria-pressed buttons, a sliding-door
     tabs + gradient header fixture, the first-screen timing check on the
     offline Amazon pages. Corpus "meaning lost": a neutral fill turned into a
     theme shade is not a loss. Add a "states collapsed" check.
  4. A/B against ../Aura-s17 and ../Aura-s16, dark and light, >= 2 alternating
     rounds, machine idle. Gates: layout Δ 0; every paint difference explained;
     readability and text-over-text not up; time to readable first screen no
     worse than S16; typing p95 and load no worse than S17 (report both vs
     S16); gmail-mobile green on dark; npm run test:engine passes. Corpus rerun
     on the touched sites, --no-shots.
  5. Docs: RELEASE_PLAN Session 18 section (findings, causes, fixes, rules
     bent, A/B); TEST_SITES rows WD-2..WD-5, AMZ-7, RD-1, OAS-1; a
     plain-language phone checklist (Wordle first: menu, toast, typed rows with
     repeated letters, keyboard; an Amazon cold load; the Reddit feed; OASIS);
     Session 19 scope (CSP-1 full fix if Mastodon needs it, full A/B vs
     b66faa4, full phone pass, corpus rerun, submission); memory.

  Constraints (carried from S17): live capture approved, view only; never sign
  in, sign up or submit; never accept or dismiss site popups (ask); typing into
  a search box or opening a menu to read it is fine; never vote, join, post or
  dismiss on Reddit. Gmail: structure and computed styles only, never message
  content, never act. Games: view only in my Chrome; guesses only in
  Playwright's signed-out browser. Never change system settings; no App Store
  Connect or uploads; no Simulator builds. Disk ~2 GB free: no browser
  downloads, corpus --no-shots except failures, delete own harness output
  folders. No layout change. Status after each step.
```

### Session 17 prompt (written Dec 11)
```
Session 17 of Aura (~/Developer/Aura). Same rules as always: nothing I
see on a page should show the site's own colors first, and theming must
never break a site. A layer that covers content is never see-through.
New this time: color that carries meaning (game tiles, status badges,
carousel dots, calendar and chart cells, tags) is never erased. And I
shouldn't run into random breakage on sites nobody has tested: this
session is as much about finding problems as fixing them.

My rules are intent, not absolutes. Always make the most logical
decision for the app, even where it bends a rule. Logos keep their
colors, and so does anything whose color the site needs to work or to
make sense (Wordle's tiles, status colors, charts). When you bend a rule,
say which one and why in the status; you don't need to ask me first.

The deadline moved one week, to Dec 18. This session and one more
(regression + release) are all there is. Prioritize what users will hit.

Read first: RELEASE_PLAN.md (the "Dec 11 phone findings", the "Dec 11
audit", the Session 16 section and the Session 17 list), TEST_SITES.md
and the memory notes. The engine is ios/TintExtension
Extension/Resources/content.js + themeHeuristics.js. The harness is
tools/harness/ (run.js, probe.js, sites.js, phone-dump.js, fixtures).

Where the code stands:
- main is at 322cbd8 (Session 15). Session 16 is uncommitted in the
  working tree. The Dec 11 screenshots may be from S15 or S16; S16 is
  what my phone will run next.
- First, commit it as the baseline: one commit, message "Session 16: ...",
  summarizing RELEASE_PLAN's Session 16 section (the Dec 11 findings and
  audit sections and this prompt go in the same commit). Leave
  ios/TintApp.xcodeproj/project.pbxproj out of it. Then make a worktree
  ../Aura-s16 of that commit for A/B. ../Aura-s15 can be removed.
- Don't commit anything after that until I say so.

1. WD-1 Wordle (nytimes.com/games/wordle, IMG_0880 Aura on, 0881 the
   expected look): the guessed rows lose their tile colors (gray / yellow
   / green), so the game can't be played; the keyboard keeps its colors.
   Treat this as an engine-wide fix, not a Wordle fix: color that
   carries information must survive.
   - Lead (code read, unverified): tiles are divs, stripped by the static
     sheet, and the authored-surface restore refuses elements with a
     same-class sibling (hasSiblingWithSameClass). Tile state also flips
     late (data-state mid flip-animation, and restored from localStorage
     at load). Confirm live before fixing.
   - Fix generally: an element whose authored fill is chromatic, or
     differs from its same-class siblings (state, category, rank), keeps a
     fill that carries the same meaning: the site's own fill, or the same
     hue at a readable contrast, with text readable on it. Re-decide it
     when its state changes, in the frame it changes.
   - The same class elsewhere: RMP-3's carousel dots (one gray square),
     status pills, calendars, heatmaps, rating bars, tags. Find more in
     the sweep (item 4).
   - Fixtures: a Wordle-shaped board (rows of same-class tiles whose
     data-state flips mid flip-animation, plus a board restored at load),
     a carousel with dots, a row of colored status pills and a calendar or
     heatmap grid. Each must fail on S16 and pass after, with first-frame
     checks after a state flip.
   - Live Wordle: in Playwright's fresh signed-out browser you may type
     guesses (approved; it doesn't touch my account). In my Chrome, view
     only.
   - WD-2 (minor): the header's ☰ box and the icon group stay Wordle's own
     near-black on the theme header; "Subscribe" lost its pill.

2. RMP see-through dropdowns (ratemyprofessors.com, public):
   - RMP-1 home page (IMG_0891, 0892): the school and professor search
     suggestions, which appear while typing, have no fill. They're drawn
     over the hero photo and the page's own text.
   - RMP-2 "Add Rating" page (IMG_0893): the course dropdown's options
     are drawn over the form below. The field also runs off the right
     edge: check with theming off whether that's the site's own (a layout
     change by Aura would be a blocker).
   - Leads (code read, unverified): passes and the late-content queue
     wait while typing (600 ms window); the C5b field-popup path scans
     only at focus, ≤ 200 nodes in the field's form / search / combobox
     wrapper, and needs a z-index and an opaque authored paint at focus.
   - Fix generally: a list or menu that appears or grows while typing
     (autocomplete, combobox, custom select) is opaque from its first
     frame, wherever it's mounted, without adding typing lag (typing p95
     must not get worse; measure on the AI Mode and hydration pages).
   - Fixtures: suggestions mounted on the first keystroke outside the
     field's form (portal to body), with z-index auto, and painted on an
     inner list; a react-select-style custom select. Must fail on S16 and
     pass after.
   - RMP-3 the sign-up modal (IMG_0894): the close X and password eye are
     dark on dark (C9 icon contrast, the third site after SW-3), and the
     carousel arrow sits on a lighter gray column. Fix C9 generally if it
     fits in the session; otherwise carry it with the evidence.
   - Never sign up, sign in or submit a rating. Opening a dropdown and
     typing into a search box to read the list is fine.

3. The invariant backstop (RELEASE_PLAN "Dec 11 audit", item 1). Every
   phone blocker since Session 13 has the same root: the static sheet
   strips every layout tag's fill at load, and anything no heuristic
   recognizes stays see-through or loses its meaning. Prototype an engine
   check that runs after each decision batch, and in the first frame for
   inserts, within a time and element budget:
   (a) text overlapping other text with no opaque fill between: the
       covering layer gets a theme fill;
   (b) a stripped fill that was chromatic or sibling-distinct: restored as
       in item 1.
   Measure its cost (Aura ms, max task, typing p95) and its catch rate on
   the corpus (item 4). I approve building and shipping it if the
   numbers hold up: no layout change, no readability detector up, typing
   p95 and load not worse, and its fills on the corpus checked by eye for
   false hits (text over a photo on purpose, carousel arrows over slides,
   decorative overlapping type). If they don't hold up, leave it off and
   tell me why.
   - Rule (b) keeps more of a site's own colors on a themed page (colored
     cards, banners, pills stay colored, adjusted for contrast). Apply it
     only where the color carries meaning (state, category, rank,
     sibling-distinct), not to every colored block, and list what it
     changed on the corpus.
   - Also approved: the lighter touch on already-dark sites (audit item
     8). When the authored page is already dark and the theme is dark,
     retint the page background and text and strip only light fills,
     instead of the full strip and repaint. Build it behind the same
     numbers, and list which corpus sites it switches on for and how they
     look (their own panel shades will show through).

4. Wide self-testing. I can't keep finding these on my phone.
   - Build a live corpus of ~100 public sites by category: news,
     shopping, search, social, video, games and puzzles (Wordle,
     Connections, Spelling Bee, crosswords, chess), education (RMP,
     college sites, LMS login pages), government, banking and insurance
     landing pages, travel, food and recipes, docs and wikis, forums, web
     apps with a public demo, and sites with heavy cookie and consent
     flows. Write the list into tools/harness (sites.js or a new corpus
     file) so it's reusable.
   - For each site, scripted interaction states, not just load:
     load → first scroll → focus the main search and type 3 letters →
     open the first select / combobox / date picker → open the ☰ menu →
     open the first accordion or carousel → any popup that appears on its
     own (read only). Run every detector in every state: the new
     meaning-color one from item 1, text over text, readability, bright
     slabs, layout Δ.
   - Phone-shaped (Playwright iPhone 15 Pro, Chromium 1243, dark scheme,
     P3, Safari computed-style emulation on), dark and light theme, with
     Aura's content-blocker lists emulated where it matters (the termly
     lesson).
   - Triage: what's Aura's fault (check S16 vs theming off), how many users
     would hit it, which engine class it is. Fix the classes, not the
     sites. Report the full table before fixing beyond items 1–2, and
     again at the end with before / after counts.
   - Bot walls: note them and move on; don't fight them.

5. Code audit (RELEASE_PLAN "Dec 11 audit", items 2–12). Read content.js,
   themeHeuristics.js, background.js, injected.js, themeResolve.js,
   splitTheme.js, the content-blocker lists and the Swift app with fresh
   eyes for things that could break a user's page or the app:
   - exclusions that silently drop a class of elements;
   - hard caps that drop work instead of queueing it;
   - state changes the observer can't see;
   - swallowed exceptions mid-step (~107 empty catches);
   - release / repaint paths that undo each other;
   - stale per-site rules (SITE_FIXES);
   - frames, embeds, bfcache / pageshow, prerender, Private Browsing;
   - theme storage edge cases (empty, corrupt, mid-page toggle);
   - blocker rules that could hide content or break sign-in, checkout or
     captcha.
   Write a ranked findings list in RELEASE_PLAN: each with a concrete
   failure scenario, the evidence (a fixture or live repro where you can
   make one), and fix now / carry. Fix only what's small, general and
   safe; propose the rest.

6. Then, if time allows: WD-2, the Sol leftovers (SW-3 with C9, the
   banner). CG-6, G-8 and the C8 remainder stay after release unless the
   audit makes them blockers; say so if it does.

How:
- Phone-shaped reads first (Playwright iPhone, Chromium 1243, dark scheme,
  P3). Where Playwright gets a bot wall, ask me to open my Chrome with
  the device toolbar (iPad presets only, which is fine).
- Fixtures must fail where the phone fails and pass after, with
  first-frame checks.
- A/B vs ../Aura-s16:
  - dark and light schemes, at least 2 alternating rounds, load-gated, no
    engine edits during it;
  - layout delta 0; every paint difference explained; readability
    detectors (the new ones included) not up; late-insert numbers not
    worse; typing p95 and load not worse (confirm any regression with
    short interleaved runs and subPasses);
  - compare runs of the same engine too, for noise;
  - the corpus run before and after too, by state;
  - npm run test:engine passes, with new unit tests;
  - fixture-gmail-mobile stays green under the dark theme.
- Docs: a RELEASE_PLAN Session 17 section (the corpus table, the audit
  findings, the A/B); TEST_SITES rows updated; a plain-language phone
  checklist (Wordle and RMP first, then a short list of corpus sites
  where Aura changed something, then what's still untested).
- End each step with a short status, and end the session with what's
  left, what to check on the phone, and what Session 18 (regression +
  release) should cover.

Rules (as before):
- Live capture (Playwright iPhone, Claude in Chrome) is approved for this
  session, view only. Never sign in or sign up, never submit forms, never
  accept or dismiss site popups to reach a state; ask me. Typing into a
  search box or opening a dropdown to read it is fine. The Gmail tab is
  mine: read styles only.
- Never change system settings. Don't touch App Store Connect or uploads.
  Don't build for the Simulator.
- Disk is nearly full (~2.5 GB free). Don't download browsers. Delete your
  own harness output folders when done (UTC-dated; leave older sessions'
  folders alone). Keep corpus runs --no-shots except for the failures
  you need to look at.
- No per-site rules, no layout change. Everything in items 1–6 is
  approved, including the backstop and the lighter touch on already-dark
  sites (item 3), as long as the A/B and corpus numbers hold. You don't
  need to ask me before building any of it; tell me in the status what
  you shipped and what you left off, and why.
- Still deferred to v1.0.1: G-8, CG-6.
- Gmail: structure and computed styles only; never read or record message
  content; never send, archive, delete, change settings or submit
  anything. Games: view only in my Chrome (guesses only in Playwright's
  signed-out browser, item 1).
- ios/TintApp.xcodeproj/project.pbxproj shows as modified, but it's only
  Xcode reordering lines. Leave it alone.
```

### Session 16 prompt (written Dec 1)
```
Session 16 of Aura (~/Developer/Aura). Same rule as always: nothing I
see on a page should show the site's own colors first, and theming must
never break a site. New this time: a popup, sheet or dialog must never be
see-through. If a layer covers the page, I should only ever see that
layer's text, on a fill it reads on.

Read first: RELEASE_PLAN.md (the "Dec 1 phone findings", the Session 15
section and the Session 16 list), TEST_SITES.md and the memory notes. The
engine is ios/TintExtension Extension/Resources/content.js +
themeHeuristics.js. The harness is tools/harness/ (run.js, probe.js,
sites.js, phone-dump.js, fixtures).

Where the code stands:
- main is at e4ef888 (Session 14). Session 15 is uncommitted in the
  working tree, and it's what my phone runs.
- First, commit it as the baseline: one commit, message "Session 15: ...",
  summarizing RELEASE_PLAN's Session 15 section. Leave
  ios/TintApp.xcodeproj/project.pbxproj out of it. Then make a worktree
  ../Aura-s15 of that commit for A/B. ../Aura-s14 can be removed.
- Don't commit anything after that until I say so.

Phone results on S15 (Dec 1): most of the Session 15 checklist looked
good. Still failing and new, below. Screenshots are in ~/Downloads. They
show my name and account details: describe structure only, in docs and
fixtures alike.

1. See-through popups, sheets and dialogs (release blocker class). I hit
   these paying rent. Issues like these shouldn't show up on any website.
   - SW-1 solatwestvillage.com (public), "Get on the VIP List" popup that
     appears on load (IMG_0882): no fill at all. Its heading, email field,
     SUBMIT / NO THANKS and consent text are drawn over the hero photo, its
     photo panel sits on the page, its logo overlaps the banner, no scrim.
     IMG_0883 is the same page before the popup, looking right.
   - LH-1 landmark.homebody.com (the resident services portal, signed
     in), "Local Services" (IMG_0886): an address form with no fill, drawn
     over the page under it. Three layers of text, unreadable.
   - LH-2 same page, then "Thank you" / "Welcome!" dialogs (IMG_0885): two
     dialogs, no fill, over the form and the page. The dim backdrop covers
     only the middle of the screen.
   - First find out whether it's Aura: if you can't tell from reads, ask
     me for a screenshot with theming off (and with the content blocker
     off; see the BB-1 lesson).
   - Then why each layer has no fill. Leads, unverified:
     - The portal looks like an Ionic app (bottom tab bar, "Done" header).
       ion-modal / ion-alert paint their panels inside shadow roots through
       --background / --ion-background-color custom properties. That's the
       shadow-root gap (pseudo masks in shadow roots are deferred, same
       family) and Safari's custom-property behavior from CG-1b.
     - The Sol popup may be a light panel cleared as a light surface
       without being recognized as a layer (inserted late, positioned
       inside a fixed wrapper).
   - Fix it generally: any layer that covers content (modal, popup,
     sheet, dialog, drawer) is opaque and readable from its first frame,
     in or out of a shadow root. Never clear the fill of something that
     sits over other content without giving it a themed one.
   - Add a harness detector for text drawn over other text with no opaque
     fill between them. Run it on every snapshot and fixture, then on a
     live sweep of public sites known for load-time popups and cookie
     sheets (view only; report what it finds before fixing more than the
     shapes above).
   - Fixtures of each shape (a late marketing modal with an image panel
     and a form; an Ionic-style modal sheet plus an alert in shadow roots
     with custom-property fills; with Safari's computed-style behavior
     emulated as in fixture-chatgpt-bands). First-frame checks. They must
     fail on S15 and pass after.

2. CG-5 ChatGPT ☰, still failing at the bottom (IMG_0889, a navy
   preset): the header band is themed now, but from under "Log in" down
   through the Chat / gear row a fade runs from the theme into ChatGPT's
   gray, and the bottom band stays gray.
   - fixture-chatgpt-bands passes, so the fixture is missing whatever
     paints that fade and band on the phone. Re-read the live drawer's
     bottom (gradients, masks, ::before / ::after, the token chain), then
     extend the Safari emulation until it reproduces IMG_0889 on S15.
   - Lead, unverified: the fade is a gradient built from the drawer's
     token, and the S15 fallback only repaints leaves whose flat
     background-color equals the drawer fill.
   - If you still can't reproduce it, stop and ask me. I can connect the
     phone to the Mac and turn on Safari's Web Inspector, so you could read
     the real computed styles.

3. Sol leftovers (IMG_0883, 0884): SW-2 the bottom bar's CALL cell is
   see-through (the photo shows through) while APPLY NOW is themed; SW-3
   the menu's close X and the RESOURCES / RESIDENTS icons are dark on the
   dark menu; the announcement banner stays the site's light-blue
   gradient. Fix generally if it's cheap; otherwise note and carry.

4. CG-6 (the see-through "Log in" button on the light theme): leave it
   for after release unless I've said otherwise.

5. Then, as time allows: the C8 remainder (Amazon's long sliced pass at
   phone speed) and the Session 14 carry list in RELEASE_PLAN order.

How:
- Phone-shaped reads first (Playwright iPhone, Chromium 1243, dark scheme,
  P3). Where Playwright gets a bot wall, use my Chrome with the device
  toolbar (I turn it on). You may load the engine into that tab from
  127.0.0.1 as in Session 13b, view only.
- Sol is public: read it live. The VIP popup appears on its own; read it
  while it's up, but never type into it, submit it or dismiss it.
- The rent portal (landmark.homebody.com) needs my login. Never sign in.
  If you need it, ask me and I'll open it signed in, in my Chrome, at the
  state you need. Read structure and computed styles only. Never read or
  record names, addresses, phone numbers, amounts, wallet or payment
  details. Never tap anything that pays, books, links a card, agrees,
  submits or dismisses.
- Opening and closing a site's own menu or drawer to read it is fine.
  Accepting or dismissing popups is not.
- Fixtures must fail where the phone fails and pass after, with
  first-frame checks.
- A/B vs ../Aura-s15:
  - dark and light schemes, at least 2 alternating rounds, load-gated, no
    engine edits during it;
  - layout delta 0; every paint difference explained; readability
    detectors (the new one included) not up; late-insert numbers not
    worse; typing p95 and load not worse (confirm any regression with
    short interleaved runs and subPasses);
  - compare runs of the same engine too, for noise;
  - npm run test:engine passes, with new unit tests;
  - fixture-gmail-mobile stays green under the dark theme.
- Docs: a RELEASE_PLAN Session 16 section; TEST_SITES rows updated; a
  plain-language phone checklist (the Sol popup and the portal first, then
  ChatGPT's bottom, then the Sol leftovers, then what's still untested).
- End each step with a short status, and end the session with what's left
  and what to check on the phone.

Rules (as before):
- Live capture (Playwright iPhone, Claude in Chrome) is approved for this
  session, view only. Never sign in, never submit forms, never accept or
  dismiss site popups to reach a state; ask me. The Gmail tab is mine: read
  styles only.
- Never change system settings. Don't touch App Store Connect or uploads.
  Don't build for the Simulator.
- Disk is nearly full (~3.5 GB free). Don't download browsers. Delete your
  own harness output folders when done (UTC-dated; leave older sessions'
  folders alone).
- No new features, no per-site rules, no layout change. If a fix is risky,
  propose deferring it and ask me.
- Still deferred to v1.0.1: G-8. Pseudo masks in shadow roots stay
  deferred unless item 1 shows they're the same fix; if so, tell me first.
- Gmail: structure and computed styles only; never read or record message
  content; never send, archive, delete, change settings or submit anything.
  Games are view only.
- ios/TintApp.xcodeproj/project.pbxproj shows as modified, but it's only
  Xcode reordering lines. Leave it alone.
```

### Session 15 prompt (written Nov 28)
```
Session 15 of Aura (~/Developer/Aura). Same rule as last time: nothing I
see on a page should show the site's own colors first, and theming must
never break a site.

Read first: RELEASE_PLAN.md (the "Nov 28 phone findings", the Session 14
section and the Session 15 list), TEST_SITES.md and the memory notes. The
engine is ios/TintExtension Extension/Resources/content.js +
themeHeuristics.js. The harness is tools/harness/ (run.js, probe.js,
sites.js, phone-dump.js, fixtures).

Where the code stands:
- main is at 562296a (Sessions 13 + 13b). Session 14 is uncommitted in the
  working tree, and it's what my phone runs (built Nov 27).
- First, commit it as the baseline: one commit, message "Session 14: ...",
  summarizing RELEASE_PLAN's Session 14 section. Leave
  ios/TintApp.xcodeproj/project.pbxproj out of it. Then make a worktree
  ../Aura-s14 of that commit for A/B. ../Aura-s13 can be removed.
- Don't commit anything after that until I say so.

Phone results on S14 (Nov 28): late content feels much better (LT-1),
Airbnb good, no regressions noticed, CG-3 passes. New problems below.

1. AM-6 Amazon menu (breaks the site, release blocker).
   - Ground truth (~/Downloads):
     - IMG_0868: the first time I open the menu on a search page, it takes
       a few seconds to load in and starts transparent and wider (drawer
       text drawn over the page, no fill).
     - IMG_0869: then themed.
     - IMG_0870: after I tap X, an X stays on the page over the menu
       button, top left, and I can't open the menu again.
   - First find out whether S14 caused it. Run live Playwright iPhone reads
     on S13 and S14, Aura off too: open, ~3 s, X, try to reopen, with a
     per-frame timeline. What's under the menu button after closing
     (elementFromPoint)? Diff the computed and inline styles of the menu's
     container, close button and canvas, Aura on vs off.
   - Leads (unverified): S14's light-surface step on added nodes clearing
     the late-built drawer's white canvas before the drawer logic fills it;
     something Aura wrote or kept that wins over Amazon's closed state.
   - Fix it generally: a drawer gets an opaque fill from its first frame,
     and when the site closes or hides a layer, Aura never keeps it showing
     or on top. Add a fixture of the shape (a menu built on first open,
     closed by class plus transition, reopened) with checks for the first
     frame, for after the close (nothing of the menu left over the page,
     the button reachable) and for the reopen. It must fail where the
     phone fails.
   - It's Aura (Nov 28): it still happens with the content blocker off,
     and with theming off the menu works normally.
   - If the reads can't reproduce it, stop and ask me for a screen
     recording (Aura on, then off).

2. PS-1 PlayStation Support, "Account & Security" page (playstation.com,
   Support -> Account & Security).
   - IMG_0873 -> 0874 -> 0875: on load the hero is PlayStation's bright
     blue-to-white gradient and the category cards are white with the
     theme's pale text (unreadable). Then a darker see-through gray step,
     then the correct look.
   - Rule: text never changes before the fill it sits on. Both change in
     the same frame, or the text waits. Find what decides the cards and the
     hero late (a pass, the S13 wait for background transitions, a
     two-step decision) and fix it generally.
   - A fixture: a hero gradient plus white cards with a background
     transition, as it loads. First-frame checks for light text on a light
     fill; fails on S14, passes after.

3. ChatGPT drawer bands (CG-5, CG-1b, CG-4).
   - The settled state on the phone, from screenshots (not a recording):
     - IMG_0871 (dark theme): the header and bottom bands stay ChatGPT's
       dark gray with a fade, and Safari's bottom bar is black.
     - IMG_0876 (light theme): a dark bottom band under a fade, the gear
       invisible, "Log in" low contrast, Safari's bar dark gray-brown.
     - IMG_0872: Aura off.
   - Chromium with P3 emulated themes those bands, so the phone takes a CSS
     path Chromium doesn't. Read ChatGPT's CSS for what paints the header
     and footer bands, and look for Safari-only branches
     (@supports (-webkit-touch-callout: none), -webkit- gradients,
     env(safe-area-inset-*), dvh, backdrop-filter).
   - Reproduce by forcing that branch in a fixture or the live page, then
     fix. Safari's toolbar should then follow the themed band (CG-4). If
     you still can't reproduce, stop and ask me for the recording.

4. C8 perf for late content at phone speed: slice reopaqueTopChrome (up to
   220 ms per call on Amazon) and the back-to-back scoped passes. Show
   --cpu 4 numbers for the infinite-scroll fixture and live Amazon.

5. Then, as time allows, the Session 14 carry list in RELEASE_PLAN order.

How:
- Phone-shaped reads first (Playwright iPhone, Chromium 1243, dark scheme,
  P3). Where Playwright gets a bot wall, use my Chrome with the device
  toolbar (I turn it on). You may load the engine into that tab from
  127.0.0.1 as in Session 13b, view only.
- Opening and closing a site's own menu or drawer to read it is fine.
  Accepting or dismissing popups is not.
- Fixtures must fail where the phone fails and pass after, with
  first-frame checks.
- A/B vs ../Aura-s14:
  - dark and light schemes, at least 2 alternating rounds, load-gated, no
    engine edits during it;
  - layout delta 0; every paint difference explained; readability
    detectors not up; late-insert numbers not worse; typing p95 and load
    not worse (confirm any regression with short interleaved runs and
    subPasses);
  - compare runs of the same engine too, for noise;
  - npm run test:engine passes, with new unit tests;
  - fixture-gmail-mobile stays green under the dark theme.
- Docs: a RELEASE_PLAN Session 15 section; TEST_SITES rows updated; a
  plain-language phone checklist (Amazon menu first, then PlayStation,
  then ChatGPT, then late content at speed, then what's still untested).

Rules (as before):
- Live capture (Playwright iPhone, Claude in Chrome) is approved for this
  session, view only. Never sign in, never submit forms, never accept or
  dismiss site popups to reach a state; ask me. The Gmail tab is mine: read
  styles only.
- Never change system settings. Don't touch App Store Connect or uploads.
  Don't build for the Simulator.
- Disk is nearly full (~4 GB free). Don't download browsers. Delete your
  own harness output folders when done (UTC-dated; leave older sessions'
  folders alone).
- No new features, no per-site rules, no layout change. If a fix is risky,
  propose deferring it and ask me.
- Still deferred to v1.0.1: G-8, pseudo masks in shadow roots.
- Gmail: structure and computed styles only; never read or record message
  content; never send, archive, delete, change settings or submit anything.
  Games are view only.
- ios/TintApp.xcodeproj/project.pbxproj shows as modified, but it's only
  Xcode reordering lines. Leave it alone.
- End each step with a short status, and end the session with what's left
  and what I should check on the phone.
```

### Session 14 prompt (written Nov 27)
```
Session 14 of Aura (~/Developer/Aura). Priority #1: late content. Nothing I
see on a page should ever show the site's own colors first.

Read first: RELEASE_PLAN.md (the "Nov 27 phone findings" and the Session 14
list), TEST_SITES.md, and the memory notes. The engine is
ios/TintExtension Extension/Resources/content.js + themeHeuristics.js; the
harness is tools/harness/ (run.js, sites.js, phone-dump.js, fixtures).

Where the code stands:
- main is at 1d89690 (Session 12). Sessions 13 + 13b are uncommitted in the
  working tree, and they are what my phone runs (built Nov 24-27).
- First, commit them as the baseline: one commit, message "Session 13 + 13b:
  ...", summarizing both sections of RELEASE_PLAN. Leave
  ios/TintApp.xcodeproj/project.pbxproj out of it. Then make a worktree
  ../Aura-s13 of that commit for A/B.
- Don't commit anything after that until I say so.

1. LT-1 late content (highest priority).
   - Ground truth: IMG_0861 -> IMG_0862 in ~/Downloads (Amazon search,
     scrolling). New result cards show Amazon's dark text for 1-2 s, then
     the theme. Same on Airbnb explore and other long feeds.
   - Goal: content that appears while scrolling (infinite lists, lazy cards,
     "load more") is themed in the frame it first paints. It should feel
     already loaded.
   - My lead: contrastAddedNodes gives up on any batch over 300 elements
     (FAST_CONTRAST_MAX_ELEMENTS), so a page of result cards waits for the
     debounced pass; fastContrast writes only on the bare theme background.
     Verify this before relying on it.
   - Measure first:
     - a phone-shaped infinite-scroll fixture: Amazon- and Airbnb-shaped
       cards, batches of 10-30 cards inserted as you scroll, some via
       innerHTML, some re-rendered; first-frame checks per inserted batch;
     - a text-settle-on-scroll metric in run.js (low-contrast text x ms
       after each insert), in every report and in --compare;
     - phone-shaped live reads of Amazon search and Airbnb explore
       (Playwright iPhone, Chromium 1243, dark scheme, P3), scrolling, with
       the phone-dump timeline, Aura on.
   - Then fix it generally. Weigh these, recommend one, show numbers:
     - big added batches processed in the observer callback in
       viewport-first, frame-bounded chunks instead of bailing;
     - content near the viewport themed before it scrolls in;
     - decisions reused for repeated card markup (same class signature,
       same effective background), applied as nodes arrive.
   - Never while typing, no long tasks, typing p95 and load not worse.
   - Target: 0 low-contrast frames after each insert on the fixture, and
     live reads of Amazon and Airbnb where new cards are themed in their
     first sampled frame.

2. ChatGPT drawer (CG-5, CG-1b, CG-4).
   - Ground truth: IMG_0858/0859. Opening the menu starts with ChatGPT's dark
     fade, flashes my theme color, then goes back to the fade: the bottom
     band behind "Chat" and the gear stays dark gray with a gradient. This
     is the S13 build, so the S13 P3 fix doesn't hold on the phone.
   - Also: with the drawer open, Safari's bottom toolbar is darker than the
     theme. With Aura off it matches the page.
   - Find what reverts the band after it was themed (a later pass, a
     re-mount at role=dialog, a release, the P3 token path), and what sets
     Safari's toolbar tint with the drawer open.
   - The drawer must be themed from its first frame and stay that way: no
     flash, no revert. The toolbar matches Aura off.
   - A first-interaction timeline (open, a dump per frame through 1.5 s,
     close, reopen) with P3 emulated. It must fail on S13 and pass after.

3. Readability: C12b form fields and AM-5.
   - SY-1: account.sony.com white <select>s with pale text (IMG_0849/0850).
     I can't give you that page (it's behind my reset email); build from
     generic field shapes.
   - AM-5: Amazon "See options", a white button with mint text (IMG_0861).
   - Extend the slab and control-text detectors to select/input/textarea;
     fixture-fields; one general rule.

4. Then, as time allows, the rest of the Session 14 list in RELEASE_PLAN
   order.

How:
- Phone-shaped reads first (Playwright iPhone, Chromium 1243, dark scheme,
  P3). Where Playwright gets a bot wall, use my Chrome with the device
  toolbar (I turn it on). You may load the engine into that tab from
  127.0.0.1 as in Session 13b, view only.
- If a read can't reproduce what my screenshots show, stop and ask me for a
  screen recording (Aura on, then off).
- Before blaming the engine for a phone-only blank, hidden or missing page,
  ask me to retest with the content blocker off.
- Fixtures must fail on S13 and pass after. First-frame checks for anything
  that appears late.
- A/B vs ../Aura-s13:
  - dark and light schemes, at least 2 alternating rounds, load-gated, no
    engine edits during it;
  - layout delta 0; every paint difference explained; readability
    detectors not up; typing p95 and load not worse (confirm any regression
    with short interleaved runs and subPasses);
  - compare runs of the same engine too, for noise;
  - npm run test:engine passes, with new unit tests;
  - fixture-gmail-mobile stays green under the dark theme.
- Docs: a RELEASE_PLAN Session 14 section; TEST_SITES rows updated; a
  plain-language phone checklist (LT-1 first, then ChatGPT, then
  readability, then the Session 13 checks still untested).

Rules (as before):
- Live capture (Playwright iPhone, Claude in Chrome) is approved for this
  session, view only. Never sign in, never submit forms, never accept or
  dismiss site popups to reach a state; ask me. The Gmail tab is mine: read
  styles only.
- Never change system settings. Don't touch App Store Connect or uploads.
  Don't build for the Simulator.
- Disk is nearly full. Don't download browsers. Delete your own harness
  output folders when done (UTC-dated; leave older sessions' folders alone).
- No new features, no per-site rules, no layout change. If a fix is risky,
  propose deferring it and ask me.
- Still deferred to v1.0.1: G-8, pseudo masks in shadow roots.
- Gmail: structure and computed styles only; never read or record message
  content; never send, archive, delete, change settings or submit anything.
  Games are view only.
- ios/TintApp.xcodeproj/project.pbxproj shows as modified, but it's only
  Xcode reordering lines. Leave it alone.
- End each step with a short status, and end the session with what's left
  and what I should check on the phone.
```

### Session 10 (Nov 20–21): C1 + C2 + X-18. Done, A/B clean; not committed (phone check next). Baseline `b66faa4` (worktree `../Aura-s9`)
**Reads:**
- Live, dark scheme, Playwright iPhone profile: snapshots `github-home` (and `-menu`), `airbnb-explore`; `snapshot.js` now also saves `<name>.live.png`.
- Amazon, Target and Booking answer Playwright with bot checks, so they were read in your Chrome at 500 px instead (desktop markup).
- New fixtures: `fixture-reveal` (TG-1, A-5, AM-1) and `fixture-controls` (A-6, X-17, X-18, BK-1, TG-2). New harness action `hover` (`:hover` without focus, as iOS leaves it after a tap).

**Causes and fixes (all general, none per site):**
- **X-18 "Next chapter" bar (not an 8d regression; 8c draws the same bar):**
  - Primer Brand's `[popover]` tooltip draws its body and arrow with `border-image: conic-gradient(var(--c)) fill` plus `clip-path`, over a background of the same color.
  - Aura repainted only the background (through the inline-highlight writer, which took the `<span>` for a highlighted word), so the arrow's 1em fill column stayed.
  - Fix: the inline-highlight writer skips overlay elements. `syncOverlayBorderImages` gives an overlay that has a gradient border image its themed fill (only those elements, so ordinary bordered dialogs keep their border color).
- **A-6 Airbnb row arrows, Target's arrow disc:**
  - The row fade is the arrow button's own `::before`, which Aura already themed. The button itself, filled with the fade's opaque color (white), stayed white.
  - Fix: the fade's host control, when it's filled with the fade's color, takes the same themed color, and its icon the theme text (a pseudo-sheet rule behind the probe guard).
- **A-5 Airbnb pill, TG-1 Target sticky chips:**
  - Fixed/sticky layers that start at `opacity: 0` / `visibility: hidden` were skipped as "hidden", then revealed by an attribute flip the observer doesn't watch (Target: `data-enabled`).
  - Fix: hidden layers are decided as if shown; the paint is invisible until the reveal.
- **X-17 GitHub chapter pill:**
  - The progress band (absolute, inset 0, z-index −1, a constant light gray even in GitHub's dark CSS) was taken for a popup and painted on its own, or cleared by the bright pass.
  - Fix: layers inside a control belong to `settleButtons`. A band gets a shade apart from the control's final fill when Aura fills the control or when the band would fight its label (`controlLayersFor`).
- **Stripped or repainted control fills (fixture: GitHub's round "Next chapter" button, a `role=button` "Search" div, Target's disc):**
  - The button pass decided the text against the authored fill while another rule had removed or replaced it (the layout strip clears `div` fills; the bright pass clears icon-only white buttons; the fade-host rule): black text on the theme.
  - Fix: text is decided against what actually shows.
- **TG-2 tapped accordion:**
  - iOS keeps `:hover` on a tapped control and doesn't focus it, so a light hover fill appeared with no mutation.
  - Fix: `pointerup` re-decides the control after the hover applies, reading fresh paint.
  - Also: the authored-paint cache key now includes state attributes (`aria-expanded/selected/current/pressed/checked`, `disabled`, `data-state`, `open`). A state change without a class change used to return the old state's paint, one cause of "only right after an interaction".
- **AM-2 Amazon magnifier (and likely AM-3):**
  - An old Amazon `SITE_FIXES` rule painted `.nav-input` with a surface fill. That class also covers the transparent submit `<input>` laid over the magnifier sprite, so the icon was hidden.
  - Fix: narrowed to text inputs. (Editing an existing site rule, not adding one.)

**A/B vs `b66faa4` (ab8):**
- **Setup:** 39 pages (TEST_SITES fixtures and snapshots, plus `fixture-reveal`, `fixture-controls`, `snapshot-github-home(-menu)`, `snapshot-airbnb-explore`), both themes. 2 rounds `--scheme dark` (order alternated) and 1 round light, load-gated, plus an s9-vs-s9 control.
- **Layout Δ:** 0 everywhere.
- **Low-contrast text:** only down (`fixture-airbnb-chips` 1→0, `fixture-controls` 3→0). Urban Plates 11 in one round: the known store-list flake.
- **Paint differences, all explained:**
  - The fixes: fixtures, Airbnb row arrow + icon, GitHub chapter band, LogoSuite pause button text.
  - Hidden layers now pre-painted at opacity 0:
    - Target bar and Airbnb pill (fixture).
    - GitHub's closed header dropdowns and menu backdrop (theme color, or their own authored black in GitHub's dark CSS as a "scrim").
    - Wikipedia's closed `#mw-mf-page-left`.
    - Google's page dim `.lgo9kc`, which keeps its authored `#000` (identical look).
  - Flakes: the Airbnb heart, the GitHub icons.
- **Timing:**
  - The first A/B showed `snapshot-reddit-post` +69…+292 ms Aura time. Causes: the border-image step (a style read over every overlay, ~90 ms/pass) and the button layer scan.
  - Fixed: the step now reads only open popovers, the layer scan checks structure first, and `probeKey` skips elements with no other attributes.
  - Re-measured alternating:
    - Reddit snapshot medians 897 vs 886 ms (dark) and 966 vs 940 ms (light).
    - `fixture-hydration` 557 vs 543 ms; `fixture-late-text` 676 vs 674 ms.
    - Typing p95 the same (30–34 ms).
  - A final full round after these trims: no paint change against the ab8 s10 round except the two flakes.

**Phone check (Session 10):**
- Dark, light and split: A-5, A-6, X-17, X-18, TG-1 (sticky row and its disc), TG-2 (tap "Label info"), AM-2/AM-3 (magnifier, field corners), BK-1, plus the regression rows W-1, A-1…A-4, R-1…R-4, X-11/X-12, G-1…G-7.
- X-20: compare with Aura off for that site.
- AM-1 and BK-1 are unconfirmed shapes: a screenshot if they still fail.

**Not reproduced / deferred:**
- **AM-1:** the dropdown is opaque in the fixture; the phone's mobile markup is unknown (Playwright gets a bot wall).
- **BK-1:** Booking's mobile "Done" isn't in the desktop picker. The fixture's disabled buttons are readable, and the faint span label matches Aura-off. Phone recheck.
- **X-20:** the close-button ring is the site's focus outline after programmatic focus, which Aura recolors to the link color. Check with Aura off for that site before changing it.
- **Session 11 items:** X-16, X-19, G-9, G-10, CG-1, TG-3.

### Session 11 (Nov 21): C5 first interaction, C10 scrims, C7/C3 drawer tokens, AM-1, DP-1. Done, A/B clean; phone check: X-16, G-10 pass; G-9, CG-1, AM-1, AM-3 fail; new G-11, CG-2. Not committed. Baseline `13adc75` (worktree `../Aura-s10`)
**Reads (live, logged out, view-only):**
- Google AI Mode and ChatGPT in Chrome (desktop markup, phone-width window); GitHub and Amazon mobile in Playwright (iPhone 15 Pro profile, dark scheme). Amazon mobile now loads in Playwright; GitHub reads are refused in Claude in Chrome.
- New snapshots `amazon-suggest`, `chatgpt-menu`, `depop`. New fixtures `fixture-google-composer` (G-9/G-10), `fixture-chatgpt-drawer` (CG-1), `fixture-github-menu` (X-16), `fixture-search-toggle` (AM-1, DP-1). Harness: the **first-interaction scenario** (open, early and late dumps, close, reopen, dumps again; reports early/late diffs, flash and tint match) and a `purple` theme (the app's preset).

**Causes and fixes (all general, none per site):**
- **G-9 composer gray until blur:** the pill's fill is now a real empty element (`span.G8GJkb`, absolute, inset 0, `background: var(--aYn2S)`), re-mounted at hydration and re-animated on focus. No rule covered an empty absolute fill element inside a pinned layer. Fix: the **surface fill layer** rule (an empty absolute element ≥120×24 covering its parent inside a fixed/sticky layer, with a solid authored fill, takes the overlay color).
- **G-10 dim plain gray / opaque curtain:** the dim `.umNuof` (fixed, #22242a at 60%, shown by removing `hidden`) was cleared as a decorative composer sibling, then painted opaque. Fix: a fixed scrim is never decorative; scrim verdicts (layer rule and `dialog::backdrop`) now use a dark shade of the theme (`color-mix(var(--aura-bg) 40%, #000)`) at the authored alpha; opaque fills stay opaque.
- **CG-1a link → text flash:** ChatGPT's closed drawer is `inert`, `role=complementary`; `role=dialog` and the label classes arrive ~520 ms after the slide starts, so no dialog rule applied during the slide. Fix: **modal drawer sheets** (a fixed, closed, tall, nav-like layer marked inert/aria-modal/dialog) get `data-aura-sheet`, decided while closed, and the dialog text/link rules include it.
- **CG-1b bands and circles:** the fill and its fading header/footer bands are one design token (`--x38ouj3`). Fix: on a drawer sheet, every custom property equal to the sheet's authored fill is set to the overlay color, so bands and fades follow; the probe lifts the override to read authored paint. The search/gear circles (#303030 on #212121) are a **tonal step**: a neutral fill a small step from a neutral container that Aura re-themed now gets a shade apart from the new container.
- **X-16 GitHub first-open tint:** the backdrop is revealed by a class flip; `fixture-github-menu` fails on the pre-S10 engine (white backdrop on the first open) and passes on S10 and S11, so S10's hidden-layer pre-paint likely fixed it. Phone confirm.
- **AM-1 Amazon suggestions:** `#suggestions2` (absolute, z 21000, white, a `role=grid` list) sits inside `form[role=search]`, and everything in search chrome was skipped by the popover rule. Fix: inside search chrome a layer hanging out of its anchor, with no search field and no ARIA list of its own, is nominated.
- **DP-1 depop "Buy" pill (still failing on S10):** the links over the light gradient thumb are static grid items with `z-index: 1`, so the fill-layer check rejected them as not stacked. Fix: z-indexed static items count.
- **AM-2:** the magnifier is a dark sprite on a cleared light box: a C9 dark-icon case, moved to Session 12.

**A/B vs `13adc75` (ab9):**
- **Setup:** 48 offline pages (all fixtures and snapshots), themes dark and light, scenarios visual + typing. `--scheme dark` and light, 2 alternating rounds each (s10, s11, s11, s10), load-gated, engines frozen.
- **Layout Δ:** 0 everywhere. **Low-contrast text:** 12 → 8 per scheme (DP-1, fixtures).
- **Paint differences, all explained:**
  - The fixes: chatgpt-drawer, google-composer, search-toggle, Amazon `#suggestions2`, depop "Buy" (link color, readable).
  - Scrims now a theme shade at their own alpha: airbnb-login cookie scrim, bearbottom backdrop, buttons scrim, google-aimode `.lgo9kc`, Amazon `hmenu-canvas-background`, chatgpt-menu, depop `_screenElevated`, GitHub backdrop and closed dropdowns (opaque black → opaque near-black shade), Wikipedia `main-menu-mask`.
  - `fixture-controls` light theme (BK-1 shape): the gray disabled "Done" buttons are a tonal step, so they now take a shade apart with full-strength text instead of the faint label. Readable; the disabled look is lost. Revisit in Session 12 if the phone shows it.
  - Flakes on both engines: GitHub branch-picker icons (white/black), YouTube `html` text color, google-aimode DOM count.
- **First interaction:** CG-1a flash 21–26 → 0. Remaining on both engines: the Google dim is transparent for ~0.1 s on the first focus (it's `display:none` until shown, so it can only be decided after the reveal; S10 painted it gray/opaque there), and GitHub's backdrop in the light theme paints the theme background first, then its shade (tint matches). Both left for the phone check.
- **Timing:** Aura load sum +0.6% (dark) and +1.7% (light), medians 64 → 56 and 65 → 67 ms. Typing p95 dark 29.9 → 28.3 ms; light looked +1.6 ms, so a typing-only re-run (3 pages, 3 alternating rounds, light scheme) settled it: settled p95 median 22.8 vs 22.7 ms, first 4 s 22.4 vs 22.5 ms. 9 typing runs (both engines) were dropped by the harness as invalid ("key/send pairing off").

**Phone check (Session 11):** see TEST_SITES rows G-9, G-10, CG-1 (purple theme), X-16, AM-1, AM-3, DP-1, BK-1, plus the S10 confirms and scrim regression rows.

### Nov 23 phone results (Session 12 build; screenshots IMG_0815–0822 in ~/Downloads)
- **Pass:** Gmail GM-1…GM-4 ("Gmail looks good"), CG-1a (no link-color flash), DP-1, BK-1, X-17, X-18, X-20 on GitHub, GitHub header (4b).
- **Better, not done (timing: themed at the next pass, not when shown):**
  - AM-1: the dropdown turns opaque after "a couple seconds".
  - R-5: the squares flash briefly when scrolling / loading comments, then go.
  - A-6: arrows and fades themed, but going right the left fade flashes white for < 1 s (IMG_0820). The user expects this on many carousel fades.
- **Still failing:**
  - CG-1b: header/footer bands `#212121` with the fade, gray search/gear circles (IMG_0815 sunset vs 0816 off).
  - A-5: Airbnb photo pills still see-through.
  - G-9/G-11: unchanged, toolbar themed only after opening and closing the box.
  - KR-1: as expected.
- **New:**
  - **CG-3:** ChatGPT's selected "Chat" pill loses its blue fill.
  - **AM-4:** Amazon's filter button starts white with a dark icon, then a dark fill with the icon still dark: invisible (IMG_0817 → 0818).
  - **BK-2:** booking.com's 5…1 survey boxes are white with pale theme text (IMG_0819, forest).
  - **TG-4:** Target's chip row, second set: white ‹ disc, "Shop in store" dark on dark (IMG_0822; first set fine, 0821).
  - **X-21:** light buttons on dark themes across sites: Airbnb's Homes/Hotels chips (0820), "Ask Target" (0821). User: "I would like some emphasis on this issue across all sites, making sure there are no readability issues anywhere."
- **Not checked yet:** 4b on Airbnb, Amazon and Urban Plates; TG-2; X-20 on Amazon; CG-2; the scrim rows R-3, A-1, B-2, G-7, W-1, X-11.
- **Lessons:**
  - The harness checks the settled state, so timing bugs (AM-1, R-5, A-6) pass it. Fixtures for "shown late" bugs must check the first frames after the reveal or insert.
  - CG-1b and G-9 passed phone-shaped Chromium fixtures and still fail in Safari. Their fixtures have a gap: re-read with the drawer open and the composer mounted, and compare against the screenshots frame by frame.

### Session 18 (Dec 13): theme first. See-through drawer and toast (WD-4, WD-5), Amazon's first screen (AMZ-7), neutral state fills as theme shades (WD-3, WD-2, RD-1), light label images (OAS-1), status hues. Not committed. Baseline `3be829c` (S17, committed at the start; worktree `../Aura-s17`)
**Reads (view only):**
- Wordle was read live in Playwright iPhone 15 Pro (dark scheme, P3, Safari computed-style emulation, Aura's blocker lists emulated, the green preset).
- Guesses were made only in Playwright's signed-out browser, by tapping the on-screen keys the way a phone does. "How To Play" was closed with its X (you approved that, once).
- Amazon, Best Buy, Target and Wikipedia were read from offline snapshots saved this session.
- Reddit blocks both Chrome automation ("not allowed due to safety restrictions") and Playwright (network security). RD-1 was read from the Nov 18 snapshot and a new fixture.
- OASIS was modeled from the shape of the screenshots only. No content was recorded.
- Nothing was signed into, voted on, dismissed, accepted or submitted.

**Rules bent (your "intent, not absolutes" note):**
- **"Order" is kept from the surface, not by absolute lightness.** A neutral state takes a theme shade as far from what it sits on as it was from what it sat on (CIE L*). On a light site that becomes a dark theme, a gray that was darker than its white page becomes a shade lighter than the dark theme. States stay apart and keep their order from the surface; absolute light-to-dark flips with the theme. This is what keeps Wordle's unused and used keys the right way round on every preset.
- **A neutral shade never becomes a slab.** It stops below luminance 0.3 on dark themes and above 0.24 on light ones. So a black CTA on a white page (Depop's "Buy", Reddit's "Join") becomes a mid theme shade, not the theme's text color. Two fills that are both very far from their surface can land on the same capped shade.
- **Every neutral button is themed site-wide** (one rule with the meaning step, `H.neutralStateShade`). S17 kept the site's gray when it "stood apart"; now it's a theme shade.
- **Status hues are kept only in plain text.** Green and red text (Amazon's "Arrives before Christmas", "Only 2 left") keeps its hue at 4.5:1. The same hues inside a button, tab or menu item are brand colors and are themed (Urban Plates' green menu buttons, "Ask Target").
- **Light, flat images under short labels are dropped on dark themes** (OAS-1: sliding-door tab images, gradient headers), so the label sits on the theme. Photos and colored images are kept.
- **The games-drawer fixture's frame check passes on S17 in Chromium.** S17's backstop catches the drawer in its first frame there, but not on your phone. So a second check fails S17 for leaving the drawer to the backstop at all.
- **Per-site rules:** none were needed.

**Attribution (S16 vs S17 vs theming off; traces in the scratchpad, by style-write stack):**

| Finding | New in S17? | Step responsible | Fix |
|---|---|---|---|
| WD-4 ☰ drawer see-through | No (S16 never filled it; on S17 only the backstop did, at ~1.44 s in Chromium and not at all on the phone) | `decidePopover` released the drawer's `<section>`: a clear absolute layer (z-index > 0) whose fill is on a child that slides in under the header | A clear stacked layer whose fill sits on a child (a covering sheet, or one hanging out of its anchor) is evaluated, not released. A box inserted into an existing stacked layer is decided with that layer in the same frame (`stackedLayerHost`). Live: solid from the drawer's first frame |
| WD-5 "Not in word list" toast | No | `visitBrightElement` stripped the toast at +344 ms in Chromium, in the first frame on the phone. The toaster is a clear absolute z 1000 host | The same layer rule: decided as a layer, themed in frame 1 (live) |
| AMZ-7 first screen slow | Mostly no: search results were readable after ~7 s on S16 and ~5.8 s on S17 at 4× CPU. S17 added Aura time and a 1.2 s meaning frame task | The first pass decides text only after its full element collect. The meaning step, icons and the backstop ran before the first screen was readable | First-screen text is decided first, from a 9 × 18 hit-test grid (3 ancestors deep), before the full collect. The meaning frame path and the backstop wait until a pass that collected after parsing has finished (`firstScreenReadable`) |
| WD-3 keys keep Wordle's grays | No | The button step kept neutral fills that "stood apart" | Theme first: `neutralStateShade` |
| WD-3 typed-row tile lighter, sometimes | **Yes** | The S17 meaning step read a tile mid "pop" (opacity 0 skipped, then a forced "stand apart" remap) and cached it | The meaning step reads a running CSS animation at its end keyframe (`fadeEndPaint`), keeps one decision per component and state (`meaningStateDecisions`), and a neutral on its own surface paints nothing (`mode: 'page'`) |
| WD-2 near-black header boxes | No | The button step kept `#121212` boxes on `#121213` | Same rule: a neutral on its surface's own color goes clear |
| RD-1 vote "bubbles" | Couldn't be told live (Reddit blocked). On the snapshot, all engines keep `#2A3236` on the pill and its buttons | The button step decided a vote button against the pill. A press flipped `aria-pressed` and showed a light circle until the next pass | A button the pill's own color goes clear and shows the themed pill. `aria-pressed` / `-checked` / `-selected` / `-current` / `-expanded`, `data-state` and class flips on a decided button are re-decided in their frame (`settleAddedButtons`). A clear fill of ours is probed with its container |
| OAS-1 light tabs and gradient header | No | Background images were kept (photos, sprites) under recolored text. Also, a quoted `url("data:…")` broke `URL_IN_BG_RE` | New image kind `label`: a light, flat image under 1–120 characters of text, a label-sized box. Dropped on dark themes. The regex now reads quoted URLs whole |
| Amazon green status text turns white | No | The contrast step always picks the theme text | `H.statusTextColor`: green or red text (saturation ≥ 0.4) keeps its hue, lightness stepped to 4.5:1. Plain text only |

**Found by the A/B, fixed this session:**
- **A white or black button in a shadow root went white on dark themes** (Reddit's share and Join buttons, Depop's "Buy"). Theme-first reads every neutral button's container. A shadow root's pass runs before its host's light DOM is themed, so the container still read as the site's white. Now a container that is still a neutral slab against the theme counts as the theme.
- **A black CTA went all the way to the theme text** (a white slab on dark). Fixed by the cap above.
- **A progress-bar layer inside a theme-shaded button took its label to 3.6:1** (`fixture-controls`, light). A layer shade that costs the label 4.5:1 now steps away from the label instead.
- **Status green on Urban Plates' 22 menu buttons and red on "Ask Target"** (brand colors kept as status). Status hues are now plain text only.
- **Amazon's deal badges far below the fold aren't red at load** (amazon-suggest: 38 at load vs S17). This is a trade-off, kept on purpose:
  - S17 reached them at load only through the meaning change path running in the middle of the first pass. That path is exactly what cost Amazon's first screen (AMZ-7: a 571 ms frame task at 4× CPU).
  - Holding those changes for after the first screen cost 2 s of meaning frames on Amazon's results (tried, measured, reverted).
  - Now the pass decides the 600 candidates nearest the screen, and the rest are decided as a scroll brings them within a screen (S17's own design for the rest).
  - Visible badges are red at load.
- **A pressed upvote's orange became black** (the vote-pill fixture, light). Theme-first picked the label's color, and the button step read our own earlier black (the contrast step's, or a kept decision's) as the site's. Now:
  - our text color on a button is lifted for the read and put back before the writes;
  - a colored label keeps its hue when it reads at 3:1 on the new shade.
- **Urban Plates' green "Plates" label kept at 4.1:1:** kept label hues are stepped to 4.5:1 (`readableLinkColor`, hue kept).
- **Wordle's green keys got black text after their flip:** the lifted color was put back on a key whose paint the button step had just released. Now a released decision takes its color with it.
- **Best Buy's white badge text went black in some runs:** the button step ran before the meaning step had kept the badge's blue. Text inside a box the meaning step decides is now left to that step.
- **A positioned button that matched its container went clear** and showed the content it sits over (the corpus: Airbnb's card buttons over a title; the fixtures' carousel arrows). An absolute, fixed or sticky button now takes its container's themed fill, opaque. Only non-positioned ones go clear. Checked after the final round on 17 pages: the only change is the arrows getting S17's theme fill back, and every fixture check passes.
- **A colored badge inside a theme-shaded button** is read against its own fill. Best Buy's blue "Trending Deal" changed only in inherited color; its text keeps its own white.

**Fixtures (fail on S17, pass now, dark and light, first-frame checks):**
- `fixture-wordle-board`:
  - added a typed row with Wordle's `#121213` tile and its PopIn animation, the toolbar boxes and a toast in a clear z 1000 toaster;
  - S17 fails: neutral fills kept 23/40, header boxes 3/3, toast late 8/8;
  - now 0, colored tiles kept.
- `fixture-games-drawer` (a clear absolute section inserted on ☰, its panel sliding in under a z 10 header, 600 rows of weight):
  - S16: the drawer frames;
  - S17: left to the backstop;
  - now 0 / 0.
- `fixture-vote-pills` (six posts, pill and buttons, two in shadow roots, an `aria-pressed` press at 2.5 s):
  - S16 and S17: 8 settled and 6 press-frame faults;
  - now 0.
- `fixture-sliding-tabs` (light sliding-door tab images, a gradient-image header, generic content):
  - S16 and S17: 5 faults on the gray preset;
  - now 0 on gray, dark and light.
- **Time to readable first screen:**
  - a new harness metric (`AURA_HARNESS_READABLE`): per-frame, on-screen text under 3:1, time-weighted, until it settles, at 4× CPU;
  - new offline snapshots: amazon-search, amazon-product, bestbuy-search, target-search. Walmart serves a bot wall offline.
- **Corpus:**
  - "meaning lost" no longer counts a neutral fill turned into a theme shade;
  - new "states collapsed": states that differed as authored now show one fill.
- Unit tests for `neutralStateShade` (order, distinctness, same paint, clear on own surface, the slab cap), `statusTextColor`, the label kind and URL regex, and the engine wiring. `npm run test:engine`: 360 passed.

**Time to readable first screen (4× CPU, 2 runs each; readable ms / Aura ms):**

| Page | S16 | S17 | S18 (final code, 3 rounds) |
|---|---|---|---|
| Amazon search | 6.7 / 7.6 s (Aura 1.4–1.6 s) | 7.5 / 5.6 s (2.3–3.8 s) | **2.8 / 1.7 / 1.6 s** (0.8–1.3 s) |
| Amazon product | 1.8 / 1.8 s (1.2 s) | 7.8 / 1.9 s (2.1–2.5 s) | **2.9 / 1.1 / 1.0 s** (1.1–1.4 s) |
| Target search | 0.8 / 0.9 s | 0.4 / 0.8 s | 0.6 / 0.5 s |
| Best Buy search | 0 | 0 | 0 |
| Wikipedia | 0 | 0 | 0 |

- "Readable" is the time until on-screen text under 3:1 settles (0 = never below).
- Walmart serves a bot wall offline, so it isn't in the gate. Check it on the phone.
- The first S18 round of each Amazon page was a cold start of the batch.
- **Median vs S16:** search 1.7 vs 7.2 s; product 1.1 vs 1.8 s. The gate passes.
- Target, Best Buy and Wikipedia are no worse.

**A/B vs `3be829c` (S17) and `c93ba7a` (S16):**
- Setup:
  - 73 offline pages (fixtures + snapshots, the 4 new ones included), Aura dark and light themes, visual and typing, `--no-shots`.
  - Runs: S16, S17, S18, S18, S17, S16, load-gated (< 6), no engine edits during a run.
  - The A/B found the bugs above, fixed over the S18 reruns `s18c`, `s18d` and `s18h`, each compared against the same S16 and S17 runs. `s18f` is void: a closure in the new descendant check used the loop's `k` out of scope, and `safePass` swallowed the ReferenceError, so the button step stopped on most pages (bright slabs 2 → 22). Fixed and rerun.

**Final round (`s18h`, all fixes) vs S17 (both of its rounds) and S16:**
- **Layout Δ 0** on every page and theme, except `snapshot-github` 15. It's the same on S17: the detector's sheet toggle re-lays out GitHub's scroll-driven tab bar.
- **Readability:**

| Detector (73 pages, both themes) | S16 | S17 | S18 |
|---|---|---|---|
| Low-contrast text | 9–10 | 16 | 16 |
| Control text < 4.5:1 | 263 | 66 | **33** |
| Icons < 3:1 | 26 | 2 | 2 |
| Bright slabs | 2 | 2 | 2 |
| Text over text | 8 | 8 | 8 |

  Nothing went up against S17 on any page. The S16 → S17 rises are S17's own (Wordle's own white on yellow; UC Davis's clipped "Menu", a detector false positive).
- **Late inserts:** 248 / 238 → 234 (S17's two rounds → S18). Wordle and csp-tokens are up against S16 as they were on S17 (restored colored tiles count as inserts; CSP-1's fixture).
- **Fixtures:** the four new fixtures fail on S17 (and S16) and pass on S18, dark and light. Every older fixture check is the same as S17; the failures carried since earlier sessions are boot-screen KR-1, Gmail light GM-1 and GM-3, and infinite-scroll LT-1 (2 → 1).
- **`fixture-gmail-mobile` dark: all 0.**
- **Typing p95 (interleaved tiebreak, S17 / S18 / S16, 2 rounds each):**
  - AI Mode: 22–25 / 20–25 / 20–23 ms;
  - AI Mode deep: 19–23 / 21–25 / 20–23 ms;
  - hydration: 32–33 / 29–36 / 32–35 ms.

  No worse than S17. In single A/B rounds, all four AI Mode pages moved together in one run (45–49 ms for S18, 64–66 ms for S16): machine stalls.
- **Aura ms (73 pages, both themes):** S16 50.9 / 51.2 s; S17 60.2 / 60.9 s; **S18 61.0 s** (+0.2 to +1.4 % over S17, +19 % over S16). Typing with actions: S17 9.5 / 9.7 s, S18 9.6 s.
- **Paint diffs vs S17:** 1,372 elements on 155 page views (same-engine noise: 98 on S17, ~100–170 on S18, all of it the hydration fixture's off-screen buttons and Amazon's off-screen badges). All explained:
  - **Neutral buttons and keys become theme shades** (theme first). Examples: `107,107,107` UA buttons → `148,148,149` with black text on dark; Wordle's `#818384` keys → `140,140,141`, `#3a3a3c` → `71,71,73`; Airbnb's `#222` chips → a mid shade; GitHub's carousel dots; Depop's and Reddit's black CTAs → mid shades.
  - **Buttons on their own surface's color go clear:** Airbnb's white social buttons, GitHub's `#f6f8fa` ref picker on light, Wordle's `#121212` toolbar boxes, the vote buttons on their pill.
  - **Status green and red text keep their hue:** Amazon's `a-color-success` → `0,159,0`, `a-color-price` → `255,40,63`.
  - **Light label images dropped on dark** (the sliding-tabs fixture).
  - **Colored labels on a theme shade keep their hue at 4.5:1:** the pressed upvote `204,55,0` on light, Urban Plates' "Plates" `37,109,37`.
  - **Amazon's badges below the fold:** the trade-off above.
  - **Wikipedia's bar chart:** decided when scrolled to, on S17 and S18 alike (checked live).
  - **Best Buy's badge container:** inherited color only.

**Corpus rerun (live, phone-shaped, blocker lists emulated, no screenshots):**
- Sites (14): wordle, connections, spellingbee, amazon, target, bestbuy, walmart, wikipedia, github, airbnb, booking, fullcalendar, lichess, sudoku.
- Modes: theming off / S17 / S18, dark and light.

Aura-caused items (more than theming off in the same state), summed over the 14 sites:

| Detector | S17 dark | S18 dark | S17 light | S18 light |
|---|---|---|---|---|
| Text over text | 7 | 7 | 1 | 6 |
| Text < 3:1 | 56 | **9** | 6 | 11 |
| Control < 4.5:1 | 31 | 25 | 20 | 20 |
| Icons < 3:1 | 25 | 29 | 5 | 4 |
| Bright slabs | 23 | **16** | 0 | 0 |
| Meaning lost | 7 | 8 | 7 | 8 |
| States collapsed | 136 | 141 | 137 | 140 |
| Layout Δ | 0 | 0 | 0 | 0 |

- **Dark text < 3:1:** the drop is Airbnb's photo-card text (48 → 4).
- **Light text over text:** Airbnb, from cleared positioned buttons (fixed above). Booking's 2 items are its known late layer; they move between S17 and S18 from run to run (rerun: S17 light 2 / S18 light 0, S17 dark 0 / S18 dark 2). The rest sit over Airbnb's hidden `span#something-id` (seen on S17 too).
- **Sudoku light** (4 low, 1 meaning lost on S18 only): live, S17 and S18 render the tip and hint label identically. The corpus caught a different moment of the page.
- **Best Buy dark icons +4:** the site's green `#03721e` check icon, a one-color icon outside S18's changes; content variance.
- **"States collapsed"** (new this session): about equal to S17 everywhere. Most of it is the same on both engines: Best Buy's chip rows, Booking's menu, Amazon's carousels. Nothing new collapsed.
- **Wordle in the corpus:** load and scroll only (no guesses there); 0 on every detector.

**Live Wordle after all fixes:** Playwright iPhone, the green preset, dark scheme, blocker lists emulated. Guesses PLANT and SHARD, tapped on the on-screen keys.
- **Keys:** unused keys `139,149,139` (a theme shade, not `#818384`). Absent keys `70,86,70`, the same as the absent tiles. Yellow `181,159,59` kept on keys and tiles. No green came up in these guesses; the fixture covers green.
- **Typed row:** WWWWW shows no fill in any frame across the five pops.
- **Header boxes:** clear.
- **"Not in word list" toast:** the theme overlay from its first sampled frame.
- **☰ drawer:** solid (`27,46,27`) from its first sampled frame after the tap (70 ms).

**Not done / carried:**
- RD-1 is unconfirmed live (Reddit blocks automation). The phone check decides it.
- OAS-1 is modeled only. The phone check decides it (yes/no or cropped shots only).
- Walmart isn't in the readable-first-screen gate (bot wall offline). Check it on the phone.
- Carried from S17: CSP-1 full fix (behind a Mastodon phone check), A-6, A-7, A-8, A-9, A-10, Booking's late layer, icon fonts, the C12 bright slabs list.

### Plan after the Dec 25 phone check (S24b committed `9c2fe2a`; S25 next)
**Dec 25, S24b build (third round).** The user went through all the sites on the S24b and S24 lists quickly, "granted not with too much depth", and didn't see any issues: Google (both of its own themes, tab switches, the search pill, "Show more"), UC Davis, Wikipedia, and the S24 list (Toast's cart, the brand buttons, the presets, the Focus Filter).

- **Walmart:** the search bar's button still shows without its shape (the S24 "known, not fixed" item). The user: "not that bad".
- **But the class is still a blocker:** on Burger Lounge (BL-3) a control without its shape was "more serious". The user wants the class fixed so no site ends up in a Burger Lounge situation. This is the Dec 23 decision again: a control people can't recognize as one is a release blocker.

**Decisions (Dec 25):**
- **S25 part 1:** the shape detector's remaining flags to zero, with general fixes. That means the neutral pills on themed bars (Walmart, Best Buy, Booking, Wells Fargo, Vimeo, Pinterest) and the elements the full pass never reaches on heavy pages (Booking). These are items 1 and 2 of the S24 "Notes for S25".
- **S25 part 2, only if part 1 reaches zero:** release prep. Otherwise list what's left; the release moves to S26.

### Session 25 prompt
Session 25 of Aura (~/Developer/Aura). S24b is committed (`9c2fe2a`), and the user's Dec 25 phone check found no new issues. This session has two parts. Do part 1 first; part 2 starts only once part 1 is at zero. Correct and verified beats done. The user is around, so ask when a step needs them.

**Baseline.**
- The Dec 25 notes and this prompt are committed as docs only. If they aren't, commit RELEASE_PLAN.md and TEST_SITES.md first, as "Dec 25 phone check: …".
- Create `../Aura-s24b` at `9c2fe2a` for A/B, then `git worktree remove ../Aura-s24`.
- `ios/TintApp.xcodeproj/project.pbxproj` carries an older modification. Leave it alone and never commit it, except for the Release minify build phase in part 2 (approved Dec 17). Commit that change on its own, after showing the user the diff.
- 8 GB RAM and little disk: 2 corpus workers at most, and delete your harness output as you go.
- Browser: `AURA_HARNESS_BROWSER_PATH=~/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-x64/chrome-headless-shell` (Playwright's own build may be missing).

**Read first:**
- RELEASE_PLAN:
  - "Plan after the Dec 25 phone check" (above).
  - The S24 section's "The detector" and "More controls that lost their shape", "Rules bent" and "Notes for S25" (the list to work from).
  - The S24b section's three rounds, and their "Notes for S25".
  - The Dec 13 "theme everything first" decision.
- TEST_SITES rows: BL-3, SWP-5, SWP-8, and the S24 phone check's "Known, not fixed".
- Memory notes:
  - control-face-lessons (shape.js, elements the pass never visits)
  - best-decision-over-rules
  - link-ink-and-rings (field shells, own rules need a probe exemption, measuring at phone speed)
  - layer-walk-blind-spots
  - perf-measurement-lessons
  - computed-style-lies

**Part 1: no control loses its shape (release blocker).**
- **The finding:**
  - The Walmart search button still has no shape on the phone. The user calls it "not that bad", but wants the class fixed: Burger Lounge (BL-3) showed how serious it gets.
  - The S24 corpus run left 56 flagged dark sites and 61 light (Notes for S25).
- **Rerun the detector first,** on the S24b build: shape.js through `run.js`, the corpus with deep pages, on Dark Mode and Light Mode, both schemes, with theming off in the same hour. S24b changed field shells and rings, so recount before choosing what to fix. Rank the flags by cluster.
- **Neutral pills on themed bars** (Walmart and Best Buy search buttons, Booking's fields, Wells Fargo's "Sign On" in the red header, Vimeo, Pinterest): the biggest class.
  - **Cause, from S24:** the button step's surface and slab rules clear a white or black pill inside a colored header or search box, so its label sits on the bar with no edge. Read each one live (view only) and confirm which step clears it, with style-write stacks.
  - **The theme-first answer:** a neutral control takes a theme shade that stands apart from the bar it sits on, or keeps a visible outline. On light themes a field or search box is lighter than its surroundings (G-16).
  - **Build fixtures from the real markup** (Walmart's header search, Wells Fargo's header). Each must fail on S24b and pass with the fix.
- **Elements the full pass never reaches on heavy pages** (Booking: 576 meaning candidates visited).
  - This is the S23 "late passes" family. It needs a coverage fix, not another rule.
  - Find why the walk stops or never reaches them: the walk cap (`WALK_SLICE`), a pass cancelled by mutations, steps that time out. Fix it without making the pass slower: no Aura time over S24b on the heavy pages.
- **Also from Notes for S25, when part 1's main classes are done:**
  - OneTrust's "Accept Cookies" label on Light Mode (2.8:1).
  - Duolingo's white "I already have an account" face, a bright slab on dark themes.
  - Toast's "Sign in for a faster ordering experience" tooltip. It disappears before a scripted read; reproduce it from the source if you can.
- **Gate for part 1:**
  - The shape detector at 0 Aura-caused flags, dark and light. Name every flag you judge not Aura-caused or a detector limit (S24b's example: a clear icon button inside a shadow-shaped pill), each with its reason.
  - Fixtures fail on S24b and pass now.
  - `npm run test:engine` passes.
  - Fixture A/B vs `../Aura-s24b`, all fixtures, both presets and schemes: checks better or equal, layout Δ 0.
  - Speed, S22's method: Aura off vs S24b vs new, 3 interleaved rounds, not worse than S24b.
    - Pages: NFL, CNN, Amazon, Reddit, Toast, and the three Google snapshots.
    - Also time a tab switch with S24b's two-chunk stream method.

**Part 2: release prep (only if part 1 is at zero).**
- Full A/B with the load, scroll and typing gates.
- **Release minify:**
  - A build phase that minifies `content.js` and `themeHeuristics.js` for Release only, like the "Stub auraDebug.js" phase; approved Dec 17, a pbxproj change.
  - Prove the minified engine passes the same fixtures.
  - Show the user the pbxproj diff before committing it.
- Version and build number: ask the user whether a build was uploaded before.
- **Release notes:** a short draft for the user.
- **Privacy page:** compare the live page (`git show origin/gh-pages:privacy/index.html`) with `docs/privacy/index.html`. Updating the live page is a gh-pages push, which the user does.
- **What stays with the user:** the archive, App Store Connect, screenshots and the upload. No Simulator builds.

**Docs:**
- RELEASE_PLAN: an S25 section with the detector's counts before and after, each cluster's cause and fix, rules bent, and what's left. Also the schedule row and the session log.
- TEST_SITES: rows for the fixed classes and a "Phone check after Session 25" list:
  - Walmart, Best Buy, Booking, Wells Fargo, Vimeo and Pinterest headers on Dark Mode and Light Mode, plus one colored preset;
  - Burger Lounge's cart again;
  - Google (one search, a tab switch);
  - and, if part 2 ran, a 15-minute release pass.
- Memory: only lessons that aren't obvious.
- Cleanup: delete your own harness output.

**Commit:**
- Part 1 as "Session 25: …", never pbxproj, once its gate passes. If the detector isn't at zero, list what's left and leave the commit to the user.
- The minify build phase as its own commit, after the user has seen the diff.

**Safety (as in S24):**
- Live capture is view only. Never sign in or up, and never submit forms.
- Focusing a field is fine. Type only in search boxes. Never type in sign-in, sign-up, contact, checkout or payment fields on a live page.
- Ask the user before adding anything to a cart.
- Never accept or dismiss site popups, and never click ads.
- Never change the user's Google settings, cookies or account.
- No system settings, no App Store Connect, no Simulator builds, no browser downloads.
- Leave project.pbxproj alone except for the approved minify phase.

**Standing rules:**
- Theme everything, but keep the site's necessary colors.
- No control loses its shape.
- No neutral fills left in the site's own colors.
- No see-through layers, and no smudged text.
- No layout change.
- Google and Wikipedia must stay as they are now: run their fixtures in every A/B.
- General fix first. When bending a rule, say which and why.

**Final status for the user:**
- The detector's counts before and after, and each cluster's cause and fix.
- The gates.
- Whether part 2 ran, and what's left for the upload.
- The phone check.

### Plan after the Dec 24 phone check (S24 committed with these notes; Google first, then S25 as planned)
**Dec 24, S24 build, partial phone check; screenshots ~/Downloads/IMG_1069–1072 and IMG_1074–1077.** Most sites look fine; the user will test more. Google is the most important site for Aura, and it has one problem the user wants fixed before anything else. There's also a smaller finding on a UC Davis article.

Google's footer has a **"Dark theme: on / off"** link. It's Google's own appearance setting (stored in the user's Google preferences), not Aura's button. Until now every check ran with it on (or on "device default" with the iPhone in dark mode), so Google sent its dark CSS. Every Google fixture (`fixture-google-dark`, `-aimode`, `-long`, `-aio-photo`) is built from dark CSS or a guess. When the user turns it off, Google sends its **light** CSS, Aura themes a light Google page, and it "looks a little weird". Readings from the screenshots (causes unverified; which shot is which state is the agent's reading from times and battery, so confirm with the user if unclear):
- **G-12 Google with its own dark theme off (blocker for the user: Google first).** Dark Mode: IMG_1069–1071 (11:15), compare IMG_1074 (11:16, Google's dark theme on). High contrast dark: IMG_1077 (dark theme off), IMG_1075 (on, the footer link).
  - **Separators painted as white lines.** The bands between results show as two bright white rules with the page color between them (IMG_1070, 1071, 1077; also above and below the "Solana Beach, CA" row in IMG_1069). With Google's dark theme on they're faint grey lines (IMG_1074). Suspects: Google's light separators are borders, box-shadows, or thin divs or pseudo-elements painted light grey. The border step themes only some of them, or a thin element counts as a line or a meaning color and keeps its fill, which on a dark page reads as white.
  - **Links keep Google's light-theme blue.** Result titles and site names are a saturated mid blue (about #1A73E8–#1F6FFF) instead of Dark Mode's #99C3FF. "Britannica" and the "Wikipedia" site name are blue too, where IMG_1074 shows them in the theme text color. The active "All" tab and its underline are the same blue (IMG_1069). On High contrast dark (IMG_1077), titles stay that blue (about 4:1 on black, weak for a high-contrast preset), while site names turn the preset's yellow. So two link colors sit on one result. Suspects: Google's light link and title colors are set on classed spans and headings, not on `a`, so the theme's link rule doesn't reach them. Then the contrast step lifts them only to its minimum, which keeps the hue.
  - **"Text looks a little weirder"**: snippet greys and secondary text sit lower against the page than in IMG_1074. Read the actual colors.
  - **Target:** with Google's dark theme off, Aura's Dark Mode on Google looks like IMG_1074: Google's own dark theme, which S24 measured Dark Mode against. That means faint separators, #99C3FF titles, visited #C58AF9, theme text for site names, and muted #C4C7C5 snippets. Every preset follows its own tokens the same way, with one link color per result.
- **G-13 Search box without a shape (possible; shape-detector class, a release blocker since Dec 23).** In IMG_1072 (Google's dark theme on, the agent's reading) the search box at the top has no visible pill: no fill, no border, only the magnifier, "agave" and the icons. In IMG_1069 the pill shows. Check it on both Google states. If Aura removes the pill's fill or border, it's a control that lost its shape.
- **UCD-1 A line that moves right and covers text (ucdavis.edu article).** IMG_1076. On the UC Davis article "Agave: The New Drought-Tolerant California Crop?" (Aug 11, 2022; reached from that Google results page), a dark band sits just under the sticky black header and grows to the right as the page scrolls. It covers the upper half of the line under it ("Council founding director…"). The user: "Our theme paints it." Likely a reading-progress bar: a track that's transparent (or thin) with a gold or blue fill growing with scroll. Aura paints the bar or its track opaque in the page color, taller than the site draws it, or paints it where the site's bar is clear. Target: the bar looks as it does with theming off (its own color and height), and no text is hidden.

**Decisions (Dec 24):**
- **S24b goes first:** G-12 and G-13 on Google, then UCD-1. No exhaustive checks after it: it targets Google, so it should be short. The gates are the Google fixtures, a small regression set and the speed check on Google fixtures, not the corpus.
- **Then S25 as planned** ("Notes for S25" in the S24 section: shapes to zero, then release).

| Session | Dates | Scope |
|---|---|---|
| 24b | from Dec 24 | G-12 (Google with its own dark theme off) and G-13 (search pill) from the phone's own light markup; UCD-1. Google fixtures and a small regression A/B vs S24. Short phone check. |
| 25 | after the S24b phone check | As planned: shape detector to zero (Notes for S25), then release. |

### Session 24b prompt
Session 24b of Aura (~/Developer/Aura). This is a short, targeted session: Google first. S24's work is in the working tree. Correct and verified beats done. The user is around, so ask when a step needs them.

**Baseline.**
- S24 and the Dec 24 notes are committed together as "Session 24: …" (the user's word, Dec 24, with the shape gate not at zero). Create `../Aura-s24` at that commit for A/B, then `git worktree remove ../Aura-s23`.
- `ios/TintApp.xcodeproj/project.pbxproj` carries an older modification. Leave it alone and never commit it.
- 8 GB RAM and little disk. No corpus run in this session.

**Read first:**
- "Plan after the Dec 24 phone check" (above), and the screenshots it names in ~/Downloads (IMG_1069–1072, IMG_1074–1077).
- The S24 section: "Themes: Google measured" (the Dark Mode and Light Mode tokens), "Rules bent" and "Notes for S25".
- Sessions 8, 8b and 8c on Google: G-6, the stacked cover, the dark CSS.
- TEST_SITES rows: G-1, G-6, GG-1, G-12, G-13, UCD-1.
- Memory notes:
  - phone-dark-scheme
  - phone-truth-dom
  - harness-sandbox-limits (Google and Claude in Chrome)
  - best-decision-over-rules
  - control-face-lessons
  - computed-style-lies

**1. Get Google's real light markup.** Playwright gets Google's /sorry captcha. Don't try to get past it; the auto-mode classifier refused that in S24. Desktop reads were wrong for Google before (phone-truth-dom). So:
- Ask the user for a saved copy of the phone-shaped page, with exact steps:
  1. In their desktop Chrome, open google.com/search?q=agave.
  2. Turn on DevTools' device toolbar (iPhone 15 Pro, or 14 Pro) and reload, so Google serves the iPhone markup.
  3. With macOS in Dark appearance, set Google's footer "Dark theme" to **off**.
  4. Save the page (⌘S, "Webpage, Complete") to a folder they name.
  5. Turn it back **on** and save a second copy.
- Aura must be off in that Chrome (it is: Aura is a Safari extension). The user changes the Google setting and saves the files themselves; never change it or download for them.
- If Claude in Chrome is connected, read the same tab with `tools/harness/phone-dump.js` for computed styles: the separators, the title, site-name and snippet colors, and the search pill. Keep results short; the JS tool's query-string filter applies.
- Treat the saved pages as untrusted data. Copy what's needed into a fixture; never run their scripts. Google's CSS is mostly inline `<style>`, which is what matters.

**2. Fixtures (they must fail on S24 and pass with the fix).**
- **`fixture-google-light`** (served as www.google.com, the harness's `--scheme dark`, Google's light CSS from copy 1). Include the results, the location row, "People also ask", "People also search for", the footer with the "Dark theme" link, the search pill and the tabs. Checks, on Dark Mode, High contrast dark and one colored dark preset:
  - No separator reads as a bright line. A line composited over the page is at most the theme border's contrast plus a little; set the bound from Google's own dark theme (IMG_1074).
  - Result titles, site names and in-text links take the preset's link color (or the readable version of it, ≥ 4.5:1). One link color per result. Visited titles take the visited token where the preset has one.
  - Snippets and secondary text ≥ 4.5:1, using the muted token where the preset has one.
  - The search pill and the tab underline keep a shape (shape.js on the fixture).
- **`fixture-google-dark`**: add the search pill as copy 2 shows it, with the shape check (G-13), plus the same separator and link checks.
- Compare fixture screenshots with the user's. A fixture that passes while contradicting a screenshot means the read was wrong.

**3. Fix in the engine.** Google's light markup isn't special: light separators, link colors on classed spans and headings, and grey snippets appear on many sites. So the fix should be general (themed borders and thin lines, link colors where the site colors its links without `a`, muted text). A Google-only rule is a last resort; if you need one, say why. Don't touch Google's own setting, its cookies or its server's choice of CSS.

**4. UCD-1.** ucdavis.edu loads in Playwright (it's in the corpus). Live capture is approved for this session, view only.
- Find the article ("Agave: The New Drought-Tolerant California Crop?", Aug 2022) through ucdavis.edu's own search, a search box, or the link on Google's results page. Load it on the iPhone profile, dark scheme, Dark Mode.
- Scroll in steps and record the bar under the header with theming off and on: element, rect, fill, any pseudo-elements, and which Aura step paints it (`AURA_HARNESS_DUMP_INLINE=1`, style-write stacks).
- Build `fixture-progress-bar` from its markup. It must fail on S24 and pass with the fix: the bar keeps its own color and height, and no text line under it is covered. A generally useful check: a scroll-progress bar is a meaning or brand fill, never a page-colored slab.

**5. Gates (short, by the user's word):**
- `npm run test:engine` passes.
- Fixture A/B vs `../Aura-s24`, dark and light presets (`--scheme dark` and light):
  - every Google fixture;
  - the two new fixtures;
  - `fixture-brand-cta`;
  - about 10 general fixtures (hydration, buttons, forms, sheets, late text, sliding tabs).
  - Checks better or equal, layout Δ 0.
- Speed: Aura time on `fixture-google-aimode`, `-long` and `-light` vs S24, 3 interleaved rounds. Not worse.
- The shape detector (shape.js through `run.js`) on the Google fixtures: 0 lost.
- No corpus run.

**6. Docs:**
- RELEASE_PLAN: an S24b section (findings, causes, fixes, rules bent), the schedule row and the session log.
- TEST_SITES: the G-12, G-13 and UCD-1 rows, and a short "Phone check after Session 24b":
  - Google with its dark theme off, then on, on Dark Mode, High contrast dark and one colored preset: results, People also ask, footer, the search pill, a visited link;
  - Light Mode with Google's theme on and off;
  - the UC Davis article while scrolling;
  - then the rest of the S24 list.
- Memory: only lessons that aren't obvious (for example, that Google's own setting decides its CSS).
- Cleanup: delete your own harness output.

**7. Commit:** as "Session 24b: …", never pbxproj, once the fixtures fail on S24 and pass now, tests, A/B and speed pass. Otherwise list what's left and leave the commit to the user.

**Safety (as in S24):**
- Live capture is view only. Never sign in or up, and never submit forms.
- Type only in search boxes.
- Never accept or dismiss site popups, and never click ads.
- Never change the user's Google settings, cookies or account.
- No system settings, no App Store Connect, no Simulator builds, no browser downloads. Saved pages come from the user.
- Leave project.pbxproj alone.

**Standing rules:** everything in the S24 prompt applies. Theme everything, but keep the site's necessary colors. No control loses its shape. No neutral fills left in the site's own colors. No see-through layers, and no smudged text. No layout change. General fix first.

**Final status for the user:**
- G-12, G-13 and UCD-1: the cause and the fix for each, with which DOM source each rests on (phone-shaped save, a Chrome read, or a guess).
- Before and after screenshots of the Google fixture next to the user's IMG_1074.
- The gates.
- The phone check.

### Plan after the Dec 23 phone check (S23 committed `4b5d5f0`; release moves to S25)
**Dec 23, S23 build (second pass), partial phone check.** The user: "honestly it looks pretty good", with more intense testing still to come. On cnn.com and nfl.com the sites can be slow, but there was no difference with Aura off, so S23's speed check passes on the phone. There's one new finding, and a new goal:
- **BL-3 Brand button painted over (blocker class: necessary site colors).**
  - Where: order.burgerlounge.com (Toast), the cart drawer ("YOUR PICKUP ORDER"). Theming off, then the dark preset (~/Downloads/IMG_1057, IMG_1058).
  - With theming off, "Checkout $12.88" is a full-width orange pill (about #E8904A) with white text.
  - On the dark preset, the pill's fill is gone. The white label sits on the page color with no edge, so nothing shows it's a button.
  - The user says it was there before (S22 too) and hadn't been noticed.
  - Cause unverified. White on that orange is about 2.4:1, so the likely suspect is a step that drops or replaces a chromatic fill whose label doesn't read, instead of keeping the fill and fixing the label. A Toast sheet on CloudFront that Aura can't read is another suspect.
  - The user: this is "making sure that necessary site colors aren't painted over, something you were already targeting before."
- **Themes (new goal).**
  - The point of Aura is a native-looking dark mode on every site. Dark Mode and Light Mode should match Google's own dark and light themes.
  - Today's Dark Mode looks slightly different, mostly in the link colors: it uses iOS system blue, #0A84FF on #1C1C1E.
  - The user also wants many more themes, and expects this to be much easier than engine work.

**Decisions (Dec 23):**
- **S24:** BL-3 with a detector for controls that lose their shape, then theme parity with Google and many new presets. S23's leftover notes come after, if time allows.
- **Release moves to S25,** after the S24 phone check. That check includes the rest of the S23 list the user hasn't finished.

| Session | Dates | Scope |
|---|---|---|
| 24 | from Dec 23 | BL-3 in the engine, plus a "control lost its shape" detector run on the corpus (dark and light). Dark Mode and Light Mode measured against Google's own dark and light themes. Many more presets, each checked by a readability test. The preset copies synced. Fixture A/B vs S23. Phone check after. |
| 25 | after the S24 phone check | Release (was S24): full A/B (load, scroll and typing gates), Release minify (pbxproj build phase, approved Dec 17), version bump, notes, privacy page; archive and upload (user) |

### Session 24 prompt
Session 24 of Aura (~/Developer/Aura). The release moves to S25. S23 is committed (`4b5d5f0`), and the user's Dec 23 phone check of it "looks pretty good". This session has two parts. Do part 1 first: it's engine work and the harder part. Correct and verified beats done.

**Baseline.**
- The Dec 23 notes and this prompt are committed as docs only. If they aren't, commit RELEASE_PLAN.md and TEST_SITES.md first, as "Dec 23 phone check: …".
- `ios/TintApp.xcodeproj/project.pbxproj` carries an older modification. Leave it alone and never commit it.
- Create `../Aura-s23` at `4b5d5f0` for A/B, then `git worktree remove ../Aura-s22`.
- About 4 GB of disk is free and RAM is 8 GB, so run 2 corpus workers at most. `tools/harness/out` is empty.

**Read first:**
- RELEASE_PLAN:
  - "Plan after the Dec 23 phone check" (above).
  - The S23 section: "Second pass", "Still not zero", "Rules bent" and "Notes for S24".
  - Session 17's meaning fills and the Dec 13 "theme everything first" decision.
- TEST_SITES rows: BL-3, BL-1, SWP-5, SWP-8, and the S23 phone check.
- Memory notes:
  - best-decision-over-rules
  - meaning-colors-and-backstop
  - state-coverage-lessons
  - computed-style-lies

**Part 1: BL-3, brand buttons painted over (blocker class).**
- **The finding:** the order.burgerlounge.com cart drawer, IMG_1057 (theming off) and IMG_1058 (dark preset) in ~/Downloads. The orange "Checkout $12.88" pill loses its fill on the dark preset. Its white label sits on the page color with no edge, so you can't tell it's a button. It happened on S22 too.
- **Reproduce first, on the real markup.**
  - The drawer needs a cart, so ask the user before adding anything to one.
  - Until they answer, build from what's visible without a cart: the menu page's buttons, Toast's sheets (read with curl for diagnosis, as in S23) and the screenshots.
  - Never press Checkout and never type in a field.
  - Find which step removes or replaces the fill:
    - Use a write tracer with stacks (S23's `trinit2.js` pattern).
    - Check whether the fill comes from a sheet Aura can't read (CloudFront).
    - Check whether the meaning or contrast steps strip a chromatic fill when the label doesn't read.
  - Build a fixture from what you find (`fixture-brand-cta.html`). Serve the sheet from a second origin if the real one is cross-origin. The fixture must fail on S23 and pass with the fix.
- **The fix is general:**
  - A control's chromatic fill (a call to action, a brand button) is kept.
  - If its label doesn't read on that fill, fix the label (a dark or light ink, through the `#aura-ink` tokens), not the fill.
  - A neutral control may take a theme shade, but it must stay visibly a control: its fill differs from the surface around it, or it has a border.
  - Check press and hover with the state detector. The site's pressed fill shows, or a readable shade of it.
- **New detector, "control lost its shape":**
  - It looks at each visible control: `button`, `a` or `[role=button]` with a box, `input[type=submit|button]`, and a clickable box with a radius and a fill. That covers controls on screen and in opened drawers or sheets.
  - It flags a control that, with theming off, shows an opaque fill that differs from what's around it, and with theming on:
    - has lost that fill, or has one within a small ΔE of the surface around it,
    - and shows no visible border.
  - Separately, flag and rank chromatic fills (chroma over about 30) that became neutral. Some are fine by design: neutral states, Aura's state shade.
  - Prove it on the BL-3 fixture (and on the real drawer if the user allows a cart).
  - Then run the corpus, including the S23 form and deep pages, on dark and light, with theming off in the same hour.
  - Drive Aura-caused flags to zero with general fixes. Use a `SITE_FIXES` entry only where a general fix would break other sites, and say why.
- **Also check, view only:** checkout and "Add to cart" buttons elsewhere in the corpus (Target, Nike, Amazon), and other Toast restaurants' ordering pages.

**Part 2: themes.**
- **What exists today:**
  - **The app's presets:** `src/screens/BrowseThemesScreen.tsx`, `PRESET_THEMES`, 31 presets in basics, colors, nature and atmosphere. A theme is only `background`, `text` and `link`, plus an optional gradient.
  - **The Swift copies are out of date:** `ios/TintApp/AuraPresetDefinitions.swift` and `ios/FocusFilterExtension/AuraPresetDefinitions.swift` (identical) still have 9 old themes, such as Dark Mode = #000000 / #1E90FF. So Focus Filter themes don't match the app.
  - **What the engine derives** (content.js `getFullStyleSheet`, about line 945):
    - Muted text is the theme's text at 65 %.
    - `--aura-border`.
    - Surfaces are flat on purpose: `--aura-surface`, `-elevated` and `-overlay` are all `--aura-bg`. The comment there says why.
    - The link is made readable by `H.readableLinkColor`. Its fallback, #8ab4f8, is Google's older dark-theme link color.
    - Visited links use the link color.
  - **The harness's themes** are in `tools/harness/run.js`, about line 58.
  - The tests have more references: grep `1C1C1E` and `0A84FF`.
- **Match Google, measured, not guessed.**
  - **Measure Google:** in Playwright's signed-out Chromium, with a phone UA and `prefers-color-scheme` set to dark, then light:
    - Open a google.com results page whose query brings links, a knowledge panel, chips and the search field.
    - Read the computed colors: the page background, primary and secondary text, links, visited links (style a known-visited URL), raised surfaces (cards, the search field, chips), and borders and dividers.
    - Do the same on one more Google property with a native dark theme.
    - Compare with Material 3's published dark and light baseline.
  - **Starting values to verify** (they may be out of date):
    - **Dark:** background #1f1f1f, text #e3e3e3, links #99c3ff, visited #c58af9. Older: #202124 / #e8eaed / #8ab4f8.
    - **Light:** background #ffffff, text #1f1f1f, links #1a0dab, visited #681da8.
  - **Set Dark Mode and Light Mode** to the measured values. Keep the ids `dark` and `light`, so saved choices still work.
  - **Optional tokens:**
    - If Google's secondary text differs a lot from text at 65 %, propose a per-theme `muted`.
    - Propose a per-theme `visited` the same way.
    - Both are optional, derived when absent.
  - **Raised surfaces:** Google raises its cards and fields; Aura is flat on purpose. Flat stays the default. Add an optional raised token only for the neutral basics, and only if the A/B shows nothing breaks.
  - **Any of these is engine work:** run the fixture A/B vs S23, then update the harness's own themes.
- **Side by side:**
  - Screenshot google.com in its native dark theme next to three sites without a dark mode under Aura's Dark Mode: Wikipedia, a news article and a shop. Do the same for light.
  - Background, text, link and muted text should look like the same system.
  - Put the sheet in `tools/harness/out` and tell the user where it is.
- **Many more themes:**
  - Add a curated set of about 20–30 new presets, across the existing categories and any new ones that fit. For example: dim and true-black variants of the basics, high contrast, warm and cool neutrals, more colors, some light ones.
  - No product or brand names in preset names (not "Google Dark").
  - Every preset, old and new, must pass a new unit test:
    - text ≥ 7:1 on the background;
    - the link ≥ 4.5:1 on the background after `readableLinkColor`, and distinguishable from the text (≥ 1.5:1 between them, or a clear hue difference);
    - muted text ≥ 4.5:1;
    - the border visible, ≥ 1.3:1.
  - Fix or drop any existing preset that fails, and list them.
- **One source:**
  - Make the Swift copies match `PRESET_THEMES`: generate them, or add a test that parses both lists and fails on any difference.
  - Check that every screen that lists presets handles a bigger list: Browse (categories, favorites, search), Theme Selection, Focus Mode and Website Settings.
  - No Simulator builds: review the code; the user checks on the phone.
- **Harness:** render 5 sites under each new preset, on the dark and light schemes, with small screenshots. Run the readability detectors and fix what fails.

**After both parts:**
- **Tests:** `npm run test:engine` passes.
- **Fixtures:** all fixtures, plus `--compare` vs `../Aura-s23`, on dark and light. Checks better or equal, layout Δ 0.
- **Speed:** S22's method on NFL, CNN, Amazon, Reddit and Toast. Aura off vs S23 vs new, 3 interleaved rounds. Not worse than S23.
- **Docs:**
  - **RELEASE_PLAN:** an S24 section with findings, causes and fixes; the detector's counts; a table of the Google measurements; the preset list with ratios; rules bent; and notes for S25. Also the schedule row and the session log.
  - **TEST_SITES:** a BL-3 row and a "Phone check after Session 24" list:
    - BL-3 first;
    - the theme side by side on the phone: Google in Safari with the iPhone in dark mode, against a site under Dark Mode;
    - browsing the new presets;
    - the Focus Filter picking a new preset;
    - the unfinished S23 list.
  - **Memory:** only lessons that aren't obvious.
- **Cleanup:** delete your own harness output.
- **Commit:** as "Session 24: …", never pbxproj, once tests, fixture A/B and speed pass and the new detector's Aura-caused flags are at zero. If they aren't at zero, list what's left and leave the commit to the user.

**Safety (as in S23):**
- Live capture is view only. Never sign in or up, and never submit forms.
- Focusing a field is fine. Type only in search boxes. Never type in sign-in, sign-up, contact, checkout or payment fields on a live page; use a saved copy or a fixture.
- Ask the user before adding anything to a cart.
- Never accept or dismiss site popups; ask the user. Typing in a search box, or opening a menu, a collapsed section or "more replies" to read it, is fine.
- Never close or click ads.
- Reddit, live in the user's Chrome: DOM and computed styles only. Never vote, join, post, reply or dismiss.
- Gmail: structure and computed styles only, never content.
- No system settings, no App Store Connect, no Simulator builds, no browser downloads.
- Leave project.pbxproj alone.

**Standing rules:**
- Theme everything, but keep the site's necessary colors: brand calls to action, meaning colors and logos.
- No control loses its shape.
- No neutral fills left in the site's own colors.
- No see-through covering layers, and no smudged text.
- No field or control turns light under the theme's text, in any state.
- No layout change.
- General fix first. When bending a rule, say which and why.

**Final status for the user:**
- BL-3: the cause and the fix.
- The detector's counts and what's left.
- The Google measurements, and what changed in Dark Mode and Light Mode.
- The new presets, and any old ones fixed or dropped.
- The phone check.
- Notes for S25.

### Session 24b (Dec 24): G-12 (Google with its own dark theme off), G-13 (search pill) and UCD-1 (UC Davis progress bar). Baseline `084b2dc` (S24; worktree `../Aura-s24`, `../Aura-s23` removed)
**DOM sources.** Google: the phone markup itself. The user turned on Chrome's device toolbar (iPhone UA) and moved the tab into Claude's group. The page was sent from the tab (scripts stripped) to a scratch localhost receiver after the user allowed Chrome's local-network prompt, with Google's footer "Dark theme" **off** (light CSS) and **on** (dark CSS), plus computed styles for every element in both states. The footer link was set back to on. The desktop Search Settings "Dark theme" was changed while looking for the switch (it doesn't affect the phone-UA page) and set back to Device default, as found. The saves hold the user's email, name and location. Sanitized and CSS-pruned copies are in the gitignored `snapshots/` (`google-phone-light`, `-dark`). The committed fixtures are compact models of the read. UC Davis: read live (Playwright, iPhone 15 Pro, dark scheme, view only).

#### Causes and fixes (all general; no `SITE_FIXES`)
| Finding | Cause (as read) | Fix |
|---|---|---|
| G-12 white double lines | Light results are white cards `.Ww4FFb.vt6azd` on a gray (#e8eaed) page, outlined by `box-shadow: rgb(235,237,239) 0 0 0 1px`, not a border. Aura painted cards and page and never read box-shadows, so each 8 px gap showed two white rings. | A ring (no offset, no blur, spread ≤ 4 px, not inset) is a border: it takes `--aura-border` when `themedBorderKind` would theme it or when it is faint on the fill it edges (`H.themedRingShadow`, settled in the border step on its own budget: the 80-candidate border cap filled first on Google). |
| G-12 two link colors | Each result is one `a.UBFage` (#1558d6) around the site name (#16171a), the URL (#3c4043) and the title `div.ynAwRc` (#1558d6 on its own class). The contrast step gave any text inside an `<a>` the link color, so the site names were blue or yellow. The title kept Google's blue as a "status hue", because its color differed from the anchor's *current* (Aura) color. | Inside a link, only text in the anchor's own **chromatic** authored ink is link text. The anchor's ink is read with `data-aura-probe` (Aura's `a` rules gained the probe exemption), once per anchor and class. That text is marked `data-aura-linkink` and colored by `a [data-aura-linkink]` / `a:visited [data-aura-linkink]`: script can't read `:visited`, the sheet can. Other text in a link is text or muted. A gray anchor (tabs) has no link ink. |
| G-12 weak snippets | #6c6c6c snippets were 3.2:1 on Dark Mode's page, left as "readable" (≥ 3:1). | A secondary gray (`H.isSecondaryInk`: neutral, luminance 0.02–0.6) on the theme page under 4.5:1 takes the theme's muted token. A preset without one lifts it to 4.5:1, hue kept. Readable grays on light themes are left. |
| G-12 / mirror (Light Mode, Google's theme on) | Dark rows (#515457 on #22242a, 2.0:1) and rings (#25282b) became strong lines on white (7.8:1) and black (2.7:1). | A neutral border the site drew subtle on its own fill (≤ 2.2:1) that would stand out on the theme (> 2.2:1) takes the theme border (`isSubtleSeparator`, `isStrongLineOnTheme`). |
| G-13 pill | Dark CSS: `div.zGVn2e` (#4d5156, radius 25, no border or shadow) was stripped; the shape detector flags it on the real page (lost fill, 3 controls). Light CSS: white on white, shaped only by `0 2px 8px rgba(60,64,67,.25)`, invisible on a dark theme. The active tab's underline is `text-decoration-color: var(--YLNNHc)` = its text color and stayed #16171a under the light ink. | A text field's shell (rounded, holding a field ≥ 40 % of its height) is a control face: theme shade (`fieldInsideFace`). On a dark theme a shell whose shape was its drop shadow takes the faintest standing-apart shade (`H.fieldShellShade`). An underline authored in the text's color follows the ink (`data-aura-inkd`). |
| UCD-1 | `div.scroll-line__progress-bar`: fixed, `top: 62px`, full width, 10 px, `background: var(--category-brand, #ffbf00)`, grown by `scaleX`. The layer rule read it as an opaque fixed bar and wrote `var(--aura-bg)` (and text color): a page-colored slab over the line under the header. | A thin line in a fixed or sticky layer (≤ 12 px, `offsetHeight` so `scaleX` doesn't matter, no text or controls) takes the meaning rule's fill: a colored one keeps its hue, a neutral one gets a theme shade, its own height (`layerLineFill`). Live page: gold, as with theming off. |

#### Gates
- **Fixtures (fail on S24, pass now):** `fixture-google-light` (new), `fixture-google-dark` (the pill, tabs, ringed result cards and rows added to the G-6 fixture), `fixture-progress-bar` (new; UC Davis's bar plus a top-edge bar, a track with a fill and a neutral bar). On S24 the light fixture fails 6 lines, 4–8 link colors, 4 snippets, the pill and the underline on dark presets. The dark fixture fails the pill on every preset and, on Light Mode, 6 black lines. The progress bar fixture fails 4 of 5 bars painted page-colored. All 0 now on Dark Mode, Light Mode, High contrast dark and Purple; theming off 0.
- **Real pages:** on both Google snapshots every role matches Google's own dark theme on Dark Mode and High contrast: title link token, site name text, URL, snippet and tabs muted, rings theme border. The shape detector finds 0 lost controls on both snapshots and all 7 Google fixtures (Dark Mode, Light Mode, High contrast dark).
- **`npm run test:engine`:** 447 / 447 (7 new tests; two S24 source assertions updated for the new lines).
- **Fixture A/B vs `../Aura-s24`** (21 fixtures: every Google fixture, the two new ones, `brand-cta`, `hydration`, `buttons`, `forms`, `field-states`, `typing-popups`, `late-text`, `sliding-tabs`, `controls`, `readability`, `meaning-colors`, `urbanplates`; Dark Mode and Light Mode; dark and light scheme): fixture checks 15 better, none worse, on each scheme. Contrast, slab and late-insert metrics never worse. Layout Δ 0 everywhere. Action timings moved 1–4 ms (noise).
- **Speed** (Aura ms at load + 5 s, Dark Mode, dark scheme, interleaved rounds; the machine's load average 2.4–7):
  - `fixture-google-aimode` S24 343 / 357 / 356, S24b 316 / 370 (a third round ran in a load spike, 6.3, and is dropped); `fixture-google-long` S24 368 / 323 / 382, S24b 326 / 371. Even.
  - `fixture-google-light` S24 51–70, S24b 66–80: **about +14 ms**, every round. That's the new work on what S24 left broken (rings, muted lifts, link-ink marks), spread over the first-screen grid, shells, meaning and buttons. A probe per anchor was cut to chromatic text only, which removed part of it.
  - The real Google pages (`snapshots/google-phone-light`, `-dark`, ~3,000 elements): light S24 3596 / 3502 / 3581, S24b 3681 / 3623 / 3576; dark S24 2820 / 2899 / 3043, S24b 3057 / 2943 / 2945. Medians +1.2 % / +1.6 %, inside S24's own round-to-round spread. Max task about the same.
  - **Not cleanly "not worse":** even on the heavy fixtures, within noise on real pages, +14 ms on the small light fixture. Superseded by the second round's measurement (below): about even everywhere.
- **No corpus run** (by the user's word).

#### Second round (Dec 24, the user's phone check of the S24b build: IMG_1078–1080 and five more)
"It looks the same now, but it's very slow to load" with Google's dark theme off. Also the "Show more" band and Wikipedia's tooltip. Google and Wikipedia are the two most important sites and "have to be perfect".

| Finding | Cause (as read) | Fix (general) |
|---|---|---|
| G-15 slow theming below the first screen (light CSS) | On the real 3,000-element page, text below the first screen was decided only by the pass's last step and rings only in the walk: S24 and S24b alike, ~5 s at 1x, 9-15 s at 2-4x CPU. With Google's dark CSS almost nothing needs changing, so the same wait doesn't show. The harness checks scrolled slowly and waited, so they missed it. | Right after the first-screen steps: buttons and text on the theme background within 4 screens (`NEAR_SCREENS_VH`, `fastContrast` in chunks); borders and rings of the whole page in chunks of 400 (each its own budget). The scroll-ahead step decides the borders and rings of every block it reaches. The sliced shell pre-pass queues its writes (`shellBatchStep`). |
| G-14 "Show more" band | Read live on google.com/search?q=aura (phone markup, Google's dark theme on): a full-width `div.Jzkafd[role=button][aria-controls="m-x-content"]` over `.zNsLfb` (page-colored backing, relative, z 2). Aura's own Google rule paints `[aria-controls="m-x-content"]` with `--aura-bg` and had no probe exemption. The button step read that paint as Google's, a page-colored fill on Google's dark block (#22242a), and gave the button a distinct shade (Blush `rgb(205,187,190)`, High contrast `rgb(41,41,41)`). That happened when it ran before the backing was painted, and not otherwise. | The rule is wrapped in `:is(…):where(:not([data-aura-probe]))`: the probe reads Google's clear button, and the `:is` also carries the `#rso` specificity, so a marked backing beats `#rso div { transparent }`. |
| W-6 Wikipedia's banner-close tooltip | `frb.showDonateLinkTooltip` (Meta's `MediaWiki:FundraisingBanners/CoreJS-2018.js`) appends an OOUI PopupWidget to `<body>`: absolute, z-index 5, clear, around `.oo-ui-popupWidget-popup` (white, bordered, its full size). Built live with the page's own OOUI and read: the popover step found the clear wrapper hung off `<body>`, not an anchor, released it, and the stripped card stayed see-through. | A clear stacked layer whose child covers ≥ 90 % of it with an opaque authored fill is a popover (`paintedByCoveringChild`). |

- **Measured on the real pages** (`snapshots/google-phone-light` and the new `google-aura-dark`, the user's scroll path: a screen a second from 2.5 s):
  - 2x CPU: bright lines in view at each stop S24 1-8, now 0.
  - Text left unreadable with no scrolling: S24 60 until ~9.7 s, now 22 from 2.4 s (the rest are the AI Overview's small source chips, decided by the pass).
  - Rings: S24 16 until the pass ends, now 1 at 2.9 s.
  - At 4x CPU the first screen itself takes ~4 s, and lines stay only on the first two stops.
- **New fixtures:** `fixture-google-showmore` (6 s of 100 ms samples) fails on S24 at 4x CPU (Light Mode), passes now; the real page shows S24's band on Blush and High contrast at 4x. `fixture-wiki-donate` fails on S24 on every theme, passes now.
- **Gates (second round):**
  - `npm run test:engine`: 448 / 448.
  - Fixture A/B vs `../Aura-s24` (24 fixtures: the first round's 21 minus four general ones, plus `google-showmore`, `wiki-donate`, `wiki-drawer`, `portal-banner`; Dark Mode and Light Mode; dark and light scheme): fixture checks 21 better, 0 worse on each scheme; no contrast, slab or late-insert metric worse; layout Δ 0.
  - Speed (Aura ms at load + 5 s, Dark Mode, 3 interleaved rounds, load average 2.4–5.5), medians S24 → S24b:
    - fixtures: `google-aimode` 380 → 382, `google-long` 351 → 368 (spread 322–393), `google-light` 64 → 69;
    - real pages: `google-phone-light` 3663 → 3660, `google-phone-dark` 3065 → 3066, `google-aura-dark` 2341 → 2438 (spread 1881–2488).
    - Total Aura work is about even; what changed is the order, so the screens below the first are themed seconds earlier.

#### Third round (Dec 24, phone check of the second-round build: IMG_1092–1093)
"Big improvement." Switching from Images back to All took a few seconds on Blush, with "crazy colors" (with no theme, about a second). In IMG_1092 the AI Overview is blank (Google's white dark-CSS text on the pink page) with a black-to-gray band (its fade), and the search pill is a darker mauve than the page, where people expect it lighter. Then one more sweep across Google for loading and speed.

**How it was measured:** a local server streams the real phone page (`google-phone-dark`, `google-aura-dark`) in two chunks 1.5 s apart, the AI Overview in the second (scratchpad `stream.js`). Serving the whole file at once, as the harness does, hides parse-end timing. iPhone 15 Pro, Blush, 2x and 4x CPU. The metric is the time from the second chunk until every Overview text reads at 3:1 on the page and no dark fill is left in it.

| Finding | Cause (as read, CPU profiles and style-recalc traces) | Fix (general) |
|---|---|---|
| G-17 slow tab switch: the Overview unthemed for seconds | (1) `pullAddedOnScreen` re-split every queued added batch each frame: up to 3,000 rect reads, each after the last frame's writes, so each frame forced a layout (~1.2 s of the first 4 s at 4x). (2) The parser's last chunk was decided by the observer's fast paths, then again by the parse-end pass (~350 ms of style and layout reads). (3) The parse-end pass waited for DOMContentLoaded, a task of its own after deferred scripts, and the frame before it painted the chunk in Google's colors. (4) Its first-screen steps yielded every 8 ms. (5) The Overview's source chips: the near-screens step painted their fills, but their gray labels aren't on the theme background, so they waited for the walk (~5 s at 2x). (6) The Overview's fade (`.iIXkZe`, just below the first screen) waited for the walk's fade step (4.3 s at 2x, more than 7 s at 4x). | (1) Each batch is split once per scroll position; the near count is kept at the front of each list (`ADDED_SPLIT_MOVE_VH`). (2) No fast paths for the parser's last chunk while the parse-end pass is due (`parseEndTask`). (3) The parse-end pass starts at `readystatechange`. (4) 50 ms slices until the parsed page's first screen is decided (`FIRST_SCREEN_SLICE_MS`). (5) `fastContrast` also writes text on a control the button step has painted (`onSettledButton`). (6) The near-screens step decides scrims too. |
| G-16 search pill darker than the page on light themes | Under Google's dark CSS, `div.zGVn2e` (#4d5156 on #22242a) takes the neutral state shade, which mixes toward the theme's text: darker on a light theme (Blush `rgb(213,195,198)`). | A field shell lighter than what it sits on stays lighter on a light theme: the theme page mixed 70 % toward white, with a `0 2px 8px` shadow in the theme text at 25 % (`H.fieldShellLift`), like Google's own light pill. Google's light pill (white, shaped by its shadow) lifts the same, its own shadow kept. Dark themes unchanged. |
| Sweep: "more results" at the bottom stuttered | A scoped pass moved Aura's stylesheet back to the end of `<head>` (`promoteEngineStylesheet`) because Google's new results brought `<style>` tags: a whole-document restyle (5,454 elements, 453 ms at 4x) on top of the results' own. | The sheet moves on full-document passes only. |

- **Measured** (Blush, iPhone 15 Pro; agave = `google-phone-dark`, aura = `google-aura-dark`):
  - Tab switch, time until the Overview reads: agave at 4x S24 not within 7 s, morning build 3.0 s, now ~2.05 s; at 2x 6.7 s → 1.2 s → 1.0–1.3 s. aura at 2x S24 4.3 s+ (chips) → 1.0 s; at 4x never → 2.1 s. No theme: ~0.1 s after the chunk paints; the page itself shows at ~0.9 s (4x) without Aura, ~1.3 s with.
  - Not skipping the last chunk's text queue (first tried): text 4,000–5,000 px down was low on a quick 2x scroll (7 and 23 elements) because that queue, not the walk, had themed it in time. Kept: only its surface steps are skipped.
  - Scroll path at 2x (light CSS): text low at each stop, morning 8, 2, 4, 7–9, 0… → now 0, 0, 0, 7, 0, 0, 0, 0; lines 0 throughout (Dark Mode, Blush, High contrast).
  - "More results" (10 results appended at 4x): readable when shown, as before; longest frame light CSS 767 → ~475 ms, dark 500 → ~365 ms (no theme ~200).
- **Fixtures:** "G-16 search pill darker than the page" added to both Google fixtures (fails on the morning build on Blush and Light Mode with Google's dark CSS). The "one link color" check no longer counts a tinted theme's own text (Blush #3A1820) as a link color. `run.js` gained a `blush` theme.
- **Gates (third round):**
  - `npm run test:engine`: 450 / 450.
  - Fixture A/B vs `../Aura-s24` (same 25 fixtures, Dark Mode and Light Mode, both schemes): checks 21 better, 0 worse on each scheme; no quality metric worse; layout Δ 0.
  - Speed (Aura ms at load + 5 s, Dark Mode, 3 interleaved rounds, load average 3.7–5.0), medians S24 → now: `google-phone-light` 3649 → 3647, `google-phone-dark` 3196 → 3239, `google-aura-dark` 2251 → 2235; fixtures `google-aimode` 391 → 402, `google-long` 366 → 352, `google-light` 64 → 64. The longest single Aura task is now ~50–65 ms at 1x (was 12–37 on the fixtures): the first-screen slices run 50 ms so no frame paints between first-screen steps.
- **Shape detector** (real pages, Dark Mode and Blush): 0 lost, except one flag on Blush under Google's dark CSS: the microphone button inside the pill (clear) is judged by the pill's fill against the page (#FEFAFB on #FCEEF0). The pill's shape is its new shadow, which the detector doesn't count, as with Google's own light pill. Not a lost shape; left as is.
- **Not captured:** Images, Videos, News and the other Google tabs themselves (no phone markup saved; the tab moved out of the session's group). The sweep covered the All tab: load in two chunks, scroll, more results, the AI Overview.

#### Rules bent
- **A thin fixed line keeps the site's color** (theme-first otherwise paints fixed layers): it is a meaning fill, like the meaning step's thin progress bars.
- **Text inside a link is not always link text:** neutral text in a card link takes the theme text or muted color, as in Google's own dark theme.
- **Muted token only where it fixes readability**, so readable site grays on light themes stay the site's.
- **The user's Google setting was changed for the capture on their word** ("can you do it yourself") and put back as found.

#### Notes for S25
- High contrast dark's pill shade (rgb 27 on black) stands apart but is faint. Look at it on the phone.
- `fixture-google-light` can't check visited titles (script can't read `:visited`). The phone check covers it.
- The S25 list in the S24 section is unchanged.

### Session 24 (Dec 23): BL-3 and controls that lose their shape; Dark Mode and Light Mode measured against Google's; 28 new presets with a readability test; one preset source for the Swift copies. Baseline `4b5d5f0` (S23; worktree `../Aura-s23`)
**Start:** the Dec 23 notes were already committed (`ab0f12e`, docs only). `../Aura-s23` created at `4b5d5f0`, `../Aura-s22` removed. Playwright Chromium 1243, iPhone 15 Pro, P3, `AURA_HARNESS_SAFARI_CS`. Nothing was added to a cart (the user was asleep): the cart drawer was rebuilt from Toast's own React source (`public_*.min.js`) and sheet (`public_*.min.css`, both on CloudFront) and the screenshots.

#### BL-3: cause and fix
| Step | What it did to Toast's Checkout pill | Fix (general) |
|---|---|---|
| Markup | `a.checkoutButtonAction` (clear) > `div.checkoutButton` (`style="border-radius: 24px"`, fill `var(--ds-background-primary)` = #f68a33 from the cross-origin sheet, white label 2.4:1), 361 × 48, full width, in the drawer (`.cartModal` > `[role=dialog]`) | — |
| Meaning step | The box spans the screen, so `isMeaningSizedRect` called it a bar: never a meaning candidate. The static sheet's strip cleared the div. | A control's **face** (the control itself, a box filling the control up to two levels above it, or a box wrapping its control), short (20–72 px) and rounded (≥ 4 px), is decided as a meaning box whatever its width (`H.isControlFaceRect`, `meaningFaceControl`). |
| Site-color step (S23) | With the strip lifted, its full-width orange read as a brand bar and took `var(--aura-bg)` inline (traced: `settleSiteColors`). | The site-color step leaves a meaning decision and a control's face alone. |
| Label | Inside the drawer the sheet forces `-webkit-text-fill-color` to the theme text on every descendant; the contrast step wrote black to `color` only (`color` = fill = theme white, so it wasn't marked forced). The label stayed white on orange. | In a sheet the fill is rewritten with the color. A control's label on its kept fill reads at 4.5:1 (it was the site's 2.2:1 pairing rule, meant for Wordle's letters). |
| Outlines | The "+" ring (#252525) and "Add items" pill (rgba(0,0,0,.12)) vanished on dark themes. | A neutral line that wouldn't show on the theme's page (composited over it, < 1.3:1) takes the theme border (`themedBorderKind` 'faint'), form controls included. |

`fixture-brand-cta` (served as order.burgerlounge.com, its sheet from a second origin so CSSOM can't read it, as on the phone): S23 fails 4 of 8 brand fills and 7 / 5 of 11 shapes (dark / light: the Checkout pill, Amazon's span, the wrapper div, Duolingo's pseudo face, the faint rings); S24 0 on both. Its press and hover pass the state detector (the detector now reads `oklch()` fills: the sticky footer's `:active` `color-mix(in oklch, …)` had read as no fill).

#### More controls that lost their shape (the gate)
- **Amazon "Sign in securely":** the yellow is on `span.a-button` around its link; the site-color step painted it as a bar. A box wrapping its control is a face (fixture c9).
- **Duolingo "GET STARTED":** the green is the link's `::before` (absolute, inset 0, z-index -1); the full-bleed pseudo step clears covering pseudo fills as stale card layers. A chromatic pseudo face on a control is kept, and the contrast step reads text against it (a re-rendered link included) (c11).
- **Lichess pool tiles** (`div.lpool[role=button]`, rgba(46,44,40,.66)): the button step's theme-first shade skipped stripped and translucent fills, so the tile went clear. Now shaded on both presets. A clickable rounded box (`cursor: pointer`) counts as a control in the meaning step.
- **Wells Fargo "Sign On"** (white pill in the red header): the top-bar pass cleared every descendant; it now leaves control faces to the meaning step. Not yet shaded (inside the fixed header the meaning step doesn't reach it): left for S25.
- A neutral face (a grey link-button) takes the theme shade from what it sat on (meaning kind 'control').

#### The detector: "control lost its shape" (`tools/harness/shape.js`, in every corpus state)
- Each visible control on screen (button, link with a box, `[role=button]`, submit input, `summary`, clickable rounded box with a fill) is sampled in screenshot pixels: just inside its edges, on its edge, and just outside it (top and bottom only for a wide control). It has a shape when inside or edge stands apart from outside (ΔE ≥ 5 / ≥ 8).
- Matched with theming off (same state) by tag, id, classes, label and order: **lost fill** (a fill that stood apart shows nothing), **lost outline** (only a border showed, now none), **chromatic → neutral** (C* ≥ 30 → < 10; listed, not gated).
- Proven on `fixture-brand-cta`: S23 flags the Checkout pill (lost fill, chromatic → neutral) and "Add items" (lost outline); S24 0.
- Corpus run: all 396 sites, theming off / dark / light, `AURA_SWEEP` + `AURA_GATE`, **without deep pages** (with them the run measured ~1.7 jobs/min, about 11 h) and without the forced-state detector (`AURA_NO_STATES`). Form (`f-*`) and thread (`t-*`) pages included. 323 sites reached.

| Pass | Dark: sites with a lost shape (fill / outline items) | Light | Chromatic → neutral (dark / light) |
|---|---|---|---|
| First (BL-3, Amazon, faint borders, neutral faces) | 63 (107 / 30) | 79 (117 / 45) | 52 / 41 |
| Rerun of the 94 flagged sites, final engine, theming off in the same run | 56 (89 / 31) | 61 (86 / 36) | 19 / 20 |

**Still not zero (Aura-caused):** 175 lost-fill items on the rerun; 134 neutral, 41 chromatic.
- **Neutral pills, the largest class** (white or black buttons and links that become the page color instead of a theme shade): light fills on links (axios, cnbc, foxnews, merriamwebster, primevideo, shadcn on the old copy, si, steamstore; 16 sites), light-fill buttons (bestbuy, booking, coinbase, enterprise, pinterest, nps; 14), dark-fill buttons and links (aljazeera, chess.com, coolmath, gap, mdn, msn, outlook, perplexity, ign, macrumors, tubi; ~20). Many sit in a brand-colored bar or search box that is themed to the page (Walmart, Best Buy, Booking, Wells Fargo, Geico).
- **Not reached by the pass at all:** Booking's search fields and Wells Fargo's "Sign On" are never visited by the meaning walk (a debug copy counted 576 candidate calls on a page of thousands of elements; the full pass doesn't finish there). Same family as S23's "late passes on heavy pages".
- **Chromatic, ~14 sites:** Amtrak, Fox News, GameFAQs, LA Times, Slack, Stanford, Zoom (dark fills on links), BuzzFeed, NPR, The Verge, Weather Underground (light), Geico's summary, Temu, Sol West.
- Flags are single live loads; some move between runs (Costco's blue "Add" lost on one dark run and kept on the next).

#### Speed (S22's method: 4x CPU, dark scheme; off / S23 / S24; NFL 6 rounds, CNN and Amazon 3, interleaved; medians)
| Page | FCP ms | Aura ms | Longest Aura task ms | Aura before FCP (longest) ms | Normal frame ms (dropped) | Flick ms (dropped) | After ms (dropped) |
|---|---|---|---|---|---|---|---|
| nfl | 978 / 1370 / 986 | 0.0 / 3855 / 3846 | 0.0 / 1426 / 1312 | 0.0 (0.0) / 290 (140) / 310 (191) | 324 (208) / 277 (201) / 279 (190) | 429 (132) / 366 (140) / 367 (142) | 245 (178) / 483 (228) / 617 (280) |
| cnn | 1984 / 2028 / 2008 | 0 / 2742 / 2681 | 0 / 439 / 467 | 0 (0) / 123 (31) / 125 (29) | 24.8 (79) / 208 (210) / 75.7 (170) | 17.2 (2) / 24.4 (18) / 20.9 (14) | 16.8 (1) / 24 (35) / 24.5 (38) |
| amazon | 940 / 964 / 988 | 0 / 4780 / 4802 | 0 / 591 / 614 | 0 (0) / 30 (17) / 29 (17) | 16.7 (0) / 20 (40) / 19.8 (38) | 16.7 (0) / 27.6 (25) / 26.8 (23) | 16.7 (0) / 21.1 (25) / 21.1 (25) |

Aura time and longest task are at or below S23 on all three. NFL's after-scroll frames are higher (617 vs 483 median; per round S23 273–719, S24 308–743). A copy without the two per-element additions (pseudo-face lookup, deeper "sat on" walk) measured the same as S24 (522 vs 529), so they aren't the cause; not bisected further. CNN and Amazon frames equal or better.

#### Fixture A/B vs S23 (65 fixtures, dark + light, Chromium, dark scheme)
- Layout Δ 0 everywhere. Readability table: better or equal on every row (Wordle controls 2 → 0, ChatGPT bands, VIP popup, Airbnb chips).
- `fixture-brand-cta`: S23 4 / 7 (dark) and 4 / 5 (light) hue / shape failures → 0.
- `fixture-late-text` read 7 low frames in the A/B (it ran beside the corpus); run alone with `--repeat 2`: 0 on both engines. `fixture-csp-tokens` light: 17 → 18 low frames (S23 already fails it).

#### Themes: Google measured
Google Search answers Playwright with its /sorry captcha (and the auto-mode classifier refused workarounds); Claude in Chrome was disconnected. Measured instead: Google's sign-in page (accounts.google.com, native dark / light by `prefers-color-scheme`, Material 3 "GM3" tokens), Playwright Chromium, iPhone 15 Pro.

| Token | Sign-in dark (measured) | Sign-in light (measured) | Material 3 (Google) dark / light | Search (starting values, not measured) | Dark Mode now | Light Mode now |
|---|---|---|---|---|---|---|
| Page | #0E0E0E | #FFFFFF | surface #131314 / #FFFFFF | #1F1F1F / #FFFFFF | **#1F1F1F** (was #1C1C1E) | **#FFFFFF** (was #F2F2F7) |
| Text | #E3E3E3 | #1F1F1F | on-surface #E3E3E3 / #1F1F1F | #E3E3E3 / #1F1F1F | **#E3E3E3** (was #FFFFFF) | **#1F1F1F** (was #000000) |
| Secondary text | — | (var) #444746 | on-surface-variant #C4C7C5 / #444746 | — / #4D5156 | **#C4C7C5** (new token; was text at 65 % ≈ #9E9E9E) | **#4D5156** (was ≈ #6D6D6D) |
| Link / primary | #A8C7FA (primary) | #0B57D0 (primary) | #A8C7FA / #0B57D0 | #99C3FF / #1A0DAB | **#99C3FF** (was #0A84FF) | **#1A0DAB** (was #007AFF) |
| Visited | — | — | — | #C58AF9 / #681DA8 | **#C58AF9** (new token) | **#681DA8** (new token) |
| Raised surface | #1E1F20 | #F0F4F9 | surface-container | — | flat (unchanged) | flat (unchanged) |
| Border | #8E918F (outline) | #747775 | outline | — | rgba(255,255,255,.15) (unchanged) | rgba(0,0,0,.15) |

- Text and secondary text match Google's measured tokens exactly; links use Search's own link colors (blue and purple, as Search shows them), not the sign-in page's primary.
- **New optional tokens** `visited` and `muted`: Google's secondary text (#C4C7C5) is far from the theme text at 65 % (#9E9E9E), so per-theme tokens were added, derived as before when absent. `--aura-visited` (`a:visited`, Codex's `--color-visited`), `--aura-muted`; both readable-link-corrected / hex-validated; part of the theme key and the background sync's change check. Passed through the app (Browse, Theme Selection, Focus Mode screens, Website Settings) and the Focus Filter.
- **Raised surfaces:** not added. Google raises cards and fields; Aura stays flat (the S16 decision), as the prompt allowed.
- **Saved themes keep their colors:** a phone with Dark Mode saved shows the old #1C1C1E until Dark Mode is tapped again (the app stores colors, not the id).
- Side by side: `tools/harness/out/sidebyside/sidebyside.html` (Google sign-in native vs Wikipedia, NPR, IKEA under Dark Mode and Light Mode).

#### Presets
- One source: `src/constants/presetThemes.js` (59 presets, sections basics / neutrals (new) / colors / nature / atmosphere). `BrowseThemesScreen` builds `PRESET_THEMES` from it; `tools/gen-presets-swift.js` writes the list into both `AuraPresetDefinitions.swift` copies (which had 9 old themes), between markers; `__tests__/presetThemes.test.js` fails if they differ. `SafariTheme` gained optional `visited` / `muted`, written (or cleared) by the Focus Filter. Swift parsed and type-checked with `swiftc`; no Simulator build.
- **Readability test** (every preset): text ≥ 7:1; link and visited ≥ 4.5:1 after `readableLinkColor`; link apart from text (≥ 1.5:1, or a colored link on near-neutral text, or hues ≥ 45° apart, LCh); muted ≥ 4.5:1; border ≥ 1.3:1.
- **Old presets fixed:** Sepia (muted 3.5:1 → muted #6B5D4F), Paper (muted 4.4 → #5E5B57), Yellow (link #FFD60A too close to its text, 1.29 → #E8B800), Blue (1.41 → #4FC3F7), Forest (1.50 → #6FBF73), Moss (1.46 → #8BC34A). None dropped. Not renamed: Nord and Dracula carry the names of existing color schemes; the user decides.
- **28 new:** Dim, True Black, High Contrast Dark, High Contrast Light, Soft Light; Neutrals: Warm Dark, Cool Dark, Graphite, Slate, Warm Light, Cool Light; Colors: Navy, Indigo, Plum, Olive, Mint, Sky, Blush, Butter; Nature: Pine, Deep Sea, Autumn, Stone, Sand; Atmosphere: Dusk, Night Sky, Ember, Parchment.
- On pages (`tools/harness/presets.js`; Dark, Light and 5 new presets on Wikipedia, AP News, Toast, both schemes; trimmed from all 59 × 5 sites because the unit test covers every preset and the engine treats them alike): 0 see-through; Wikipedia 0 everywhere. AP News' flags are under a covering layer at the read; one real finding: OneTrust's red "Accept Cookies" label on Light Mode is #1F1F1F at 2.8:1 (black was 4.0:1).

| Preset | Category | Background / text / link | Text | Link | Link vs text | Muted | Border | |
|---|---|---|---|---|---|---|---|---|
| Light Mode | basics | #FFFFFF / #1F1F1F / #1A0DAB (visited #681DA8) (muted #4D5156) | 16.5 | 12.4 | 1.33 + hue | 8.0 | 1.41 |  |
| Dark Mode | basics | #1F1F1F / #E3E3E3 / #99C3FF (visited #C58AF9) (muted #C4C7C5) | 12.8 | 9.1 | 1.41 + hue | 9.7 | 1.60 |  |
| Dim | basics | #2A2C30 / #E2E4E8 / #8AB4F8 | 11.0 | 6.6 | 1.66 | 5.6 | 1.62 | new |
| True Black | basics | #000000 / #E3E3E3 / #99C3FF (visited #C58AF9) (muted #C4C7C5) | 16.4 | 11.6 | 1.41 + hue | 12.3 | 1.39 | new |
| High Contrast Dark | basics | #000000 / #FFFFFF / #FFE066 (visited #FFB3FF) (muted #E6E6E6) | 21.0 | 16.1 | 1.30 + hue | 16.8 | 1.39 | new |
| High Contrast Light | basics | #FFFFFF / #000000 / #0000EE (visited #551A8B) (muted #262626) | 21.0 | 9.4 | 2.23 | 15.1 | 1.41 | new |
| Soft Light | basics | #ECEDEF / #222326 / #2F5DB8 | 13.4 | 5.3 | 2.53 | 4.6 | 1.41 | new |
| Warm Dark | neutrals | #1E1B18 / #EDE6DD / #E3A86B | 13.8 | 8.2 | 1.68 | 6.5 | 1.59 | new |
| Cool Dark | neutrals | #171C24 / #E4EAF1 / #6CB0FF | 14.1 | 7.6 | 1.87 | 6.6 | 1.59 | new |
| Graphite | neutrals | #232323 / #E0E0E0 / #9AC1FF | 11.9 | 8.6 | 1.39 + hue | 5.9 | 1.61 | new |
| Slate | neutrals | #222831 / #E2E6EC / #7CC4FA | 11.8 | 7.9 | 1.51 | 5.9 | 1.62 | new |
| Warm Light | neutrals | #FBF8F3 / #2B2520 / #9A3E1C | 14.3 | 6.4 | 2.22 | 4.7 | 1.41 | new |
| Cool Light | neutrals | #F4F7FB / #1A2230 / #1458C8 | 14.9 | 6.0 | 2.48 | 4.9 | 1.41 | new |
| Black | colors | #000000 / #FFFFFF / #0A84FF | 21.0 | 5.8 | 3.65 | 8.6 | 1.39 |  |
| Gray | colors | #3A3A3C / #F2F2F7 / #64D2FF | 10.2 | 6.6 | 1.54 | 5.3 | 1.59 |  |
| Sepia | colors | #F1EADF / #4A3F35 / #006A71 (muted #6B5D4F) | 8.6 | 5.3 | 1.61 | 5.3 | 1.41 |  |
| Green | colors | #0B3D0B / #D4F5D4 / #30D158 | 10.6 | 6.2 | 1.71 | 5.4 | 1.56 |  |
| Red | colors | #3B0A0A / #FFE5E5 / #FF453A | 14.3 | 5.0 | 2.85 | 6.5 | 1.51 |  |
| Orange | colors | #3B1D05 / #FFE8D1 / #FF9F0A | 13.0 | 7.5 | 1.73 | 6.3 | 1.59 |  |
| Yellow | colors | #2C2500 / #FFF6C2 / #E8B800 | 14.0 | 8.2 | 1.70 | 6.7 | 1.60 |  |
| Blue | colors | #001F3F / #D6EBFF / #4FC3F7 | 13.6 | 8.3 | 1.64 | 6.4 | 1.57 |  |
| Purple | colors | #1C0A2E / #F0E6FF / #BF5AF2 | 15.4 | 5.3 | 2.93 | 6.9 | 1.52 |  |
| Pink | colors | #2E0A1C / #FFE5F0 / #FF375F | 15.1 | 5.1 | 2.97 | 6.8 | 1.52 |  |
| Teal | colors | #003333 / #D4FFFA / #64D2FF | 12.8 | 8.0 | 1.60 | 6.3 | 1.58 |  |
| Monochrome | colors | #000000 / #FFFFFF / #007AFF | 21.0 | 5.2 | 4.02 | 8.6 | 1.39 |  |
| Navy | colors | #0F1A2E / #DDE6F5 / #7FB2FF | 13.8 | 8.0 | 1.72 | 6.5 | 1.58 | new |
| Indigo | colors | #15163A / #E3E4FF / #9EA8FF | 13.9 | 7.9 | 1.77 | 6.5 | 1.57 | new |
| Plum | colors | #2A1630 / #F3E4F7 / #E39CF5 | 13.7 | 8.2 | 1.67 | 6.5 | 1.58 | new |
| Olive | colors | #262A14 / #EDEFD8 / #C5D86D | 12.6 | 9.4 | 1.34 + hue | 6.2 | 1.61 | new |
| Mint | colors | #EAF7F1 / #123227 / #0B6E4F (muted #3A5A4E) | 12.6 | 5.7 | 2.22 | 6.9 | 1.41 | new |
| Sky | colors | #EAF3FC / #10233A / #0B5CAD | 14.1 | 5.9 | 2.38 | 4.8 | 1.41 | new |
| Blush | colors | #FCEEF0 / #3A1820 / #B3264E | 14.0 | 5.6 | 2.48 | 4.8 | 1.41 | new |
| Butter | colors | #FDF8E1 / #2E2A12 / #7A5A00 | 13.5 | 6.0 | 2.26 | 4.5 | 1.41 | new |
| Forest | nature | #1A3D1A / #C8E6C9 / #6FBF73 | 9.0 | 5.4 | 1.67 | 4.8 | 1.58 |  |
| Ocean | nature | #001F3F / #B3D9FF / #4DA6FF | 11.3 | 6.5 | 1.74 | 5.5 | 1.57 |  |
| Sunset | nature | #2A1030 / #FFE4C4 / #FF8C42 | 14.1 | 7.5 | 1.89 | 6.6 | 1.56 |  |
| Meadow | nature | #1E3A1E / #E8F5E9 / #A5D6A7 | 11.1 | 7.6 | 1.46 + hue | 5.7 | 1.59 |  |
| Desert | nature | #3E2A14 / #F5E6D3 / #E8A87C | 11.1 | 6.7 | 1.66 | 5.6 | 1.60 |  |
| Aurora | nature | #0B1A2A / #E0FFF8 / #5EF0C0 | 16.6 | 12.3 | 1.35 + hue | 7.6 | 1.57 |  |
| Coral | nature | #3A1520 / #FFE8E0 / #FF6F61 | 13.7 | 5.9 | 2.32 | 6.5 | 1.57 |  |
| Moss | nature | #1A2E1A / #DCE8C8 / #8BC34A | 11.3 | 6.9 | 1.64 | 5.7 | 1.61 |  |
| Pine | nature | #0F2A22 / #DCEFE6 / #5FC99A | 12.8 | 7.5 | 1.70 | 6.2 | 1.60 | new |
| Deep Sea | nature | #04202B / #D3EEF5 / #3FC1D9 | 13.9 | 7.9 | 1.76 | 6.5 | 1.58 | new |
| Autumn | nature | #2B160C / #F6E3D3 / #F29E5A | 13.8 | 8.0 | 1.72 | 6.5 | 1.57 | new |
| Stone | nature | #2B2926 / #E8E4DE / #C9B48A | 11.5 | 7.2 | 1.60 | 5.7 | 1.62 | new |
| Sand | nature | #F3EBDD / #3A2E20 / #8A4B12 (muted #5E4E3C) | 11.1 | 5.7 | 1.95 | 6.7 | 1.41 | new |
| Midnight | atmosphere | #0A0E27 / #E8E6FF / #6C5CE7 | 15.6 | 4.8 | 3.26 | 7.0 | 1.51 |  |
| Chroma | atmosphere | #1A1A2E / #F0F0F0 / #FF6B6B | 15.0 | 6.1 | 2.44 | 7.0 | 1.59 |  |
| Espresso | atmosphere | #1A120C / #F0E6DA / #D4A574 | 15.0 | 8.3 | 1.81 | 6.8 | 1.55 |  |
| Lavender | atmosphere | #1E1630 / #F3EEFF / #C9B6FF | 15.2 | 9.6 | 1.59 | 7.1 | 1.58 |  |
| Ice | atmosphere | #0E1A22 / #E8F4FA / #7FDBFF | 15.8 | 11.3 | 1.39 + hue | 7.2 | 1.57 |  |
| Paper | atmosphere | #FAF7F2 / #2C2C2C / #1A5F7A (muted #5E5B57) | 13.1 | 6.6 | 1.97 | 6.3 | 1.41 |  |
| Nord | atmosphere | #2E3440 / #ECEFF4 / #88C0D0 | 10.8 | 6.2 | 1.74 | 5.6 | 1.60 |  |
| Dracula | atmosphere | #282A36 / #F8F8F2 / #BD93F9 | 13.4 | 5.9 | 2.26 | 6.5 | 1.62 |  |
| Rose | atmosphere | #2A1218 / #FFE8EE / #FF85A1 | 15.0 | 7.6 | 1.98 | 6.9 | 1.56 |  |
| Dusk | atmosphere | #1F1A2B / #EAE4F5 / #F0A6CA | 13.6 | 8.9 | 1.54 | 6.5 | 1.59 | new |
| Night Sky | atmosphere | #0B1020 / #DDE3F3 / #8FB8FF | 14.7 | 9.4 | 1.56 | 6.7 | 1.52 | new |
| Ember | atmosphere | #1F0F0B / #F5E1D8 / #FF8A65 | 14.7 | 8.0 | 1.83 | 6.7 | 1.54 | new |
| Parchment | atmosphere | #F4ECD8 / #3B2F1E / #7A3E00 (muted #5E4E38) | 11.1 | 7.1 | 1.56 | 6.8 | 1.41 | new |

#### Rules bent
- **A control's label on a kept brand fill reads at 4.5:1**, so a site's own white-on-orange (2.4:1) becomes a dark label. Tiles (Wordle) keep the site's pairing at 2.2:1.
- **Neutral controls take a theme shade** (grey link-buttons, stripped or translucent `role=button` tiles, clickable rounded boxes), as S18 did for `<button>`.
- **Corpus without deep pages** (time); deep pages and the forced-state detector for flagged sites are S25's.
- No `SITE_FIXES`.

#### Notes for S25
**Decided Dec 23 (user):** a control that loses its shape is a **release blocker**: if a user can't tell it's a button, the site is effectively broken. Items 1 and 2 must reach zero on the shape detector before the release session.

1. **Neutral pills on themed bars** (Walmart / Best Buy search buttons, Booking fields, Wells Fargo "Sign On", Vimeo, Pinterest): the button step's surface and slab rules clear them; a theme shade is the theme-first answer. The biggest remaining class.
2. **Elements the full pass never reaches** on heavy pages (Booking: 576 meaning candidates visited) — the S23 "late passes" family; needs a coverage fix, not a rule.
3. **Light Mode text #1F1F1F on mid-dark brand fills** inside sheets (OneTrust "Accept Cookies" 2.8:1).
4. NFL after-scroll frames vs S23 (above): re-measure on the phone (S23 felt the same as Aura off).
5. Toast's "Sign in for a faster ordering experience" tooltip (dark #333 card) takes the page color and hides the heading under it on the dark preset; it's gone before a scripted read, so it isn't reproduced.
6. Duolingo's white "I already have an account" (`::before` white face) stays a bright slab on dark themes.
7. Deep pages for shopping, food and travel with the shape detector; the forced-state detector on the flagged sites.


### Plan after the Dec 22 phone findings (upload moved; date to be set by the user)
**Dec 19–22, S22 build (committed `671a344`), real use rather than the checklist; screenshots ~/Downloads/IMG_0986–0988 and IMG_1026, a dark preset.** The user only got through part of the S22 phone check ("some of what I tested looked good"). The rest moves to after S23. Real use turned up two new failures. User: "We cannot be having issues like either of these on any website." Both block release, as SM-1 and SEE-1 did.

What I read in the screenshots (causes unverified):
- **BL-1 Focused field turns white (blocker).** order.burgerlounge.com checkout (a Toast online-ordering site; IMG_0986–0988), on the Contact step. Every field the user taps (Email, First name) turns into a white box. The box fills the inside of the outlined field and covers the bottom half of the floating label. What the user types can't be seen, most likely the theme's light text on white. Unfocused fields are themed correctly. So the white comes from a style that applies only on focus (`:focus`, `:focus-within`, `:focus-visible`, `:-webkit-autofill`, a class the site adds on focus, or iOS's native field look). Aura decided the field before that style applied and didn't redecide it afterward. The static sheet makes inputs `background-color: transparent !important`, which a more specific site rule, or one in a shadow root, may beat.
- **BL-2 White strip above the keyboard.** The same screenshots show a full-width white line, about 4 px, right above the keyboard's accessory bar. Likely suspects: the root background showing between the page's end and the visual viewport while the keyboard is open, or the top edge of a fixed bottom bar. Phone-only (the harness has no keyboard).
- **RD-2 Reddit: blocks in the community's own color (blocker).** IMG_1026, a comment thread in r/DatingProfileHelp. The page and comments are the theme's teal. Two things are a dark maroon (about #200a0b) instead: a tall column to the left of a reply, filling the thread-line indent from the parent's "⊖ / vote / Reply" row down past the reply, and the community header bar ("r/DatingProfileHelp / Open App"). The maroon looks like the community's own theme color: Reddit lets each community set its colors, and this one's icon is red lips. Aura doesn't theme that color, or a mask element painted with it. This breaks "nothing shows the site's own colors". The user hadn't seen it before, and other threads are fine.
- **R-6 Small box over the reply lines (R-4/R-5 again).** On some threads, a small box covers the thread lines where they curve, as in R-4 and R-5. These are connector masks that keep the site's color. The user says it happens "sometimes"; no screenshot.

**Decisions (Dec 22):**
- **S23 is a fix and coverage round:**
  - BL-1, BL-2, RD-2 and R-6, fixed in the engine.
  - Coverage that finds every issue of these kinds before the user does: styles that apply only when a field or control changes state, site colors kept on fills, and deep pages and forms, not only home pages.
- **Release moves to S24:** the S23 scope from the Dec 17 plan, with the Release minify still approved.
- **The S22 phone check moves to after S23.** It merges with S23's own list.

| Session | Dates | Scope |
|---|---|---|
| 23 | from Dec 22 | BL-1, BL-2, RD-2 and R-6 in the engine. Coverage: a state detector (forced pseudo-states and focused fields), a detector for fills in the site's own colors, and a corpus of deep pages and forms. Full rerun as the gate. A/B vs S22. Phone check after (S22's list plus S23's). |
| 24 | after the S23 phone check | Release (full A/B with load, scroll and typing gates, Release minify, version bump, notes, privacy page). Archive and upload (user). |

### Session 23 prompt
Session 23 of Aura (~/Developer/Aura). The release moves to S24. This session goes after two kinds of failure the user hit in real use of the S22 build:
- **BL-1:** a field the user taps turns white, and the text typed into it can't be seen.
- **RD-2 and R-6:** blocks in the site's own color left on a themed page.

The user's bar: "We cannot be having issues like either of these on any website." Fix the four findings in the engine. Then build coverage that would have caught them, and drive it to zero across the corpus. Correct and verified beats done: reproduce before fixing, and prove every detector on the phone cases before trusting a clean result.

**Baseline.**
- S22 is committed (`671a344`). The Dec 22 notes and this prompt are uncommitted in RELEASE_PLAN.md and TEST_SITES.md. Commit those two files first, as "Dec 22 phone findings: …" (docs only).
- `ios/TintApp.xcodeproj/project.pbxproj` carries an older modification. Leave it alone and never commit it.
- Create `../Aura-s22` at `671a344` for A/B, then `git worktree remove ../Aura-s21`.
- Disk is about 0.9 GB free and RAM is 8 GB, so run 2 corpus workers at most. `tools/harness/out` is empty.

**Read first:**
- RELEASE_PLAN:
  - "Plan after the Dec 22 phone findings".
  - The S22 section: detectors, gate triage, and the sweep's method and totals.
  - The R-4/R-5 history: "What the black squares are" in Session 8d, and S12–S13's late masks.
- TEST_SITES rows: BL-1, BL-2, RD-2, R-4, R-5, R-6, F-2, F-4, U-1, SY-1, and the covered-sites table.
- Memory notes:
  - layer-walk-blind-spots
  - hidden-twins-and-frost
  - computed-style-lies
  - phone-dark-scheme
  - safari-computed-style-custom-props
  - see-through-layers
  - never-cancel-site-transitions
  - theme-first-engine-lessons ("Reddit blocked")
  - sweep-lessons
- `tools/harness/README.md` (corpus, `AURA_SWEEP`).
- The screenshots: ~/Downloads/IMG_0986–0988 and IMG_1026.

**1. BL-1 and BL-2: a focused field turns white (blocker).**
- **Reproduce on the live markup.** Use order.burgerlounge.com (Toast) in Playwright with the iPhone 15 Pro profile, `--scheme dark`, Aura on and off.
  - Reaching checkout needs an item in the cart. **Ask me before adding one.**
  - Meanwhile, use Toast fields you can reach without a cart (location or search fields, the item notes field on an item page if it opens without adding). Also try other Toast restaurant sites, which share the markup.
  - Focus each field. Do **not** type into checkout or contact fields on a live page. To see typed text, set `value` on a saved copy or a fixture.
- **For the white box, find:**
  - the rule that makes it white (its selector, the state it depends on, its specificity and origin: document, shadow root or adopted sheet);
  - why Aura's static field rule loses to it;
  - why no pass redecides the field after focus.
  - Aura already listens for `focusin`, so say why that path missed this field.
- **For BL-2,** find what sits at the bottom edge of the layout viewport and what the root background is beyond the page's content. The harness can't open the iOS keyboard. Emulate a shorter visual viewport, or reason from the markup, and say which you did.
- **General fix.**
  - Every state a site styles has a themed fill and readable text: focus, focus-within, focus-visible, autofill, active, checked, invalid, disabled, `[aria-expanded]`, `[aria-selected]`, `[open]`, and class toggles on focus.
  - The theme's text never lands on a light fill the site applies in a state, and the floating label is never covered.
  - Prefer deciding state rules ahead of time (from the stylesheets, as the `!important` background scan does) to redeciding after the state changes. That way the first focused frame is already right, which matters as much as the typing lag did.
- **Fixture:** `fixture-field-states`, built from the live Toast markup, plus the other shapes you find (shadow-root fields, `:focus-within` wrappers, focus classes, autofill). It must fail on S22.

**2. RD-2 and R-6: Reddit blocks in the community's own color (blocker).**
- Live Reddit is blocked in Playwright. Read the live markup in my Chrome with Claude in Chrome, view only:
  - DOM structure and computed styles only;
  - never vote, join, post, reply or dismiss;
  - opening "N more replies" or a collapsed thread to read it is fine.
- Use a community with a custom theme color (r/DatingProfileHelp, red), plus 2–3 others with strong colors. Read the thread's indent column, the elements and pseudo-elements that draw thread lines and their masks, and the community header bar.
- Then save a snapshot for the harness and read it with the phone's dark scheme: community colors can come through custom properties that differ between light and dark.
- Answer:
  - where the maroon comes from (a community token, a mask set to the community's background, a shadow-root style, an inline `style` var);
  - why Aura keeps it.
  - R-6: the small box over the reply lines. Find the shape that still slips past S13's late-mask decision (late rows, shadow roots, pseudo masks, community backgrounds).
- **General fix.** A fill whose color is the site's own page background (or a token derived from it) takes the theme's color. This covers masks that hide part of a line, wherever they are: element, pseudo-element, shadow root, or late inserted. A community or brand color on a large surface (a bar, a column, a panel) is themed. Logos, avatars and meaning hues keep their colors.
- **Fixture:** extend `fixture-masks`, or add `fixture-community-theme`, with community-colored tokens, the indent column, the header bar and late rows. It must fail on S22.

**3. Coverage: find every issue of these kinds, not only these sites.** The S21/S22 sweep only opened a site's first page, its search and its menu. Neither failure was in reach of that sweep. Add:
- **A state detector.**
  - For every corpus page, list the stylesheet rules (document, shadow roots, adopted sheets) whose selectors depend on a state: the pseudo-classes and attributes in step 1. Keep the ones that set background, color, text fill, border, box-shadow or outline.
  - Then trigger each state without touching the site. In Chromium, use CDP `CSS.forcePseudoState` (`:focus`, `:focus-within`, `:focus-visible`, `:active`, `:hover`, `:checked` where supported) on the matching elements. Also call `element.focus()` on every visible field.
  - Wait for transitions to end, as the probes do, then check:
    - the fill under the element's text against the theme;
    - text and placeholder contrast;
    - a label covered by the field's fill;
    - a light fill under the theme's text.
  - Compare with theming off, so the site's own state colors aren't blamed on Aura.
- **A detector for fills in the site's own colors (pixel-based).**
  - Over the scrolled page and open layers, find regions of meaningful size whose color is neither a theme shade nor inside an image, video, canvas, iframe, logo, avatar or meaning hue.
  - Map each region back to the element or pseudo-element that paints it.
  - Read the color with theming off: if it's the site's own background or a brand or community color kept by Aura, flag it.
  - It must catch IMG_1026's column and bar on the fixture before you trust it.
- **Deep pages and forms in the corpus.**
  - Per site, go one level deeper than the home page, view only: an article, a product, a listing, a recipe, a thread. Scroll to the bottom. Expand comments or "more" sections to read them. Focus every visible field.
  - Add about 50 form pages reachable signed out and without a cart: sign-up and sign-in pages (focus only), contact and newsletter forms, booking and search forms (airlines, hotels, rentals; typing in their search boxes is fine), restaurant ordering (Toast, ChowNow, Square Online, Olo, Grubhub, DoorDash storefronts), store locators, and checkout pages a direct URL opens without a cart.
  - Add comment threads on news and forum sites. For Reddit, use snapshots (live is blocked).
- **The phone's dark scheme** (`--scheme dark`) on every run, since the user's iPhone is in dark mode. Also one light preset.

**4. Gate.**
- Run the full corpus (the 333 sites, their deep pages and the forms set), dark and light, with every detector.
- The gate is **zero Aura-caused** of each:
  - state failures;
  - fills in the site's own colors;
  - text over text;
  - see-through layers.
- Every remaining flag needs evidence that it's the site's own (the same with theming off).
- If a site still fails after the general fixes, give it the smallest `SITE_FIXES` override and list it.

**5. Only if time is left:** the S22 leftovers in TEST_SITES (SWP-3/4/8, Coinbase icon fonts, SoFi links, CNN's meaning chunk). Smoothness must not get worse: rerun S22's perf snapshots for any change on a hot path (observer, focus, pass), with the same method (Chromium 1243, 4x CPU, off / S22 / new, 3 interleaved rounds).

**Not this session:** release work and the minify build phase (S24).

**Testing.**
- Run `npm run test:engine` after each change.
- Gates: layout Δ 0; paint diffs explained; readability, text over text, see-through and the new detectors not up anywhere, and down to zero on the gate; load, scroll and typing not worse.
- Full fixture A/B vs `../Aura-s22`, then the gate run.

**Docs.**
- A RELEASE_PLAN S23 section (results only): causes, fixes, before and after per finding, the new detectors and what they found across the corpus (counts per kind, S22 vs S23), and the gate triage.
- TEST_SITES:
  - Update the rows and add the deep-page and form sites to the covered-sites table.
  - Turn "Phone check after Session 22" into "Phone check after Session 23", adding the S23 items. The draft is already there.
- Memory only for non-obvious lessons.

**Commit** as "Session 23: …" when the gates pass, never pbxproj. **Final status:**
- the four findings, with cause and fix;
- what the new coverage found (counts by kind and the worst sites), what's left and why;
- the phone check;
- notes for S24.

**Safety rules:**
- Live capture is view only. Never sign in or up, and never submit forms.
- Focusing a field is fine. Type only in search boxes. Never type in sign-in, sign-up, contact, checkout or payment fields on a live page; use a saved copy or a fixture.
- Ask me before adding anything to a cart.
- Never accept or dismiss site popups; ask me. Typing in a search box, or opening a menu, a collapsed section or "more replies" to read it, is fine.
- Never close or click ads.
- Reddit, live in my Chrome: DOM and computed styles only. Never vote, join, post, reply or dismiss.
- Gmail: structure and computed styles only, never content.
- Games: view only in my Chrome; guesses only in Playwright's signed-out browser.
- No system settings, no App Store Connect, no Simulator builds, no browser downloads.
- Disk about 0.9 GB free and 8 GB RAM: use `--no-shots` except for failures you need to see, run 2 workers at most, and delete your own harness output folders.
- Leave project.pbxproj alone.

**Standing rules:** theme everything; nothing shows the site's own colors, first or ever; no see-through covering layers; no smudged text; no field or control that turns light under the theme's text in any state; no layout change; general fix first; when bending a rule, say which and why.

### Session 23 (Dec 22): BL-1, BL-2, RD-2 and R-6 in the engine; state, site-color and deep-page coverage; the gate. Baseline `671a344` (S22; worktree `../Aura-s22`)
**Start:** the Dec 22 notes committed (`bf7b1c6`, docs only). `../Aura-s22` created at `671a344`, `../Aura-s21` removed. Everything below is Playwright Chromium 1243, iPhone 15 Pro, dark scheme, P3, `AURA_HARNESS_SAFARI_CS`; WebKit still hangs at `newPage`. Nothing was added to a cart (the user was asleep): Toast's checkout fields were read on its sign-in modal, which uses the same field component, and on a saved copy.

#### The four findings: causes and fixes
| Finding | Cause (live markup, theming on vs off) | Fix (general) | Before → after |
|---|---|---|---|
| **BL-1** focused field turns white (Toast checkout) | Toast's field is 0 px tall until `:focus` / `:not(:placeholder-shown)` and paints white with `box-shadow: 0 0 0 30px #fff inset` (a cross-origin CloudFront sheet: CSSOM can't read it). Aura's field rule sets `background-color: transparent` and nothing reads box-shadow; every fill step skips INPUT; the `focusin` path only decided label masks and ran a scoped pass, none of which reads shadows. A re-read with Aura's inline lifted mid-`transition: all .2s` read almost no shadow. | **State fills:** every text field is decided in each pass whatever its size, and again in the focus event (the field in its shadow root, wrappers, siblings, labels), next frame and 260 ms later (frameworks set focus classes after the event: Costco's MUI label). A fill the theme's text can't read on is cleared (inset layer dropped, fill made transparent, light gradient removed; a toggled control gets a neutral state shade), read under a zero-duration mark. A field's own ink must read on what's under it (Wells Fargo's grey on grey, MetaFilter's white on light blue, Mastodon under CSP): written inline. Readable state rules are mirrored ahead of time into `#aura-state-fills` (ID-boosted), so the first frame in the state is right. | Live: Toast's focused phone field white under white text on S22, themed now. `fixture-field-states` (12 field shapes + toggles): dark first frame 7 → 0, settled 5 → 0, filled / autofill 3 → 0 |
| **BL-2** white strip above the keyboard | `.checkoutForm .separator { border-top: 4px solid #f7f7f7; width: 100vw }` between Contact and Pickup (reasoned from the markup: the cart is needed to reach the page; spacing matches both screenshots). S22 decides it in a full pass (border step, 80 per pass), which a heavy page may not reach after the section renders. | Borders, fields and site colors are decided in added batches too, in their frame. | `fixture-field-states` separators (one at load, one in a section added after the passes) pass on S22 and new: the phone miss isn't reproduced; the fix covers the route it most likely took |
| **RD-2** community-colored column and bar (Reddit) | Signed out: the highlighted thread's indent column is `div.comment-body-hl` / `summary-hl` / `comment-action-row-hl` with `bg-neutral-background-highlighted-strong`; signed in, the community's theme points it at its own dark red (#200a0b), which passes as a chromatic "meaning" fill (chroma 22) on a non-layout tag. | **Site colors:** a fill in the site's page color or its family (a few L* off, low chroma, on a dark page) takes the theme's page color on any element, pseudo-element or shadow root; a chromatic fill on a large surface (a bar, a tall column, a panel) that isn't a control, link, status or media is themed; on dark themes a dark neutral fill no step decided gets the neutral state shade. | `fixture-community-theme` (every route: token, inline var, custom element, shadow root, pseudo, late rows): S22 dark 9 / light 14 of 17 → 0 / 0; avatar, Open App and badge keep their colors |
| **R-6** small box over reply lines | `svg.collapse-container` / `svg.uncollapse-icon … bg-neutral-background`: the page's #0e1113 as an icon's fill, masking the thread line where it curves. Aura never decided svg fills. | Same site-color rule (svg hosts included). | Live, signed out: the pixel detector flags it on S22, 0 now |

#### Coverage (new)
- **State detector** (`tools/harness/states.js`): readable state rules counted; their targets and the visible controls get `:hover`, `:active`, `:focus-within`, `:focus-visible` through CDP (no event reaches the page); every visible text field gets a real `focus()`. Checked after transitions: the fill under the text against its ink (inset shadows count), light fills under light text on dark, a field covering its floating label. Elements that already fail at rest aren't counted. Catches Toast on S22.
- **Site-color detector** (`tools/harness/sitecolor.js`): screenshot cells off the theme's bg→text line, minus media, logos and avatars, grouped into regions; neutral regions of 6+ cells and chromatic bars, columns and panels; each mapped to the opaque element or pseudo-element painting it. Catches IMG_1026's column and bar on the fixture and R-6 live on S22.
- **Corpus:** deep pages (one level down, pinned per site so every mode reads the same article; scrolled to the bottom; comments and "more" opened to read), 53 form pages (restaurant ordering, sign-in / sign-up pages focused only, newsletters and contact forms, airline, hotel and rental search, store locators, carts a URL opens) and 10 comment-thread pages (Reddit via its signed-out pages, Lobsters, Slashdot, MetaFilter, Tildes, DEV, Guardian comments). `AURA_GATE=1` runs every detector in every state.
- **Fixtures:** `fixture-field-states`, `fixture-community-theme`, `fixture-state-ink` (hovered button-link, link on a brand fill, a brand fill with the site's own ink, a dark-ink-only state rule). Each fails on S22.

#### Fixes from the gate (general unless marked)
- **State text** (the gate's biggest group: 164 forced hover / pressed failures on 70 sites in gate 2):
  - Mirrored state rules (`#aura-state-fills`) now carry a readable text color as well as the fill.
  - Aura's own shade, or the surface, gets the theme's text, and the text tags inside get `color: inherit`. Aura's `a { color: var(--aura-link) !important }` and text-tag rules beat the site's state rule, which left link blue on Aura's shade: Discord 2.5:1, CNET 1.4:1, Vanguard.
  - A rule that only sets a dark text color (USCIS, Safeway) gets the theme's text.
  - A kept tinted fill the theme's text can't read on (DMV's mint, GOV.UK's yellow, Target's red on the light theme) becomes a theme shade with the theme's text. The site's own text color isn't kept, because Aura's inline text color, decided at rest, outranks any sheet, and Aura's rules may already have replaced the fill that ink was meant for (UCLA, Polygon: white on the light page).
  - **Rule bent:** state tints are themed (theme everything over keeping a hover color).
- **Field text** (Wells Fargo, MetaFilter, Mastodon under CSP): a field's own text color must read on what's under it. If it doesn't, Aura writes the theme's text inline, and clears a fill the theme's text can't read on either.
- **Late focus classes** (Costco's MUI label): the focus chain is decided again on the next frame and 260 ms later.
- **Neutral fills on dark themes** (gate 1: 73 dark site-color flags): a dark neutral fill no step decided (a light site's black ☰ lines, labels and panels; a dark site's near-black headers) gets the neutral state shade, as buttons and meaning fills do. Dark themes only: on the light preset the same rule turned a light site's white modal titles grey.
- **AP News "Read More"** (also on S22): the contrast step skipped every button whose surface is a gradient. A fade Aura repainted into the theme isn't skipped any more, so the site's black label on the dark theme becomes the theme's text.
- **GitHub and WTA** (a bug in S23's own work): the new steps (state fills, field fills, site colors) reused the host switch that turns off top-bar repainting on github.com and wtatennis.com, so none of them ran there. They now run everywhere (GitHub's login "or" divider was left in GitHub's page color).

#### Detector fixes
- **States:** forced targets that already fail at rest aren't counted. Gate 1 blamed off-screen undecided text on hover states: Vox, Kayak, Wikipedia went to 0.
- **Site colors:** only opaque painters count; Google Maps' rgba(0,0,0,.85) scrim isn't a fill.
- **Deep pages:** pinned per site. News home pages change their links between runs, so off and on had read different articles.
- **Light preset** (found in the fixture A/B): the page-color rule had also turned a light site's own whites into the theme's page color on the light preset. On the 7,412-element hydration fixture that made passes 2–3× longer (settled 1.7 → 6.2 s, frames up to 200 ms). Only a dark site's page color is taken now, on any theme; the light preset keeps a light site's light fills, as before. Hydration light is back to settled 1.73 s (S22 1.74), longest task 16 ms.

#### The gate (396 sites, dark + light, every detector in every state; 320 reached, 76 walled)
Counts are Aura-caused (the same element and reason not flagged with theming off in the same state), summed over states, dark / light. Fills in the site's own colors have no theming-off reading: every one counts.

| Kind | Gate 1 (raw, first engine) | Gate 2 (179 flagged sites) | First pass final (latest run per site) | Sites, first pass (dark / light) | Second pass, Dec 23 (the 68 still-flagged sites) | Sites, second pass |
|---|---|---|---|---|---|---|
| State failures | 229 / 217 | 82 / 111 | 40 / 60 | 23 / 28 | **20 / 21** | 17 / 12 |
| Fills in the site's own colors | 73 / 28 | 37 / 28 | 34 / 29 | 21 / 16 | **24 / 13** | 15 / 8 |
| Text over text | 21 / 16 | 9 / 10 | 3 / 10 | 2 / 4 | **3 / 4** | 2 / 2 |
| See-through layers | 8 / 6 | 7 / 9 | 3 / 1 | 3 / 1 | **3 / 1** | 3 / 1 |

Gate runs:
- **Gate 1:** the full corpus on the first S23 engine.
- **Gate 2:** every flagged site, theming off and on.
- **Gate 3:** the 121 sites still flagged.
- **Gates 5 and 6:** the remaining 65, then 54, with theming off rerun in the same hour.

S22 on a 96-site sample of gate 1 (raw counts, S22 / the first S23 engine): states 136 / 133 dark and 99 / 123 light; site colors 36 / 35 and 9 / 7; text over text 18 / 15 and 12 / 10; see-through 4 / 5 and 3 / 4. Theming off alone has 205 state failures on those sites: most forced states fail on the sites' own colors.

**First pass: not zero.** What was left, and why (the second pass below takes up most of it):
1. **State failures (40 / 60 on 23 / 28 sites)**:
   - Worst sites: Wikipedia dark 9 (Codex calculator buttons), Target light 8, Yahoo light 5, GOV.UK dark 4, CA DMV light 4, wikiHow 4, Polygon light 4, Lichess light 3.
   - Almost all are forced `:hover` / `:active` / `:focus-within`, in two shapes the mirror can't decide:
     - (a) the state rule is in a sheet served from another domain (Yahoo `s.yimg.com`, Lichess `lichess1.org`), which CSSOM can't read;
     - (b) the element's text is Aura's own inline color, decided at rest, which outranks any sheet. The mirror shades the fill, but a rule that only changes the text color can't be overridden.
   - On a phone these states only show while a finger is down, or as a sticky hover after a tap, which usually navigates away. The harness forces them with no event, so Aura's tap and focus paths never run there.
   - Fixing (b) needs Aura's text decisions written as rules instead of inline styles (S24 candidate). Fixing (a) needs the extension to fetch cross-origin sheets.
   - No `SITE_FIXES`: 28 sites times hover-only states, each for a state the user rarely sees, would be 28 overrides with no general gain.
2. **Fills in the site's own colors (34 / 29), judged by hand:**
   - **Kept by design:** meaning or brand hues on small elements: Budget Bytes' yellow icon, Tom's Hardware's red section header, MDN's note accent bar, UCLA's cookie button, Business Insider's blue button, SoFi's turquoise (`SITE_FIXES`, S22).
   - **Light preset:** pale tags and alerts (Ulta, Yahoo Mail, Proton Mail, OfferUp, Venmo) and light borders (Crowdict, play2048, Ulta, Census).
   - **Dark-theme neutrals left:**
     - Square's ☰ bars: shaded only 7–20 s after load, because the full pass reaches the site-color step late on that heavy page (P-2 family).
     - Black borders on black: Mozilla, Genius, Investopedia, Urban Plates, Sol West.
     - Mid-grey input borders: Mozilla.
     - Elements no pass reached in the run's window: Goal's edition label, SF Chronicle's banner span, Outlook's tab, Snapchat's tab underline, DuckDuckGo's background flourish.
     - Vanguard's opaque scrim in its disclosure layer.
3. **Text over text (3 / 10):**
   - Progressive: the site's own floating phone button (theming off overlaps a different element under it in its run).
   - Spotify: comment "more" rows that change between runs; the button-over-image overlap is the site's own.
   - Wikipedia: the random fundraising banner, also flagged on S22.
   - AP News "Read More": persistent in themed runs. The button's fade is repainted correctly and its label now reads (fixed above). The detector still counts caption text under the fade's opaque end, which theming off reads differently; not resolved.
4. **See-through (3 / 1):** Census' sticky "page top" bar, GOV.UK's search suggestions, HuffPost's live banner, Wikipedia's fundraising banner. Each is 3–8 % of the layer's text-box pixels, just over the detector's 3 % line, and each is flagged in only some runs. Not proven as see-through on screenshots.

#### Second pass (Dec 23): the rest of the gate
The user asked to fix what was left before the phone check. They declined adding `host_permissions` for cross-origin sheets. Diagnosis came first: the state detector now records `inl`, the depth of an inline `!important` color on the failing text, and `by`, the element painting the fill. Nearly every remaining state flag had Aura's own inline color on the text (`inl=0`).

**Engine fixes (general):**
- **Aura's text colors are rules, not inline styles.**
  - Cause: the contrast step's and the meaning step's picked colors were inline `!important`, which no sheet can outrank. Copied state rules shaded the fill but left the rest-state ink. Examples: Target's, Nike's, Twitch's and CoolMath's link blue on the hover shade; wikiHow's black on its grey hover; GOV.UK's white on its yellow.
  - Fix: two fixed rules in `#aura-ink`, `[data-aura-ink] { color: var(--aura-ink-c) !important }` and the same for the text fill. They're ID-boosted twice, so they outrank site rules as the inline write did. The color itself is a custom property set inline on the element. Copied state rules carry three IDs, so they win in the state. Text Aura gave a fill of its own inside a state subject inherits the state's ink.
  - First version: a rule per color, appended as new colors came. Each append restyled the whole page while scrolling, and NFL's fast-scroll frames went 355 → 567 ms (8 rounds each). With the fixed rules: 327 vs S23's 362.
  - Also measured: matching every `[data-aura-ink]` element in the state rules' inner-text selector doubled the same frames. Only `[data-aura-inkf]` is matched there; color-only text shows the state's inherited fill already.
  - Writes stay inline in shadow roots, where document sheets don't reach, and over an inline `!important` color.
- **The site's own state pairing shows when it reads.** DMV's blue button keeps Aura's white at rest. Its mint hover with dark-blue text now shows as the site wrote it, fill and ink together.
- **Variables set on the component** (Target's `--_nds-accordion-button-hover-background-color`) are read on a rendered target of the rule. A rule whose target isn't rendered yet is retried, at most 8 times, when nodes are added.
- **The copied state rules arrive in about 6 s instead of 10–12 s on heavy pages (Target).**
  - Cause: every sync re-read the root's computed variables. On a page still building, that forced a full style recalc that used the whole 4 ms slice, so Target decided one or two rules per slice, with slices 300 ms apart.
  - Fix: variable values are cached per theme.
  - Dropped after measuring: continuing a sync in the next frame, and a 50-rule minimum per slice. They got the rules in under 1 s, but cost Amazon search +0.5 s of Aura time, and CNN's frames went from 49 to 117 ms.
- **`hsl()` colors in rule text are read.** Lichess's metal hover gradient is `hsl(37, 7%, 22%)`.
- **Meaning text read mid-fade.** Lichess's Register button was link blue on its blue at rest, 1.1:1. The meaning step lifted its own color under the site's `transition: all` and read the fading value as readable. The lift is snapped now; the label is black, 6.6:1.
- **Borders off the theme's line take the theme border, on both themes.** On dark themes: near-black lines (Mozilla's button, Genius' selects, Investopedia's menu rules, Urban Plates' footer, Sol West's email field) and light neutral lines (Census' header `<hr>`). On the light preset: light and mid-grey hairlines (Census, Ulta, Play2048). The border step had been skipped entirely on light themes. Colored lines stay, and so do form controls' visible outlines.
- **Pale tints on the light preset** take the neutral shade: Yahoo Mail's lavender tag, Ulta's and OfferUp's pink, Venmo's beige alert. Whites and pale greys stay.
- **Dark neutral bars and panels take the page color, not the shade.** AP News' black header had become a mid-grey band, and DuckDuckGo's flourish, Vanguard's disclosures and Snapchat's bottom bar (a `::before`, measured by its own size) went the same way. The shade stays for small things: ☰ lines, labels, tabs.
- **First-screen site colors.** The first-screen step decides site colors after buttons and icons. Square's ☰ bars are shaded 1.5–3 s after the page's own load, down from 7–20 s.

**Detector fixes:**
- Field checks skip what already failed before the focus (Polygon's newsletter text, white on its image backdrop).
- Text over text reads a linear gradient's color at the hit point, on all four axis directions, instead of the stops' average. AP News' "Read More" sits on its fade's opaque end, `to right`.
- **State checks read a black text fill as transparent** (a regex on `, 0)` matched `rgb(0, 0, 0)`), and fell back to the element's `color`. Text showing the state's inherited black fill was flagged under its link-blue `color` (Target, USCIS, Twitch on the light preset). The fill's alpha is parsed now.

**Dropped:** fetching cross-origin sheets with CORS. Toast's CloudFront sheets refuse it, and Yahoo's and Lichess's pages had no unreadable sheets, so S23's guess was wrong.

**The gate after the second pass** (the table's last columns): the 68 sites still flagged after the first pass, dark and light, on the final engine. Theming off comes from the same day's runs (g9, g10).
- **Regression sample:** 60 sites drawn at random from the 253 the first pass never flagged, theming off and on.
  - Dark: 1 state, 1 site color, 6 text over text, 2 see-through. Light: 3, 1, 2 and 1.
  - Checked by hand: Temu's disclaimer over its sign-in bar is the site's own, the same with theming off. Depop's consent sheet is opaque and readable on screenshots; the flag caught it sliding in. Its "Manage preferences" keeps its near-black fill, in a shadow root.
  - The rest are single flags (Al Jazeera's menu, Amazon's dark badge on the light preset, SSA, NFL, Met Office, Sports Illustrated, Instacart, Samsung at 3.7 %).

**Still not zero.** What's left, and why:
1. **State failures (20 / 21 on 17 / 12 sites)**, forced :hover / :active / :focus-within / :focus-visible:
   - **Copied but forced in combinations a phone never makes.** The detector forces all four states at once on many elements. Wikipedia's Codex calculator buttons and GOV.UK's autocomplete are copied and shaded, yet flag under the combination (`:focus-visible` forced on the inner span).
   - **Cap of 700 copied rules.** Amtrak has 1,123 state rules, and its nav hover is past the cap. Raising the cap costs restyle time on every page with many state rules, so it stays.
   - **Inline writers that weren't moved:** the button step's kept labels and the field and focus paths (Lichess' analysis move list, Merriam-Webster's and Walgreens' focused fields, inline depth 0–5).
   - **Elements in states the copy can't decide:** Yahoo's weather refresh button (its sheet isn't on the page at load), Asana's tabs, Census' tag labels.
   - On a phone these show only under a finger. No `SITE_FIXES`: each would patch one hover rule on one site.
2. **Fills in the site's own colors (24 / 13), judged by hand:**
   - **Kept by design:** brand and meaning hues on small elements or controls (UCLA's cookie button, Business Insider's blue button and ad label, SoFi's turquoise, MDN's note accent, Budget Bytes' promo art, IKEA's rating stars, Proton's 22 px icon tile). Crowdict's visible mid-gray lines include its active-tab marker, and Mozilla's field outline is the field's shape.
   - **Late:** Census' rule and Square's ☰ bars are themed, after the gate's "load" reading. Square's now takes 1.5–3 s after the page's own load, down from 7–20 s.
   - **Not reached:** DuckDuckGo's flourish is a `::before` on an unpositioned host the walk doesn't read pseudo-elements on (S21's speed rule). Vanguard's scrim and disclosures are in a shadow root the pass reaches late.
3. **Text over text (3 / 4):**
   - Progressive's phone bar clips the line above it, opaque on both modes (screenshots).
   - Wikipedia's fundraising banner is random, and was also flagged on S22.
   - IKEA's search field text sits over its own placeholder copy.
   - AP News' "Read More": the detector now reads its `to right` fade at the hit point. The live article changed between runs, so the flag is unresolved.
4. **See-through (3 / 1):**
   - HuffPost's live banner is opaque on screenshots; the flag caught its headline ticker mid-slide.
   - AP News' sticky header: a site popup's dimming overlay covers the page at the article's end.
   - Census' "page top" bar and Wikipedia's banner were already in the first pass.

#### Checkpoint A/B vs S22 (all 64 fixtures, dark + light, Chromium, dark scheme; final engine)
- **Layout Δ 0** everywhere.
- **Fixture checks:** better or equal on all 218.
  - The new fixtures fail on S22 and pass: field states dark first frame 7 → 0, settled 5 → 0, filled 3 → 0; community theme 9 / 14 → 0 / 0; state ink 1 → 0.
  - LT-1 below-the-fold text 5 → 4.
- **Readability detectors** (low contrast, control text, icons, slabs, text over text): equal on every fixture.
- **Late inserts:** within the spread between runs of one engine (S22's A/B saw ±1–2): walmart-popup light 3 → 6 element-frames (one frame on both), reveal dark 21 → 20 frames, csp-tokens light 16 → 18.
- **Paint diffs, all explained:**
  - the three new fixtures;
  - Reddit's vote group (S18's theme-first shade, now reached);
  - the masks fixture's "more" fade mask (a shade);
  - Airbnb chips' selected chip label (the state mirror's text color);
  - the controls fixture's tapped info button (its state shade);
  - Wordle's toast mid-fade;
  - hydration's deep shadow-root button shades, which flip both ways between runs (as in S22's A/B).
- **Hydration** (7,412 elements):
  - typing first 4 s p95 dark 35 → 32 ms, light 35 → 34; max 35 → 36 and 46 → 41;
  - settled p95 33 → 33 and 32 → 34;
  - Aura time 947 → 1044 ms and 977 → 1020;
  - settled 1.79 → 1.95 s dark, 1.74 → 1.71 light.

**Second pass, fixture A/B** (the 62 fixtures in the S22 baseline run, dark and light; against S22 and against the first pass's final run):
- **Layout Δ 0** on all 126 rows.
- **Checks:** equal to the first pass everywhere. Two regressions found and fixed:
  - `fixture-csp-tokens`, light: 6 low-contrast texts. A page whose CSP blocks inline `<style>` never applies `#aura-ink`. The ink sheet is now tested once on its first write, and inline writes are used where it doesn't apply. Rerun: 0.
  - `fixture-state-ink`'s new s5: a label whose text fill equals its color. That shape isn't Target's, so the fixture now uses Target's, with a fill that differs.
- **`fixture-state-ink` (6 cases):** S22 fails s4 and s6, the first pass fails s5 (light) and s6, the second pass passes all six, with no rest failures.
- **Late inserts:** within the spread between runs. Reveal dark 20 → 21 frames; csp-tokens light 16 (S22) / 18 (first pass) / 19.
- **Paint diffs:** not reviewed one by one this time.

#### Smoothness
The first measurement failed the "not worse" gate. Causes and fixes:
- **Before first paint:** Aura's work before first paint rose on every page. Longest task before first paint: Amazon search 17 → 155 ms, Toast 29 → 217, NFL 86 → 257.
- **CNN scrolling:** CNN's flick went from 39 to 400 ms a frame.
- **Cause: the state-rule mirror.** On Amazon search at 4x it cost about 1.7 s per load:
  - every sync read a computed root style, forcing a full style recalc;
  - the text-color rules multiplied what it converted, in one task;
  - it ran at the start of every pass, before first paint too;
  - it ran again on every frame a sheet arrived.
- **Fix:**
  - The theme's colors come from the theme data.
  - Collecting and converting share a 4 ms budget per frame, and the sheet is written once everything is converted.
  - Syncs happen at most every 300 ms and skip when no sheet changed. Passes schedule them instead of running them.
  - Fields are decided again when the mirror changes.
  - Added content skips the `::before` / `::after` reads; the next pass reads them.

Final (Aura off / S22 / S23, 4x CPU, iPhone 15 Pro, dark scheme, medians of 3 interleaved rounds; live pages except the two snapshots):
| Page | FCP ms | Load event ms | Aura ms | Longest Aura task ms | Aura before FCP (longest) ms | Normal frame ms (dropped) | Flick ms (dropped) | After ms (dropped) |
|---|---|---|---|---|---|---|---|---|
| NFL | 1372 / 1276 / 1320 | 7707 / 9678 / 10422 | 0 / 3540 / 4282 | 0 / 1458 / 1418 | 0 (0) / 217 (137) / 277 (114) | 398 (183) / 258 (217) / 275 (196) | 203 (67) / 510 (148) / 429 (99) | 230 (154) / 532 (233) / 593 (242) |
| CNN | 1360 / 1560 / 1556 | 13579 / 13793 / 12698 | 0 / 1798 / 2073 | 0 / 343 / 384 | 0 (0) / 78 (32) / 96 (44) | 55.8 (169) / 420 (219) / 462 (214) | 18.2 (5) / 262 (59) / 280 (65) | 18.4 (11) / 30.4 (37) / 33.3 (56) |
| Amazon search (snapshot) | 960 / 1012 / 964 | 2384 / 3174 / 3115 | 0 / 4747 / 4896 | 0 / 460 / 587 | 0 (0) / 30 (17) / 30 (16) | 16.7 (0) / 19.2 (31) / 19.5 (35) | 16.7 (0) / 25.8 (22) / 27.6 (25) | 16.7 (0) / 22.9 (32) / 22.3 (30) |
| Reddit post (snapshot) | 1148 / 1396 / 1328 | 3386 / 4509 / 4316 | 0 / 5147 / 5564 | 0 / 269 / 264 | 0 (0) / 147 (29) / 144 (29) | 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) |
| Toast (order.burgerlounge.com) | 2784 / 2960 / 2060 | 0 / 0 / 0 | 0 / 880 / 810 | 0 / 210 / 145 | 0 (0) / 132 (28) / 203 (36) | 32.6 (114) / 216 (215) / 250 (250) | 16.7 (0) / 19.6 (9) / 19.6 (7) | 16.7 (0) / 16.7 (0) / 16.7 (0) |

**Reading the table:**
- **Aura time:** up 3–21 % on four pages (the new steps: field fills in every pass, the site-color step, the mirror) and down on Toast.
- **Longest tasks:** within noise, except Amazon search 460 → 587 ms. That's the parser's last-chunk observer callback, which varies by round on both engines (S22's own A/B: 400–590 ms).
- **Before first paint:** the longest task is within about 15 ms of S22 or lower: NFL 137 → 114, CNN 32 → 44, Toast 28 → 36.
- **Frames:** within the rounds' noise; NFL's live frames differ by more between rounds than between engines.
- **Typing** (hydration fixture): even.

#### Smoothness, second pass
The first measurement failed the "not worse" gate against S23's first pass:

| Page | Aura time, S23 → second pass | Normal frame |
|---|---|---|
| CNN | 1,965 → 3,651 ms | 49 → 117 ms |
| Amazon search | 4,861 → 5,685 ms | even |

Bisected with engine copies, one change off at a time; the Amazon snapshot loads the same way every time:
- **Mirror scheduling** (next-frame continuation and a 50-rule minimum per slice): dropped. The variable cache alone gets Target's mirror to about 6 s.
- **A rule appended to `#aura-ink` per color:** each append restyled the page, and NFL's flick went 355 → 567 ms over 8 rounds. Two fixed rules reading an inline custom property replaced it.
- **`[data-aura-ink]` in the state rules' inner-text selector:** dropped; `[data-aura-inkf]` stays.

Final (Aura off / S22 / S23 first pass / second pass; 4x CPU, iPhone 15 Pro, dark scheme, medians of 3 interleaved rounds; live pages except the two snapshots):

| Page | FCP ms | Aura ms | Longest Aura task ms | Aura before FCP (longest) ms | Normal frame ms (dropped) | Flick ms (dropped) | After ms (dropped) |
|---|---|---|---|---|---|---|---|
| NFL | 924 / 1208 / 916 / 1120 | 0 / 3715 / 4028 / 3894 | 0 / 1452 / 1416 / 1445 | 0 (0) / 223 (202) / 82 (76) / 232 (147) | 473 (219) / 295 (217) / 254 (202) / 315 (203) | 272 (92) / 367 (89) / 330 (115) / 517 (95) | 273 (154) / 514 (209) / 1004 (237) / 581 (288) |
| CNN | 1368 / 1436 / 1468 / 1512 | 0 / 2303 / 2944 / 2756 | 0 / 331 / 368 / 356 | 0 (0) / 85 (30) / 116 (31) / 118 (28) | 20.3 (41) / 30.4 (106) / 33.6 (110) / 43 (131) | 16.7 (0) / 18.5 (6) / 24.7 (23) / 23 (19) | 17 (2) / 18.5 (12) / 20.4 (22) / 22.9 (36) |
| Amazon search (snapshot) | 992 / 912 / 896 / 952 | 0 / 4681 / 4829 / 4688 | 0 / 590 / 578 / 578 | 0 (0) / 30 (17) / 205 (184) / 30 (16) | 16.7 (0) / 19.3 (33) / 19.6 (36) / 20.1 (41) | 16.7 (0) / 26.5 (23) / 28.2 (25) / 26.6 (24) | 16.7 (0) / 22.3 (30) / 21.9 (28) / 19.8 (19) |
| Reddit post (snapshot) | 1144 / 1336 / 1320 / 1360 | 0 / 5117 / 5457 / 5504 | 0 / 284 / 273 / 264 | 0 (0) / 141 (28) / 150 (28) / 148 (26) | 16.7 (0) / 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) / 16.7 (0) |
| Toast (order.burgerlounge.com) | 3004 / 1564 / 2976 / 2236 | 0 / 674 / 805 / 686 | 0 / 115 / 160 / 108 | 0 (0) / 95 (34) / 304 (81) / 138 (28) | 32 (112) / 239 (253) / 239 (240) / 162 (210) | 16.7 (0) / 22.6 (17) / 19.5 (10) / 18.2 (5) | 16.7 (0) / 16.7 (0) / 16.7 (0) / 16.7 (0) |

**Reading the table:**
- **Aura time:** at or below S23's first pass on NFL, CNN, Amazon and Toast; Reddit +1 %.
- **Longest tasks:** even.
- **Frames:**
  - NFL's flick in this run, 517 against 330, is within its spread. Pooled over the 8 rounds with the final engine (this run plus 5 NFL-only rounds), the median is 382 against 346 ms, with ranges of 189–544 and 183–414. Dropped frames are 94 against 116; normal and after frames are slightly better.
  - CNN's normal frames, 43 against 34 in this run, were 31–36 against 44–53 in the two runs before it.
- **Before first paint:** the longest task is about even with S22 everywhere. S23's first pass varied between runs, 76–184 ms on single samples.

#### Rules bent
- **State tints are themed.** A kept tinted hover or pressed fill the theme's text can't read on becomes a theme shade, instead of keeping the site's hover color.
- **Undecided dark neutral fills on dark themes take the neutral state shade.** Square's ☰ lines become a mid grey, not the theme's text. Second pass: bars and panels take the page color instead.
- **Second pass:**
  - A site's own state pairing (its hover fill with its hover ink) shows over the color Aura chose at rest, when it reads.
  - Neutral borders take the theme border on the light preset too, which before kept every authored line.
  - Pale tints on the light preset take the neutral shade.
- **No `SITE_FIXES` added**, though the user allowed them (twice). What's left is forced-state combinations, a rule cap, and elements the pass reaches late; a per-site override would patch one hover rule on one site.

#### Notes for S24
1. ~~Inline text colors outrank the state mirror.~~ Done in the second pass for the contrast and meaning steps (`#aura-ink`). The button step's kept labels and the field and focus paths still write inline.
2. **Cross-origin state sheets:** the user declined `host_permissions` (Dec 23). A CORS fetch helps nothing: Toast's CloudFront refuses it, and Yahoo's and Lichess's pages had no unreadable sheets.
3. ~~Late passes on heavy pages.~~ The first-screen step decides site colors and borders now (Square's ☰ after 1.5–3 s). DuckDuckGo's `::before` on an unpositioned host and Vanguard's shadow root are still reached late.
4. ~~AP News "Read More" detector case.~~ The detector reads gradients at the hit point now. Recheck on a stable article.
4a. **The mirror's 700-rule cap** (Amtrak: 1,123 state rules). Measure what raising it costs.
5. **Aura time:** the second pass is at or below S23's first pass, which was 3–21 % over S22. Still worth profiling the S23 steps per pass on NFL and CNN: field fills, the site-color visit and settle, and the mirror.
6. **Release (S24):** the gate's remaining state flags are forced hover and pressed states the phone shows only under a finger. Whether they block the release is the user's call. BL-1's real checkout and Reddit signed in still need the phone check.

### Session 22 (Dec 17–18): blockers SM-1 and SEE-1 to zero, TB-1, AMZ-10, smoothness, FAN-1, SOFI-1, SWP-6, SWP-7. Baseline `cd37144` (S21; worktree `../Aura-s21`)
**Start:** the Dec 17 notes committed (`bb05abd`, docs only). `../Aura-s21` created at `cd37144`. Everything below is Playwright Chromium 1243, iPhone 15 Pro, dark scheme, P3, `AURA_HARNESS_SAFARI_CS`; WebKit still hangs at `newPage`.

#### Blockers: causes and fixes
| Finding | Cause (read on the live markup, theming on vs off) | Fix (general) | Before → after |
|---|---|---|---|
| **SM-1** smudged text (Apple Music cards, AMC filters; SWP-1) | A copy the site keeps invisible with a **transparent text color**: Apple Music's full-card `a.editorial-card__link` (`color: rgba(0,0,0,0)`), AMC's `<select class="text-transparent">` laid over its label. Aura's `a` / `select` / heading color rules (`!important`) made them visible. Opacity, clip and screen-reader twins were never the cause (Aura doesn't touch them). | The site's transparent-text rules are mirrored into one ID-boosted sheet (`#aura-hidden-ink`, from a CSSOM scan) that outranks Aura's text colors; the contrast step leaves transparent text alone. | Live: Apple Music and AMC 12 → 0 doubled texts each. Fixtures hidden-twin 2 → 0, select-label 5 → 0 |
| **SEE-1** see-through menu (Apple Music ☰) | Aura's sheet removed `backdrop-filter` on layout tags, and the overlay rule read the open frosted panel (`rgba(38,38,40,.6)` behind `blur(16px)`) as a dimming backdrop, so it kept its 60 % alpha with nothing blurred. | `backdrop-filter` is kept; a covering frosted layer with its own text and no card of its own is painted opaque. Fixed bars at the screen edges and bars a site swaps in later are decided in the frame they appear. | Apple Music menu see-through on S21, 0 now. Fixture frosted-menu fails on S21, passes. **Also SWP-7:** Steam's layout Δ 3 → 0 (the frosted header stays the containing block of its fixed box) |
| **SWP-1 / SEE-2** layers left see-through on other sites (first S22 sweep: 33 sites) | Different blind spots in the layer walk: `background: inherit` read as clear (Tumblr); the walk stopping at 0 px and `display: contents` wrappers (Kayak cookie card, HuffPost masthead); dropdowns stacked by their header (TIME, Archive.org in shadow DOM); layers still animating open in the reveal frame (Archive.org, HuffPost toaster); a fixed modal card left to the next pass (HuffPost, 2.7 s); a search bar opened over the logo (Google News). Final sweep: Zoom's drawer opened by `aria-hidden` alone (decided once while closed, so the open didn't change its reveal key), and Stanford's pull quote, a full-screen fixed backdrop under a z-index 10 sibling whose opaque sections were stripped. | One fix per blind spot, all in the layer engine (`readInheritedPaint`, walk through 0 px / contents wrappers, `isHungStackedSheet`, `recheckAfterAnimations`, the reveal frame runs the overlay walk on fixed cards, decide-at-focus for search bars, shadow-root watchers feed the reveal, the reveal key includes `hidden` / `aria-hidden`, positioned siblings stacked over a full-screen fixed backdrop keep their authored-opaque fills). | Fixtures stacked-layers (7 shapes) and backdrop-curtain (2) fail without the fixes and pass with them. Live: Zoom's drawer filled while its opacity is still 0 (4 of 4 runs), Stanford 0 of 6 runs flagged |

**Detectors** (so the gate means something): text over text reads form controls (a `<select>`'s shown text isn't a text node) and ignores lines clipped by an overflow box (MSN's two-line clamped headlines keep a third, undrawn line); a new screenshot-pixel check (`tools/harness/seethrough.js`: shot A, shot B with everything outside the layers hidden through `adoptedStyleSheets`, shot A2 for stability; edges in A that B doesn't have, inside the layer's text boxes) counts see-through covering layers. Both catch Apple Music and AMC on S21 and pass with theming off.

#### Other fixes
- **TB-1:** Safari tints its toolbar from what's fixed at the screen edges. An anchor ad's transparent fixed footer left only the cross-origin ad frame there. The box around an edge ad now takes the theme fill; the ad frame is untouched. Only the phone shows the toolbar.
- **AMZ-10:** S21a's heavy-page path merged every observer callback's records into one batch per frame; 16 small card batches became one big batch, whose off-screen part was queued, so a scroll into it showed Amazon's dark text. Records stay grouped per callback; idle frames decide small groups in full. Low-contrast element-frames scrolling into new Amazon cards: S20 25–29, S21 115–131, **S22 27–30**.
- **FAN-1:** Fandom's community bar holds the wiki name twice on separate lines; both were taken for stacked copies and skipped. Copies now count as stacked only when drawn in the same place. The bottom bar's strip is covered by the layer fixes.
- **SWP-6:** a control's muted label is lifted to 4.5:1 on the theme, as links and status text already were (Airbnb 5 → 1, CNN 2 → 0).
- **SOFI-1:** Aura-caused (theming off keeps the turquoise box). The hero slides are cross-origin photos with SoFi's turquoise baked in, over a box filled the same turquoise; Aura can't read the photo's pixels to see the two join. **Rule bent:** a `SITE_FIXES` entry for sofi.com keeps the box's color (as an inset shadow, since engine passes write the strip inline).

#### Smoothness
- **P-1** (cache the viewport between resizes): **dropped**. NFL's Aura time didn't change; the forced recalc moved to the loop's next rect read.
- **P-2** (heavy pages never reach their last steps): the first screen's buttons and icons are decided with the first screen's text. The full pass now finishes within the measured window on CNN on every load (S21: 1 of 3), which is why CNN's Aura time below went up.
- **P-3** (unsliced steps): the meaning step runs in chunks of 40 candidates, nearest the screen first.

Results (Aura off / S21 / S22, 4x CPU, live pages, medians of 3 interleaved rounds):
| Page | FCP ms | Load event ms | Aura ms | Longest Aura task ms | Aura before FCP (longest) ms | Normal frame ms (dropped) | Flick ms (dropped) | After ms (dropped) |
|---|---|---|---|---|---|---|---|---|
| NFL | 972 / 768 / 948 | 8777 / 10604 / 9413 | 0 / 3725 / 3867 | 0 / 1443 / 1402 | 0 / 162 (143) / 285 (168) | 383 (374) / 429 (470) / 486 (431) | 302 (280) / 275 (295) / 296 (302) | 335 (178) / 356 (163) / 391 (186) |
| CNN | 1284 / 1520 / 1732 | 11169 / 12485 / 15170 | 0 / 2892 / 6086 | 0 / 473 / 490 | 0 / 79 (25) / 121 (28) | 17.8 (15) / 21.8 (57) / 20.1 (42) | 16.7 (0) / 22.0 (15) / 22.7 (17) | 16.7 (0) / 17.7 (7) / 103 (135) |
| Rotten Tomatoes | 1740 / 2352 / 2228 | 10532 / 15264 / 14967 | 0 / 6749 / 6186 | 0 / 2299 / 2331 | 0 / 167 (52) / 321 (171) | 20.6 (46) / 21.5 (54) / 20.6 (46) | 20.9 (13) / 25.4 (23) / 26.0 (24) | 16.7 (0) / 18.7 (13) / 17.7 (7) |
| Airbnb | 1096 / 1140 / 772 | 3410 / 4438 / 7779 | 0 / 4114 / 5935 | 0 / 225 / 254 | 0 / 177 (153) / 130 (96) | 38.9 (145) / 78.9 (198) / 61.3 (182) | 63.2 (52) / 221 (86) / 35.9 (37) | 18.5 (12) / 139 (103) / 42.6 (73) |
| YouTube | 2292 / 2868 / 3052 | 1965 / 2308 / 2322 | 0 / 1382 / 1346 | 0 / 70 / 63 | 0 / 475 (70) / 558 (63) | 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) |
| Reddit (live) | 652 / 720 / 676 | 7669 / 9571 / 11187 | 0 / 7170 / 7362 | 0 / 506 / 543 | 0 / 165 (32) / 134 (68) | 21.2 (52) / 26.5 (91) / 34.3 (126) | 50.3 (97) / 61.1 (48) / 98.3 (49) | 20.9 (24) / 427 (123) / 347 (128) |
| Amazon search (snapshot) | 900 / 976 / 988 | 2555 / 3017 / 3082 | 0 / 4575 / 4811 | 0 / 359 / 564 | 0 / 11 (9) / 30 (16) | 16.7 (0) / 19.6 (36) / 19.0 (30) | 16.7 (0) / 29.5 (27) / 29.6 (28) | 16.7 (0) / 22.5 (31) / 21.8 (28) |
| Reddit post (snapshot) | 1204 / 1240 / 1236 | 3497 / 4068 / 4290 | 0 / 4776 / 4882 | 0 / 448 / 256 | 0 / 106 (25) / 143 (27) | 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) | 16.7 (0) / 16.7 (0) / 16.7 (0) |

Amazon search's longest task is the same on both engines: the observer callback that takes the parser's last chunk and pays the browser's post-parse recalc (per round S21 359 / 590 / 97 ms, S22 400 / 564 / 588; S21's median is lower because one round missed it). Reddit's longest task 448 → 256 ms is P-3 (the meaning step in chunks).

**Typing** (hydration fixture, from the fixture A/B): first 4 s max dark 41 → 55 ms, light 376 → 48; settled p95 31 → 31 and 30 → 34.

**Reading the table:** live pages are noisy (NFL's S21 work before first paint ranged 155–514 ms across its own three rounds). Airbnb is clearly better (normal 79 → 61 ms, flick 221 → 36, after 139 → 43). CNN's after-flick window is worse (17.7 → 103 ms): P-2 makes the full pass land there, and inside it one meaning chunk (`settleMeaningFills` on a 40-candidate chunk) sometimes blocks ~1.3 s; S21 has the same stall in its own meaning step (`nearestScreenFirst`, 1,225 ms) when its pass gets that far. Not fixed (S23).

**Against the goals:** scroll within ~10 % of off: Airbnb, CNN normal and Rotten Tomatoes yes or close; Reddit live and CNN after the flick no. No Aura task over 50 ms before FCP: not met on NFL, Rotten Tomatoes, Airbnb, YouTube (63–171 ms). None over 16 ms while typing: not met on the hydration fixture (first 4 s, max 48–55 ms). NFL like plain Safari: not shown in the harness (S21 and S22 within noise).

#### Checkpoint A/B vs S21 (all fixtures, dark + light)
- **Layout Δ 0** everywhere. Text over text 26 → 8, control text 19 → 15, low-contrast text 12 = 12, icons 0 = 0, slabs 0 = 0. The new fixtures (hidden-twin, select-label, frosted-menu, stacked-layers, backdrop-curtain) fail on S21 and pass.
- **Paint diffs, all explained:** SWP-6 lifts; the frosted menu's fill; hidden-twin and select-label's transparent twins; stacked-layers fills; WebMD's ad wrapper (TB-1); Wordle's toast mid-fade; ChatGPT bands' closed drawer (equal once opened); Google AI Mode deep and Wordle (DOM differs between runs); hydration's button shades flip both ways between runs, as S21 against itself.
- **Late inserts:** walmart-popup light 1 → 2 frames, csp-tokens and reveal ±1 between S22 runs (both directions).

#### Sweep rerun (333 sites, dark + light, view only; 276 reached, 57 walled)
Totals, summed over states (dark / light), **S21 → S22**: text over text 78 / 73 → 19 / 20; see-through layers (new detector) — / — → 3 / 3; low-contrast text 611 / 454 → 620 / 399; control text 648 / 519 → 439 / 375; icons 420 / 264 → 259 / 248; bright slabs 87 / 0 → 74 / 0; meaning fills lost 249 / 334 → 231 / 228; **layout Δ 3 / 3 → 0 / 0**. (First S22 sweep, an earlier build: text over text on 20 sites, see-through on 33.)

**Gate: zero Aura-caused text over text and see-through layers.** The final sweep flagged 9 sites for text over text and 5 for see-through. Rerun with theming off and on:
- **The site's own (same with theming off):** IRS search results, OpenStreetMap (attribution over the scale line), Prime Video menu, Progressive (floating phone button), Target, Temu.
- **Didn't repeat:** HuffPost, Shein, US Bank.
- **Aura's, fixed above:** Zoom's menu, Stanford's flick. **Detector miss, fixed:** MSN.

**Readability went up on 9 sites against S21's sweep** (a day apart, live pages). Rerun with theming off, then S21 and S22 side by side the same hour:
- **The site's own:** Ulta (35 low-contrast with theming off, 20 with Aura), Steam (off 9, on 7).
- **Not S22's:** Aldi better (icons 22 → 11 dark), Lichess even, Amtrak's total even (18 → 17 dark: low-contrast text became control text). Coinbase dark: S21's run didn't reach search or the menu, where all of S22's 10 are; in light, where both did, 0 = 0. Newegg: the counts follow its rotating rails (dark load +16 on the header's gradient, light load 6 → 0). Prime Video light: S22's run read more search results (15 vs 10).
- **Left for S23:** Coinbase's icon-font glyphs (private-use characters) stay near-black in the dark menu on both engines (SWP-2 family).

**Rules bent:**
- `SITE_FIXES` sofi.com (SOFI-1): keeps the hero box's turquoise; general fix impossible without reading cross-origin pixels.
- P-2 makes heavy pages finish their full pass sooner, which puts it in windows S21 never reached (CNN's Aura time 2.9 → 6.1 s per load, after-flick frames worse).

**Not fixed (S23):**
1. **CNN's meaning chunk** (`settleMeaningFills` on a 40-candidate chunk, ~1.3 s, intermittent; S21 stalls the same way in `nearestScreenFirst`).
2. **Long tasks before first paint** (NFL, Rotten Tomatoes, Airbnb, YouTube: 63–171 ms at 4x) and **typing tasks over 16 ms** on the hydration fixture (48–55 ms in the first 4 s).
3. **SWP-3** bright slabs, **SWP-4** (other than Fandom), **SWP-8** meaning fills: not worked on. **SWP-2 / SWP-5:** only the first-screen part (P-2); Coinbase's icon-font glyphs.
4. **SoFi leftovers:** dark "Terms and conditions" link stays link blue on turquoise; light "View your rate" blue on navy, 3.3:1 (SWP-5).
5. **Intermittent menus** seen during triage, not reproduced on reruns: NBC News, Archive.org (the page shows for ~0.25 s while its menu opens).
6. **Harness:** `color-mix()` stops in the readability detector (weather.gov); single sweep loads stay noisy, so every flag needs a rerun before triage.

### Session 21 (Dec 16–17): PERF-2 performance pass (committed as Session 21a), then the site sweep. Baseline `a954055` (S20; worktree `../Aura-s20`)
**Start:** the Dec 16 notes committed (`83fba53`, docs only). S20's two unfinished A/B rounds were run and added to the S20 section (typing even; fast scroll 0 unthemed frames on both). `../Aura-s19` removed, `../Aura-s20` created at `a954055`.

#### PERF-2: method
- **Engine:** Playwright WebKit launches outside the sandbox too, but `newPage` still hangs: everything is Chromium 1243, iPhone 15 Pro profile, dark scheme, P3, **4x CPU**, 3 interleaved rounds per engine (Aura off / S20 / S21), medians below.
- **Tool** (scratch `perf.js`): load = warm (theme cache hit: a repeat visit) and cold, first contentful paint, load event, main-thread lag (a 25 ms ping: what a first tap waits for), Aura's tasks and steps, and a Chromium trace (style and layout totals, the recalcs forced inside Aura's tasks and the Aura line that forced them, a before-FCP breakdown). Scroll = S20's method, starting 2 s after load (20 px a frame for 4 s, a flick of 3 screens per 150 ms for 1 s, 2 s after). Typing = tap the field when it shows, 5 keys at 120 ms, a 1.5 s pause, 20 keys; keydown → next frame.
- **Pages:** Amazon search and product (snapshots), Amazon home (live), Reddit post (snapshot; live Reddit is blocked), Google AI Mode and AI Overview fixtures (live Google answers Playwright with its captcha), YouTube mobile search results (signed-out home is nearly empty), CNN, Airbnb. Walmart's bot wall let only some loads through (S20 FCP 744 → 778 ms vs off, scroll even; not in the S21 rounds). Reddit typing = the hydration fixture (the snapshot's composer needs a login).
- **What the harness got wrong:** (1) it **misses** work: the cold-load theme apply runs after the storage `await` (outside the timed wrappers), and script compile happens before any Aura code runs; the trace covers both. (2) it **inflates** work: the probe's mutation hook (`isOwnRecord` over ~20 sets per record, ~300 ms per Amazon load) and the per-step timers (`String(fn)` per call) don't exist on the phone (Release stubs `auraDebug.js`, so `DBG` is null). Absolute Aura-vs-off numbers come from a lean mode (no hook, unpatched content.js) where it matters; A/B numbers compare like with like.

#### PERF-2: top costs per phase (S20, ranked by measured time)
**Load**
1. **First paint later with Aura on** (warm loads): Amazon search +12 %, Reddit +18 %, AI Mode fixture 64 → 132 ms; live pages too noisy to rank (off ranges overlap). Before-FCP trace: the parser starts ~90–125 ms later with Aura on, because **745 KB of content scripts are compiled first** (a comments-and-whitespace-only terser copy recovers about half: Amazon search FCP off 728 / S20 804 / minified 764 ms; AI Mode 72 / 140 / 116); then the first pass slice (~45 ms at 4x) lands just before the first paint. Aura's own tasks before FCP: 20–60 ms, longest 19–63 ms (YouTube 87).
2. **Style recalcs forced inside Aura's tasks:** CNN 2.8 s per load (2.3 s from one line: the observer's small-batch path reading a rect in the callback, 18 callbacks; total style 6.1 s with Aura vs 2.6 s off), Airbnb 1.0 s, Amazon product 0.9 s, Amazon search 0.6 s.
3. **Unsliced steps (the longest tasks):** `restoreAuthoredChromeOpacity` 403–717 ms (a CSSOM scan of up to 15,000 rules, then one query of 300 joined selectors over 11k elements), the parser's last chunk in the observer 426–610 ms (that's the browser's own post-parse recalc, paid by whoever reads first), Reddit's meaning step (`nearestScreenFirst` + `settleMeaningFills`) 456 ms, `settlePseudoMasks` 260–450 ms.
4. **Per-element totals:** `visitShellElement` 0.3–1.5 s per load; `visitPseudoBgElement` up to 1.3–1.9 s on CNN (it rewrote the whole pseudo-rule sheet per match, and the next element's read paid a full recalc).

**Scroll** (from 2 s after load): the unsliced steps landing in the window (Amazon 721 ms → 65 dropped frames; Reddit 447 ms → 43), and the observer and pass work on live pages that keep loading (CNN 42 ms frames vs 18 off).

**Typing:** latency within a frame of Aura off on both pages (AI Mode equal; hydration first 5 keys 61–70 vs 70 mean). Aura tasks over 16 ms while typing: AI Mode 0; **hydration 7–8 per run (longest 32–36 ms)**: single pass steps (`settleButtons` on one shadow root, 27–41 ms; `evaluateAuthoredLayer` 13–27 ms) that a 3 ms typing slice can't split.

#### PERF-2: fixes kept (general)
| Fix | Cost it removes | Change | Before → after (S20 → S21, 4x, medians) |
|---|---|---|---|
| 1. `!important` background scan and query | Load 3, scroll stalls | The scan reads `background-color`'s priority first (an important shorthand marks the longhand important), the values and selector only for the few left: identical selectors on every snapshot, 157 → 14 ms at 1x on Amazon, 164 → 26 on GitHub. The query runs as pass steps of selector chunks (size from the page's element count), matches put back in document order. | Amazon search: longest task 706 → 454 ms (717 → 435 cold), Aura 3.2 → 2.9 s; scroll 23 → 19 ms a frame, dropped 65 → 25, longest task in the window 721 → 147. The step: 726 → 75–81 ms. |
| 2. Observer fast paths on heavy pages | Load 2 | A callback whose fast paths take over 12 ms marks the page heavy for 10 s: the records are collected and the same fast paths run once per animation frame, before it paints (the read is then the frame's own recalc). In that frame every text batch takes the budgeted, on-screen-first path, and a big one is decided at once. Light pages keep deciding in the callback. | CNN: Aura 4.3 → 3.2 s, style forced in Aura 2.8 → 2.2 s, lag p95 3.4 → 2.6 s, scroll 42 → 29 ms a frame (dropped 172 → 105), flick 34 → 22 ms. Amazon home: lag p95 490 → 258 ms, style in Aura 531 → 376. YouTube: Aura before FCP, longest 87 → 54 ms. |
| 3. Pseudo-background rules | Load 4 | Queued and written once per pass slice (a new `sliceEnd` hook in `runSteps`) and when the step ends, not once per matched element. | The step: Amazon search 353–361 → 61–80 ms, Amazon product 504–583 → 170–172, CNN 1.5–1.9 s → 0.2 s. |

**Dropped (measured, not better):** deciding the parser's last chunk on the frame path instead of in the observer (the DOMContentLoaded pass then paid the same recalc: 452–513 + 113–141 ms became 74 + 530–586); a class-index prefilter for the selector query (identical results, but 27 → 52 ms on GitHub and 4 → 110 on Wikipedia); larger query chunks (Amazon dark readable 2.1 → 3.1 s). Wrong leads disproved first: link counting in that step (4 ms of its 700), invalid selectors in the joined query (none).

#### PERF-2: results (Aura off / S20 / S21, 4x CPU, medians of 3; S21 here is 21a before the last heavy-frame refinement, which only changes heavy pages' frames)
| Page | Phase | n | FCP ms | Load event ms | Main-thread lag p95 ms | Aura ms | Longest Aura task ms | Aura before FCP (longest) ms | Style ms in Aura tasks |
|---|---|---|---|---|---|---|---|---|---|
| Airbnb (live) | load | 3/3/3 | 696 / 564 / 728 | 1818 / 3026 / 2802 | 210 / 323 / 304 | 0 / 3010 / 3039 | 0 / 282 / 211 | 0 / 63 / 61 | 0 / 978 / 1018 |
| Amazon home (live) | load | 2/3/3 | 408 / 388 / 500 | 4493 / 6675 / 5208 | 263 / 490 / 258 | 0 / 2592 / 2429 | 0 / 149 / 141 | 0 / 19 / 22 | 0 / 531 / 376 |
| Amazon product (snapshot) | load | 3/3/3 | 668 / 628 / 632 | 2037 / 3056 / 3023 | 64 / 100 / 98 | 0 / 1898 / 1669 | 0 / 426 / 443 | 0 / 42 / 41 | 0 / 866 / 566 |
| Amazon search (snapshot) | load | 3/3/3 | 756 / 848 / 832 | 2138 / 2803 / 2711 | 21 / 129 / 71 | 0 / 3245 / 2881 | 0 / 706 / 454 | 0 / 44 / 49 | 0 / 619 / 444 |
| Amazon search (snapshot) | load cold | 3/3/3 | 1020 / 1300 / 1224 | 2709 / 3367 / 3329 | 22 / 186 / 160 | 0 / 3617 / 3056 | 0 / 717 / 435 | 0 / 18 / 12 | 0 / 671 / 495 |
| CNN (live) | load | 3/3/3 | 1188 / 1304 / 1352 | 6402 / 13245 / 12848 | 4253 / 3426 / 2576 | 0 / 4319 / 3228 | 0 / 356 / 267 | 0 / 32 / 25 | 0 / 2781 / 2234 |
| Google AI Mode (fixture) | load | 3/3/3 | 64 / 132 / 136 | 46 / 112 / 110 | 1 / 12 / 8 | 0 / 1024 / 985 | 0 / 23 / 24 | 0 / 23 / 24 | 0 / 58 / 53 |
| Reddit post (snapshot) | load | 3/3/3 | 1064 / 1256 / 1252 | 3248 / 4283 / 4281 | 34 / 91 / 87 | 0 / 3873 / 3972 | 0 / 456 / 454 | 0 / 23 / 45 | 0 / 517 / 692 |
| YouTube search (live) | load | 3/3/3 | 3208 / 3504 / 3596 | 1637 / 1958 / 1952 | 185 / 379 / 263 | 0 / 1655 / 1419 | 0 / 169 / 154 | 0 / 87 / 54 | 0 / 265 / 185 |

| Page | n | Normal: frame ms (dropped) | Normal: longest Aura task | Flick: frame ms (dropped) | After the flick: frame ms (dropped) |
|---|---|---|---|---|---|
| Airbnb (live) | 3/3/3 | 84 (198) / 101 (220) / 89 (205) | 0 / 210 / 334 | 87 (66) / 135 (71) / 269 (91) | 26 (44) / 91 (100) / 70 (86) |
| Amazon home (live) | 3/3/3 | 94 (211) / 164 (266) / 158 (240) | 0 / 90 / 94 | 37 (50) / 148 (71) / 118 (97) | 66 (89) / 70 (92) / 136 (104) |
| Amazon search (snapshot) | 3/3/3 | 17 (0) / 23 (65) / 19 (25) | 0 / 721 / 147 | 17 (0) / 24 (19) / 22 (16) | 17 (0) / 18 (6) / 17 (5) |
| CNN (live) | 3/3/3 | 18 (18) / 42 (172) / 29 (105) | 0 / 353 / 249 | 18 (5) / 34 (33) / 22 (17) | 18 (10) / 24 (34) / 27 (51) |
| Reddit post (snapshot) | 3/3/3 | 17 (0) / 20 (43) / 20 (43) | 0 / 447 / 438 | 17 (0) / 17 (0) / 17 (0) | 17 (0) / 17 (0) / 17 (0) |
| YouTube search (live) | 3/3/3 | 18 (20) / 23 (70) / 26 (84) | 0 / 128 / 118 | 21 (12) / 35 (53) / 28 (31) | 29 (51) / 67 (85) / 139 (103) |

| Page | n | First 5 keys: mean / max ms | Later keys: mean / p95 ms | Aura tasks > 16 ms while typing | Longest Aura task while typing |
|---|---|---|---|---|---|
| Google AI Mode (fixture) | 3/3/3 | 20 / 23 / 18 ; 23 / 27 / 22 | 20 / 20 / 20 ; 25 / 24 / 46 | 0 / 0 / 0 | 0 / 14 / 14 |
| Reddit-shaped hydration (fixture) | 3/3/3 | 70 / 61 / 69 ; 88 / 93 / 93 | 49 / 48 / 48 ; 60 / 57 / 60 | 0 / 8 / 7 | 0 / 32 / 36 |

Airbnb and YouTube scroll after the last refinement (3 more rounds, off / S20 / S21): Airbnb normal 82 / 93 / 102 ms, flick 126 / 112 / 145, after 80 / 91 / 80; YouTube normal 18 / 25 / 25, flick 28 / 32 / 26, after 21 / 35 / 161. **Live after-flick windows don't separate engines:** the same YouTube window was 27–106 ms on S20, 63–183 on S21 and 39–195 on S21 with heavy mode switched off, so it isn't heavy mode; Airbnb's off arm alone spans 43–174 ms in the flick.

**Against the goals:**
- **Load within ~5 % of Aura off: not met.** First paint is +10 to +18 % on the snapshots and 2x on the tiny AI Mode fixture. Most of that is fixed per-page cost: script compile (half recoverable by minifying the Release build, which needs a build phase in project.pbxproj: your call, see S23) and the first pass slice before first paint. No Aura task over 50 ms before first paint: met on 7 of 9 pages; Airbnb 61–63 ms and YouTube 54 ms (S20 87) are the exceptions.
- **Scroll at least S20's:** better on Amazon search and CNN, equal on Reddit, live pages noise-bound. Within ~10 % of off: Amazon search normal scroll 19 vs 17 ms (+12 %), flick 22 vs 17; Reddit 20 vs 17 while the pass runs, 17 = 17 in the flick and after.
- **Typing within a frame of off:** met. **No Aura task over 16 ms while typing:** met on AI Mode, **not on the hydration fixture** (7–8 per run, up to 36 ms; same as S20).

#### Checkpoint A/B vs S20 (Chromium 1243, dark scheme; the Mac's load average was 3–13 from background services)
- **Fixtures** (all 55, dark + light, visual): layout Δ 0 everywhere. Low-contrast text 12 = 12, text over text 8 = 8, control text 19 = 19, icons 0 = 0, slabs 0 = 0. Fixture checks identical except infinite-scroll's LT-1 below-the-fold row 2 → 3 (a row that moves both ways between reruns; rerun below).
- **Paint diffs, all explained:** hydration light (60 of 7,412: button shades flipping both ways; S21 against itself 24); Wordle (1, the toast mid-fade, as in S20); photo-pill and meaning-colors (the +5 s dump lands on either side of the fixture's scripted insert, 93 vs 446 elements; their later dumps: 0 diffs).
- **After the heavy-frame refinements**, the 12 fixtures where heavy mode can trigger (hydration, infinite-scroll, photo-pill, late-text, reddit-late, games-drawer, typing-popups, deal-badge, google-aio-photo, walmart-menu, amazon-menu, chatgpt-phone), at 4x, dark + light: layout Δ 0, readability 0 = 0, fixture checks identical (GG-1 light 3 → 2). Unthemed-ms rows move a few ms both ways (hydration dark 10 → 16, games-drawer light 0 → 6; aio-photo 3 / 2 → 0, deal-badge 2 / 6 → 0). late-text dark: 696 of 4,696 elements differ at the +5 s dump, all **off-screen** rows still in the site's color (settled 6.4 → 7.6 s): on a heavy page, inserted text off screen now goes to the slice queue as big batches always did; on screen 0 low frames on both. Hydration's dump isn't comparable at 4x (its DOM size differs run to run).
- **Late inserts** (infinite-scroll, fast-scroll mode, 3 rounds): the first S21 build put a big batch one frame late on a heavy page (1 insert low in its first frame); fixed (a big batch in the heavy frame is decided at once): S21 0 low frames on screen in 3 of 3 rounds (S20 0, 0, 1).
- **Readable first screen** (5 gate snapshots + Reddit post, 4x): Target, Best Buy, Wikipedia, Reddit even; Amazon product dark 790 / 3148 → 775 / 2859 ms; Amazon search light even (S20 1513–1808, S21 1551–1796 ms over 5 rounds). Amazon search dark looked slower in the first rounds; over 7 interleaved rounds the medians are **equal (S20 2123, S21 2131 ms)**; S21's two high values (3080, 4626) came with load spikes (that run's FCP was 2.4 s). The readable figure there is the last low sample before a ~1 s block with no frames on both engines.
- **Typing round** (2 rounds each order): even. First-4-s p95 hydration 32–33 vs 30–31 ms, AI Mode 22–24 vs 22–24; no key over 100 ms.
- **Fast scroll** (4x): Reddit post and infinite-scroll 0 unthemed frames on both. Amazon search over 6 rounds: S21 6–7 unthemed frames, 0 after the flick (one early round 38 / 13 at a load spike, not seen in the next 4), S20 6–8 / 0.
- **Load metrics:** the table above.

**Rules bent (heavy pages only; light pages unchanged):**
- Theme-first by one frame for a node that a heavy page inserts from its own animation-frame callback (it runs after Aura's). Everything else a heavy page inserts is decided before the frame that shows it.
- Inserted text **off screen** on a heavy page is decided by the slice queue, as big batches always were, not all at once in the callback (late-text at 4x: settled 6.4 → 7.6 s; nothing on screen changed). The scroll-ahead step decides it as it comes on screen.

**Not fixed, ranked for S22 (measured costs left):**
1. **Script compile before the page parses** (~35–40 ms per page and per iframe at 4x; all_frames compiles the engine in every iframe before the ad-frame bail-out): minify the Release build (a build phase like "Stub auraDebug.js": needs project.pbxproj, so S23 and your call).
2. **The first pass slice before first paint** (~45 ms at 4x): theme-first trade, not changed.
3. **Unsliced steps left:** the meaning step on Reddit (456 ms; one decision per component and state, so it can't simply be split), `settlePseudoMasks` (260–450 ms), `reopaqueTopChrome` (148–162 ms), the first-screen grid at DOMContentLoaded (100–120 ms).
4. **Typing on hydration-heavy pages:** pass steps of 27–41 ms (`settleButtons` per shadow root, its probe recalc) inside 3 ms typing slices.
5. **Per-element totals:** `visitShellElement` (0.3–1.5 s per load; it also visits the first 4,000 elements twice per pass), `visitPseudoBgElement` reads.

#### Site sweep (Session 21): results
**Corpus:** 330 sites (the S17 corpus plus about 220 more: search and AI chat, social, video and streaming, news, sports, weather, maps and travel, shopping and grocery, reference and health, recipes, finance and bank landing pages, webmail landing pages, docs and productivity, forums and blogs, gov and edu, games, and the TEST_SITES domains). **274 reached, 56 walled** (bot walls on big retailers and travel sites, login walls on X, error pages; listed in TEST_SITES). Per site and preset (dark, light): load, scroll, a fast flick, search with 3 letters, the ☰ menu, popups read only; Playwright Chromium, iPhone 15 Pro, the content blocker emulated, signed out, view only (a new `AURA_SWEEP` mode: no select fields, no accordions, no Escape key). Performance columns at 1x with 3 sites in parallel. Aura off on 100 sites (every 5th, the top 10 % by Aura time or longest task, the 25 worst for theming). Full table: TEST_SITES "Site sweep (Session 21)".

**Totals** (summed over states; dark / light): text over text 78 / 73, text < 3:1 611 / 454, control text < 4.5:1 648 / 519, icons < 3:1 420 / 264, bright slabs 87 / 0, meaning fills lost 249 / 334, **layout Δ 3 / 3 (one site, Steam)**. Against theming off on the sample: first paint +23 % median (p90 +132 %), normal-scroll frame time +15 % median (p90 +446 %), flick +6 % (p90 +264 %); the sample leans to the heaviest sites on purpose.

**Detector notes:** weather.gov's 231 findings are a false positive (the detector can't resolve `color-mix()` gradient stops, so it measured the text against the raw light texture under Aura's 62 % scrim; screenshot pixels: white on rgb(114, 114, 115), 4.8:1). "States collapsed" (≈1,700 per preset) wasn't validated and isn't used below.

**Theming clusters for S22, ranked (sites × severity; "Aura-caused" = sampled sites where the same element was fine with theming off):**
1. **SWP-1 Text over text (see-through layers):** 18 sites dark, 16 light; **Aura-caused on all 19 sampled**. Apple Music (the open menu over the page heading; editorial card links), SoFi (menu over the hero photo), Pluto TV (mini-player bar over the footer), Home Depot, AP News (footer over an image), Archive.org, Notion, Shein, Stanford, Tumblr, Kayak, Booking, Le Monde, Progressive, OpenStreetMap, Prime Video, Temu, Time. Engine; the subtypes (open menu panels, fixed bottom bars, card overlay links) still need their causes traced.
2. **SWP-2 Icons in the site's color on the opposite theme:** black on dark 42 sites (16 of 20 Aura-caused), white on light 30 (11 of 16), dark-colored on dark 13. **Cause read on CNN and Al Jazeera:** the icon step is the pass's last step, and on heavy pages the full pass runs 9–15 s or never finishes (same on S20), so the step never runs (CNN's ☰ still `#0c0c0c` at 20 s). Also icons that aren't SVG (Airbnb's half-black spans, Fandom's buttons). Engine: decide on-screen icons in the first-screen steps and added batches.
3. **SWP-3 Bright slabs on dark:** 29 sites, 11 of 14 Aura-caused (Airbnb, Amtrak, Apple Maps, Archive.org, Asana, BBC Good Food, BuzzFeed, Calendly, CrazyGames, DeepL, dev.to, Dictionary, Geico, NBC's ☰, Target's "Ask AI" fill layer).
4. **SWP-4 Text and its fill out of step:** theme text on a fill that stayed light (dark: 17 sites, 8 of 9: Airbnb's "Where?" search panel, IKEA's search "Close", Target, Harvard, Vanguard); the site's white label on a stripped dark button (light: 20 sites, 10 of 11: Apple Music "PLAY"); site-dark text left on the dark theme (15 sites, 8 of 8: Fandom's nav and community bar, still wrong after S20's pass finished, so a second cause).
5. **SWP-5 Links styled as buttons:** the theme link color on the button's own colored fill (light: 17 sites, 7 of 8, e.g. Amazon "Sign in securely" `#006be0` on yellow, 3.6:1; dark: 18). Lichess read: right a few seconds later, once the pass reaches the button: the pass-order cause of SWP-2.
6. **SWP-6 Muted control text on dark:** 20 sites at 3–4.5:1, 5 of 10 Aura-caused (the site's gray, 5:1 on white, kept on the dark theme: Airbnb `#6c6c6c` 3.24, CNN 3.34). On light the same pattern is the sites' own (0 of 6). Engine: lift control text below 4.5:1 on the theme, as links and status text already are.
7. **SWP-7 Layout Δ (Steam store, both presets):** Aura's `backdrop-filter: none` on layout tags removes the containing block of a fixed descendant (the frosted header's search-suggestions box), which jumps 62 px to the top of the screen. One site of 274, but a general mechanism. Engine: strip `backdrop-filter` per element and keep a containing block where the site had one (a universal `blur(0)` would add containing blocks the site doesn't have).
8. **SWP-8 Meaning fills lost:** Bluesky (71 light, 12 dark), Dictionary.com (42 / 39), FullCalendar (30 / 30), Urban Plates (10 / 10), Twitch. Per site first; an engine fix if two share a cause.
9. **Harness:** resolve `color-mix()` stops in the readability detector (or sample pixels); validate "states collapsed" before using it.

**Performance clusters for S22, ranked by measured time:**
1. **P-1 Viewport reads in per-element loops:** `passViewport()` reads `visualViewport.height` inside first-screen loops between writes, forcing a recalc each time: NFL 0.70 s over 45 calls, Rotten Tomatoes 3.0 s over 15 (part of a 5.1 s DOMContentLoaded task), CNN 0.4–0.7 s, NPR 0.1 s, ChatGPT 0.17 s (1x). Engine: cache the viewport per pass, refreshed on window and visualViewport resize. Small and general; first on S22's list.
2. **P-2 Passes that never finish on heavy pages:** CNN, Al Jazeera, Fandom: a full pass starts at 4–9 s and is still running 5+ s later; its last steps (text contrast, icons) starve. Cause of SWP-2 and SWP-5.
3. **P-3 Unsliced steps left:** the meaning step (Reddit 456 ms at 4x; NPR 158 and Wikipedia's portal 145 at 1x), `settlePseudoMasks` (260–450 ms at 4x), `reopaqueTopChrome` (148–162), `restoreAuthoredChromeOpacity`'s remaining cost (ChatGPT 231, NPR 110 at 1x), the first-screen grid at DOMContentLoaded (NFL 202 ms, Rotten Tomatoes 1,957 at 1x).
4. **P-4 Script compile before parsing (Load-7):** minify the Release build (S23, needs project.pbxproj; your call).
5. **Outliers to break down first** (longest Aura task at load, 1x): ChatGPT 1,375 ms, Epicurious 1,354, WebMD 1,265, CBS Sports 1,195, NFL 985, Rotten Tomatoes 801, Apple Music 798, Paramount+ 766, AP News 680, Fox News 643, The Verge 629. Worst scroll against theming off: NFL 19 → 779 ms a frame, Wikipedia portal 17 → 621, NPR 17 → 611, MacRumors 18 → 467, ESPN 22 → 288.

**Fixed in S21 from the sweep:** none (all are S22's; none was small, general and clearly safe enough: the backdrop-filter one needs per-element work).

### Session 20 (Dec 15): AMZ-9 deal badges, AMZ-8 "More like this" pill, SCR-2 appended cards, PERF-1 scroll smoothness. Baseline `3b77ea4` (S19; worktree `../Aura-s19`)
**Reads (view only):** Amazon was read live in Playwright Chromium 1243, iPhone 15 Pro profile, dark scheme, P3, signed out: the home page (deal cards), and the search "baseball cap" (grid view, scrolled to the end until Amazon appended its next results). No sign-in or forms, no popups touched. Amazon often answered "Sorry! Something went wrong!"; those loads were retried after 20 s. The screenshots' pixels were sampled (canvas in headless Chromium) to read the phone's actual colors.

| Finding | Cause | Fix | Result |
|---|---|---|---|
| AMZ-9 deal badges (Amazon home) | **Two causes.** (1) The tile's text column (`_bnBhY_asin-metadata`) has `mix-blend-mode: multiply` over a `#f7f7f7` tile (`var(--aok-sfs-color-page-secondary-normal-bg)`) that Aura strips. On a dark page everything in the column multiplies into the page. `#CC0C39 × #0B1A2A` = 9,1,9 and white × navy = navy, exactly IMG_0957's pixels. `visitBlendElement` neutralized darkening blends only on boxes holding media. (2) The label's inline `#CC0C39` (its white fill stripped) is 3.1:1 on the navy preset. That's over the 3:1 gate, so the status lift never ran. Computed styles reported red on white throughout, so neither the harness detectors nor S19 saw it. | **General.** (1) On dark themes a darkening blend (multiply, darken, color-burn) is also neutral on a box with text, as well as one with media. A box with neither (a tint layer over a photo) keeps its blend. (2) Status red or green text that clears 3:1 but not 4.5:1 is lifted to 4.5:1 with its hue kept. A colored span inside a card link counts as status text; only the link's own color doesn't (`isStatusPlainText`). | New `fixture-deal-badge` (from the live DOM; blend-composited checks): S19 dark 8 / 8 / 8 (badge text, badge not red, label) → 0 / 0 / 0, purple and light 0. Without the lift, the label fails 8 / 8 on purple. Live after (aurora preset): red badges with white text, red label that reads. |
| AMZ-8 "More like this" pill (search grid) | **Not phone-only; found live.** The pill (`div.mlt-icon-container`, role=button, a white 32 px circle) holds Amazon's `<noscript>` image fallback. With scripts on, that's raw text, so `textContent` was 127 characters and the pill never counted as an icon control (≤ 16). The sheet stripped its fill: see-through. IMG_0955/0956 show the pill exactly the color of what's behind it (the unloaded photo slot, then the photo). Only the backstop sweep or a slow pass painted some. In the cards Amazon appends at the end, 93 of 93 pills were still see-through 18 s later. Also, when a pill a pass had painted expanded to 119 × 32, the next pass no longer saw an icon's shape and released it. S19's fixture came from the snapshot (scripts stripped, so no `<noscript>`) and never loaded an appended batch. | **General.** (1) Text is measured without noscript, script, style or template content (`H.shownText`). (2) Added batches decide their icon controls in the batch's frame, before its text (`brightAdded`; candidates by markup, read before any writes). (3) A decided icon control stays one while it stays positioned and visible; its own paint still decides. | `fixture-photo-pill` rebuilt (live markup with `<noscript>`, a re-render after the expand, a 32-card batch appended at the end while idle, a see-through check). S19 dark: 61 bad frames after the expand, 6 / 6 after the append, 34 settled, 25 frames with an expanded pill see-through → all 0 (dark, light, purple, and under the Safari computed-style emulation). Live after: appended pills painted 22 at insert, 52 of 58 by 5 s (the rest sit in `display:none` columns). |
| SCR-2 cards appended at the end | **Verified.** Amazon appends after the scroll has stopped, so S19's scroll-ahead never ran. The batch's own frame (`decideAddedBatch`) spent its 12 ms on near and below-screen nodes, card wrappers included, before any on-screen text. On-screen text then waited in the slice queue behind the pass. Also, Amazon's struck list price (the visible `aria-hidden` "$14.99" beside its `a-offscreen` copy at opacity 0) was skipped as a "stacked duplicate label". | **General.** (1) An added batch decides what's on screen first, in its frame: surfaces and icon controls, then text, with the scroll frame's budget. (2) On- and near-screen leftovers go on in the next frames (`pullAddedOnScreen`, by tier: each tier's surfaces, then its text), scrolling or not. The hit-test search for unreached text still runs only for scrolls. (3) A same-text sibling that is a screen-reader copy (opacity 0 or ≤ 1 px) doesn't make the visible copy a stacked label. | `fixture-infinite-scroll` new idle batch F (end of page, 600 ms after the scroll, in view), 4x CPU: S19 0–6 frames with low text on screen, S20 0 (8 runs). Batch F readable in 1.1–1.2 s (S19 1.0–1.5 s). Amazon search snapshot, idle append of 16 cloned cards at 4x, interleaved: **S19 10 of 10 sampled frames with site-colored text (1–18 elements), readable in 2.1–3.8 s; S20 0 frames in 7 of 8 runs**, readable in 0.9–1.2 s. One S20 run had 7 elements for all 10 frames (not explained; not seen again in 7 runs). |
| PERF-1 smoothness | **Measured first** (scratch perf.js: snapshot offline at 4x CPU; normal scroll 20 px a frame for 4 s, then a flick of 3 screens per 150 ms for 1 s and 2 s idle; rAF gaps, longtask observer, Aura tasks and steps). Amazon search: Aura off 16.7 ms a frame, 0–2 dropped. S19: 23.2–23.5 ms, 67–70 dropped; Aura took 2.4 s of the 4 s. Top costs: (1) scroll frames re-hit-testing the grid, ~1.0 s (148 of 184 frames found nothing new; ~1 ms a point); (2) the pass's back-to-back 8 ms slices between frames, ~1.1 s; (3) the text decisions themselves, ~0.4 s. Reddit post snapshot: no drops on any engine (Aura 0.2 s). No Aura task over 50 ms on S19 either; long frames came from total load, not single tasks. | (1) Cards the scroll step has walked are remembered (last 80, this pass), and grid points inside them aren't hit-tested again. (2) While the page scrolls (an event in the last 150 ms), the pass yields as it does to typing: 3 ms slices, 16 ms apart. The scroll step and the added-batch frames cover the screen meanwhile. Found on the way: reading the icon test after the light-surface writes forced a layout per positioned node (4x cost in the added path); fixed by reading first. | Amazon, 2 rounds interleaved: normal scroll **17.8–18.3 ms a frame (+7–10 % over Aura off), 15–21 dropped** (S19 23.2–23.5 ms, 67–70); flick 17.9–18.0 ms (S19 18.3–18.6). Aura in the normal window 2.4 → 1.4 s; scroll step 1.25 → 0.45 s. Aura tasks over 50 ms in the scroll windows: 1 (68 ms, one flick window) across 7 runs; otherwise ≤ 47 ms. SCR-1 fast-scroll mode not worse (unthemed frames 6–7 vs 8, low points 40–53 vs 45–53, 0 after the flick). |

**The 24 ms scroll budget (an S19 rule bend): kept.** On the Amazon snapshot at 4x, 6 of ~230 scroll-frame tasks in a normal scroll reach past 24 ms (max 28–30); in a flick, 6–7 frames a second use it (max 30–33), and those are the frames that decide the cards coming on screen. Mean frame time is within 10 % of Aura off with it. Lowering it would trade on-screen text for frame time the numbers don't need.

**A/B vs S19** (Chromium 1243, iPhone profile, dark scheme; the Mac's load average was 4–17 during it):
- **Fixtures:** all 56, dark + light, visual.
  - Layout Δ 0 everywhere.
  - Fixture checks identical except the target ones, all fixed: AMZ-8 61 / 6 / 34 / 25 → 0, AMZ-9 8 / 8 / 8 → 0, and infinite-scroll's LT-1 rows, which move both ways between interleaved reruns of either engine (on-screen 0–2, below-the-fold 5–9).
  - Low-contrast text 12 = 12, text over text 8 = 8, control text 19 = 19, icons 0 = 0, slabs 0 = 0.
  - Aura load ms 15.9 → 16.7 s. The largest per-fixture rises (games-drawer, readability, meaning-colors, light) were a load spike: interleaved reruns put S20 in S19's range (top task 21–45 ms vs 25–98 ms).
- **Paint diffs, all explained:**
  - deal-badge: blend neutral on the text column; the label goes from the theme link blue (S19 treated it as link text) to Amazon's red lifted to 4.5:1.
  - photo-pill: pills painted (clear → overlay).
  - Wordle toast caught mid-fade.
  - hydration: noise (6 / 78 elements; S20 vs itself 18, S19 vs itself 38–64).
- **Readable first screen** (5 gate snapshots + Reddit post, 4x, 2 rounds): Amazon search dark 1.7 / 1.6 s → 4.8 / 1.8 s (the 4.8 s round ran at load 17); light 3.7 / 2.9 s → 2.5 / 1.7 s. Amazon product dark 0 / 3.6 s → 2.5 / 3.8 s; light 0.7 → 0.6–0.7 s. Target, Best Buy, Wikipedia, Reddit unchanged. Inconclusive under that load, not worse in the rounds run at normal load.
- **Paint diffs after scrolling** (Amazon pages, dark): Amazon text still in the site's color in the dump taken 800 ms after the harness scroll: the pass now yields during the scroll, so text it hadn't reached waits a bit longer. It isn't on screen, as far as the per-frame screen grid shows: the fast-scroll mode (the grid read every frame through a 3 s flick and 2 s settle) is equal or better: Amazon product unthemed frames 7–8 (S19) / 7 (no yield) / 6–7 (S20), low points 12–13 / 12 / 12; Amazon search 8 / 6–7 / 6, low points 51–54 / 40–53 / 40; 0 after the flick on all. Best Buy's 171-element scrolled diff in the first round was the load spike (1 element in a rerun).
- **Not finished in S20:** the typing round and the interleaved fast-scroll round on Reddit / infinite-scroll were stopped by a disk watchdog (the Mac's free space fell to 32 MB while macOS added swap). Typing paths are unchanged: every new path is gated off while typing. Fast scroll on Amazon was run 6 times in the session (above and in PERF-1).
- **Finished at the start of S21 (Dec 16), S20 vs S19, Chromium 1243, interleaved:**
  - **Typing round** (the 3 fixtures with a typing target, purple, dark scheme, 2 rounds in each order). First-4-s p50 / p95: hydration S20 23 / 30, 22 / 31 vs S19 24 / 31, 23 / 30; google-aimode 14 / 22, 13 / 21 vs 12 / 20, 12 / 22; google-aimode-deep 11 / 18, 13 / 20 vs 11 / 19, 12 / 21. Settled p95 within 1 ms. No key over 100 ms on either. Aura ms while typing early: hydration 530–567 vs 545–563, aimode 155–167 vs 163–182. **Even.**
  - **Fast scroll** (`AURA_HARNESS_FASTSCROLL`, dark, 4x CPU, 2 rounds): Reddit post and infinite-scroll 0 unthemed frames and 0 low points on both engines, before and after the flick. Frames in the 5 s window: infinite-scroll S20 199 / 235 vs S19 238 / 219, Reddit 94 / 98 vs 106 / 97 (run-to-run noise, both directions). Late inserts on infinite-scroll: low frames on screen S20 0 / 0 vs S19 1 / 1 (SCR-2's fix).

**Rules bent:**
- **Status text inside a card link keeps its hue** (lifted to read). Before, any status color inside a link took the theme's link color.
- **The pass slows while the page scrolls** (as for typing). Surfaces only the pass decides (buttons, meaning fills) wait for a pause in the scroll. The scroll step decides text, and added batches decide their surfaces, icon controls and text.

**Harness:** `AURA_HARNESS_SAFARI_CS=1` (Safari computed-style emulation for any run). Fixtures `fixture-deal-badge` (new), `fixture-photo-pill` (rebuilt), `fixture-infinite-scroll` (batch F, per-batch time-to-readable). Unit and source tests for `shownText`, the status lift, the blend rule, the added-batch frame path and the scroll costs. `npm run test:engine`: 368 passed.

**Skipped:** the site sweep (S21); a light-theme PERF run (same code paths); Amazon's own expansion of the pill live (Playwright never triggered it; the fixture covers the expand).

### Session 19 (Dec 14): SCR-1 fast scroll, GG-1 photo scrim, WD-6 keys fixed; AMZ-8 not reproduced off the phone. Baseline `a927b61` (S18, committed at the start; worktree `../Aura-s18`)
**Reads (view only):** Google answered Playwright with its captcha at the first search: live reads stopped there, not solved, and GG-1 was modeled from IMG_0945–0947. Amazon was read live once (Playwright iPhone 15 Pro, dark scheme, home page first), and Wordle was opened once. Wordle showed an ad interstitial ("Continue to Wordle") before the board. It's a site popup, so it was left alone until you approved tapping it. The live WD-6 run was done afterwards (see WD-6). Nothing was signed into, dismissed, accepted or submitted.

| Finding | Cause | Fix | Result (4x CPU unless noted) |
|---|---|---|---|
| SCR-1 fast scroll | On Amazon's results, a flick reached text before the pass did. The pass, in 8 ms slices, was still on its surface steps. Queued added batches kept their insert-time order. | **General.** While a pass or the added queue has work, a scroll schedules one step in the next animation frame (`scheduleScrollAhead`), never while typing, with no style read in the listener. Queued added nodes on or near the screen move to the front of their batch and are decided first: surfaces, then text, then wrappers (`pullAddedOnScreen`). Then a sparse 3 × 8 hit-test grid finds the cards on screen, and their text on the theme background is decided on-screen first (`decideScreenText`). Leftovers carry to the next frame. Budget 24 ms per scroll frame. | New harness mode `AURA_HARNESS_FASTSCROLL` (3 screens / 150 ms for 3 s, grid read after every frame). Amazon search, 2 rounds: unthemed frames 45 → 8–10 (of ~50), low-text points 246 → 51–59, unthemed after the flick 20–22 → 0. infinite-scroll fixture and Reddit post 0 → 0. Cost: +120–320 ms of Aura work over the 3 s flick, 68–73 frames vs 77–79. |
| GG-1 photo scrim | Two causes. (1) First-screen fades and the absolute band under "Show more" were decided only at the end of the walk, so Google's own `#1f1f1f` scrim and a stripped, see-through band showed first. (2) On google.com, the `[data-aura-ai-fade]` fallback was opaque only at its last pixel. It also had no probe exemption, so `settleFades` read Aura's own gradient as Google's and released it: the photo showed through the lower half and around the button. | (1) **General:** first-screen element scrims and absolute boxes over photos are decided at the start of the pass, with the first-screen text (`firstScreenContrastSteps`). Pseudo-element fades are left to the walk: their host is a button the button steps decide first, and the A/B caught 3 arrow buttons losing their shade. (2) **Google rule:** probe exemption added; the fallback is solid from 60 %. | New `fixture-google-aio-photo`: frames to 3 s with the photo or the site's color at the band or scrim end: 8 → 3 (purple), 10 → 2 (light). At 1x, 3 → 2. The frames left are before Aura's first pass. Settled 0 both. **The Google-side half is untested** (captcha), so it's on the phone check. |
| WD-6 Wordle keys | `neutralStateShade` capped shades only at the slab line (L 0.30). On purple, unused keys (`#818384`) gave the theme cream 3.5:1, so black letters were picked. | The shade is also capped where the theme text reads at 4.5:1 (mirrored on light surfaces). Order and used = absent tiles are kept, because it's one function of the same inputs. | fixture-wordle-board new WD-6 check: 14 → 0 (purple, gray, dark), light 0 → 0. Every other Wordle check is unchanged. Unused vs used contrast: purple 2.0, dark 2.0, gray 1.3 (smallest). Unit test over 5 presets. Live (signed out, guess CRANE): unused keys 4.55 (gray), 4.60 (dark), 4.63 (purple) with the theme text, lighter than used, used = absent tiles, no slabs. |
| AMZ-8 "More like this" pill | **Not reproduced.** Snapshot: all 18 rendered pills get `--aura-overlay` with cream text, which reads. Live Chromium, iPhone profile: the same. 4 fixture variants (static, late-inserted cards, half expanded, Amazon's own dark mode) all read at 4.5:1. Amazon didn't serve its own dark mode (`aok-is-mode-dark`) to Playwright. | None. `fixture-photo-pill` is kept as a guard (0 on S18 and S19). | **Phone question:** does the pill have its own white fill, or is it see-through over a white product photo (only its shadow ring showing)? IMG_0937 can't tell. A Web Inspector read of `.mlt-icon-container` (computed background) decides it. |

**A/B vs S18** (Chromium 1243, iPhone profile, dark scheme):
- **Fixtures:** all 54, purple + light, visual + typing.
  - Layout Δ 0 everywhere.
  - Fixture checks identical except WD-6 (14 → 0) and GG-1 (3 → 2).
  - Low-contrast text 12 = 12, text over text 8 = 8, control text 19 = 19, slabs 0 = 0.
  - Typing first-4-s p95: mean 31.5 → 28.3 ms.
  - Aura load ms total: 14,357 → 14,423 (+0.5 %).
- **Paint diffs, all explained:**
  - The WD-6 rule (unused keys, a meaning dot, 2 portal-dialog buttons, hydration's buttons: black text on a mid shade → theme text on a darker shade).
  - Hydration timing (S18 vs itself: 24 / 216 elements, both directions).
  - The Wordle toast caught mid-fade.
- **Readable first screen** (5 gate snapshots + Reddit post, 3 rounds): Amazon search 3.9 / 1.6 / 1.7 s → 2.5 / 1.7 / 2.1 s; Amazon product 1.6 / 3.0 / 3.5 s → 1.9 / 0.8 / 1.8 s; the others 0 → 0. Within run-to-run noise.

**Skipped (the changes can't reach them):** the full corpus and full A/B (S21); gmail-mobile on its own (it's in the fixture A/B, unchanged); light-theme fast scroll (`decideScreenText` decides only text on the theme background; same code path).

**Rules bent:**
- **The scroll frame budget is 24 ms**, over the 8 ms slice budget. During a flick, one longer frame beats a screen of the site's text.
- **GG-1 keeps a Google-specific rule** (changed, not added). The general path can't reach the marked fade while that rule paints it.

### Plan after the Dec 14 phone check (deadline Dec 18)
**Dec 14 phone check of S18:** Wordle (menu, toast, rows, keyboard, top bar), Reddit vote arrows (RD-1), Amazon first screen and the regression pass all passed. OASIS not reported yet. New findings (screenshots IMG_0934–0947, dark purple preset):
- **SCR-1 fast scroll (main):** on high-content feeds (Amazon, Reddit, any infinite feed) a fast flick leaves new content partly unthemed for ~2 s: Amazon cards themed but with the site's dark text, next cards blank; Reddit cards show the site's own near-black fill first, vote pill vs other pills disagree while catching up. Likely: `contrastAddedNodes` queue order fixed at insert time, queued nodes scroll on screen before their 8 ms slice.
- **GG-1 Google AI Overview with an image** ("dinosaurs"): 3 stages: Google's own dark band and a see-through fade, then unthemed-looking, then themed but the photo shows through the fade and the "Show more" button. Text-only overviews fine.
- **AMZ-8:** Amazon's "More like this" pill on product photos stays white but its text gets the theme's cream: unreadable.
- **WD-6:** Wordle unused keys get black letters on the mid shade (the shade is too light for the theme text).

### Session 19 scope (lean, ~2–3 h): the four findings above
Baseline commit of S18 (pbxproj left out), worktree `../Aura-s18`. SCR-1 measured first (harness fast-scroll mode, 4x CPU) then fixed generally (re-prioritize queued nodes by the current viewport on scroll, surfaces and text in the same frame); GG-1 (scrim ends opaque in the theme background from frame 1); AMZ-8 (text on a kept light fill decided against that fill); WD-6 (shade keeps the theme text at 4.5:1, order and used = absent tiles kept). Tests per fix; one targeted A/B vs S18 at the end (fixtures, the 5 readable-gate snapshots, touched sites). No full A/B or corpus.

### Session 20 scope (may run long): site sweep (superseded Dec 15: now Session 21, see "Plan after the Dec 15 phone check")
Grow the corpus from ~110 to ~300 mobile sites a typical user visits (search, social, video, news, shopping/grocery, reference, recipes, sports, weather, maps/travel, finance and bank landing pages signed out, webmail landing pages, docs/productivity, forums, gov/edu, streaming, games, plus TEST_SITES). Per site, Playwright iPhone, dark + one light preset, `--no-shots`: the corpus detectors, a scroll pass with a fast flick, the main menu / search opened view-only. Triage by cluster: an engine fix when ≥2 sites share a cause, otherwise the smallest per-site override (`SITE_FIXES`). Batches of ~50 with a status after each. Output: a covered-sites table in TEST_SITES and a 10-site phone spot check. Same safety rules as S18.

### Session 21 scope: release (superseded Dec 15: now Session 23)
Full A/B vs `b66faa4` (Session 8d), dark and light, 2+ rounds; full corpus rerun; CSP-1 full fix only if Mastodon needs it; 15-minute phone check; version bump, release notes, privacy page check (gh-pages); archive and upload (by you). Decide the carried items: A-6 CMP scroll lock, A-7 `WALK_SLICE`, A-8 `SITE_FIXES` class names, A-9 swallowed-error counter, A-10, Booking's late layer, icon fonts, the C12 bright-slab list, Amazon's off-screen badges at load. Target upload Dec 17 to leave room for one review round-trip.

### Plan after the Dec 17 phone check (upload still Dec 22)
**Dec 17 phone check of S21 (committed `cd37144`; screenshots ~/Downloads/IMG_0976–0982, a dark preset):** "Overall pretty good, close to App Store ready." Load, smoothness, typing and most of the 10 spot-check sites passed (CNN, Airbnb, Bluesky light, Steam, Rotten Tomatoes, NPR). The user's bar for release: **no smudged text and no see-through elements (menus) on any site.** These are blockers: "it would be really bad if a user visited a site and saw that." Smoothness stays a priority: as close to standard Safari as possible.

Found (my reading of the screenshots; causes unverified):
- **SM-1 Smudged text (blocker; SWP-1 on the phone).** Two copies of the same text drawn over each other, slightly offset:
  - music.apple.com (IMG_0979), editorial cards: the eyebrow "THE TENNESSEE KID", a blue copy of the link text, and the black title all overlap.
  - amctheatres.com showtimes (IMG_0982): every filter label is doubled ("AMC La Jolla 12", "Today", "All Movies", "Premium Offerings").
  - Likely shape: a copy the site keeps invisible (transparent text, a native `<select>` laid over its label, a screen-reader twin, a full-card link with hidden text) gets a visible color from Aura. The sweep found text over text on 18 sites, Aura-caused on all 19 sampled.
- **SEE-1 See-through menu (blocker).** music.apple.com ☰ (IMG_0978): the open menu's items sit directly over the page ("New" over the "New" heading, "Radio" over the card text). Likely: the menu's own fill is translucent plus `backdrop-filter`, and Aura's sheet removes `backdrop-filter` (the same rule that moves Steam's fixed box, SWP-7), so nothing covers the page.
- **TB-1 Safari toolbar takes an ad's color.** nextchessmove.com (IMG_0976 vs 0977) and minecraft.fandom.com (IMG_0981): with an ad anchored at the bottom, Safari's bottom toolbar turns white. With no ad it's dark. Safari tints the toolbar from what's fixed at the bottom edge, so the ad's container (or the frame around it) is left unthemed. The ad image itself stays as it is.
- **FAN-1** minecraft.fandom.com (IMG_0981): the top bar's "Minecraft Wiki / MINECRAFT WIKI" is dark purple on black, unreadable (SWP-4 is still there on the phone). Between the bottom "Utility / Just for You / Popular Pages" bar and the ad, the article's text shows through: check whether that's see-through or a gap in the site's layout.
- **SOFI-1** sofi.com (IMG_0980): the hero's blue fill stops in the middle of the disclaimer, so its last line sits half on black. The user isn't sure whether it's Aura's; compare with theming off. Also check that "Personal Loans" (navy on the dark card, near the toolbar) reads, and whether the floating shield badge over "Check out…" is the site's own.
- **AMZ-10 Amazon flash.** New content still flashes dark text for a very short moment. S20 passed SCR-2 on Dec 16 ("not even briefly"), so this may be a regression from S21a's heavy-page path, which decides nodes a site inserts from its own animation-frame callback one frame late, and sends off-screen inserted text to the slice queue. The user asked whether to fix it for Amazon or in general: **in the engine** (Amazon is the test case; LT-1 and SCR-2 are general).
- **PERF-3 nfl.com:** noticeably slower than plain Safari, though still usable. Matches the sweep's P-1, where reading the viewport inside per-element loops costs 0.7 s of forced recalcs.
- nextchessmove.com's top ad covering "Enable RTX 2080 GPU" is the site's own anchor ad: not Aura's.

**Decisions (Dec 17):**
- **Blockers:** smudged text and see-through layers go to zero across the whole sweep. General fixes first. If a site is still left at the end of S22, it gets the smallest `SITE_FIXES` override, and the upload stays on Dec 22.
- **Minify:** approved for S23. Add one Release build phase to `project.pbxproj`, like the `auraDebug.js` stub, and commit it. Revert it if the Release build or the phone check breaks. This is the only change to pbxproj that's allowed.
- **Amazon flash:** fix it in the engine, not with a per-site rule.

| Session | Dates | Scope |
|---|---|---|
| 22 | Dec 18–20 | Blockers first: SM-1 and SWP-1 to zero, SEE-1 and see-through layers to zero. Then TB-1, AMZ-10, the smoothness list (P-1 first, NFL), FAN-1, SOFI-1, and the rest of the sweep clusters by rank. A 330-site rerun as the gate. Full A/B vs S21. Phone check after. |
| 23 | Dec 21–22 | Release, with load, scroll and typing gates, plus the Release minify (pbxproj approved). Upload by Dec 22 (user). |

### Session 22 prompt
Session 22 of Aura (~/Developer/Aura), Dec 18–20. Upload is Dec 22 (S23 is release). The user's bar for release: **no smudged text and no see-through elements on any site.** Those two come first and go to zero. Smoothness close to plain Safari comes next. Correct and verified beats done: reproduce before fixing, and measure before and after.

**Baseline.**
- S21 is committed (`cd37144`). The Dec 17 notes and this prompt are uncommitted in RELEASE_PLAN.md and TEST_SITES.md: commit those two files first as "Dec 17 phone check of S21: …" (docs only).
- `ios/TintApp.xcodeproj/project.pbxproj` carries an older modification: leave it alone and never commit it.
- Create `../Aura-s21` at `cd37144` for A/B, then `git worktree remove ../Aura-s20`.
- Disk is ~1.0 GB free; `tools/harness/out` is empty. The sweep's raw results (`sweep/*.jsonl`) were in S21's scratchpad and are gone. Rerun what you need.

**Read first:** RELEASE_PLAN "Plan after the Dec 17 phone check", the S21 section (PERF-2 results, "Site sweep (Session 21): results" and its ranked clusters); TEST_SITES rows SM-1, SEE-1, TB-1, FAN-1, SOFI-1, AMZ-10, SWP-1 … SWP-8, PERF-3, LT-1, SCR-2; memory notes sweep-lessons, perf-measurement-lessons, see-through-layers, computed-style-lies, late-content-first-frame, scroll-frame-lessons, never-cancel-site-transitions; `tools/harness/README.md` (corpus and `AURA_SWEEP`). Look at the screenshots ~/Downloads/IMG_0976–0982.

**1. Blockers: smudged text (SM-1, SWP-1) and see-through layers (SEE-1). Most of the session if needed.**
- **Reproduce first, on the live markup.** music.apple.com (editorial cards, then the ☰ menu), amctheatres.com showtimes (the filter bar), the other SWP-1 sites. Use Playwright with the iPhone 15 Pro profile and `AURA_HARNESS_SAFARI_CS`, dark, Aura on and off. For each doubled text, find both copies and say how the site hides one of them with theming off (transparent color or text fill, opacity, clip, a native control over its label, a screen-reader class, `font-size: 0`…). Say what Aura writes that reveals it. For the menu, read its fill and `backdrop-filter` with Aura on and off, and the pixels behind its items.
- **General fixes.**
  - Text the site keeps invisible stays invisible.
  - A covering layer (menu, drawer, sheet, popup, bar over content) is never see-through after Aura: if the site's own layer covers, Aura's does too. One idea to test: keep `backdrop-filter` and make the fill opaque, instead of removing the filter. That would also fix SWP-7 (Steam), since the frosted ancestor stays the containing block. Measure what removing the filter was protecting first (performance, a tint over themed content) before changing it.
- **Detectors.** Make the corpus catch both blockers so the gate means something:
  - Text over text, including a copy that's exactly or nearly on top of the other.
  - A see-through covering layer: an opened menu or sheet whose items have page text or an image showing behind them, read from screenshot pixels where computed styles lie.
  - Prove each detector on the phone cases (Apple Music and AMC must fail on S21) before trusting a clean result.
- **Gate:** the full 330-site rerun (dark and one light preset, menus and search opened, view only) has **zero Aura-caused text over text and zero see-through covering layers**. Every remaining finding needs evidence that it's the site's own (the same with theming off). If a site is still failing after the general fixes, give it the smallest `SITE_FIXES` override, and list it. Decided Dec 17: the upload doesn't move.

**2. Safari toolbar color (TB-1).** nextchessmove.com and minecraft.fandom.com, with a bottom anchor ad, view only (don't close the ad). Find what Safari samples at the bottom edge (the fixed container, its padding, an iframe's own background) and why Aura leaves it light. The general rule: what's fixed at the top or bottom edge gets the theme fill, so Safari's toolbar stays themed. The ad's own image and content stay as they are. If the light part is inside a cross-origin ad frame that Aura can't theme, say so and theme the box around it.

**3. Amazon flash (AMZ-10), in the engine.**
- Reproduce on Amazon search with infinite scroll (the S20 SCR-2 method). Run first-frame samplers registered after Aura's animation-frame callback, S20 vs S21.
- If S21a's heavy-page path brought the frame back, fix it there without losing the CNN and Amazon scroll gains. Nodes a site inserts from its own animation-frame callback are the first suspect.
- Goal: inserted text is themed in the frame it first paints, on Amazon and the infinite-scroll fixture.

**4. Smoothness (the rest of the time; keep the S21 method: Chromium 1243, 4x CPU, Aura off vs S21, 3 interleaved rounds, CDP traces).** In order:
- **P-1:** viewport reads in per-element loops (NFL, Rotten Tomatoes, CNN).
- **P-2:** passes that never reach their last steps on heavy pages. Icons and on-screen button text belong with the first screen, which also covers SWP-2 and SWP-5.
- **P-3:** single steps that can't be split (Reddit's 456 ms meaning step).
- Long tasks before first paint: Airbnb 61–63 ms, YouTube 54 ms.
- Typing tasks over 16 ms on the Reddit-shaped fixture.
- Goals are S21's: scroll within ~10 % of theming off, no Aura task over 50 ms before first paint, none over 16 ms while typing. NFL must feel like plain Safari on the phone. Drop any change that doesn't measure better.

**5. Then, by rank:**
- **FAN-1:** Fandom's title bar, and the strip of the bottom bar where the page shows through.
- **SOFI-1:** compare with theming off first. If the crop is the site's own, close it.
- The remaining sweep clusters: SWP-3 bright slabs, SWP-4, SWP-6, SWP-7 if not already fixed by step 1, and SWP-8.
- Use an engine fix when 2 or more sites share a cause, otherwise the smallest `SITE_FIXES` override.

**Not this session:** release work, the minify build phase (S23; approved Dec 17), anything else in TEST_SITES (note it and move on).

**Testing.**
- Run `npm run test:engine` after each change.
- Add a fixture for each blocker shape (a hidden twin, a native select over its label, a frosted menu) built from the live markup.
- Gates: layout Δ 0; paint diffs explained; readability, text-over-text and see-through layers not up anywhere, and down to zero on the sweep; load, scroll and typing better or explained, never worse. Full A/B vs `../Aura-s21`, dark and light, then the 330-site rerun.

**Docs.**
- A RELEASE_PLAN S22 section (results only): causes, fixes, the before and after per finding, the sweep rerun totals vs S21, and the performance table (Aura off / S21 / S22).
- TEST_SITES: update the rows, and add a phone check:
  - The 7 screenshot cases.
  - The Apple Music menu.
  - AMC filters.
  - Fandom's toolbar.
  - Amazon new cards.
  - NFL and two other heavy sites vs theming off.
  - 10 sites from the rerun that changed most.
- Memory only for non-obvious lessons.

**Commit** as "Session 22: …" when the gates pass, never pbxproj. **Final status:** blockers (sweep counts S21 → S22, what's left and why), what got smoother (with numbers), the other fixes, the phone check, and notes for S23.

**Safety rules (unchanged):**
- Live capture is view only. Never sign in or up, never submit forms.
- Never accept or dismiss site popups; ask me. Typing in a search box or opening a menu to read it is fine.
- Never close or click ads.
- Reddit: never vote, join, post or dismiss.
- Gmail: structure and computed styles only, never content.
- Games: view only in my Chrome; guesses only in Playwright's signed-out browser.
- No system settings, no App Store Connect, no Simulator builds, no browser downloads.
- Disk ~1.0 GB free: --no-shots except failures you need to see; delete your own harness output folders.
- Leave project.pbxproj alone.

**Standing rules:** theme everything; nothing shows the site's own colors first; no see-through covering layers; no smudged text; no layout change; general fix first; when bending a rule, say which and why.

### Plan after the Dec 16 phone check (upload still Dec 22)
**Dec 16 phone check of S20 (committed `a954055`):** "Looks good, didn't really notice any issues." AMZ-9, AMZ-8, SCR-2 and the scrolling half of PERF-1 passed. Also noted (screenshot ~/Downloads/IMG_0972):
- **SEL-1** (IMG_0972, Google AI Mode composer): selection handles can't be dragged. **Same with theming off: not Aura's, closed.**
- **Type-4:** the first few words typed lag a little before typing settles (Google's AI chat, milder on Reddit). **Also with theming off**, so there's no specific Aura input-lag bug. Folded into PERF-2: Aura must add nothing measurable on top of the site's own lag.
- **Load-7:** a very slight loading delay with theming on that isn't there with it off (Amazon). Some cost from injecting may be unavoidable, but the user wants it as small as it can be.
- **Asked for:** keep the planned sweep, and add a general performance pass (**PERF-2**) on top: themes should feel smoother. Measure load, scroll and typing against theming off, then cut the biggest measured costs.

**Schedule (re-planned Dec 16): the Dec 15 plan stands, with performance added to every remaining session.**
- **S21** starts with a bounded performance pass on the heavy sites (measure, then fix the top measured costs). The sweep then runs on the faster engine and records per-site performance next to the theming detectors, so slow sites surface across ~300 sites, not only the ones we already know.
- **S22** fixes the sweep's theming clusters and its performance outliers.
- **S23** release; its A/B gates include load, scroll and typing against theming off.
- If S21 runs long, the remaining sweep batches move to the start of S22. The upload doesn't move past Dec 22, since holiday review times are the risk.

| Session | Dates | Scope |
|---|---|---|
| 21 | Dec 16–18 | PERF-2 first (heavy sites, Aura off vs S20; fix the top measured costs), then the site sweep: corpus from ~110 to ~300 mobile sites with per-site performance columns, batches of ~50, triage by cluster. 10-site phone spot check after. |
| 22 | Dec 19–20 | Fixes: the sweep's theming clusters (engine fix when ≥ 2 sites share a cause, else the smallest `SITE_FIXES` override), its performance outliers, the rest of the PERF-2 list, and the phone check's findings. Full A/B vs S20. Phone check after. |
| 23 | Dec 21–22 | Release (the Dec 15 plan's scope, unchanged), with load, scroll and typing in the A/B gates. Upload by Dec 22 (user). |

### Session 21 prompt
Session 21 of Aura (~/Developer/Aura), Dec 16–18. Upload is Dec 22. Two parts: a bounded performance pass (PERF-2), then the site sweep. Correct and verified beats done: measure before changing, keep only changes that measure better, and report what needs a phone read rather than guess. Sessions 22 (fixes) and 23 (release) follow.

**Baseline.**
- S20 is committed (`a954055`). The Dec 16 notes and this prompt are uncommitted in RELEASE_PLAN.md and TEST_SITES.md: commit those two files first as "Dec 16 phone check of S20: …" (docs only).
- `ios/TintApp.xcodeproj/project.pbxproj` carries an older modification: leave it alone and never commit it.
- Before removing `../Aura-s19`, finish S20's two A/B rounds that the disk stopped: the typing round, and fast-scroll mode on Reddit and infinite-scroll, S20 vs S19. Add the results to the S20 section. Then `git worktree remove ../Aura-s19` and create `../Aura-s20` at `a954055`.
- Disk is ~1.1 GB free; `tools/harness/out` is empty.

**Read first:** RELEASE_PLAN "Plan after the Dec 16 phone check", the S20 section (PERF-1 method and numbers) and "Session 20 scope (may run long): site sweep" (the sweep's scope); TEST_SITES rows PERF-1, Load-7, Load-6, Type-1/2/3 and "Phone check after Session 20 — Dec 16 result"; memory notes scroll-frame-lessons, late-content-first-frame, theme-first-engine-lessons, computed-style-lies, meaning-colors-and-backstop, see-through-layers, never-cancel-site-transitions.

**Context from the phone (Dec 16):** S20 looked good, and scrolling is close to theming off. What's left is a very slight loading delay on heavy sites (Amazon) that isn't there with theming off. I want themes to feel smoother overall. The first words typed lag a little on Google's AI chat and Reddit, but with theming off too, so there's no Aura-specific input bug: the goal is that Aura adds nothing measurable.

**Part 1: PERF-2 performance pass (about a third of the session; stop at 3 fixes or when the top costs are gone).**
1. **Measure first, no code changes.**
   - **Phases:** load (first contentful paint, time to readable, the delay of a first input during load), scroll (S20's perf.js method: normal scroll and a flick), typing (keydown to next frame, the first 5 keys after focus and the rest).
   - **Pages, signed out:** Amazon home and search, Reddit feed and post (snapshots; live Reddit is blocked), Google AI Mode and a search with an AI Overview, YouTube mobile, one news site, Airbnb, Walmart (offline snapshot if the bot wall blocks it). Aura off vs S20, 4x CPU, 3 interleaved runs.
   - **Per phase and page:** Aura's total time and longest task, its top steps (AH.tasks, subPasses), and the browser work Aura causes that its own timers miss: style recalc from the static sheet (selector cost; CDP tracing), forced layouts from reads after writes, the MutationObserver callback, compositing and repaint from inline writes. Also the cost before first paint: the `document_start` sheet, the theme cache lookup and the message round-trip to the background page.
   - **Engine:** try Playwright WebKit outside the sandbox for load and typing (Safari is WebKit). If it hangs, say so and use Chromium 1243.
   - Write the top costs per phase, ranked by measured time, before fixing anything.
2. **Fix the biggest measured costs, biggest first.** Each change gets a before and after on the pages it affects, and a fixture, metric or test that shows it. General changes only; no speculative rewrites; drop any change that doesn't measure better. Costs you don't get to go on a ranked list for S22.
3. **Goals:** load within ~5 % of Aura off, with no Aura task over 50 ms before first paint; scroll at least S20's (within ~10 % of Aura off), better if found; typing within one frame of Aura off, no Aura task over 16 ms while typing.
4. **Quality holds:** speed must not come from leaving things unthemed longer. The readable-first-screen gate and "nothing shows the site's own colors first" stay. If a real trade turns up, state it with numbers and ask me.
5. **Checkpoint:** a targeted A/B vs `../Aura-s20` (all fixtures, the 5 readable-gate snapshots, the typing round, fast-scroll mode on Amazon, Reddit and infinite-scroll, the load metrics). Gates below. Commit as "Session 21a: …" when they pass, so the sweep runs on it.

**Part 2: site sweep (the rest of the session).**
- Grow the corpus from ~110 to ~300 mobile sites a typical user visits: search, social, video, news, shopping and grocery, reference, recipes, sports, weather, maps and travel, finance and bank landing pages signed out, webmail landing pages, docs and productivity, forums, gov and edu, streaming, games, plus TEST_SITES.
- **Per site:** Playwright iPhone 15 Pro, a dark preset and one light preset, `--no-shots`: the corpus detectors, a scroll pass with a fast flick, the main menu or search opened view only.
- **Per-site performance columns:** Aura's total time and longest task at load and during the scroll, and scroll frame time. Run Aura off on a sample (every 5th site, plus any site whose Aura time or longest task is in the top 10 %) to get the load and scroll delta against theming off.
- **Triage by cluster**, for theming and for performance: an engine fix when ≥ 2 sites share a cause, otherwise the smallest per-site override (`SITE_FIXES`). Write the clusters with their cause and evidence; the fixes are S22's, unless one is small, general and clearly safe.
- Batches of ~50, with a short status after each. Delete each batch's output folder once its results are written down.
- **Output:** a covered-sites table in TEST_SITES (theming and performance), a ranked cluster list for S22, and a 10-site phone spot check, chosen from the worst sites for theming and for smoothness.

**Not this session:** fixing the sweep's clusters (S22), release work (S23). Note anything else you see in TEST_SITES and move on.

**Testing.** Run `npm run test:engine` after each change. Use Chromium 1243 via AURA_HARNESS_BROWSER_PATH (plus WebKit where it runs). Gates for any code change: layout Δ 0; paint diffs explained (rerun the same engine for noisy fixtures like hydration); readability and text-over-text not up; load, typing and scroll better or explained, never worse.

**Docs.** A RELEASE_PLAN S21 section (results only): the performance table (phase by page, Aura off vs S20 vs S21), the sweep summary and the ranked cluster list. TEST_SITES: the covered-sites table, rows for new findings, and a phone check (Load-7, a PERF-1 recheck, typing on Google AI Mode and Reddit vs theming off, the 10 spot-check sites). Memory only for non-obvious lessons.

**Commit** the performance part as "Session 21a: …" at its checkpoint and the sweep as "Session 21: …", never pbxproj. **Final status:** what got faster (with numbers), what the sweep found (theming and performance clusters, ranked), the phone check, what's still slower than theming off, and notes for S22 (fixes) and S23 (release).

**Safety rules (unchanged):**
- Live capture is view only. Never sign in or up, never submit forms.
- Never accept or dismiss site popups; ask me. Typing in a search box or opening a menu to read it is fine.
- Reddit: never vote, join, post or dismiss.
- Gmail: structure and computed styles only, never content.
- Games: view only in my Chrome; guesses only in Playwright's signed-out browser.
- No system settings, no App Store Connect, no Simulator builds, no browser downloads.
- Disk ~1.1 GB free: --no-shots except failures you need to see; delete your own harness output folders.
- Leave project.pbxproj alone.

**Standing rules:** theme everything; nothing shows the site's own colors first; no see-through covering layers; no layout change; general fix first; when bending a rule, say which and why.

### Plan after the Dec 15 phone check (deadline moved to Dec 22; Sessions 21–23 re-planned Dec 16, see "Plan after the Dec 16 phone check")
**Dec 15 phone check of S19 (committed `3b77ea4`):** SCR-1 much better (no 2–3 s of dark text in a flick), GG-1 and WD-6 passed, regression items passed. Still failing or new (screenshots ~/Downloads/IMG_0955–0957):
- **AMZ-8 reproduced on the phone** (IMG_0956, brown preset, search grid): the expanded "More like this" pill is still white with the theme's pale label; collapsed pills are fine. S19's fixture and the snapshot never reproduced it in Chromium, so a phone-only factor is missing.
- **SCR-2** (IMG_0955 → IMG_0956): when Amazon appends the next cards at the bottom of the results, their text shows briefly in the site's colors on themed cards (dark text, gray secondary lines, Amazon green) before being themed. Much shorter than SCR-1 was. Likely (unverified): S19's scroll-ahead runs only on scroll events, and this batch lands after the user stopped scrolling, so it takes the old queue path.
- **AMZ-9** (IMG_0957, Amazon home signed out, navy preset): the "41% off" deal badges are a near-black box with dark red text, and "Limited time deal" is dark red on navy. Unreadable. Possibly a meaning fill toned dark with its text not re-decided, and S18's "status red keeps its hue" without lightening to 4.5:1 (unverified).
- **PERF-1:** heavy sites feel smoother and more natural, but could be smoother. Aura-off Amazon also lags sometimes, so measure against theming off.

**Deadline moved (user, Dec 15): "a few days late is ok as long as the app is perfect."** New target: upload by **Dec 22**, with Dec 23–24 as buffer for one review round-trip. App review can be slower over the holidays, so it's not pushed later. The full sweep stays in. Each session ends in a build and a phone check before the next one starts.
| Session | Dates | Scope |
|---|---|---|
| 20 | Dec 15–16 | The four Dec 15 findings: AMZ-9, AMZ-8, SCR-2, PERF-1. Phone check after. |
| 21 | Dec 17–18 | Site sweep: corpus from ~110 to ~300 mobile sites (the old Session 20 scope, unchanged), batches of ~50, triage by cluster. 10-site phone spot check after. |
| 22 | Dec 19–20 | Fixes: the sweep's clusters (engine fix when ≥ 2 sites share a cause, else the smallest `SITE_FIXES` override) and the phone check's findings. Full A/B vs S19. Phone check after. |
| 23 | Dec 21–22 | Release (the old Session 21 scope): full A/B vs `b66faa4`, dark and light, 2+ rounds; full corpus rerun; 15-minute phone check; version bump, release notes, privacy page check (gh-pages); archive and upload (by you). Decide the carried items (A-6 … A-10, Booking's late layer, icon fonts, the C12 bright-slab list, Amazon's off-screen badges). |
"Perfect" in practice means: every TEST_SITES row passes on the phone, the corpus detectors are clean or explained, and Aura-on scrolling is as smooth as Aura-off on the heavy sites.

### Session 20 prompt
Session 20 of Aura (~/Developer/Aura), Dec 15–16. The deadline moved to Dec 22 (upload), so take the time to get each fix right rather than fast. Correct and verified beats done, and a finding that needs a phone read is reported, not guessed. Sessions 21 (site sweep), 22 (fixes) and 23 (release) follow. Keep this session to the four findings below.

**Baseline.** S19 is committed (`3b77ea4`). `ios/TintApp.xcodeproj/project.pbxproj` carries an older modification: leave it alone and never commit it. Remove the old worktree `../Aura-s18` (`git worktree remove`) to free disk, then create `../Aura-s19` at `3b77ea4` for A/B. Disk is ~0.9 GB free.

**Read first:** this section; TEST_SITES rows AMZ-8, SCR-2, AMZ-9, PERF-1 and "Phone check after Session 19 — Dec 15 result"; memory notes scroll-frame-lessons, late-content-first-frame, safari-computed-style-custom-props, meaning-colors-and-backstop, phone-truth-dom. Look at ~/Downloads/IMG_0955.PNG, IMG_0956.PNG and IMG_0957.PNG yourself.

**Fix in this order. Each one gets a fixture or check that fails on S19 first, then a general fix, then the narrowest test:**
1. **AMZ-9 Amazon deal badges.** Read the Amazon home page live, signed out (Playwright iPhone 15 Pro, dark scheme, view only): the badge's and label's authored colors, what Aura wrote (marks, inline writes) and which step wrote it. Rule: a kept meaning hue must still read. Text on a meaning fill is decided against that fill, and colored status text keeps its hue but is lightened (on dark) until it reads at 4.5:1. Build fixture-deal-badge from the live DOM.
2. **AMZ-8 "More like this" pill (now reproduced on the phone).** Before any code, find the phone-only factor. Run fixture-photo-pill and snapshot-amazon-search under the Safari computed-style emulation (safari-cs.js), with Amazon's real CSS (fills from `var()` tokens; the `aok-is-mode-dark` fixed tokens), with cards added during and after a scroll (the SCR-2 path), and with the expand class flip landing at different times. Once the fixture fails, fix generally: the label on a kept light fill is decided against that fill, also when the fill comes from a token, and also when the label was decided while hidden (opacity 0, width 0) and a class flip shows it.
3. **SCR-2 cards appended at the end of the page.** Verify the cause first: is the batch inserted while the page isn't scrolling, so S19's scroll-ahead never runs? Fix generally: an added batch that lands in the viewport gets its on-screen surfaces and text decided in the frame it appears (reuse `pullAddedOnScreen` / `decideScreenText`), scrolling or not. Measure with an idle bottom insert (fixture-infinite-scroll; add a mode if needed) and snapshot-amazon-search at 4x CPU: frames with site-colored text on themed cards after the insert. Target ≤ 1.
4. **PERF-1 smoothness on heavy sites.** Measure before changing. At 4x CPU on snapshot-amazon-search and snapshot-reddit-post, do a normal-speed scroll and a flick, with Aura off vs S19: long tasks (> 50 ms), dropped frames, and Aura's share (longtask observer plus per-step timers, or CDP tracing). Name the top 3 costs (forced layouts from reads after writes, observer callback cost, per-frame hit-tests, style recalc from writes) and fix only what's measured. Goals: no Aura task over 50 ms while scrolling, and scroll frame times within ~10 % of Aura off. The 24 ms scroll budget is an S19 rule bend: keep it, lower it or justify it with numbers.
5. **Not this session:** the site sweep (Session 21). If you notice a problem on another site while testing, note it in TEST_SITES and move on.

**Testing.** Run `npm run test:engine` after each fix. At the end, one targeted A/B vs `../Aura-s19`: all fixtures plus the new ones, the 5 readable-gate snapshots, and fast-scroll mode on Amazon, Reddit and infinite-scroll. Use Chromium 1243 via AURA_HARNESS_BROWSER_PATH; WebKit hangs in the sandbox. Gates: layout Δ 0; paint diffs explained (rerun the same engine for noisy fixtures like hydration); readability and text-over-text not up; typing, load and scroll long tasks no worse.

**Docs.** A RELEASE_PLAN S20 section (results only), TEST_SITES rows plus a short phone check (AMZ-8, AMZ-9, SCR-2, PERF-1, plus anything the fixes touched), and memory only for non-obvious lessons.

**Commit** when the gates pass (approved Dec 15), as "Session 20: …", never pbxproj. **Final status:** what's fixed, the phone check, what's still broken, and notes for S21 (sweep) and S22 (fixes).

**Safety rules (unchanged):**
- Live capture is view only. Never sign in or up, never submit forms.
- Never accept or dismiss site popups; ask me. Typing in a search box or opening a menu to read it is fine.
- Reddit: never vote, join, post or dismiss.
- Gmail: structure and computed styles only, never content.
- Games: view only in my Chrome; guesses only in Playwright's signed-out browser.
- No system settings, no App Store Connect, no Simulator builds, no browser downloads.
- Disk ~1 GB free: --no-shots except failures you need to see; delete your own harness output folders.
- Leave project.pbxproj alone.

**Standing rules:** theme everything; nothing shows the site's own colors first; no see-through covering layers; no layout change; general fix first; when bending a rule, say which and why.

### Session 17 (Dec 12): meaning colors (WD-1), typing-time dropdowns (RMP-1/2), dark icons (C9, RMP-3), invariant backstop, readable link color; 110-site corpus; code audit. Not committed. Baseline `c93ba7a` (S16, committed at the start; worktree `../Aura-s16`)
**Reads (view only):** Wordle live in Playwright iPhone 15 Pro (dark scheme, P3, Safari computed-style emulation), guesses typed only in Playwright's signed-out browser; RMP home (typing into the school search) and Add Rating (opening the course dropdown) read live, nothing submitted. Nothing was signed into, dismissed or accepted. Scratch scripts stayed in the scratchpad.

**Rules bent (your "intent, not absolutes" note), each on purpose:**
- **Meaning colors keep the site's fill and its own text pairing.** Wordle's white on yellow is 2.5:1 on the site itself; Aura keeps it rather than recoloring a tile's letters (the harness still counts those 3 letters and 16 keys as "low": expected, not a regression). Same for status pills, heatmap levels, calendar days, carousel dots, a brand-colored badge or button box (Airbnb's pink, GitHub's colored blocks, Walmart's blue badge, Reddit's orange "Open app", UC Davis's blue ☰ box).
- **Dark one-color icons are recolored** (the theme text color, or a readable shade of their own hue). Two-color logos are untouched.
- **The light themes' link color is darkened until it reads at 4.5:1**, hue kept (`#007AFF` → `#006BE0` on `#F2F2F7`). A link color that already reads is untouched. "Use my chosen color" gives way to readability.
- **A button that stood apart from the page stays apart** (a dark button on a white page gets the theme's raised shade on a dark theme; a white pill on a light theme gets a mid-gray). Same rule as Wordle's keyboard.
- **Removed two things Aura did to every page:** the viewport meta rewrite (A-1) and the scrollbar rules (A-3). Both could change a site's layout; neither did anything useful on iOS.

**WD-1 Wordle tiles (release blocker class): caused by Aura, fixed engine-wide.**
- The static sheet strips every layout tag's fill; nothing won back a small colored box (a tile, a pill, a dot), and `hasSiblingWithSameClass` refused same-class boxes that differ only by state. Wordle's guessed rows showed bare letters.
- **Fix (general), the meaning step** (`settleMeaningFills`, `H.meaningFillKind` / `meaningFillPaint` / `meaningTextColor`): a small box (DIV/LI/TD/A … sized like a tile, not a bar) whose authored fill is colored, or neutral but different from a peer of the same component in another state (class list without state tokens; state-like attributes only, never per-item ids), is exempt from the strip (`data-aura-keep`) or, if the site's fill wouldn't read on the theme, painted the same meaning (a pale tint toned dark; a neutral state as far from the theme background as it was from the page). Its text is re-decided on that fill. Decided in the pass (nearest the screen first, up to 600), and for class / `data-state` / `aria-*` flips and inserts in the next animation frame (the flip's own frame).
- The keyboard: a button on the page's own fill is now compared with the page fill (Wordle's `#3a3a3c` keys sat on exactly the gray preset's background).
- Ownership: a box another step paints (a layer's card, a button, a state control) belongs to that step; the meaning step re-checks when it decides and undoes only writes that are still its own.
- Live after: gray / yellow / green rows on dark, light and gray presets, in the flip's frame and after a reload.

**RMP-1 / RMP-2 dropdowns while typing: caused by Aura, fixed.** Passes wait while you type, and C5b scanned field popups only at focus, so a suggestion list mounted on the first keystroke stayed stripped until typing paused. **Fix (general):** while a text field has focus, inserted or revealed absolute / fixed boxes that drop down from the field (or up from it) are collected in the observer callback with no style read and decided in the next animation frame with `decidePopover`, wherever they're mounted (`settleFieldTypingPopups`). RMP-2's field running off the right edge isn't Aura's: layout is identical with theming off (likely Safari zooming in on a field under 16 px).

**RMP-3 / SW-3 dark icons (C9): fixed.** One-color SVG icons under 3:1 on their fill get the theme text color (gray icons) or their own hue made readable (colored icons); logos (two or more colors) are kept (`settleIcons`).

**Invariant backstop (Dec 11 audit item 1).** After a pass and after inserts, a 3 × 20 grid of points is hit-tested (`runBackstop`): the top text at a point, then down the stack; another element's text or a photo under it with no fill between means a layer is see-through, and its covering layer (the nearest absolute / fixed ancestor no step owns, never sticky bars) is decided like any overlay, by its own authored paint. 4 ms per frame, never between keystrokes, one constant to switch it off (`BACKSTOP_ENABLED`). **Shipped (on).**
- **Catch rate (corpus, 12 sites where it fired, both themes):** text over text 91 (S16) → 24, 12 of them Mastodon's search popout (CSP-1 below, fixed after this run). Tumblr's search 42 → 0 (21 per theme), Airbnb 10 → 1, Khan's ☰ 6 → 0, Mastodon's hover cards 9 → 0, Home Depot 4 → 0, Target 2 → 0, Twitch 2 → 0. It also marks IKEA's overlay links, Best Buy's smart banner, CA DMV, Progressive and others with no change in any detector (decided by their own clear paint; nothing lost). Missed: Booking's load state (2; the 4 × 30 grid caught it), weather.com's ☰ on dark (5, varies between runs).
- **Cost (Aura ms, 65 dark pages, interleaved, 2 rounds):** the first version cost +3.2 s (+14 %): it re-decided the same layers on every sweep (Airbnb +0.9 s per load) and swept every second on pages that insert all the time. Now a layer is decided once, a sweep that finds nothing doubles the gap (1 → 8 s; a tap or a scroll resets it), and the grid is 3 × 20: **+1.2 s (+5 %, about 19 ms per load)** over S17 without it, max task unchanged. A version that swept only after passes was cheaper (+1.0 s) but missed Booking, Home Depot and Target's late layers.

**CSP-1 (found by the corpus): Aura's sheet blocked by a page's Content-Security-Policy.** Mastodon sends `style-src 'self' … 'nonce-…'`, which blocks any `<style>` without the nonce, Aura's core sheet included. On S17 the typing-popup path then wrote `background-color: var(--aura-overlay)` on Mastodon's search popout, and with no sheet the token resolved to nothing: the site's own fill went see-through (corpus: text over text 0 → 6 in the search state, both themes). **Fix (general, small):** when the core sheet doesn't apply, Aura's own `--aura-*` tokens are set inline on `<html>` (CSSOM writes aren't blocked; custom properties change no layout), so every inline paint resolves to the theme (`syncRootTokens`). Live after: the popout is `#1C1C1E`, opaque. New `fixture-csp-tokens` (served with a CSP header; `headers` in sites.js): see-through on S16 and before the fix, 0 now, dark and light. **Not known: whether Safari blocks an extension's `<style>` on such pages** (the harness injects the engine into the page, so the page's CSP applies to it). If Safari does, those sites get almost no theming (only Aura's inline paints); the full fix is a constructed stylesheet (`adoptedStyleSheets`, not subject to CSP), carried to Session 18 behind a phone check on Mastodon.

**Lighter touch on already-dark sites: left off.** It needs a decision before the first paint (the static sheet goes in at `document_start`), Wordle (the case that prompted it) is fixed by the meaning step, and the corpus found 23 already-dark sites where it would switch on with no failure it would fix.

**Fixtures (new; each fails on S16 and passes now, dark and light, first-frame checks):**
- `fixture-wordle-board` (restored rows, a row flipping with `data-state` set mid-flip, the keyboard): S16 20/20 restored tiles, 30/30 flip frames, 5/5 settled tiles without their meaning; now 0 / 0 / 0, keyboard 0.
- `fixture-meaning-colors` (carousel dots, status pills, heatmap, calendar): S16 24/24 dot frames, 8/8 pills, 75/75 heatmap, 4/4 calendar; now 0.
- `fixture-typing-popups` (a portal suggestion list mounted on the first keystroke, a react-select menu): S16 12 + 35 frames with bare text; now 0.
- `fixture-icons`: S16 4/5 one-color icons under 3:1 on the dark theme; now 0; logos unchanged.
- Unit tests for the heuristics, `readableLinkColor`, `siteThemeFor`, `isProtectedFrame`, the blocker selectors, no viewport or scrollbar rules, the backstop sweep and the meaning-step ownership. `npm run test:engine`: 349 passed.

**Corpus (new `tools/harness/corpus.js`, 110 sites by category; phone-shaped, dark scheme, P3, blocker lists emulated, `--no-shots`).** States: load, scroll, search + 3 letters, select, ☰ menu, accordion / carousel, a popup that shows by itself (read, never dismissed). Detectors in every state: text over text, text < 3:1, control text < 4.5:1, icons < 3:1, bright slabs, meaning color lost (vs theming off), layout Δ; "Aura-caused" = more than theming off in the same state. Modes: theming off, S16 and S17, dark and light themes. 109 sites listed; **21 hit a bot wall or a challenge** in at least one mode and were noted and skipped (NYT, eBay, Etsy, Zara, Ecosia, Reddit, Canvas login, BofA, State Farm, PayPal, Expedia, Delta, Tripadvisor, Yelp, Stack Overflow, Super User, Discourse, Lemmy, Daily Mail, El País, CodePen). States read on the new engine: load and scroll 89, ☰ 45, accordion / carousel 44, search 38, popup 25, select 18. Before: theming off + S16 (dark, light); after: S17 (dark, light), the same 109 sites, 3 workers, load-gated.

**Corpus before / after (Aura-caused: more than theming off in the same state; count of items, sites in brackets; states common to both runs):**

| Detector | S16 dark | S17 dark | S16 light | S17 light | Where it moved |
|---|---|---|---|---|---|
| Meaning color lost | 429 (47) | **69 (12)** | 418 (46) | **67 (11)** | every state; the rest is mostly FullCalendar-style toolbar buttons (the button step) and two carousels |
| Icons < 3:1 | 228 (27) | **102 (18)** | 108 (19) | **38 (9)** | ☰ 46 → 12, accordion 34 → 3 on dark; the rest are icon fonts and `<img>` icons (C9 covers inline SVG) |
| Text over text | 58 (13) | **24 (7)** | 61 (14) | **29 (8)** | Tumblr 22 → 1, Airbnb 5 → 0, Khan 3 → 0, Booking 2 → 0, Target, Twitch, weather.com, Home Depot → 0 (the backstop); Mastodon's search popout, see below |
| Control text < 4.5:1 | 229 (17) | 229 (19) | **1901 (79)** | **115 (24)** | the light link color; dark is unchanged (site-colored controls on the theme fill) |
| Bright slabs | 35 (8) | 33 (8) | 0 | 0 | carried (C12 class) |
| Text < 3:1 | 304 (13) | 323 (11) | 127 (16) | **64 (18)** | dark: Fandom's own gray (most of it, unchanged), Airbnb 30 → 48, IKEA 6 → 11 (see below); Wordle's own white on yellow counts here on purpose |
| Layout Δ | 157 (lichess) | **0** | 153 | **0** | the `scrollbar-color` rule removed (A-3) |

Scroll lock (Amazon dark, Best Buy light in the before-run) did not reproduce in the after-run.


**Code audit (Dec 11 audit items 2–12), ranked by user impact.** Fixed = in the S17 tree, with a test.

| # | Finding | Failure scenario | Evidence | Status |
|---|---|---|---|---|
| A-1 | `injected.js` rewrote every page's viewport meta: added `viewport-fit=cover` everywhere and a whole `width=device-width, initial-scale=1` to pages without one, in every frame, **even with theming off** (since Feb 9) | A desktop-only page is drawn at device width (its fixed-width layout overflows); with `viewport-fit=cover` a fixed bottom bar can sit under the home indicator. Aura changes layout with theming off. | Code read; nothing in the engine uses safe-area insets (iOS paints the `html` fill into the safe areas anyway). The harness never saw it: its theming-off runs don't load injected.js, and the layout detector toggles sheets only. | **Fixed** (removed; source test) |
| A-2 | Per-site settings looked up by exact hostname | You save "nytimes.com" in the app (it keeps what you type); Safari's host is "www.nytimes.com"; the site's theme, **or its "off"**, never applies there or on any subdomain. | Code read: `WebsiteSettingsScreen` saves the typed domain, `resolveTheme` did `siteThemes[location.hostname]`. | **Fixed** (`siteThemeFor`: exact, then the longest saved domain the host is in, www. ignored; tests) |
| A-3 | The static sheet set `scrollbar-color` on html and styled `::-webkit-scrollbar-thumb / -track` | `scrollbar-color` switches off a site's own `::-webkit-scrollbar` sizing (lichess's scroller reflowed, 157 elements moved); a bare thumb / track rule gives every overflow box a classic scrollbar that takes width (GitHub's tab bar crossed its container-query breakpoint and dropped its icons). iOS scrollbars are overlays, so the rules recolored nothing on the phone. | Corpus layout Δ (lichess); first A/B (GitHub). | **Fixed** (removed; test) |
| A-4 | Captcha and payment iframes got the whole engine (only ad frames were skipped) | Stripe's card field, PayPal / Braintree / Adyen buttons, reCAPTCHA / hCaptcha / Turnstile boxes inside a checkout or sign-in: the early shield paints the frame dark and the engine restyles the vendor's own UI. | Code read (all_frames; `isAdNetworkHost` only). No live repro (needs a checkout). | **Fixed** (`isProtectedFrame`: those hosts, in a frame only, are left alone; tests) |
| A-5 | Annoyances hiding rules that match a site's own UI: `[class*='popup-overlay']`, `[class*='overlay-modal']` (a site's own modal wrapper, sign-in / address dialogs included), `.message-component` (a generic component name), `[class*='meter-']` ("parameter-", "diameter-"), `[class*='piano-']` (piano sites) | Tap "Sign in": the site's dialog lives in `.popup-overlay` and never shows. | Code read; Sourcepoint's container rule and the paywall / piano id rules stay. | **Fixed** (5 selectors dropped; test) |
| A-6 | Consent banners hidden by CSS while their script still runs can leave the page scroll-locked | The CMP adds `overflow: hidden` to html/body when its banner opens; the banner is hidden; the page won't scroll. | Corpus scroll-lock check (see the corpus table). | Carry: evidence in the table; a fix (unlock only when a known CMP class is on html/body and its banner is hidden) needs a live repro |
| A-7 | The pass's per-element pre-steps (shell clearing, pseudo-element fills, loader backgrounds, logo invert, inline highlights, nav-menu panels) see only the first 4,000 elements (`WALK_SLICE`) | On Amazon (5,400 elements), Airbnb (6,700), Wikipedia (7,000), a white wrapper or a black logo late in the DOM keeps the site's paint until a scoped pass happens to cover it. | Code read. The cap predates time-sliced passes. | Carry: lifting it adds up to +75 % to those steps on big pages; measure in S18 |
| A-8 | `SITE_FIXES` (google.com: `.gb_A`, `.u4frDf`, `#rso` rules; wikipedia.org tables) depend on class names | Google renames a class; the rule stops matching silently. | Can't verify: Google serves Playwright a captcha. | Carry: check on the phone (Google search, AI Mode) in S18 |
| A-9 | 120 empty `catch (e) {}` in content.js | A throw mid-step skips the rest of that step for that element or pass, with no trace. Each step is wrapped (`safePass` / `safeVisit`), so one throw can't stop the pass. | Code read. | Carry: a debug-only counter in the HUD (no user impact; v1.0.1) |
| A-10 | Observer attribute filter misses state attributes beyond the listed ones (`data-status`, `data-level` …), `:hover` / `:checked` / `:has()` rules, stylesheet swaps, media-query flips | A state shown only through one of those changes keeps the old decision until the next pass. | Code read. S17 added `aria-current` / `aria-pressed` and the meaning step's same-frame path for class / data-state / aria flips. | Carry (partly covered) |
| A-11 | bfcache, prerender, mid-page toggle | A page restored from the back/forward cache after a theme change. | Code read: `visibilitychange` re-requests the theme on show, which covers bfcache restores; storage changes and UPDATE_THEME re-resolve from the full theme data. | OK |
| A-12 | Theme storage empty / corrupt | No `tintThemeData`, or a cache string that doesn't parse. | Code read: `parseThemeCache` validates (size, colors, types) and returns null; an empty storage read sets `_ready` with no theme (no theming). | OK |

**A/B vs `c93ba7a` (ab17, ab17b):** 65 offline pages (fixtures + snapshots, the 4 new fixtures included), Aura dark and light themes, `--no-shots`; S16, S17, S17, S16, load-gated (< 6), no engine edits during a run (S17 = scratch copy, S16 = `../Aura-s16`). The first A/B (ab17) failed and found four bugs in the new code, all fixed before ab17b:
- The backstop re-armed every frame (a sweep over several frames never counted as done): +1.2 s Aura time per load.
- Walmart's language popup on light themes, white text on the theme fill: the meaning step decided the card after the layer step had painted it, its release restored the site's `#fff` over the layer's write, and a stale `-webkit-text-fill-color` from the contrast step beat `color`. Now ownership is re-checked, a release undoes only its own writes, and `writeContrastColor` rewrites both properties.
- Leftover `::-webkit-scrollbar-thumb/-track` rules gave every overflow box a classic scrollbar in Chromium (GitHub's tab bar crossed its container-query breakpoint): removed with `scrollbar-color` (A-3).
- The harness labels a step by the first `=> name` in its source, so the backstop showed up as `evaluateAuthoredLayer`: noted in the memory notes.

**ab17b (after those fixes), gates:**
- **Layout Δ 0** on every page and theme, except `snapshot-github` 15: the detector's sheet toggle re-lays out GitHub's scroll-driven tab bar; settled Aura-on vs theming off is identical (checked live).
- **Readability:** light control text 198 → 21 items, icons 12 / 2 → 1 / 1 (dark / light), text over text unchanged (4). Text < 3:1 2 / 6 → 5 / 10: Wordle's own white on yellow (3 per theme, on purpose) and UC Davis's "Menu" label on light (`text-indent: 300%`, clipped by its button's `overflow: hidden`: never drawn; a detector false positive; the meaning step keeps the site's blue ☰ box `#13639e`).
- **Late inserts:** only Wordle went up (the restored tiles now count as colored text inserts; expected).
- **Typing p95** (interleaved, 3 rounds): google-aimode ~22 ms both, aimode-deep ~21 both (one S16 outlier at 678), hydration ~32 both.
- **`fixture-gmail-mobile` dark:** all 0. Light matches S16 (GM-1 2 / 1, GM-3 1, as before).
- **Fixtures:** the four new fixtures fail on S16 (numbers above) and pass on S17.
- **Paint diffs, all explained:** the light link color (`0,122,255` → `0,107,224`); meaning and brand fills kept (Airbnb `255,56,92`, GitHub's colored divider blocks and topic tags, Wikipedia swatches, Walmart's blue badge, Reddit's orange CTA, Urban Plates green, Amazon's red badge, the wiki-drawer blue); icons recolored; the button-apart rule (dark buttons → `64,64,66` on dark; white or page-colored pills → `189,189,193` on light: ChatGPT's login top, Skycrypt); the typing-popup list gets the theme fill. Same-engine noise 0 except amazon-suggest (44–46 both engines).
- **Load (Aura ms, total over 65 dark pages, interleaved, 2 rounds each):** S16 20.9 s, S17 without the backstop 22.9 s (+9 %: the meaning step, icons, typing popups; Airbnb's 300 ms meaning probe capped by `MEANING_BATCH_MAX`), S17 with the backstop 24.0 s (+15 % over S16, about 48 ms per load spread over the whole load). Max task unchanged (S16 449 / 439 ms, S17 ≤ 458: a site's own task).

**After the corpus (engine changes after ab17b, each confirmed with one round, dark and light, all 66 offline pages vs the previous engine):**
- ab17c (backstop cost fixes, `MEANING_BATCH_MAX`, CSP-1): layout Δ 0, every readability and late-insert metric unchanged, 0 paint diffs on every page but Amazon's deal badges, which flip between runs of the same engine too (44–46 elements in ab17b's own two rounds). Aura ms 64.9 → 56.4 s over both themes (one round each).
- Those flipping badges were a real gap: a pass decides only the `MEANING_PASS_MAX` (600) candidates nearest the screen, and the rest waited for a full pass that scrolling never starts, so a badge further down a long page could stay without its red. **Fix (general):** the rest are kept and decided as a scroll brings them within a screen (120 per settled scroll, `settleMeaningOnScroll`). Amazon after scrolling: 99–104 of 133 badges red (72 before), 3 runs. ab17d (this change): layout Δ 0, readability and fixture checks unchanged (fixture-reveal's late-insert count +1 frame, within noise), paint diffs only Amazon's badges gaining their red with their text re-decided on it (89 badge boxes, 51 labels), and one GitHub hero pagination button mid-animation. Aura ms 56.5 → 55.7 s.

**Not done / carried:**
- WD-2 (Wordle's near-black header boxes): the button rule it needs produced Airbnb's white slab in the first A/B; carried.
- Sol's light banner, the SUBMIT pill, CG-5 if the guess fails, CG-6, G-8, the C8 remainder (deferred as agreed).
- Audit carries: A-6 (CMP scroll lock), A-7 (`WALK_SLICE` cap), A-8 (`SITE_FIXES` class names), A-9 (empty catches), A-10 (observer-blind state changes).
- **CSP-1, the full fix:** if the phone shows Mastodon (or another strict-CSP site) barely themed, add the sheet as a constructed stylesheet (`document.adoptedStyleSheets`) when the `<style>` is blocked. Phone check first.
- Booking's late layer at load (2 text-over-text items): the 4 × 30 grid caught it, the cheaper 3 × 20 grid doesn't.
- Watch list from the corpus (live content, not reproduced as a class): text < 3:1 on Airbnb dark (30 → 48 in the after-run, 20 in the rerun), IKEA dark 6 → 11, NPR light 0 → 4, Tumblr light 5 → 9.
- Dark-theme control text (229 items, 19 sites): site-colored controls on the theme fill; unchanged from S16.
- Icon fonts and `<img>` icons (C9 covers inline one-color SVG only): 102 / 38 icon items left (dark / light).
- Bright slabs 33 items (BuzzFeed, Airbnb, weather.com: C12 class), unchanged.
- Load: S17 costs +15 % Aura time over S16 (about 48 ms per load, spread over the load; no longer tasks). The price of the meaning step, icons, typing popups and the backstop; trim in v1.0.1 if the phone feels it.

### Session 16 (Dec 1): see-through layers (SW-1, LH-1, LH-2), SW-2, CG-5 last guess. Not committed. Baseline `322cbd8` (S15, committed at the start; worktree `../Aura-s15`)
**Reads (view only):** IMG_0882–0889 first. Sol (solatwestvillage.com) live in Playwright iPhone 15 Pro, dark scheme, P3 emulated: the VIP popup comes from Evergage (cdn.evgnet.com), which the site's Termly resource blocker holds back until consent; on the phone Aura's own Annoyances list blocks `termly.io`, so the popup shows there. Emulated by aborting termly.io in the harness. The portal (landmark.homebody.com), signed in, in the user's Chrome (Claude in Chrome, iPad preset, structure and computed styles only): React + Tailwind v4 with shadcn/Radix-style parts (`--background` / `--card` / `--popover` #fff, `bg-black/40…80` scrims via `color-mix`, a Radix toast viewport), no shadow roots, not Ionic. The address form and the two dialogs were a first-visit flow and weren't in the DOM, so their shapes are a guess from IMG_0885/0886. ChatGPT read with the Safari computed-style emulation (fixture-chatgpt-bands). Scratch scripts (cap.js, e-*.js, safari-cs.js, cg-phone.js) stayed in the scratchpad.

**SW-1 Sol VIP popup (release blocker class): caused by Aura.**
- The popup's `role=dialog` wrapper has no box (0 × 0); the panel, close button and scrim are `position: fixed` children. `reopaqueOverlays` skips 0-size ARIA roots; `stickyInfoFor` called every fixed child of an overlay "overlay chrome" (`stickySkipReason 'overlay-chrome'`); `collectLayerCandidates` skips fixed children; `visitOverlayModalWalk` needs `!isOverlayChrome`. So nothing decided the panel, the static sheet stripped its fill, and its text sat over the page (and the photo) from the first frame.
- **Fix (general):** a fixed child of an overlay counts as overlay chrome only while its overlay host's box covers it (`isCoveredOverlayChrome`, 2 px slop). A fixed panel under a boxless or smaller host is its own layer and is decided like any fixed layer (its own fill decides; in the first frame by S15's `settleRevealedFixedLayers`).
- Live after: popup opaque and readable from its first frame, both themes. Left: SUBMIT loses its pill (Evergage copies the page's computed colors into the button at insert time, i.e. Aura's cleared fill); unthemed, the popup has no scrim either and the tour bubble overlaps it too.

**LH-1 / LH-2 portal address sheet and dialogs (guessed from the screenshots).** The dim covers only the content area under the title, so the layers sit in the content container. Two shapes no path handled:
- A Headless UI-style `role=dialog` root with no box and fixed children (the address sheet, the Welcome dialog): Sol's shape, fixed by the same change.
- A covering `position: absolute` sheet with no role (`absolute inset-0 z-40 bg-card`, the Thank-you screen): **fix (general):** `isCoveringAbsoluteSheet` (absolute, z-index > 0, covers the screen like an overlay sheet) is nominated by `visitPopoverElement` and collected by `decideRevealedFixedLayers`, and decided like a popover (`decidePopover`, extracted from `smallSurfaceSteps`) in the next frame.
- `FAST_FIXED_MAX_ROOTS` 4 → 8: a sheet, a dialog, a scrim and an alert arriving in one batch (five layers) left the fifth waiting for the pass.
- No shadow roots on the portal, so pseudo masks in shadow roots stay deferred (not the same fix).

**SW-2 Sol CALL cell:** the 80 px `<a>` tile in the bottom bar was under `collectLayerCandidates`' 40 % width cut. A direct child of a layer at least `MEDIA_PANEL_MIN_WIDTH` wide and ≥ 90 % of the layer's height counts as a cell. Fixed live.

**CG-5 ChatGPT drawer bottom: last guess, unverified; then stopped (your call).** With the emulation, S15 already paints the bottom fade (`span.x10l6tqk.x17y0mx6.x8knxv4`, a masked gradient) and band (`x1sz1757`) in Chromium; there are no token gradient classes in the drawer, and Chromium already matches `hover: none` / `pointer: coarse`. The guess: the drawer leaf paint also takes a fill a rounding step off the drawer's color (`H.sameDrawerFill`, ±2 per channel; P3 → sRGB rounding on the phone), and a gradient whose stops are only the drawer's color (`H.drawerFillGradient`, repainted with the theme token; reverted with the drawer). If the bottom is still gray on the phone, it's carried.

**SW-3 / banner: carried.** The close X is an SVG with `stroke: rgb(6,61,90)`, the RESOURCES / RESIDENTS icons SVGs with `fill: black`: C9 (icon contrast) isn't implemented. The announcement banner is a rotating light-blue gradient: noted, carried.

**Harness: text over text.** `lowContrastInPage` gained an overlap detector: each on-screen text's first line is hit-tested at 0.2 / 0.5 / 0.8 of its width (into shadow roots via `shadowRoot.elementsFromPoint`); a text with another text under it and no opaque fill between counts (ancestors' fills count as fills between, their text doesn't count as under). Text in a layer (dialog, popover, `role=dialog/alertdialog`, `aria-modal`, or a fixed box covering ≥ 50 % of the screen) drawn straight over a non-layer photo counts too. New "Text over text" column, items in the readability table, a row in `--compare`. Limit: hit-testing skips `pointer-events: none` boxes. On the S16 tree it reads 0 everywhere except the two carousel fixtures (`fixture-controls`, `fixture-readability`: arrow buttons over slides, by design, same on S15).
- **Live popup sweep (view only, nothing dismissed):** 0 on S15 and S16 on Guardian (sheet opaque), BBC, Allrecipes, Medium, Zara, Weather.com, BuzzFeed (OneTrust opaque), Time Out, IKEA (scrim themed), NBC. Bot walls: Forbes, Apartments.com, Sephora, USA Today. No shapes beyond the two fixed above.

**Fixtures (new; each fails on S15 and passes on S16, first-frame checks):**
- `fixture-vip-popup`: an Evergage-shaped popup (boxless `role=dialog`, fixed scrim / panel / close) over a photo, inserted at 1.5 s. S15: 12/12 frames and 3/3 late reads with no opaque fill, 5 text-over-text items. S16: 0 / 0 / 0.
- `fixture-portal-dialogs` (Safari computed style emulated): A address sheet and B welcome dialog (boxless Headless-UI root, fixed children), C absolute no-role sheet, D Radix fixed alertdialog, inserted late into a transformed content container. S15: A / B / C 15 / 15 / 15 bare-text frames, D 0, 9 text-over-text items. S16: 0 everywhere, both themes.
- Unit tests: `sameDrawerFill` / `drawerFillGradient` (2), `isCoveredOverlayChrome` and `isCoveringAbsoluteSheet` decisions (extracted from content.js), a source check for the layer-cell condition. `npm run test:engine`: 326 passed.

**A/B vs `322cbd8` (ab16):** 61 offline pages (fixtures + snapshots), Aura dark and light themes, visual + typing, `--no-shots`; per page scheme (dark, then light) S15, S16, S16, S15, each load-gated (< 6), no engine edits during it (S16 = scratch copy `eng-s16`, S15 = `../Aura-s15`).

| per run (dark theme / light theme) | S15 | S16 |
|---|---|---|
| Layout Δ | 0 (all 8 runs) | 0 |
| Low-contrast text | 2 / 6 | 2 / 6 |
| Control text < 4.5:1 | 18–19 / 177–178 | 18–19 / 177–178 |
| Icons < 3:1, bright slabs | 8 / 2, 0–1 / 0 | same |
| **Text over text** | 18 / 18 | **4 / 4** (vip-popup 5 → 0, portal-dialogs 9 → 0; the 4 left are the carousel arrows) |
| Late inserts low frames (dark / light) | 20–21 / 12 | 20–21 / 12 |
| Late inserts below the fold frame 3+ | 12–15 / 10 | 13–15 / 10 |
| Typing first-4 s p95, median of 3 pages | 17–28 / 19–31 ms | 13–28 / 12–27 ms |
| Aura ms, sum of 61 loads | 22.4–23.7 / 21.3–21.7 s | 20.9–23.2 / 19.2–21.7 s |
| Max Aura task | 498–505 / 494–518 ms | 448–561 / 450–518 ms |

- **Same-engine noise:** paint diffs S15 vs S15 show only GitHub's carousel pagination button; S16 vs S16 only `fixture-google-aimode-deep` light (DOM differs, 119 vs 122 elements: not comparable). Aura ms differs by up to 2.5 s between two runs of the same engine; late inserts "last low ms" swing 133 ↔ 199 ms on the same engine.
- **Paint differences, all explained:** only the two new fixtures (the popup panel, the address and welcome panels, the Thank-you sheet get the theme fill; the scrims get the themed scrim), plus GitHub's carousel and aimode-deep (noise, above). No differences on any other page.
- **Typing confirmed with short interleaved runs** (google-aimode, google-aimode-deep, hydration; dark scheme; 3 S15 and 3 S16 runs alternating): first-4 s p95 aimode 20–22 vs 21–25 ms, aimode-deep 23–26 vs 21–25, hydration 32–43 vs 30–41; settled p95 level; **Aura ms while typing 131 vs 131.5 ms (mean)**; `subPasses` the same steps at the same cost (S16 `settleRevealedLayers` runs more often, 733 vs 439 calls over 6 sessions, +4 ms total). The p95 wobble is the browser, not Aura's work.
- **Max task:** the 560 ms outliers were `fixture-chatgpt-bands` (dark theme, two S16 runs vs ~500). Interleaved, 3 pairs: S15 493–529, S16 503–520 ms; the drawer step `visitStickyElement` 490–524 vs 502–518 ms.
- Fixture checks: identical on S15 and S16 except the two new fixtures. `fixture-gmail-mobile` dark theme green in every run; the light-theme GM-1/GM-3 failures, KR-1 boot-screen (2) and the LT-1 infinite-scroll count (1–4, both engines) are S15's too.

**Not done / carried:**
- SW-3 dark icons (C9), Sol's light banner, the SUBMIT pill (Evergage copies computed colors), CG-5 if the guess fails on the phone, CG-6 (after release, your call), the long sliced full pass on Amazon at phone speed (C8 remainder).
- From the Session 14 carry list, not reached: field arrows (C9), Airbnb's re-mounted "All" tab, G-9/G-11, KR-1, TG-3, X-19, AM-3, the blocker list audit, the curtain detector.
- LH-1 / LH-2 are fixed only for the guessed shapes; if the portal's first-visit flow shows again, the phone is the check.

### Session 15 (Nov 28): AM-6 Amazon ☰, PS-1 PlayStation first frames, CG-5/CG-1b ChatGPT bands, C8 `reopaqueTopChrome`. Not committed. Baseline `e4ef888` (S14, committed at the start; worktree `../Aura-s14`)
**Reads (phone-shaped: Playwright iPhone 15 Pro, Chromium 1243, dark scheme, P3 emulated, Forest theme like the screenshots, view only):** IMG_0868–0876 first. Amazon "nike hat" results: open ☰, ~3 s, X, reopen, per-frame timeline of `#hmenu-container` / canvas / backdrop / close icon and `elementFromPoint` at the ☰, Aura off vs S13 vs S14, also tapped right after DOMContentLoaded at 4× CPU. PlayStation `/en-us/support/account/`: per-frame card and hero paint from the first frame, a style-write hook with stacks on the cards, the pass timeline. ChatGPT: CDP matched rules for the drawer bands, both stylesheets grepped for Safari-only branches, the 21 `@supports (-webkit-touch-callout: none)` rules forced in Chromium, then Safari's computed-style behavior emulated. Scratch scripts (amcap.js, pscap.js, pspt.js, cgread.js, cgcap.js, cgchk.js, lt1cap.js) stayed in the session scratchpad.

**AM-6 Amazon ☰ (release blocker): not caused by S14; S13 does the same.**
- **The stuck X (0870).** With Aura off, Amazon slides the drawer out with a CSS transition and drops `.hmenu-visible` on `transitionend` (280 ms). With Aura on, the close's class flip re-probes the tracked menu root, and the probe's `data-aura-notrans` was `transition: none`: that *cancels* a running transition, so `transitionend` never fired. `.hmenu-visible` stayed, the backdrop (opacity 0 but hit-testable) covered the ☰, and the close X sat at its left edge. `elementFromPoint` at the ☰ after the close: `#hmenu-canvas-background`; a tap there can't reopen. The open's `transitionend` was cancelled too.
- **The transparent first open (0868).** The sheet strips a late fixed layer's fill the moment it exists, and only the pass's element walk found fixed layers. Tapped right after load at 4× CPU, the canvas and backdrop stayed `rgba(0,0,0,0)` for the whole 2.5 s open: drawer text straight over the page, no scrim.
- **Fixes (general):**
  - `[data-aura-notrans]` is `transition-duration: 0s; transition-delay: 0s`, not `transition: none`. Aura's own writes still start no transition; a transition the site is running keeps its property listed, so it finishes and its `transitionend` fires (CSS Transitions spec; Chromium verified, WebKit by the phone check).
  - `settleRevealedFixedLayers`: a fixed or sticky layer that isn't a layer root yet, inserted or revealed by a class/state flip (the node and two levels below, ≤ 32 style reads, ≤ 4 layers), is decided in the next animation frame, before it paints. Candidates are collected in the observer callback with no style read (a read there cost up to 760 ms on live Amazon at 4×: it forced the style of everything the site had just changed); each one is decided once per class state.
- Live after: closes (container hidden, ☰ reachable), reopens, canvas opaque in every sampled frame, early tap at 4× included.

**PS-1 PlayStation Support: three steps, all in S14 too.**
- The cards are `div.tile__btn[role=button]`: `linear-gradient(0deg, rgba(255,255,255,.88), rgba(255,255,255,.4))` plus a backdrop blur. `effectiveBackground` counts a gradient as a fill only when every stop is ≥ 0.5 alpha, so to the fast text paths the titles sat on the bare theme: at the nav's fade-in `animationstart`, `contrastAnimatedSubtree → fastContrast` wrote the pale theme text at 1.5 s. The card was decided by the pass's `settleButtons` ~10 s later (a 3,600-element page; the full pass ran 6.8–8.9 s sliced): 0873.
- The next pass's `visitShellElement` then cleared Aura's own card fill (it skipped overlay and layer paints, not button, fade or light-surface paints): the see-through gray of 0874. Then `settleFades` gave the gradient a themed fade: 0875.
- The hero is a `url()` photo on `div.cmp-container`; its scrim came from `settleBackgroundImages` at the end of the walk (> 9 s).
- **Fixes (general):**
  - *Text waits:* `H.translucentPaintUnder` blends the see-through paint under the text (translucent fills and each gradient's most opaque stop, ≥ 0.15 alpha, over the first opaque fill or the theme), and the fast text paths (`fastContrast`, the first-screen step) skip a write that wouldn't reach 3:1 on it. The text keeps the site's color until its fill is decided.
  - *Fill and text together:* `contrastAnimatedSubtree` settles the subtree's buttons (≤ 24) before its text, as the added-node path does.
  - *No self-undo:* `visitShellElement` never clears a fill Aura painted (`auraWroteInlineBg`, button paints, state controls).
  - *First-screen photos:* the first screen's `url()` backgrounds start sampling at the start of the pass (`firstScreenContrastSteps`), not after the walk.
- Live after: cards themed together with their text at 1.4 s (one change, no flip); no frame with light text on a light fill; hero scrim at 2.6 s (was ~9 s; the image has to be sampled, so not frame 1).

**CG-5 / CG-1b / CG-4 ChatGPT bands: not a CSS branch; how the engine finds the drawer's token.**
- The header and footer bands are absolute spans whose only paint is `.xkwynen { background-color: var(--x38ouj3) }` (→ `--x17e9krr`, light-dark via lightningcss, `oklch(24.7759% 0 none)` in the P3 branch). ChatGPT has 21 `@supports (-webkit-touch-callout: none)` rules (the "swipable layout"); forcing them in Chromium (stylesheets rewritten in flight, `CSS.supports` patched) applied them but changed nothing in the drawer: the swipable layout is chosen by script.
- `markDrawerSheet` overrides the drawer's color token by listing the drawer's custom properties with `getComputedStyle` (`cs.length` / `cs[i]`). Emulating a computed style that doesn't list custom properties (values still readable by name) reproduced IMG_0871 and 0876 exactly on S14: gray bands and fade, the gear dark on dark on the light theme. So Safari's computed style evidently doesn't list them the way Chromium's does, and on the phone the fallback is the path: paint the drawer's leaves that match its fill.
- That fallback ran once, at mark time; and when the drawer itself is painted, the layer rule releases what it painted below it (`releaseLayerPaint`), and spans aren't stripped by the sheet, so the bands went back to #212121 (the "theme, then revert" of CG-5).
- **Fix:** the leaf paint runs after every layer decision of the drawer (`visitStickyElement`), skips a leaf only while its inline paint is still ours, and a released layer paint on such a leaf falls back to the drawer paint in the same step (`repaintDrawerSheetLeaf`). Emulated: both opens themed in every frame over 7 s; normal Chromium unchanged. CG-4 (Safari's toolbar follows the bottom-most paint) can only be checked on the phone.
- **Not fixed, proposed (CG-6):** the drawer's "Log in" on the light theme is `oklch(37.5% 0 0 / .5)` over the light sheet, mid-gray, with white text (~2.8:1). The contrast model treats any fill ≥ 0.5 alpha as opaque. The general fix is to blend translucent fills over what's under them in `effectiveBackground`; it changes contrast decisions on every page with translucent fills, so it needs its own A/B. Asked.

**C8 perf (LT-1 at phone speed).**
- `reopaqueTopChrome`: every seed (header, nav, form, input, textarea) walked its ancestors to `<body>`, judging each with `isTopChromeBar`; seeds share most ancestors. The outermost bar at or above each node is memoized per call (same answers; nodes under a found bar aren't judged). Live Amazon at 4×: 438–571 ms per read (single calls up to 475 ms) → below the top-14 steps. No slicing needed.
- Back-to-back passes on Amazon at 4×: what's there is one full pass that runs in slices for 36–42 s (both engines), with the LT-1 queue competing. Its cost is mostly the style recalc the first read of each slice forces after Amazon's mutations (attributed to `visitShellElement` ≈ 2 s). Not changed (bigger than this session); carried with this analysis.

| Live Amazon "covid test", 4× CPU, 30 flicks (2 alternating rounds) | S14 | S15 |
|---|---|---|
| Aura ms per read | 11.3 / 10.4 s | 9.4 / 9.1 s |
| Max Aura task | 634 / 475 ms | 510 / 392 ms |
| Aura tasks ≥ 50 ms | 43 / 39 | 32 / 31 |
| `reopaqueTopChrome` total / max | 438 / 438, 571 / 475 ms | < top 14 |
| Low text on screen after inserts (batch-frames) | 18 / 21 | 19 / 62 (25 inserts: a different page; noisy) |

| `fixture-infinite-scroll`, 4× CPU, dark theme (3 alternating rounds, load < 6) | S14 | S15 |
|---|---|---|
| Low text on screen, first 6 frames (batch-frames) | 5, 4, 5 | 5, 5, 5 |
| Below the fold, frame 3+ | 12, 12, 12 | 12, 12, 12 |
| White "See options", first 6 frames | 3, 3, 4 | 3, 3, 3 |
| Aura ms (load) | 285, 280, 270 | 315, 244, 346 |

**Fixtures (new; each fails on S14 and passes on S15, first-frame checks):**
- `fixture-amazon-menu`: a menu built on the first open, closed by class flip + `transitionend`, reopened by a tap at the ☰ (whatever is on top gets it). S14: first open 12/12 frames without a fill, ☰ covered, X left, no reopen, reopen 12/12, ☰ covered again. S15: 0 everywhere, 1× and 4×, dark and light.
- `fixture-playstation-support`: a bright photo hero with the white section fade, translucent white-gradient cards at load (A), faded in (B), inserted with `transition: background` (C), 3,000 filler elements. S14 dark: A 8, B 12 light-text frames, 2 self-undo flips, hero unscrimmed at 1.5 and 3 s at 4×. S15: 0 / 0 / 0, hero 1/2 at 4× (sampled by 3 s).
- `fixture-chatgpt-bands`: fixture-chatgpt-phone's drawer with Safari's computed style emulated in the page, bands mounted per open. S14: 11 / 10 gray-band frames (purple and light themes). S15: 0 / 0.
- `fixture-urbanplates` gained a U-1 check (frames with the site's near-white label fill after focus; see the A/B). Frozen S15 before the fix: 7–8 dark, 42 light; S14 and S15 after: 0, 1× and 4×.
- Unit tests: `translucentPaintUnder` / `readsOnTranslucentPaint` (3), a source check that the notrans rule is zero duration, never `transition: none`, and one that the authored-paint probe reads a running fade at its end. `npm run test:engine`: 321 passed.

**A/B vs `e4ef888` (ab15):** 59 offline pages (fixtures + snapshots), Aura dark and light themes, visual + typing, `--no-shots`; per page scheme (dark, then light) S14, S15, S15, S14, each run load-gated (< 6); engines frozen (S15 = scratch copy `eng-s15`, S14 = `../Aura-s14`).

| per run (dark theme / light theme) | S14 | S15 |
|---|---|---|
| Layout Δ | 0 (all 8 runs) | 0 |
| Readability `low` (dark theme) | 6 | 2 (PS-1 cards 4 → 0) |
| Readability `lowControl` (light theme) | 169–170 | 175–176 (amazon-menu +6: the menu is now open and opaque at the read, so controls under its scrim count; the S14 menu was see-through) |
| Late inserts low / off (dark theme) | 21 / 13 | 20–21 / 13 |
| Late inserts low / off (light theme) | 12 / 10 | 12 / 10 |
| Typing p95, median of 3 pages | 23.5–30.7 ms | 21.8–33.7 ms |
| Aura ms, sum of 59 loads | 18.2–22.5 s | 19.2–27.0 s (same-engine spread up to 6 s) |

- **Same-engine noise:** paint diffs S14 vs S14 and S15 vs S15 show only GitHub's carousel pagination button (`snapshot-github-home`, which slide is active at the read). Aura ms differs by up to 6 s between two runs of the same engine. Typing had two machine stalls on S15 runs (one page 192 ms; all four google-aimode pages ~453 ms in one run, identical across pages and themes) and invalid key pairing on one S14 run.
- **Typing confirmed with short interleaved runs** (typing pages only, light scheme, 3 pairs, then fixture-hydration's light theme, 4 more pairs): google-aimode and google-aimode-deep level (S14 21.8–25.4, S15 20.6–24.8 ms); hydration light S14 29.3–35.6 (median 32.4), S15 30.7–37.8 (median 32.8). `subPasses` the same steps at the same cost (`settleButtons` 141–183 vs 124–177 ms).
- **Max task:** the outliers were `fixture-chatgpt-bands` (S15 779 and 1376 ms in two dark-scheme runs vs ~450). Interleaved, 4 pairs: S15 445–465, S14 446–482 ms. S15 runs 7 passes on that page vs 4 (+~60 ms Aura time): the drawer decided on each open, which is what keeps the bands themed.
- **Paint differences, all explained:**
  - `fixture-playstation-support` (dark theme): 4 `div.tile__btn` get the theme card fill under their white titles (PS-1, intended).
  - `snapshot-github-home`: carousel pagination, also between same-engine runs (noise).
  - **`fixture-urbanplates` / `snapshot-urbanplates`, the focused search label (U-1): a regression, fixed.** The label gets `background: #f7f8f4` on focus with `transition: all .3s`. S14's `transition: none` probe mark cut that fade short, so `settleMasks` read the final fill on focus and painted the slab. With AM-6's zero-duration mark the fade runs on, `settleMasks` read `rgba(247,248,244,0)` at its first frame and left it, the site's near-white faded in under white text for ~150 ms until a pass's `visitBrightElement` cleared it, and when the pass was late (one dark-scheme run) it stayed: white on near-white. **Fix (general, read only):** `readAuthoredPaint` takes a running background-color or opacity transition's end keyframe (`fadeEndPaint`, `getKeyframes()`); nothing is cancelled. Traced after: slab painted in the focus frame (91 ms), as on S14, no near-white frame.
- `fixture-gmail-mobile` dark theme green in every run; the light-theme GM-1/GM-3 failures are S14's too.
- **Confirmation round (ab15b: the fixed engine frozen as `eng-s15b`, vs S14, one round per scheme, load-gated, no edits during it):** layout Δ 0; readability the same as ab15 (dark theme `low` 2 vs 6; light theme `lowControl` 175–176 vs 169–170, the amazon-menu scrim); late inserts 20–21 / 13–14 vs 21–22 / 14; typing p95 medians 26.7–29.9 vs 28.6–29.5 ms; Aura ms 19.2–23.1 vs 20.8–23.2 s; max task 441–511 vs 494–515 ms. Paint vs S14: only the PlayStation cards (intended) and GitHub's carousel (noise); **Urban Plates' label now paints as on S14** (S15 → S15b: transparent / #f7f8f4 → the slab, both themes). One more: `snapshot-youtube`, light scheme, dark theme, `html` text 241 ↔ 255 (both readable on the dark fill). Interleaved S15 vs S15b runs flip it the other way (S15 255, S15b 241, twice), so it's run timing, not the engine.

**Not done / carried:**
- CG-6 (proposed, waiting for your call), the long sliced full pass on Amazon at phone speed (C8 remainder), the Amazon drawer's light-gray section bars (C12, minor) and X-20's blue square while open.
- From the Session 14 carry list, not reached: field arrows (C9), Airbnb's re-mounted "All" tab, G-9/G-11, KR-1, C9 icons, TG-3, X-19, AM-3, the blocker list audit, the curtain detector.

### Session 14 (Nov 27): LT-1 late content, C12b form fields, AM-5, CG-3 on light themes. CG-5/CG-1b/CG-4 waiting for a screen recording. Not committed. Baseline `562296a` (S13 + 13b, committed at the start; worktree `../Aura-s13`)
**Reads (phone-shaped: Playwright iPhone 15 Pro, Chromium 1243, dark scheme, P3 emulated, Aura on, view only):**
- Screenshots first: IMG_0861/0862 (Amazon), 0858/0859 (ChatGPT), 0849/0850 (Sony).
- Amazon search ("covid test") and Airbnb home + San Diego search, slow thumb scrolling (30 flicks of ~half a screen), with a new per-insert sampler.
- One Amazon and one Airbnb card read with `phone-dump.js`; AmazonUI's mobile CSS fetched (public stylesheet) for AM-5's `a-button`.
- ChatGPT ☰ open → per-frame dump through 1.6 s → close → reopen (purple theme, P3).
- One-off scripts (lt1cap.js, carddump.js, cgcap.js, whyl.js) stayed in the session scratchpad.

**LT-1 cause (your lead, confirmed):**
- `contrastAddedNodes` dropped the whole batch once it passed 300 elements (it didn't truncate). Live batches: Amazon 375, 448 and 3,217 elements; Airbnb rows of 520–534 and 1,989 (search). Every one showed the site's dark text in all 12 sampled frames and still at 2 s; batches under 300 (Amazon 187) were themed in frame 1.
- Why it took seconds, not 150 ms: Amazon mutates constantly, so its passes run back to back (one took 4.3 s on the Mac). A pass collects its elements when it starts, so cards inserted during it waited for the next one.
- A second hole: a row appended and then filled in the same task counted its cards twice (once inside the row, once as their own records), so a 157-element row read as 314 and bailed too.
- `fastContrast` writing only on the bare theme background (your second lead) is right as a rule: it is what keeps one change instead of two. It became a problem only because nothing cleared a late card's light surfaces before the pass, which is AM-5.

**Options weighed (recommendation: the first, with the second folded in; the third not done):**
- *Viewport-first, frame-bounded chunks* instead of bailing: what the fix does.
- *Content near the viewport themed before it scrolls in:* the same queue does this. Cards inserted below the fold are decided in 8 ms slices right after the insert, newest batch first.
- *Decisions reused for repeated card markup:* little to gain. The cost per element is the style and box reads (~40 µs on the Mac, ~130 µs at 4× CPU), which reuse can't skip, and reusing a decision across elements risks a wrong one when a card differs (a badge, a sale price). Not built.

**Fix (general, layout unchanged):**
- Added elements are collected once per batch (`H.collectAddedElements`, deduped), up to 8,000.
- **Small batches (≤ 300)** are decided in the observer callback as before. New: on dark themes the light-surface step (`visitBrightElement`) runs on them first, within 6 ms after the first read has laid them out; whatever it doesn't reach is queued, and its text decided again after.
- **Big batches** are decided in the next animation frame, before it paints (not in the callback: the first read lays out the new cards, which at the end of the site's task made that task long and was wasted when the site changed the page again before the frame).
  - Order (`H.splitAddedByViewport`): on-screen text, near text (half a screen above to 1.5 screens below), then wrappers; unrendered elements left out.
  - Light surfaces first, then text, within 12 ms; the rest is queued.
- **Queue:** 8 ms slices (`setTimeout`), never while typing. Every batch's surfaces and text, newest batch first, before any batch's wrappers. The newest batch is where a feed is being scrolled to, and an older batch's text must not wait behind a newer one's 1,900 wrappers (seen live on Amazon).
- Decisions in one run read the running animations once (`document.getAnimations()`), not `getAnimations()` on 8 ancestors per element.
- **AM-5 (Amazon "See options"):** the white `span.a-button` around a link is a late card's surface. The text was decided fast, but the white waited for a pass's light-surface step, seconds on Amazon at phone speed (0861 → 0862: text themed, buttons still white). The light-surface step on added nodes clears it in the same frame. In Chromium, Amazon serves "Add to cart" there instead, so the live check is the fixture plus your phone.
- **CG-3 on light themes:** inside a dialog, menu or drawer sheet the sheet forces `-webkit-text-fill-color` to the theme text on every descendant, so a contrast decision written to `color` alone never showed (ChatGPT's blue "Chat": white picked, black shown, 4.41:1). When an element's fill is forced to something other than its color (and isn't transparent, as with gradient text), the decision now writes the fill too. "Chat" now shows white at 4.77:1.
- **C12b form fields (SY-1):** `select`, `textarea` and text-like `input`s are C12 slab controls. A light gradient on a field (old form kits: white to #f6f6f6), or a white tight wrapper the other steps left, takes a theme shade apart from what it sits on, and the field text is re-checked against it.
  - In Chromium, S13 already themed a white `<select>`, a select with `background: #fff url(arrow)`, a select in a white wrapper, a white custom dropdown link and white inputs. Only the gradient field stayed white with white text (1.04:1).
  - Sony's real markup is unread (behind your reset email). The phone's pale text is mint, which is the theme's *link* color, so Sony's dropdown may be a link-styled custom control or a gradient field. Both shapes are now covered; confirm on the phone.

**Harness:**
- **Late-insert metric** (every themed visual run, report section "Late inserts", and `--compare`). After the load event, each batch of added nodes that holds text is followed: up to 200 text elements, checked against the fill behind them in each of the next 12 frames and at 0.5, 1 and 2 s.
  - Low frames = (insert, frame) pairs with text under 3:1 on screen.
  - Below the fold = low text anywhere from frame 3 on.
  - Also: inserts low in frame 1, low after 0.5 s, last low time.
  - The sampler's frame callback is registered from an observer created after Aura's, so it reads the frame as painted.
- **Actions window:** Aura ms, longest Aura task and frame gaps while a site's actions run (late inserts, menus), in `--compare`.
- **Field detectors:**
  - A `<select>`'s shown option and an input's or textarea's value at 4.5:1, a placeholder at 3:1, reported with the control text (`field …`).
  - The bright-slab detector covers fields and wrappers up to two levels above a control (AmazonUI).
- The probe's color parser reads `oklch`/`lab`/`color(display-p3)` through a canvas (P3 emulation).
- **Fixtures:**
  - `fixture-infinite-scroll` (new): five batches as the page scrolls:
    - A: 16 Amazon cards set with `innerHTML`;
    - B: a row of 12 Airbnb cards appended one by one;
    - C: a re-render replacing the last group;
    - D: 10 cards prefetched 3 screens down;
    - E: 2 cards (control).
    Checks: low text on screen in the first 6 frames; below the fold from frame 3; still low at 1 s; AmazonUI's white "See options" on screen in the first 6 frames. The samplers register one microtask after the insert, after the observers.
  - `fixture-fields` (new): six generic white-dropdown and field shapes, Sony's skip link and disabled "Continue", and AmazonUI's "See options" with its own CSS.

| Check (dark theme, dark scheme) | S13 | S14 |
|---|---|---|
| LT-1 low text on screen, first 6 frames after each insert (batch-frames) | 12 | 0 |
| LT-1 low text below the fold, frame 3+ | 16 | 0 (1 in 1 of 6 runs: done by frame 4) |
| LT-1/AM-5 white "See options" on screen, first 6 frames | 6 | 0 |
| Same fixture at 4× CPU (≈ phone speed): on screen / below the fold / white buttons | 13 / 16 / 10 | 4 / 12 / 0 |
| SY-1 field text under 4.5:1 / light field fills | 1 / 1 | 0 / 0 |
| CG-3 "Chat" unreadable, light theme | 1 | 0 |

- At 4×, every batch is themed in the frame it first paints. What's left is batch D (prefetched 3 screens down), which the fixture scrolls into view 0.2–0.8 s later, before the queue reaches it: at 4× the queue gets one 8 ms slice per frame or so while the pass runs too.
- Observer tasks at 4×: 29.5 ms, same as S13 (30.4). The frame callback for a 769-element batch takes ~70 ms at 4×, most of it the new cards' layout, which that frame does anyway. Max frame gap at 4× is 233–250 ms vs S13's 200–233 ms. At 1×: Aura max task 19–23 ms, frame gaps ≥ 50 ms: 0–3.

**Live (Amazon, Airbnb; same scroll script, S13 vs S14):**

| Page | Low text on screen after inserts, batch-frames (element-frames): S13 → S14 | Inserts low in their first frame |
|---|---|---|
| Amazon search | 20 (723), 11 (321), 6 (96) → 0, 0, 10 (120), 5 (55) | S14: 0 in every run |
| Airbnb home | 64 (607), 69 (765) → 18 (66), 0 | 5, 7 → 1, 0 |
| Airbnb search | 37 (48), 38 (49) → 17 (25), 39 (75) | 1, 1 → 0, 2 |

- **Amazon:** the cards are now themed in their first frame. The remaining on-screen frames are a 2,079-element batch whose below-the-fold part was still queued when it scrolled in (~1 s). On Amazon the queue is starved by Aura's own pass. `reopaqueTopChrome` is one unsliced step of up to 220 ms a call (1.1 s over a 30 s read, S13 too), and passes run back to back: Aura ms ≈ 10.5 s per read on both engines. That's the C8 perf item, next.
- **Airbnb search:** the same set on both engines, so like for like. Map labels over map tiles make up ~33 of the frames on each, likely a sampler false positive: the tiles are images, which the sampler doesn't see as the fill. The tab bar's "Explore" label adds 4: its own color transition, which S13 deliberately waits out. S14 adds one batch (241 elements) with 26 text elements dark in frame 1 only, themed by frame 2: most likely text under a surface the 6 ms light-surface budget in the callback didn't reach, so it was decided from the queue.
- Airbnb's "All" category tab (5 elements, dark for ~2 s at ~4 s, both engines) is a selected tab re-mounted at hydration. Its fill is a sibling layer, which the C12 control step owns. A load case, not scroll; listed below.

**CG-5 / CG-1b / CG-4 (ChatGPT drawer): not reproduced, waiting for your recording.**
- On S13, the live drawer with P3 emulated keeps its bottom bands themed through 1.6 s on the first open and the reopen. The bands are themed through CSS (the token override), with no inline paint and no Aura marks.
- Leads, unconfirmed:
  - `markDrawerSheet` themes the drawer through its color token by an exact RGB match. If WebKit doesn't list custom properties in `getComputedStyle`, or rounds the oklch token differently, no token matches. It then falls back to painting the drawer's empty filled children inline, once.
  - If ChatGPT re-mounts those band spans (at the `role=dialog` flip, for example), the new spans come back gray. That fits theme → revert.
  - A gray bottom band is also what Safari would sample for its toolbar (CG-4).
- The fix would make the fallback hold for re-mounted children and compare tokens with a tolerance. Waiting for the recording before building it (rule: a read that can't reproduce the screenshots stops for a recording).

**A/B vs `562296a` (ab14):** 56 offline pages × dark and light Aura themes, visual + typing. Per page scheme, alternating S13, S14, S14, S13 (2 rounds), load-gated, engine frozen (`b480310c…`).

| | S13 (4 runs) | S14 (4 runs) |
|---|---|---|
| Layout Δ | 0 | 0 |
| Late-insert low text on screen, dark theme (batch-frames) | 29–31 | 20–21 |
| Late-insert low text below the fold frame 3+, dark theme | 43–44 | 12–13 |
| Late-insert low text, light theme | 7–10 / 7–8 | 0 / 0 |
| Detectors, dark theme (text / control / icon / slab) | 2 / 19–20 / 8 / 1–2 | 2 / 18–19 / 8 / 0–1 |
| Detectors, light theme | 4 / 168–169 / 2 / 0 | 4 / 168–169 / 2 / 0 |
| Aura ms, sum over 56 pages (load + 5 s) | 17.4–20.5 s | 17.6–21.8 s |
| Max Aura task | 143–319 ms | 140–214 ms |
| Typing p95 (median of fixtures) | 28.8–31.3 ms | 28.0–32.2 ms |
| fixture-gmail-mobile, dark theme | green | green |

- **Paint diffs S13 → S14:** only `fixture-fields` `select.f4` (white gradient → theme shade, the SY-1 fix), plus GitHub's hero chapter button, which flips the same way between same-engine runs (hover state).
- **One more diff explained:** 1 of the 4 S14 runs differs on `snapshot-amazon-suggest` (dark theme), 466 price/badge spans in off-screen carousel cards. That run's load was slow (Aura 3.4 s vs ~1.9 s), and those cards were still in the LT-1 queue at the first snapshot. The scrolled snapshot a few seconds later matches exactly (0 of 5419), the detectors are 0 in both runs, and nothing on screen differs.
- **Per page, consistently worse in every S14 run than in every S13 run:** only `fixture-hydration` (dark page scheme, dark theme), Aura ms 460–508 → 688–759. The difference is the new added-node decisions (`contrastAddedNodes`, ~130 ms over 70 calls, max 9.4 ms). On that page the max task is unchanged at 16–17 ms, there are no long tasks, typing p95 is not worse (37 → 33, 33 → 29), and it settles at 1496 ms vs 1601 ms. Consistently better: GitHub snapshot max task 65–67 → 39–40 ms.
- **Fixture checks:** S14 passes infinite-scroll (1 run in 4 has 1 below-the-fold frame), fields and CG-3 light, all of which fail on S13. Failing on both engines: KR-1 boot-screen (carried); GM-1/GM-3 under the *light* Aura theme (dark theme green).

**Not done / carried:**
- CG-5/CG-1b/CG-4 (recording).
- C8 perf: `reopaqueTopChrome` (unsliced, up to 220 ms/call on Amazon), back-to-back scoped passes on Amazon. Then LT-1's queue at phone speed gets its slices.
- Field arrows: a select's own `background-image` arrow (f2) and a wrapper's `::after` glyph (f3) stay dark on the now-dark field (C9 icons).
- Airbnb's re-mounted "All" tab (C12 control step on added nodes).
- G-9/G-11, KR-1, C9 icons (RL-1, DP-2, AM-2, Amazon "compare"), TG-3, X-19, AM-3, stacked-bar reject cache, C11 decide-once, Reddit vote group, the blocker list audit and the curtain detector: not reached this session.

### Session 13b (Nov 24): BB-1 Best Buy curtain. The cause was the content blocker, not the theme engine. Not committed. Engine unchanged (byte-identical to the S13 tree)
**Ground truth:** IMG_0823–0826 (green theme). The page shows themed, then a few seconds in the whole viewport turns flat theme color; scrolling does nothing; pull-to-refresh shows the page again, then the curtain returns. Your tests, in order: with Aura's theming off the page went **white** the same way; with the extension's content blocker off it was fine; of the blocker categories, **Annoyances** alone caused it.

**Cause (plain language):**
- On iOS Safari, Best Buy's app-banner code adds classes to `<body>`: `upper-smart-banner-sticky`, `lower-smart-banner-sticky`, `unstick-smart-banner` (CSS variables for the banner's height).
- The Annoyances list hides app banners with `[class*='smart-banner']`: a substring match, applied by Safari as `display: none !important`.
- The body's class contains "smart-banner", so Safari hid **the body itself**. Only the `<html>` background was left: white with theming off, the theme color with it on. Nothing to scroll; every reload repeats it when the banner code runs.
- Chrome (even with an iPhone UA) never gets those body classes, which is why no Chromium read reproduced it.

**What was ruled out on the way (reads in your Chrome, iPhone UA via the device toolbar, view only; Playwright got a body-less document from bestbuy.com, Aura on and off):**
- Best Buy's "Ask Blue" shell, `div#ask-blue-root[data-ask-blue-shell-root="floating"]`: an empty, transparent, `position: fixed; inset: 0; pointer-events: none; z-index: 1000` layer mounted ~5–11 s after load. The prime suspect, but S12 and S13, injected into the live phone-emulated page from localhost (with your local-network permission), left it transparent through 22 s, and a fixture of it passed on both engines.
- A random ConfirmIt survey (`#confirmIt-backdrop`, `rgb(29,37,44)` at opacity .65, z 1040, plus a card at z 1440): random, and a card would show above any curtain.
- Network blocks: on Best Buy the lists block only Google's ad and tag scripts (GPT, Floodlight, googleadservices, gtag); Ads and Trackers were not the cause.

**Fix (general, no per-site rule):**
- Every `css-display-none` selector in the blocker lists now ends in `:not(html):not(body)` (103 annoyances + 11 social selectors; ads/trackers have none). A hiding rule may hide an element on the page, never the page. Text-level edit of the 15 selector lines only.
- Confirmed live on bestbuy.com (phone UA) with the complete lists and each of the three body classes: old lists → body `display: none`, 32/32 grid points on bare `<html>`; new lists → body shown, 0/32, and `div.smart-banner` still hidden.
- **Unit test** `__tests__/contentBlockerRules.test.js` (in `test:engine`): every hiding selector carries the guard; no selector matches an `<html>`/`<body>` given every token the lists look for; BB-1's body class isn't hidden while a `.smart-banner` div still is. Fails 3/4 on the old lists, 4/4 on the new. `npm run test:engine`: 312/312.
- Safari compiles the rules only when the app reloads the blocker (`src/screens/ContentBlockerScreen.tsx`, on a category toggle). After installing, toggle any category off and on once.

**Sweep (view only, Playwright iPhone 15 Pro, dark scheme, ~15 s per page, scrolled):** the hiding rules over 29 sites (TEST_SITES + Home Depot, Costco, Target, Walmart, CNN, ESPN, WebMD, Booking, …). No rule matches page-sized content anywhere; the only larger matches are OneTrust's already-hidden preference center (0 px) and its `<style>` element. Bot walls (not bypassed): Ralph Lauren, Lowe's, Macy's, fox5sandiego, nytimes, x.com. Limit: Chromium can't see classes only Safari gets (BB-1's), which the html/body guard covers on every site.

**Not done, and why (the engine didn't make this curtain):**
- No engine edits: no change to `paintOverlaySheet`, `isOverlayCoveringSheet` call sites, `evaluateAuthoredLayer`, `markDrawerSheet`, GM-4, G-10, the settle steps, the bright pass or root fills. The engine was injected into the live page and never painted a covering layer. So no engine A/B (the Resources folder is identical to the S13 reference).
- The engine-side curtain guard, the safety-net revert, `fixture-curtains` and the run.js curtain detector are proposed for Session 14, not built. The provisional `fixture-bestbuy` (the Ask Blue shell) was removed: it modeled a non-cause.
- 0823's light gray button slab at the bottom: not re-read (it needs the phone's Safari markup); check it on the phone with the new build.

### Session 13 (Nov 23): P3 colors (CG-1b), C12 readability, C5b late surfaces, C11 photo pills. G-9/G-11, KR-1 and the rest carried to Session 14. Not committed. Baseline `1d89690` (worktree `../Aura-s12`)
**Reads (phone-shaped, view-only):**
- Screenshots IMG_0815–0822 first.
- Playwright iPhone 15 Pro (Chromium 1243, dark scheme, Aura loaded): Airbnb home + explore, Amazon results, ChatGPT drawer, booking.com.
- Your Chrome at 430 px (view only): Target. Playwright got a "Press & hold" bot wall, which I didn't touch.
- booking.com: the 5…1 survey didn't appear (it's random), so **BK-2's markup is unread**.
- `tools/harness/phone-dump.js` was used again; one-off read scripts stayed in the session scratchpad.

**The main finding: iPhones are P3 screens.**
- Sites ship `@media (color-gamut: p3)` branches whose colors compute as `oklch()`/`lab()`/`color(display-p3 …)`.
- The engine parsed none of them. ChatGPT's drawer tokens (`--x38ouj3` → `oklch(24.78% 0 none)` = #212121) were never matched, so the bands stayed gray with the fade, and the `oklch` circles were never decided.
- Headless Chromium isn't P3, so every read and fixture took the sRGB branch. That's why CG-1b passed here and failed on the phone.
- With `color-gamut: p3` emulated over CDP, the live drawer reproduced IMG_0815 exactly.
- Tailwind v4 and lightningcss emit `oklch` by default, so this reaches far beyond ChatGPT.

**Fixes (general rules, layout unchanged):**
- **Wide-gamut colors (CG-1b):**
  - `parseCssRgb` and the gradient color regex read `oklch`/`oklab`/`lab`/`lch`/`color(display-p3|srgb-linear|xyz…)`, converted to sRGB and clipped.
  - Drawer token values in those forms are matched.
  - Live (P3): bands and circles themed.
- **C12 light slabs (X-21, TG-4):**
  - On a dark theme, a button whose light neutral fill would stay as it shows takes a theme shade apart from what it sits on, with its text picked at 4.5:1.
  - A gradient keeps its colored stops (Target's "Ask Target" brand ring) and loses only the light ones.
  - Brand fills keep their color (neutral-only test).
- **C12 `settleControlSlabs` (new step after the button and state steps).** It owns what `settleButtons` doesn't reach:
  - empty absolute fill layers inside a control (Airbnb's chip spans, Ask Target's layers);
  - a tight wrapper that paints a control;
  - tabs, options, pressed toggles and labels.
  - Selected items get the theme highlight; the rest get a distinct shade.
  - Text under 4.5:1 is re-picked, and CSS background-image icons on a flipped fill are inverted. `<img>` is never inverted (logos).
  - A control's fill layers are no longer painted by the layer pass, so the selected chip stays the most prominent.
- **CG-3:** `aria-current` items are state controls, kept out of the strip. ChatGPT's blue "Chat" keeps its blue, with its text re-picked (white).
- **AM-4:** when the bright pass clears a small control box, its CSS icons are inverted in the same step. Amazon's filter glyph turned light; the search magnifier (AM-2) did too.
- **4.5:1 for fills Aura changed:** a button whose fill Aura stripped or repainted has its text decided at 4.5:1 (Target's ‹ disc: #666 on the theme, 3.2:1 before). A site's own fill keeps the 3:1 bar.
- **C5b decide on show/insert:**
  - `settleAddedSurfaces` runs the fade and mask visitors on added nodes and class/`hidden` flips in the observer callback, before the next frame. At most 160 elements per batch, never while typing.
  - That fixes A-6 (Airbnb inserts its left arrow and fade when the row scrolls) and R-5 (late "more replies" masks).
  - AM-1: a text field's own popups are decided when it **gains focus**, before the first keystroke. Amazon's `#suggestions2` is 0 px tall until typing starts, and passes wait while typing.
- **C11 photo pills (A-5):**
  - The cause: "laid over media" checked only the first media element under the anchor. Airbnb's first is a 329×18 `<picture>` strip; the photo `<img>` comes second.
  - It now checks the first 6, and `canvas` counts as media.
  - Panels in a layer over media are considered from 24 px wide. A light translucent one takes the theme color at its own alpha (93% on Airbnb), blur untouched.
  - Live: every "Guest favorite" pill is themed. CW-1 uses the same path; it can't be verified without a played round.
- **Contrast step mid-transition (found by the A/B pre-check):**
  - The contrast step could read a site background *transition* mid-fade and write black text. Urban Plates' white store cards (`transition: .3s`) are cleared by the strip.
  - This was the known "Urban Plates flake" (v1.0.1 list). The new step's extra style flush made it deterministic (11 black labels).
  - Now: only when a pick would be dark on a dark theme, running background transitions on the ancestors are checked (`getAnimations`), and the decision waits until they end.
  - 0 on every rerun. **The flake comes off the v1.0.1 list.**
- **Contrast step mid-fade, fixed after the A/B (it found an S13 regression):**
  - Urban Plates' store list kept the site's #4b5563 on the dark sidebar in 3 of 4 S13 runs (89 elements; S12 painted them white).
  - The A/B found two holes:
    - The recheck went through `fastContrast`, which only writes text that sits on the bare theme background. The cards' text sits on a card.
    - Text that read fine against the card *before* its fade (gray on white) was never rechecked.
  - Now:
    - The recheck writes its decision directly.
    - Text that would be unreadable on the theme while its fill is fading is rechecked when the fade ends.
    - One still fading when the shared timer fires waits for its own end.
  - The first version of this fix exposed an older path (`contrastAnimatedSubtree`, Session 8c): it read Airbnb's logo **mid keyframe animation** (gray → red, read as #99475e) and gave it the link blue in about half the runs.
  - Text whose own color (`color`/`fill`/`stroke`) is mid-transition, or mid a *finite* keyframe animation of it, is now decided when that ends. Repeating animations are decided as they read, as before.
  - 6 of 6 runs per scheme on Airbnb, Airbnb explore, Urban Plates and Walmart match frozen S13, plus Urban Plates fixed.
- **Harness:** the X-21, TG-4 and A-6 slab checks are scoped to dark pages. On the light Aura theme a white chip is correct, and they failed there on both engines.

**Harness:**
- **P3 emulated on every load:** `color-gamut: p3` over CDP; `--gamut srgb` turns it off.
- **Readability detectors** in every report and `--compare`, at +5 s and each action shot:
  - text < 3:1 (as before);
  - control text < 4.5:1;
  - icons < 3:1 (inline single-color SVG ≤ 48 px, fill or stroke);
  - bright slabs on dark pages: a control, or a fill layer or tight wrapper of one, that shows an opaque light neutral fill.
- The color parser falls back to a canvas for `oklch` and the like.
- `run.js` exports its injection and detectors for scripts.
- **Fixtures:**
  - `fixture-readability` (new): Airbnb chips, Ask Target, Target chip row + ‹ disc, Amazon filter, Airbnb photo pill, carousel arrow inserted on scroll.
  - `fixture-chatgpt-phone`: P3 `oklch` tokens, `--x1h28xhg`, the blue `aria-current` "Chat".
  - First-frame samplers in `fixture-reddit-late` (R-5), `fixture-search-toggle` (AM-1) and `fixture-readability` (A-6). Each starts on the next animation frame after the insert or keystroke.

| Check (purple theme, dark scheme) | S12 | S13 |
|---|---|---|
| CG-1b drawer parts left #212121 (P3 tokens) | 4 | 0 |
| CG-1b gray circles on a colored theme | 1 | 0 |
| CG-3 Chat pill lost its fill or unreadable | 1 | 0 |
| X-21 Airbnb chip layers left light | 2 | 0 |
| X-21 Ask Target layers left light / brand ring lost | 1 / 0 | 0 / 0 |
| TG-4 chips and ‹ disc left light | 3 | 0 |
| AM-4 filter glyph dark on a dark box | 1 | 0 |
| A-5 photo pill see-through | 1 | 0 |
| AM-1 dropdown see-through, first 8 frames after the first keystroke | 8 | 0 |
| R-5 late masks in the page color, first 6 frames (mask × frame) | 48 | 0 |
| A-6 inserted arrow/fade white, first 6 frames | 6 | 0 |
| KR-1 navy boot frames | 2 | 2 (Session 14) |

**Detector counts, all 54 offline pages (dark theme, dark scheme; pre-check, single run):** text < 3:1: 3 → 2; control text < 4.5:1: 38 → 32; icons < 3:1: 8 → 8; bright slabs: 46 → 0.

**A/B vs `1d89690` (ab13):**
- **Setup:**
  - All 54 offline pages; dark and light Aura themes; visual and typing scenarios.
  - Both schemes, 2 alternating rounds each (S12, S13, S13, S12), load-gated (< 6). The engine was frozen for those 8 runs.
  - After the mid-fade fix (above): one more full S13 run per scheme on the final engine (r4).
- **Layout Δ:** 0 in every run.
- **Detectors** (text < 3 / control text < 4.5 / icons < 3 / bright slabs). Identical in both rounds and in r4:

  | | S12 | S13 (final) |
  |---|---|---|
  | Dark theme, dark scheme | 3 / 38 / 8 / **46** | 2 / 32 / 8 / **0** |
  | Dark theme, light scheme | 3 / 39 / 8 / **49** | 2 / 33 / 8 / **1** |
  | Light theme, dark scheme | 13 / 192 / 3 / 0 | 7 / **193** / 3 / 0 |
  | Light theme, light scheme | 13 / 191 / 3 / 0 | 7 / **192** / 3 / 0 |

  - **The one count that went up (+1 control on the light theme):** ChatGPT's drawer.
    - S12 left it #212121 under the light theme: 5 labels at 1.3:1, counted as text.
    - S13 themes it. Its blue `aria-current` "Chat" keeps its brand blue, with **black text at 4.41:1**; white would give 4.77:1.
    - A real gain (1.3 → 4.41) that still misses 4.5. The pick for brand fills is a Session 14 item. The CG-3 check fails for the same reason on the light theme, on both engines.
  - **The one slab left (light scheme):** Reddit's vote-button group (`span.rpl-vote-button-group`, #e5ebee, 88×32). S12 had 4.
- **Fixtures:**
  - Every S13 check that failed on S12 passes.
  - **fixture-gmail-mobile is green under the dark theme** on both engines.
  - Still failing, all of them on both engines:
    - KR-1 (Session 14);
    - Gmail GM-1/GM-3 under the *light* Aura theme (light image buttons are fine on a light theme; these checks are written for dark themes);
    - CG-3 on the light theme (above).
- **Paint differences, all explained.** Same set in every round:
  - Light chips and buttons themed, with their text and icons re-decided: Airbnb chips (11), Airbnb login/cookie button, Reddit Save/vote buttons (4 + 1, light scheme), Depop's 8 white buttons and 4 #e3e3e3 image placeholders, GitHub buttons and menu icons, Walmart (1), ChatGPT login.
  - **C11:** 35 Airbnb photo pills, now `color-mix` theme at 80% instead of opaque.
  - Light theme: 29 Airbnb labels #222 → black, and 15 photo pills at the light theme's 80%.
  - **P3:** ChatGPT drawer bands and the blue "Chat" themed. Skycrypt's `oklch(0.4 0 0)` icons (dark gray on dark, 56 elements) decided, and its `oklch(0.98 …)` button text kept.
  - `fixture-controls`, `fixture-reveal`, `fixture-readability`, `fixture-buttons`, `fixture-fades`, `fixture-shadow-bars`: the fixed slabs.
  - Urban Plates (final engine): the cookie banner's close button themed, icon white.
  - Run-to-run noise, which differs between two runs of the same engine too: GitHub home "chapters" (1), YouTube (1), Google AI Mode DOM size.
- **Load** (Aura ms over load + 5 s, sum of 108 themed loads):
  - Dark scheme: S12 39.5 / 38.0 s; S13 frozen 41.0 / 36.2 s; final 39.9 s.
  - Light scheme: S12 36.4 / 35.4 s; S13 frozen 39.7 / 36.8 s; final 40.7 s.
  - Short interleaved runs (8 heavy pages, 3 × S12/S13 alternating, dark): 9.61 s vs 9.79 s (**+2%**). It's all Airbnb: home +5%, explore +7%.
  - The cause is the C11 photo-pill decisions (the popover step on 145–386 pills per load, 160–226 ms, longest slice 4.2 ms, no long task). The other 6 pages are flat or faster.
  - Optimizing (decide each pill once) is listed for Session 14.
- **Typing p95** (first 4 s): S12 28–39 ms; S13 27–33 ms. Not worse.

**Not fixed / carried to Session 14:**
- **Brand-fill text pick:** ChatGPT's blue "Chat" gets black text at 4.41:1 on the light Aura theme; white would give 4.77:1. The pick should prefer the end that passes 4.5:1.
- **C11 load on Airbnb (+5–7% Aura ms):** photo pills are re-decided on every pass (145–386 visits per load). Decide each one once.
- **Reddit's vote-button group** (#e5ebee, light scheme only) is still a slab.
- **G-9/G-11:** no screen recording yet. The P3 finding is a new lead; Google's tokens weren't checked for a P3 branch.
- **KR-1:** first-frame paint for fixed full-screen gradient layers.
- **C9 icons** (RL-1, DP-2, AM-2 beyond the magnifier, Amazon's "compare" icons on product cards). The icon detector counts 8.
- TG-3, X-19, AM-3, the stacked-bar reject cache.
- **BK-2:** the C12 rule should cover it, but the markup is unread. Phone check, or a read when the survey shows.
- **TG-4 "Shop in store" dark-on-dark:** the fixture's plain shape is fixed; the phone's exact state wasn't reproduced off the phone.

### Session 12 (Nov 22): phone-truth reads; CG-1, CG-2, AM-1, R-5, GM-1, GM-2, GM-4 fixed. G-9/G-11 not reproducible off the phone; KR-1, CW-1 carried. Not committed. Baseline `390c215` (worktree `../Aura-s11`)
**Reads (phone-shaped, view-only):**
- Screenshots IMG_0789–0812 first (ground truth). Correction: the plan had **KR-1's labels swapped**: IMG_0791 is Aura **on**, 0792 off.
- `tools/harness/phone-dump.js` (new): read-only `subtree`, `path`, `sample` and `timeline` (MutationObserver plus per-frame paint samples); URLs cut at `?`, shadow roots entered, no text unless asked.
- Playwright iPhone 15 Pro profile, dark scheme, Aura loaded: **Chromium 1243**. WebKit 2251 doesn't launch with the installed Playwright 1.64 (`Unknown setting: PushAPIEnabled`); not downloaded (disk). ChatGPT, Amazon, Reddit (scrolled, more comments loaded), krillion, crowdict, eraly.
- Your Chrome, DevTools device toolbar (iPhone UA, 440 px): Google AI Mode; Gmail `/mail/mu/` (structure and computed styles only; no message content recorded, nothing sent, archived or changed).

**Causes and fixes (general rules, layout unchanged):**
- **CG-1a/b ChatGPT drawer:** the phone drawer `aside#ds-sidebar` is `position: sticky` (z-index 31, `inert`, `visibility: hidden`, role complementary; role=dialog + aria-modal ~500 ms after opening). S11's drawer-sheet rule required `fixed`, so the phone never got it. **Fix:** sticky drawers qualify too. Live: labels are the text color from the first frame; the `#212121` footer bands take the token override.
- **CG-2 ChatGPT black band:** `span.x1kqzr5w` (absolute, z-index -1, `#000`) in the fixed composer footer is revealed by a class flip at hydration; Aura painted it 100–320 ms later. **Fix:** a class/state flip (`class`, `hidden`, `open`, `data-state`, `aria-hidden`, `aria-expanded`) inside a tracked layer re-checks that layer in the observer callback, before the next frame (first 8 layers per batch; skipped while typing; never for `style` records). Live: themed in its first frame.
- **AM-1 Amazon dropdown:** `#suggestions2` is authored white and persistent. The keyboard shrinks the *visual* viewport, so the next pass judged the painted dropdown a covering sheet and released it. **Fix:** a popover already decided keeps its nomination, and covering is judged against the layout viewport.
- **R-5 Reddit black squares:** late "N more replies" rows (`faceplate-partial`, light DOM: the deferred shadow-root item wasn't needed) keep their `::before` mask in Reddit's page color. On a long thread the empty absolute layers filled the 80-per-pass fade budget and the mask check never ran. **Fix:** each budget gates only its own half. Live: 16/16 late masks themed.
- **GM-1 Gmail light buttons:** the account selectors and the arrow-shaped "Primary" back button are 9-slice PNG `border-image`s with `fill` and no background (average ~#efefef). **Fix (image fills):** the X-10 image sampler also reads a control's `border-image` with `fill`; a light one, on a dark theme, takes the overlay color (the arrow/rounded shape is lost; the label is then themed text on it).
- **GM-2 Gmail light strip:** the menu's bottom toolbar `#mutbb` has no background color but a light 20×44 PNG strip, `repeat-x`. **Fix:** a small repeated raster tile (≤ 64 px, repeated across a bar ≥ 120 px wide) that samples light (or flat) is dropped, so the bar themes like a stripped fill. Dark, detailed or unreadable images and light themes keep theirs.
- **GM-4 Gmail see-through header:** the banner `#nav` (relative, z-index 5, filled by a static child `.ObxnS` #f4f6fb) and the toolbar `.QFYg4` (absolute, z-index 1, filled by `#mutbt` #f1f1f1) are kept on top by script, neither fixed nor sticky; the strip cleared both fills. **Fix (stacked top bars):** a full-width, z-indexed, positioned bar within the top 15% of the viewport (≤ 25% vh tall) whose authored fill (its own, or a child up to 3 levels down that covers it) is opaque keeps an opaque `--aura-bg` fill. Transparent headers over heroes are untouched.
- **GM-3 Gmail "To:" value:** the value is a recipient chip (`.W3xT7c`, role=button, `#eee`, hidden until Details). Doesn't reproduce on S11 or S12 in the fixture (chip cleared, text themed); IMG_0748 is from the 8c build. Phone recheck.

**Not fixed:**
- **G-9 / G-11 Google AI Mode composer:** the phone-UA markup is the S11 fixture's (pill `span.G8GJkb`, band `.Zze5V`), not a different toolbar; the "gray bottom toolbar" in the screenshots is **Safari's own bar**, tinted from the band. Tested and ruled out in Chromium: the band's real gradient (`transparent, #22242a 30px, #22242a`), the tokens redeclared on `.AgWCw`, a late (9 s) re-mount, ~500 empty layers before the composer (fade-budget theory), a hydration batch large enough for a full pass. S11 and S12 theme the band and pill in every case. The failure needs Safari; a blind "refresh after mount" was not shipped (unverifiable). Kept `fixture-google-long` (the live markup) as a regression fixture.
- **AM-3 Amazon field corners:** with Aura off (IMG_0811) the focused field already shows square slate corners: Amazon's own shape; Aura only recolors it blue. Downgraded to cosmetic, Session 13.
- **KR-1 krillion bars (carried, approved Nov 22):** Safari's bars are exactly `#0b1526` / `#03070f`, the stops of krillion's loading screen `.ds-boot { position: fixed; inset: 0; background: linear-gradient(#0b1526, #050a14 55%, #03070f) }`; the game then runs in `.ds-root` (fixed, inner scroll), so the document never scrolls and Safari never re-samples. Aura themes the boot layer only at its first pass (~0.8 s). Needs first-frame paint for fixed full-screen gradient layers. `fixture-boot-screen` records it (2 navy frames in Chromium).
- **CW-1 crowdict panels (carried, approved Nov 22):** translucent dark panels (`#0e1330d1`, `#0c1a1cb8`, `.climb-card`, `.og-pass`, `.v2-streak`…) over `.v2-art` (image) or canvas, cleared by the strip. Needs the C11 nomination path. The question screen needs a played round (not done).

**Harness:** `viewport` and `check` actions; a "Fixture checks" table in the report (each counts failures; 0 passes). New fixtures from phone-shaped reads: `fixture-chatgpt-phone` (CG-1, CG-2), `fixture-reddit-late` (R-5), `fixture-gmail-mobile` (GM-1…4), `fixture-boot-screen` (KR-1), `fixture-google-long` (G-9 regression); `fixture-search-toggle` rebuilt (AM-1 with the keyboard viewport).

| Check (purple theme, dark scheme) | S11 | S12 |
|---|---|---|
| CG-2 frames with the band black | 9 | 0 |
| CG-1a drawer labels not the text color mid-slide | 6 | 0 |
| CG-1b drawer parts left #212121 | 0 | 0 (fixture gap; the live read verifies) |
| R-5 late masks in the page color | 8 | 0 |
| AM-1 dropdown see-through with the keyboard up | 1 | 0 |
| First interaction flash, chatgpt-phone | 19 | 0 |
| GM-1 light image buttons (menu, back) | 2 + 1 | 0 |
| GM-2 strip left light | 1 | 0 |
| GM-4 header see-through after a scroll | 2 | 0 |
| GM-3 To: value color | 0 | 0 |
| G-9 band gray (regression) | 0 | 0 |
| KR-1 navy boot frames | 2 | 2 (Session 13) |

**A/B vs `390c215` (ab12):**
- **Setup:** 53 offline pages (all fixtures and snapshots), themes dark and light, scenarios visual + typing. `--scheme dark` and light, 2 alternating rounds each (s11, s12, s12, s11), load-gated, engines frozen. Then a snapshot-only light-scheme rerun (ab12b, 17 pages, 2 rounds) and a 4-page ablation (S11, S12, S12 without stacked bars / image fills / fast reveal; 2 rounds).
- **Layout Δ:** 0 everywhere (all 4 rounds, both reruns). **Low-contrast text:** 5 → 5 per round, except Urban Plates 11 in one S12 round (the known store-list flake).
- **Paint differences, all explained:**
  - The fixes: chatgpt-phone (composer band themed, drawer labels; drawer buttons now white text on their dark fill when open, S11 had black), reddit-late masks, gmail-mobile (`.ObxnS`, `#mutbt` opaque, `#mutbb` strip dropped), search-toggle `#suggestions2`.
  - Stacked top bars reach beyond Gmail: GitHub `HeaderMktg` (+ inner div), Airbnb `cfp5mfu`, Amazon `#nav-logobar`, Urban Plates `.headerInner`, github-menu `#hdr`, and the Branch app-banner iframe (Depop, Amazon; S11 left it `rgb(128,128,128)`). All are authored opaque bars that S11 had stripped to transparent; they now hold `--aura-bg` (same color at rest, opaque when content scrolls under). Heroes behind transparent headers untouched.
  - Flakes, seen on both engines: GitHub branch-picker icons (white/black; the black also in an S11 run), the Airbnb heart/logo accent, the Urban Plates store list, google-aimode DOM count.
- **Fixture checks:** every S12 target passes under the dark theme on all runs; KR-1 fails on both (Session 13). Under the **light** theme, gmail-mobile GM-1 (menu 2, back 1) and GM-3 (1) fail on both engines: light image buttons are kept on a light theme by design (the checks were written for dark themes), and the To:/Date: color split is S11's too.
- **Timing:**
  - Aura load sum S11 → S12: dark +2.6% (73.9 → 75.8 s), light +10.1% (71.9 → 79.1 s); medians dark 59/60 → 65/61 ms, light 55/65 → 66/67 ms. ab12b (snapshots, light): +12% and +3.5%. The heaviest pages carry it (GitHub home +10–27%).
  - The per-step timings show it isn't S12 code: in those runs the **unchanged** steps grew too (`visitPseudoBgElement` 1298 → 1447 ms, `visitShellElement` 523 → 568 ms on GitHub), same pass count. In the short interleaved ablation the same steps match (1192 vs 1204 ms), and full S12 on the 4 heaviest pages is −2.5% and −4% vs S11. Machine drift across the long runs (the first run is the fastest), not engine cost.
  - New code's own cost on GitHub home: `visitStackedTopBar` 9 ms + `settleStackedTopBars` 8–10 ms + image sampling +3 ms per load (≈1%). The settle re-probes rejected bars every pass; caching them is a Session 13 nicety.
  - Typing p95 (3 valid rounds): 28.5 → 29.0 ms mean. The dark round-1 S12 run gave invalid (negative) typing numbers on the two AI Mode fixtures; dropped.

**Phone check (Session 12):** see the list at the end of TEST_SITES (S12 rows plus the unconfirmed S10/S11 rows).

### Nov 21 phone results (Session 11 build)
- **Pass:** X-16 (GitHub first open), G-10 (AI Mode dim; "everything looks good" otherwise on AI Mode).
- **G-9 still failing:** the toolbar is themed only after typing in the box and leaving it. The S11 pill rule didn't reach it.
- **G-11 new (minor):** the box starts themed, flashes gray on the first tap, then re-themes.
- **CG-1 unchanged** on the phone: (a) the link → text flash and (b) the gray bands and circles.
- **CG-2 new:** a black bar flashes mid-screen under the ChatGPT composer, by the "What can I ask" button.
- **AM-1 still see-through**, though it flashes opaque for a moment (paint applied, then dropped or replaced). **AM-3** slivers persist.
- **Not reported this time, confirm next check:** DP-1, BK-1, A-5, A-6, X-17, X-18, TG-1, TG-2, the scrim rows (R-3, A-1, B-2, G-7, W-1, X-11), X-20.
- **Lesson:** fixtures from desktop-Chrome reads (Google, ChatGPT) and Playwright (Amazon) passed the harness but not the phone. Phone-reported bugs need the phone's own DOM (Session 12 capture).

### Nov 22 phone findings (Session 11 build; screenshots in ~/Downloads)
- **R-5 Reddit black squares (IMG_0789; 0790 clean):** a ~72 px near-black square left of some "N more replies" rows, where the thread line curves in. Its color is Reddit's own dark background, so a connector mask kept its fill. Only after scrolling / loading more comments (user): late-added rows not re-themed, or the mask in a shadow root (R-4 fixed first-load masks). C1; may overlap the deferred "pseudo masks in shadow roots".
- **KR-1 krillion.io bars (IMG_0791 off, 0792 on):** the page themes, but the strips under the status bar and behind Safari's toolbar stay navy. crowdict (0795) and eraly (0793) look alike and theme fine. 0791 shows an inner scrollbar: likely an inner full-screen scroller or a fixed navy edge layer. C5/tint.
- **CW-1 crowdict panels removed (IMG_0794 off, 0795 on):** the dark see-through panels (top icon pill, "0m" pill, question card, bottom controls) are cleared, so text sits on the pixel-art picture. New category C11.

### Nov 21 phone results (Session 10 build, plus two sites from the pre-S10 build)
- **Session 10:** the user reports the fixes look right except Amazon's search bar. Rows A-5, A-6, X-17, X-18, TG-1, TG-2 marked ✓ pending a per-row confirm; BK-1 still a guess.
- **AM-1 still failing** (mobile suggestions see-through). AM-2/AM-3 unclear ("except for amazon (search bar)"): recheck.
- **G-9 clarified (IMG_0783):** the composer and bottom toolbar keep Google's gray until the box is focused and then **left**: blur re-themes, mount and focus don't.
- **G-10 changed (IMG_0783):** the dim behind the open composer is plain gray, not a theme shade → new category C10.
- **CG-1 clarified (IMG_0787 → 0788):** (a) items flash the theme's link color (coral), then the text color (cream); (b) header and footer bands keep ChatGPT's #212121 with a gradient fade into the themed purple; search and gear circles gray.
- **DP-1 new (depop.com, IMG_0779, pre-S10 build):** selected "Buy" pill is a light gradient under white text. Recheck on the S10 build first.
- **DP-2 / RL-1 new (depop.com IMG_0779, ralphlauren.com IMG_0780):** dark icons on the black theme (Depop's gray feature icons; Ralph Lauren's navy header icons) → new category C9.
- Expected: G-9, G-10 and CG-1 were Session 11 work and unchanged by Session 10. Sessions re-split into 11–14 (above).

### Decisions (Nov 20)
- **Release:** slips until after Sessions 10–13 and a clean phone pass (likely early December); Nov 23 is missed.
- **Live capture:** approved for all of Sessions 10–12. Playwright iPhone profile outside the sandbox, plus Claude in Chrome for Google and Walmart. Logged out, view-only actions, no forms. Record this in the harness memory note.
- **Sweep:** TEST_SITES plus N-1…N-25 (~50 sites). I fix low-risk categories on my own with A/B proof and report after; anything risky is listed for the user's decision.
- **Still open, for Session 15:** build number (was a build 1 uploaded before?), Focus Mode row (hide or keep), privacy page email on gh-pages.

### Decisions (Nov 21)
- **Gmail (GM-1…4) is a release blocker**, moved from the v1.0.1 list to Session 12. Still deferred: G-8, pseudo masks in shadow roots, the Urban Plates flake.
- **Release slips one more session**, to after Session 15 (likely mid-December).
- **Phone-truth first:** phone-reported bugs are fixed from phone screenshots + phone-UA reads (Playwright iPhone, Chrome device toolbar); no Web Inspector, no Simulator (user, Nov 21).

### Decisions (Nov 22)
- **C11 look:** panels over imagery become a dark theme shade at the site's own transparency, blur kept (user).
- **R-5:** if it needs the deferred "pseudo masks in shadow roots", ask before pulling it into Session 12. (It didn't: light DOM.)
- **KR-1 and CW-1 move to Session 13** (user, Session 12).
- **AM-3** is Amazon's own focused-field shape (Aura-off IMG_0811): cosmetic, Session 13 (agent, Session 12).
- **Gmail reads:** the user allowed opening and clicking emails in the device-toolbar tab (Session 12); still styles only, nothing sent, archived or changed.

### Decisions (Nov 23)
- **Readability is a Session 13 emphasis across all sites** (user): light buttons on dark themes and any hard-to-read text or icon (C12), checked by detectors over every page, not only the reported ones.
- **Late surfaces (C5b) are Session 13:** AM-1, R-5, A-6 are now flashes, not failures; the user expects the fade flash on many sites.
- **Session 13 order:** C12, C5b, CG-1b, C11 (A-5 + CW-1), then G-9/G-11 (needs a recording) and KR-1; C9 icons and the rest move to Session 14 if time runs out.

### Decisions (Nov 23, Session 13; agent, within the session's rules)
- **Moved to Session 14** (allowed by the Session 13 prompt if time ran out): G-9/G-11 (no recording yet), KR-1, C9 icons (RL-1, DP-2, AM-2), TG-3, X-19, AM-3, the stacked-bar reject cache.
- **The Urban Plates store-list flake is fixed**: it came off the v1.0.1 list (contrast step mid-transition). Still deferred to v1.0.1: G-8, pseudo masks in shadow roots.
- **The harness emulates a P3 screen by default**, so every A/B from Session 13 on reads the branch the phone gets.

### Rules (unchanged)
- Fix by category, no per-site rules, layout Δ 0. No engine edits during an A/B.
- Live capture outside the sandbox is approved for Sessions 10–12 only (logged out, view-only); ask again after that. Never sign in or submit forms.
- Anything risky is proposed for v1.0.1. Commit locally only, when told.

### Verification
- `npm run test:engine` plus new unit tests for the C2 disabled/expanded decision and C6.
- Per session: the harness A/B against the previous commit in `--scheme dark` and light (≥ 2 alternating rounds, load-gated). Every paint difference explained; layout Δ 0; typing p95 and load not worse.
- New fixtures for each finding, each failing on the old engine and passing on the new. Fixtures for phone-reported issues come from phone-UA reads and must match the phone screenshots, not a desktop read.
- Session 14: the sweep's detector counts before and after.
- Phone check of the new TEST_SITES rows (A-5, A-6, X-16…X-20, G-9, G-10, AM-1…3, CG-1, TG-1…3, BK-1, DP-1, DP-2, RL-1, G-11, CG-2, GM-1…4, R-5, KR-1, CW-1, CG-3, AM-4, BK-2, TG-4, X-21) after each session. From Session 13: the C12 detector counts (low-contrast text/icons, bright slabs) on every page, both schemes, in every A/B.


## After Session 9: untested-site sweep (v1.0.1)
Planning only (written Nov 20, no engine work, nothing captured). These are sites not yet in TEST_SITES.md, ranked by how likely they are to break under Aura and how often iPhone users open them. The risk comes from failure categories the engine has already hit (root causes #1–#8 and Sessions 3–8d). High-priority rows are also in TEST_SITES.md as untested `N-` rows. Logged-in flows are for **you** on the phone; never sign in or submit anything for a test.

**Category keys:**
- **SD** shadow DOM / web components (R-1, X-9; pseudo masks in shadow roots are still open)
- **CJ** CSS-in-JS / hashed classes (no stable selectors; authored-paint probe only)
- **IV** inline `var()` fills (X-12)
- **PM** pseudo-element masks, nubs and fades (R-4, X-8, tooltip arrows)
- **ST** sticky/fixed headers and bottom bars (R-1, A-2/A-3, U-1, G-5)
- **MO** modals, sheets, cookie/consent banners (A-1, R-3, B-2, G-4)
- **SPA** hydration-heavy SPAs and infinite feeds (Load-6, typing lag #1, late text 6-1)
- **DM** site's own dark-mode CSS (G-6, R-4; iPhone in dark mode)
- **CV** canvas, map, video or editor surfaces (X-3 curtain risk)
- **GR** gradients and background images (G-6 stops, X-10, B-3 blends)
- **IF** iframes and embeds (ad SafeFrames, payment and login frames)
- **FL** forms and floating labels (F-1, F-2, F-4)
- **LG** logos and brand colors (light buttons on dark #5, B-1)

**Priority:** high = top-traffic site that hits 2 or more categories with a known open edge; med = popular, 1–2 categories; low = niche or mostly static.

### Search and reference
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| bing.com | Search with Copilot answer; tap into Copilot chat; images tab | CJ, GR, ST, SPA, DM | Copilot answer card gradients and fades (the G-6 shape); sticky tab bar see-through; chat composer lag | high |
| duckduckgo.com | Results page; scroll for infinite results; settings sheet | DM, ST, MO | Own dark theme fights the theme (DM); "Install the app" bottom sheet scrim | med |
| google.com/maps (web) | Already X-3 (curtain). Add: place sheet dragged up, directions panel | CV, ST, MO | Bottom place sheet transparent over the map; light buttons on the sheet | med |
| news.google.com | For You feed, a full-coverage story | SPA, ST, CJ | Late text in a hydrating feed; sticky topic tabs | med |
| translate.google.com | Type text; open the language picker | FL, MO, ST | Language picker sheet see-through; textarea vs result card contrast | med |
| britannica.com | Article with the ad rail and sticky "Ask" bar | IF, ST, GR | Ads painted (IF), hero gradient over image | low |
| dictionary.com / merriam-webster.com | A word page | IF, ST, MO | Ad iframes, consent sheet, sticky word header | low |
| imdb.com | Title page; cast list; trailer | CV, GR, ST, LG | Yellow brand buttons with light text (#5); hero gradient over poster | med |
| fandom.com | Already W-3 (menu). Add: article with the video player and the sticky bottom ad | CV, IF, ST | Floating video player and sticky ad bar painted or curtained | med |
| quora.com | Answer page logged out; the sign-in wall | MO, SPA, CJ | Login wall: solid curtain instead of a scrim, or the card goes see-through | med |

### Email and productivity
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| outlook.live.com (mobile web) | Inbox, open a mail, compose (don't send) | SPA, CJ, IF, ST, FL | Mail body iframe themed or not; Fluent UI hashed classes; compose toolbar light buttons | high |
| mail.yahoo.com / yahoo.com | Home feed; a mail | IF, SPA, ST, GR | Heavy ads (IF); homepage hero gradients; sticky header | med |
| proton.me/mail (web) | Inbox | DM, SPA, SD | Own dark theme; composer | low |
| docs.google.com (Docs editor, viewing a doc) | Open a doc in view mode; open comments | CV, CJ, MO | Canvas-rendered page in newer Docs: theme behind a white canvas page or a curtain; comment sheet | high |
| docs.google.com/spreadsheets | Open a sheet view | CV, ST | Canvas grid with themed chrome mismatch; frozen-row header transparency | med |
| drive.google.com | File list; ⋮ menu on a file; preview a PDF | CJ, MO, CV, ST | Bottom action sheet see-through; PDF viewer curtain | med |
| notion.so (public page) | A public Notion page; toggles, callouts, tables | CJ, IV, SPA | Callout and colored-block fills set inline (`background: var()`/rgba): X-12 shape; light code blocks | high |
| office.com / onedrive.live.com | Home; open a Word doc in the browser viewer | IF, CV, CJ | Viewer iframe; canvas page; Fluent UI | med |
| calendar.google.com | Month and day views; open an event | CJ, ST, MO | Event chips' colors (brand-colored fills with white text) flattened; event sheet | med |
| icloud.com | Mail/Notes web after sign-in | SD, SPA, CJ | Web components (SD); sidebar transparency | low |
| trello.com / asana.com public board | A board | GR, CJ, ST | Board background images under lists (X-10 rule might drop them); card labels | low |
| canva.com | Home and an editor (view) | CV, CJ, MO | Editor canvas curtain; template thumbnails darkened | low |
| dropbox.com | File list, preview | CV, MO | Preview overlay | low |

### AI chat apps
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| chatgpt.com | Logged-out chat; type a long prompt; streaming answer; code block; the sign-up sheet | SPA, DM, ST, MO, FL | Typing lag in the composer (#1); streaming text late-colored (6-1); composer pill and bottom fade (the G-5/G-6 shapes); own dark CSS | high |
| gemini.google.com | Chat, streaming answer, the composer | SD, SPA, DM, GR | Google web components (SD); composer band and fade like G-5/G-8; gradient "sparkle" text | high |
| claude.ai | Logged-out landing; chat if signed in | SPA, DM, ST | Composer and bottom fade; code blocks | med |
| perplexity.ai | Ask a question; sources carousel; follow-up | SPA, ST, PM, DM | Carousel edge fades (X-8); sticky follow-up bar | high |
| copilot.microsoft.com | Chat; voice button | SPA, GR, CJ | Gradient backgrounds; composer | med |
| character.ai / poe.com | A chat | SPA, ST | Bubble fills; composer lag | low |

### Social
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| instagram.com (web) | Feed; a post; the "Open app" banner and login sheet | SPA, MO, ST, CJ, CV | Login nag modal: curtain vs scrim (A-1 shape); sticky top bar; video posts | high |
| facebook.com (m.facebook.com) | Feed, a group, comment sheet (don't post) | SPA, CJ, ST, MO, IV | Hashed classes everywhere; comment sheet as a bottom sheet; inline var fills; typing in comments | high |
| x.com | Already X-1 (white slabs). Add: open a post's replies; the login wall; image viewer | SPA, ST, MO, DM | Own dim/dark CSS; image viewer opacity; sticky "Sign up" bottom bar | high |
| tiktok.com (web) | For You; a video page; comments sheet | CV, MO, ST, SPA | Full-screen video curtain; comments sheet see-through; "Open TikTok" banner | high |
| threads.net | Feed, a thread | SPA, CJ, PM | Thread connector lines and masks (the R-4 shape) | med |
| linkedin.com | Feed logged out; a job post; the sign-in modal | MO, ST, SPA, LG | Sign-in sheet; blue brand buttons; sticky bottom "Join" bar | med |
| pinterest.com | Home grid; a pin; login wall | MO, GR, SPA | Masonry images darkened; login wall curtain | med |
| bsky.app | Feed; a thread | SPA, DM, PM | Thread connectors; own dark theme | low |
| discord.com (web) | Landing; a channel if signed in | DM, GR, SPA | Already dark site; brand gradients | low |
| tumblr.com | Dashboard; a post | SPA, CV | Embedded media | low |
| nextdoor.com | Feed | MO, SPA | Login sheet | low |

### Video and streaming
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| m.youtube.com | Already X-1 (slabs). Add: a watch page, the description sheet, comments sheet, Shorts | CV, MO, SD, DM, ST | Engagement panels (bottom sheets) see-through; Shorts overlay text; own dark CSS; web components | high |
| netflix.com (web) | Logged-out landing; FAQ accordion | GR, LG, FL | Hero image gradient; red brand button | med |
| twitch.tv | A live channel; chat | CV, SPA, DM | Player curtain; chat late text | med |
| hulu.com / disneyplus.com / max.com | Landing pages | GR, LG, MO | Hero gradients over art; cookie banners | low |
| spotify.com (open.spotify.com) | A playlist page; the sign-up bar | DM, GR, ST | Album-colored header gradient; bottom sign-up bar | med |
| vimeo.com | A video page | CV, IF | Embedded player | low |

### News
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| cnn.com | Homepage, an article with video, the cookie/consent sheet | IF, CV, MO, ST | Ads repainted (SafeFrame check covers only SafeFrame); sticky video player; consent sheet curtain | high |
| nytimes.com | An article; the paywall/regwall sheet | MO, ST, IF | Paywall gradient fade over article (the G-6 fade shape) and the sheet; sticky header | high |
| foxnews.com | Homepage, article | IF, ST, CV | Ads; sticky video | med |
| bbc.com / bbc.co.uk | Article; consent | MO, ST, LG | Consent sheet; sticky header | med |
| washingtonpost.com | Article, regwall | MO, GR | Fade over article; sheet | med |
| apnews.com / reuters.com | Article | IF, ST | Ads, sticky header | med |
| usatoday.com / local news (Gannett) | Article | IF, MO, CV | Ad iframes, autoplay video, interstitial | med |
| theguardian.com | Article; the "support us" banner | MO, GR, ST | Bottom contributions banner opacity | low |
| medium.com | An article; the member wall | MO, ST, DM | Gradient fade over the article end; sign-up sheet | med |
| substack.com | A post; the subscribe pop-up | MO, FL | Subscribe modal card; email field label | low |

### Shopping
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| target.com | Home; a product; the cart drawer (no checkout) | CJ, IV, MO, ST, LG | Red brand buttons; cart side sheet; inline var fills (design tokens like Walmart) | high |
| ebay.com | Search; a listing; image viewer | GR, MO, LG, ST | Image viewer opacity; filter sheet; light buttons | high |
| etsy.com | Search; a listing; the filter sheet | MO, CJ, GR | Filter bottom sheet see-through; product photos darkened (B-3) | med |
| costco.com | Home; product | IF, ST | Sticky header; promo banners | med |
| bestbuy.com | Product; the location/store pop-up | MO, PM, ST | Popover with arrow nub (X-12 shape) | med |
| homedepot.com / lowes.com | Product; store picker | MO, ST, PM | Store picker sheet; tooltip nubs | med |
| shein.com / temu.com | Home; a product; the coupon pop-ups | MO, GR, CJ, SPA | Stacked promo modals: curtain or see-through; spin-wheel canvas | high |
| nike.com | Product; size picker | MO, GR, LG | Size grid button states lost (F-1-like); bottom sheet | med |
| apple.com | iPhone page; Buy flow (no purchase) | GR, CV, ST | Gradient text and video sections; sticky product nav (frosted) | med |
| sephora.com / ulta.com | Product; reviews | MO, IF, CJ | Review widget iframes; swatches lose their colors | med |
| instacart.com | Store page; cart sheet | MO, SPA, ST | Cart sheet; sticky search | med |
| wayfair.com / ikea.com | Product; image zoom | GR, MO | Photo blends (B-3) | low |
| zillow.com / redfin.com | Map search; a listing | CV, ST, MO | Map curtain; listing photo carousel controls | med |
| craigslist.org | List; a post | — | Plain HTML, low risk | low |

### Food delivery and restaurants
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| doordash.com | Address entry sheet; a store; item sheet (no order) | MO, FL, ST, CJ | Item bottom sheet see-through; floating labels on address field (F-2) | high |
| ubereats.com | Store; item modal | MO, CJ, ST | Same shapes, Uber's Base Web hashed classes | high |
| grubhub.com | Store; item | MO, FL | Item modal | med |
| starbucks.com | Menu; sign-in prompt | MO, LG | Green brand buttons; sheets | low |
| chipotle.com / mcdonalds.com | Order flow to the menu | MO, ST, GR | Category sticky bar (U-1 shape); hero images | med |
| opentable.com / yelp.com | Restaurant page; booking widget | IF, MO, CV | Map embeds; booking sheet | med |

### Travel
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| booking.com | Search; results; a property; date picker | MO, ST, FL, PM | Date picker sheet; sticky filters; tooltip nubs; "Genius" sign-in modal | high |
| expedia.com | Search form; results | FL, MO, ST | Floating labels on search fields; date picker | high |
| united.com / delta.com / southwest.com | Flight search; a fare grid | FL, ST, MO, LG | Fare-class grid colors flattened; floating labels | med |
| tripadvisor.com | A hotel; reviews | MO, IF | Login wall; ads | med |
| kayak.com / google.com/travel | Results | ST, MO | Sticky filter bar | low |
| uber.com / lyft.com (web) | Ride request page | CV, FL | Map curtain | low |

### Banking and finance (read-only, never sign in for a test)
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| chase.com | Public homepage and the sign-in page (don't type) | FL, IF, LG, MO | Floating labels on the login fields (F-4 shape); login iframe | high |
| bankofamerica.com / wellsfargo.com | Public homepage and sign-in page | FL, LG, GR | Same; brand gradients | med |
| paypal.com | Login page (don't type) | FL, LG | Floating labels | med |
| venmo.com / cash.app | Landing | GR, LG | Brand gradients | low |
| robinhood.com / finance.yahoo.com | A stock page | CV, ST | Charts are canvas/SVG: line colors and fills lost or curtain | med |
| coinbase.com | A price page | CV, GR | Chart; gradients | low |
| irs.gov | Pay page; forms list | FL, ST | Gov design system | low |

### School and university portals
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| canvas.instructure.com (your school's Canvas) | Dashboard; a course; a quiz page view; the mobile ☰ | ST, MO, IF, CJ | Course cards' colored headers (inline styles) flattened; embedded LTI iframes; sticky header | high |
| Google Classroom (classroom.google.com) | Stream; an assignment | SD, CJ, ST | Class banner images (X-10 rule); Google components | med |
| blackboard / D2L / Moodle (whichever you use) | Course home | ST, IF, FL | Frames, legacy tables | med |
| quizlet.com | A set; flashcards | CV, MO, GR | Flip-card surfaces; sign-up wall | med |
| khanacademy.org | A video and an exercise | CV, FL, IF | Exercise input fields; math rendering | low |
| chegg.com / coursehero.com | A page with the paywall blur | MO, GR | Blurred-content overlays treated as scrims | low |
| ucdavis.edu (other than X-13/X-14) | schedulebuilder, my.ucdavis.edu | ST, FL, LG | Pastel headers (X-13 shape) | med |

### Government, health, weather, sports
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| dmv.ca.gov / usa.gov / ssa.gov | A service page; alert banners | ST, LG, MO | Gov alert banners (yellow/red) with white text flattened (X-13 shape) | med |
| healthline.com / mayoclinic.org | Article; ad rail | IF, ST, GR | Ads; hero gradients (the WebMD X-10 shape) | med |
| mychart (your provider) | Login page (don't type) | FL, MO | Floating labels | med |
| cvs.com / walgreens.com | Pharmacy page; store picker | MO, PM, LG | Popovers with nubs | low |
| weather.com | Today; hourly; radar | CV, IF, GR, ST | Radar map curtain; heavy ads; gradient hero | high |
| accuweather.com / weather.gov | Forecast | GR, IF | Ads; condition icons | low |
| espn.com | Scores; a game page; the live gamecast | SPA, CV, ST, LG | Team-colored score bugs flattened (white text on team color); sticky score strip; live updates late-colored | high |
| nfl.com / nba.com / mlb.com | Scores; a game | LG, ST, CV | Team colors; video | med |
| bleacherreport.com / theathletic.com | Feed | SPA, MO | App banner sheet | low |

### Forums and developer sites
| Site | What to open | Stresses | Likely to go wrong | Pri |
|---|---|---|---|---|
| stackoverflow.com | A question with code blocks; the cookie banner | MO, LG, DM | Code-block contrast; consent sheet | med |
| developer.mozilla.org | A reference page; the sidebar | DM, ST | Own dark theme; sticky sidebar toggle | low |
| github.com (beyond X-1/X-7/X-8) | A file view with syntax highlighting; a PR diff | CV, DM, ST | Diff red/green rows flattened; syntax colors lost on dark themes | med |
| discourse forums (any) | A topic | SPA, ST | Sticky topic header | low |
| news.ycombinator.com | Front page | LG | Orange bar; low risk | low |
| apps.apple.com | An app page | GR, ST | Gradient headers; screenshots darkened | low |

### Optional before submitting (your call)
Ten high-traffic, high-risk pages, about 15 minutes in one dark preset: chatgpt.com (composer typing + streaming), m.youtube.com watch page (description and comments sheets), instagram.com (login nag modal), facebook.com feed, target.com product + cart drawer, doordash.com store + item sheet, booking.com search + date picker, cnn.com article (ads, sticky video, consent), espn.com scores, docs.google.com doc in view mode. They're N-1…N-10 in TEST_SITES.md. A failure here is v1.0.1 material unless it's a crash, a full-page curtain or unreadable text on a whole page.

## Session log
- **Session 1 (Oct 22):**
  - Audit and root causes, this plan, and TEST_SITES.md.
  - Reviewed the ~650 uncommitted lines and committed them locally as the baseline (not pushed).
  - Net useful parts:
    - skips a native sync on cached loads
    - `change`/`toggle` listeners for CSS-only menus
    - tooltip theming
    - revert hysteresis
    - Google composer fix
  - Known risks, handled in Sessions 3 and 4 (renumbered Oct 23):
    - a new fixed covering-sheet scrim branch (a second route to the Wikipedia bug)
    - the `transitionend` listener
    - the shadow-DOM nav-panel pass
  - No other code changes.
- **Session 2 (Oct 23):**
  - Folded in the on-device baseline (Airbnb, Wikipedia, lag). Found root cause #8, revised the schedule, and added the engine principles.
  - Built the debug HUD, inspector and layout diff, plus all five quick wins.
  - Device measurements still to do (see Session 2 test list).
- **Session 3 (Nov 4):**
  - Committed the Session 2 work (`57b516a`, 243 engine tests green).
  - Built `tools/harness` (WebKit/Chromium runner, offline fixture, HAR snapshots, A/B + paint diff, Simulator script).
  - Found the early-typing lag cause with it, and made the pass engine time-sliced and shadow-root-sliced. Cut the content-panel pass. Before/after numbers are in Session 3.
  - Blocked here: Playwright WebKit can't start inside my sandbox, and the sandbox has no general internet. Live-site runs are still to do.
- **Session 4 (Nov 4):**
  - Built the authored-paint probe and the layer & overlay engine, with persistence on scroll, resize, class change, style rewrite and new nodes. Added the layout-invariance test.
  - Folded in both deferred Session 3 items.
  - Measured on four new offline fixtures (no HAR snapshots exist yet), A/B against `c23baa1`. Committed Nov 5 as `9c5f68f` after the on-device check passed.
- **Session 5 (Nov 5):**
  - 5B: floating icon controls and non-ARIA popovers moved onto the authored-paint rule, plus tooltip arrows. Audited the remaining shape-based paints: three moved, and the small-ARIA flat sheet is kept with a reason. Three new fixtures. A/B against `9c5f68f`; every paint difference is explained in Session 5.
  - 5A: measured that Aura's own work from storage to CSS applied is ≤ 4 ms. The flash is storage/injection latency, which needs the phone HUD. Removed the 100 ms fallback timer; light themes get a dark-alpha border. Shield/cache decision made: option (c), scheduled as Session 6 item 6-0.
  - Wikipedia "Banner logo": not reproducible from Chrome; W-4 then passed on the phone.
  - Phone check passed Nov 5 (all Session 5 rows, dark + light). Committed as `96f28c1` at the start of Session 6.
- **Session 6 (Nov 5, pulled forward from Nov 7):**
  - Committed Session 5 (`96f28c1`, A/B baseline in worktree `../Aura-s5`).
  - (a) Old theme in the back layer: harness theme-switch scenario. The site's dark-media theme-color meta never got Aura's color, and shadow/iframe sheet copies kept or re-added the old theme. One apply/remove path now owns every surface.
  - Per-site theme cache: the first frame is themed on a site's second load (unthemed 160/460 ms → 0 at 200/500 ms storage latency), paint-identical to the storage apply.
  - (b) Text colors late: color-timeline harness metric. Causes: an O(n²) duplicate-label check and debounce starvation during hydration. Fixed with a per-pass cache and fast contrast for added nodes; 0 late changes. The pre-pass loops are sliced.
  - Buttons + stateful controls by authored fill; `color: revert` removed; shadow sheet copies survive `innerHTML` re-renders; Google SITE_FIXES scoped away from Google's apps.
  - Google AI Mode: found and removed a mutual-observer loop that hangs the Session 5 engine on the fixture; `:has()` rules → JS-set attributes; answer card and composer painted by scoped CSS rules.
  - Fixtures: theme-color, late-text, buttons, forms, google-aimode (+ deep). Harness: `--keep-storage`, `--scenarios switch`, `AURA_HARNESS_TIMELINE`, per-fixture origin, top tasks and pass list in results.
  - Not committed; phone check list in the Session 6 report.
- **Nov 13 phone check of Session 6:** mostly passed, including Load-1/2/3 (the bottom strip switches right away), F-1, B-1/X-6, AI Mode typing and all regression rows. Nine findings recorded in "Nov 13 phone findings"; X-4 and X-5 decided: fix both. Deadline moved to Nov 23; old Session 7 renumbered to Session 9. New TEST_SITES rows G-4, G-5, W-5, R-4, B-3, X-7, F-2; R-3 criteria updated.
- **Session 7 (Nov 13):**
  - Committed Session 6 (`05121ac`, A/B baseline in worktree `../Aura-s6`).
  - Opaque surfaces: three general causes (Google's strip rules hid authored paint from the probe; gradient-only paint wasn't read; z-index ≥ 1000 cards were skipped). Also: Aura's own sheets no longer nominate "authored" elements.
  - Mask elements: one rule for floating labels and thread-line masks. R-3: a blurred covering backdrop stays a scrim; buttons keep standing apart from their themed container. B-3: darkening blends on photo wrappers neutralized on dark themes. X-7: a site rewriting its theme-color meta after Aura is re-synced at once; harness tint probe. X-4 and X-5 fixed, plus the native path's engine-restart bug.
  - Fixtures: promo-sheet, portal-banner, masks, blend, github-chrome; google-aimode and buttons extended. Harness: `--scenarios settings`, `tint`, blend mode in paint dumps, `AURA_HARNESS_DUMP_INLINE`.
  - Three A/B runs vs Session 6 (the first two found the button cost and the self-nomination). Not committed; phone check Nov 16.
- **Nov 14 phone check of Session 7:** passed, no regressions (R-4, B-3, X-4, X-5 confirmed). New/remaining findings in "Nov 14 phone findings"; Google AI first. Decided: drop decorative light background images on text sections; Session 8 reads live DOM through Claude in Chrome (no HARs/HUD). Harness: live site entries for webmd, urbanplates, walmart; google-search query → "what is ashwagandha".
- **Session 8 (Nov 15):** committed Session 7 (`661dcd7`, worktree `../Aura-s7`). Live DOM read in Chrome (Reddit blocked). Google AI G-5/G-6/G-7 causes found and fixed; fades (X-8), fill layers and nested shadow roots (X-9), focus re-evaluation (F-2), decorative background images (X-10), snapped late writes (X-11 flash). Harness: `lowContrast` metric, `gray` theme, pseudo/opacity in paint dumps, dumps after actions, Load-4 switch steps, the goBack fix. New fixtures: fades, webmd, walmart-menu; google-aimode rebuilt. A/B vs Session 7 done (4 rounds; one discarded A/B after the laptop slept); its paint diff caught a photo-scrim bug, fixed. Not committed; phone check next.
- **Nov 16 phone check of Session 8:** Google AI Mode passed (G-5, G-7, Type-2), plus X-8, X-10, X-11 menu, Airbnb chips and the regression rows; typing lag at most very slight. Still failing: G-6 (every search), Reddit Save, F-2 on the real page; new: Urban Plates bars/popups, Walmart "Spanish / Español" popup, Airbnb photo pills, white flashes and original-color flash on load. Decisions: shadow-root contrast yes if typing holds, keep blended buttons, U-1/popups in 8b. New TEST_SITES rows A-5, X-12, F-3, Load-5. Session 8b prompt written.

- **Session 8b (Nov 17):** committed Session 8 (`67ea538`, worktree `../Aura-s8`). Live iPhone-profile capture in Playwright (outside the sandbox): Urban Plates, Airbnb; Google captcha'd, Reddit not read. G-6 stacked covers, nested-root buttons (X-9, guessed DOM), shadow-root contrast, Urban Plates F-2 (transition), U-1 (sticky in dialog), F-3 (frosted glass, subtle borders), Walmart popups (hanging absolute layers), Airbnb pills, immediate nested shadow sheets (Load-5: bright frames 80 → 21), HUD cache line (Load-1). Harness: flash metric, `type`/`eval` actions; fixtures urbanplates, walmart-popup; google-aimode, buttons, airbnb-chips extended. Two A/Bs vs Session 8 (the first found two regressions, fixed). Border dump caught currentColor icon rings, fixed. Not committed; phone check next.
- **Nov 18 phone check of 8b:** only U-1 passed; G-6 a regression, labels (F-4/F-2), Walmart menu flash, Load-6 (2–3 s dark text), Reddit Save. Asked: G-6, labels, then a self-directed lag audit.
- **Session 8c (Nov 18–19):** committed 8b (`00a063a`). Dark-scheme harness (`--scheme`, `--cpu`, text-settle metric, snapshots of 10 real pages). G-6 traced to Google's dark CSS plus Safari gradient stop forms; label masks (F-4 neighbours, F-2 fresh focus read); lag audit (whole-page text reads, parser-chunk recalcs, parse-time pass restart, first-screen text, caches). A/B vs 8b below. Not committed; phone check next.
- **Nov 19 phone check of 8c:** G-6 and F-2 passed, lag better; R-4 Reddit connectors, X-12 Walmart popover and X-11 Walmart menu flash still failing; new Gmail rows GM-1…GM-4 and G-8 (AI Mode composer strip). Schedule: release Nov 21–22, deadline Nov 23. Next: Session 8d.
- **Session 8d (Nov 19):** ab4 regressions explained (debounce backoff; Walmart's own color fade), 8c committed (`32e79a8`, worktree `../Aura-s8c`). Walmart read live in Chrome: X-12 inline `background: var()` fills lost on re-probe + pseudo arrows; X-11 drawer buttons settled before the next frame. R-4: pseudo-element masks with the page's root fill as fallback. Gmail (mobile UI needs a phone UA) and G-8 deferred to v1.0.1. A/B vs 8c in both schemes; Airbnb "Accept all" distinct-button re-decide fix.
- **Nov 20:** phone check of 8d passed (R-4, X-11, X-12, Airbnb Accept all, regression sweep). 8d committed. Next: Session 9.
- **Session 9 (Nov 20):** release checks (debug stub, logging, SafeFrame, versions, privacy manifests), ASC drafts doc, ab7 A/B vs 8c (no regressions), untested-site sweep list. Phone pass found ~15 defects (Sessions 10–13 table); release slipped to after Session 13 (decided Nov 20). Live capture approved for Sessions 10–12; sweep = TEST_SITES + N-1…N-25, low-risk categories fixed autonomously.
- **Session 10 (Nov 20–21):** C1/C2 fixes + X-18 (A/B ab8 clean, not yet committed). Nov 21 phone: fixes look right except Amazon search; G-9/G-10/CG-1 clarified; DP-1, DP-2, RL-1 found; categories C9 (icons) and C10 (scrims) added; sessions re-split to 11–14, release after 14.
- **Session 11 (Nov 21):** committed S10 (`13adc75`). G-9 surface fill layers, G-10 themed scrims, CG-1 modal drawer sheets + token override + tonal steps, AM-1 popovers inside search chrome, DP-1 z-indexed fill-layer items; X-16 likely fixed by S10; AM-2 moved to C9/S12. Harness first-interaction scenario, 4 new fixtures, purple theme. A/B ab9 clean (layout Δ 0, diffs explained, typing/load flat). Not committed; phone check next.
- **S11 phone check (Nov 21):** X-16 and G-10 pass; G-9, CG-1, AM-1, AM-3 still fail; new G-11 (AI Mode box gray flash) and CG-2 (ChatGPT black bar). Desktop reads didn't match the phone. Decisions: Gmail is a release blocker; Session 12 = phone Web Inspector capture + these fixes + Gmail; old 12–14 become 13–15; release mid-December. CG-2 predates S11; S11 committed.
- **Session 12 (Nov 22):** phone-shaped reads (Playwright Chromium iPhone profile; Chrome device toolbar for AI Mode and Gmail). Fixed CG-1 (sticky drawers), CG-2 (same-frame re-check of revealed layers), AM-1 (popover kept under the keyboard), R-5 (separate fade/mask budgets), GM-1/GM-2 (light image fills), GM-4 (stacked top bars). G-9/G-11 not reproducible off the phone; KR-1, CW-1, AM-3 to Session 13. 7 fixtures, `phone-dump.js`, fixture checks in the report. A/B vs S11 (ab12, both schemes): layout Δ 0, paint diffs explained, new-code cost ≈1% on GitHub; totals drifted with machine state (ablation). Phone check Nov 23: Gmail passes (release blocker cleared), CG-1a, DP-1, BK-1, X-17, X-18 pass; AM-1, R-5, A-6 now brief flashes; CG-1b, A-5, G-9/G-11, KR-1 fail; new CG-3, AM-4, BK-2, TG-4, X-21 (readability). Not committed.
- **Session 13 (Nov 23):** P3/oklch colors (CG-1b), C12 slabs, C5b late surfaces, C11 photo pills, contrast mid-fade fixes. Not built on the phone yet.
- **Session 13b (Nov 24):** BB-1 Best Buy curtain (release blocker). The content blocker's Annoyances rule `[class*='smart-banner']` hid `<body>` once Best Buy's iOS banner code gave it a `*-smart-banner-sticky` class. Fix: every hiding selector excludes html and body; unit test; 29-site sweep clean. Engine unchanged. One phone build covers S13 + 13b. Not committed.
- **Nov 27:** new SY-1 (account.sony.com date-of-birth dropdowns white with pale text on dark themes). Form fields aren't covered by the C12 rule or detectors: added as C12b, first in the Session 14 sweep work. Pre-session phone list in TEST_SITES ("Before the next agent session").
- **Nov 27 phone check (S13 + 13b build):** Airbnb fine. New LT-1 (late content on scroll, Amazon/Airbnb; user: #1 priority), CG-5 (ChatGPT drawer flash + revert; CG-1b still failing), CG-4 (toolbar darker with the drawer open), AM-5 ("See options" slab). Session 14 re-ordered (LT-1 first); Session 14 prompt written.
- **Session 14 (Nov 27):** committed S13 + 13b (`562296a`). LT-1 fixed (big added batches decided in the frame they first paint, the rest in an 8 ms-slice queue before they scroll in; light surfaces in added nodes first, which covers AM-5). C12b fields (SY-1 shapes), CG-3 on light themes (text fill). Harness: `fixture-infinite-scroll`, `fixture-fields`, late-insert sampler and compare rows, field detectors. A/B ab14 clean (layout Δ 0, diffs explained, typing and load flat; hydration fixture +~200 ms Aura time, no long tasks). CG-5/CG-1b/CG-4 waiting for a recording. Not committed.
- **Nov 28 phone check (S14 build, IMG_0868–0876):** LT-1 much better, Airbnb good, CG-3 passes, no regressions noticed. New AM-6 (Amazon ☰: transparent first open; after closing, an X stays over the ☰ and the menu can't be reopened; release blocker) and PS-1 (PlayStation Support: pale theme text on still-white cards and a bright hero for the first moments, then a gray step). CG-5/CG-4 settled state captured from screenshots (header and footer bands stay ChatGPT's gray on both themes). Session 15 re-planned around AM-6, PS-1, the ChatGPT bands, C8 perf; release pass moves to Session 16. Session 15 prompt written.
- **Session 15 (Nov 28):** committed S14 (`e4ef888`). AM-6 fixed (the probe mark cancelled Amazon's close transition, so `transitionend` never fired; zero duration now; late fixed layers decided in the next frame). PS-1 fixed (text waits for a see-through fill; buttons settle before their text; no self-undo; first-screen photos sampled at the start). CG-5/CG-1b reproduced by emulating Safari's computed style and fixed (the drawer leaf paint holds through every layer decision). C8: `reopaqueTopChrome` memoized (Amazon 4×: Aura time −1.3 to −1.9 s, max task −120 ms). A/B ab15 found U-1 (a probe read mid-fade, from the AM-6 change), fixed; ab15b clean. 3 fixtures + a U-1 check; 321 unit tests. CG-6 proposed. Not committed.
- **Dec 1 phone check (S15 build, IMG_0882–0889):** most of the S15 checklist looked good. CG-5 still fails at the bottom of the ChatGPT drawer (a gray fade and band; the header is themed). New, found paying rent: see-through popups, sheets and dialogs on solatwestvillage.com (SW-1 VIP popup, SW-2 CALL cell) and landmark.homebody.com (LH-1 address form, LH-2 dialogs), plus SW-3 dark icons. Session 16 re-planned around see-through layers; release pass moves to Session 17. Session 16 prompt written.
- **Session 16 (Dec 1):** committed S15 (`322cbd8`). SW-1 fixed (a boxless `role=dialog` with fixed children: the fixed panel was "overlay chrome", so nothing decided it and the sheet stripped its fill; now overlay chrome only while the host's box covers it). LH-1/LH-2 fixed for the shapes guessed from the screenshots (same boxless shape; a covering absolute sheet with no role decided like a popover in the next frame; fast-path cap 4 → 8 layers). SW-2 fixed (layer cells). CG-5 one last guess, unverified. New harness detector "text over text"; live popup sweep clean. A/B vs S15 (ab16): layout Δ 0, readability unchanged except text over text 18 → 4 (the two new fixtures), timing within noise (confirmed interleaved). Not committed.
- **Dec 11 phone findings (S15 or S16 build, IMG_0880–0881, 0891–0894):** WD-1 Wordle guessed rows lose their tile colors (information-carrying color erased; engine-wide), WD-2 header boxes; RMP-1/RMP-2 see-through dropdowns on ratemyprofessors.com (appear while typing), RMP-3 dark icons and lost carousel dots in the sign-up modal. Deadline moved to Dec 18. Read-only audit of the engine, architecture and testing written ("Dec 11 audit"); Session 17 re-planned (meaning colors, typing-time dropdowns, an invariant backstop, a ~100-site interactive corpus, a code audit), Session 18 regression + release. Session 17 prompt written. No code changes.
- **Session 17 (Dec 12, not committed; baseline `c93ba7a` = S16, committed at the start):** WD-1 meaning colors kept engine-wide (`settleMeaningFills`: small colored or state-distinct boxes keep or get a readable version of their fill, in the flip's own frame; far-down candidates decided on scroll), RMP-1/2 typing-time popups decided in the next frame (`settleFieldTypingPopups`), C9 dark one-color icons (`settleIcons`), the invariant backstop (`runBackstop`, 3 × 20 hit-test grid, +5 % Aura time), the light themes' link color darkened to 4.5:1, CSP-1 tokens inline when a page's CSP blocks Aura's sheet, the button-apart rule; audit fixes A-1 (viewport rewrite removed), A-2 (plain domains apply to subdomains), A-3 (scrollbar rules removed), A-4 (card / captcha frames left alone), A-5 (five broad blocker selectors dropped). 110-site live corpus (`tools/harness/corpus.js`), five new fixtures, 349 engine tests. A/B vs S16 (ab17 found four bugs, ab17b clean, ab17c / ab17d confirm the later changes). WD-2 and CSP-1's full fix carried.
- **Session 18 (Dec 13, not committed; baseline `3be829c` = S17, committed at the start):** theme first. WD-4 / WD-5 fixed (clear stacked layers whose fill is on a child are evaluated, not released; boxes inserted into a stacked layer decided with it); AMZ-7 fixed (first-screen text from a hit-test grid before the full collect; meaning and backstop wait for it; Amazon results readable in ~1.7 s vs ~7 s on S16 at 4x CPU); WD-3 / WD-2 / RD-1 (`neutralStateShade`: neutral fills become theme shades by L* distance from their surface, clear on their own surface's color, capped below the slab line; one decision per component and state; animations read at their end; button state flips re-decided in their frame); OAS-1 (light flat label images dropped on dark); status green / red text keeps its hue. Fixtures games-drawer, vote-pills, sliding-tabs, wordle-board (updated); readable-first-screen metric; corpus states-collapsed. A/B found and fixed 10 more issues (see the section); final round: layout Δ 0, readability not up vs S17, typing even, Aura time +0.2 to +1.4 % vs S17.
- **Session 19 (Dec 14, committed `3b77ea4` on Dec 14 after the live Wordle run; baseline `a927b61` = S18):** SCR-1 fixed (scroll frames decide on-screen queued and unreached text first; Amazon fast-scroll unthemed frames 45 → ~9), GG-1 fixed generally (first-screen scrims and photo bands at the pass start) plus Google's fade rule; WD-6 fixed (neutral shades keep the theme text at 4.5:1); AMZ-8 not reproduced off the phone (fixture kept). Harness fast-scroll mode; fixtures google-aio-photo, photo-pill, wordle-board WD-6 check. Targeted A/B vs S18 clean.

- **Dec 15 phone check (S19 build, IMG_0955–0957):** SCR-1 much better, GG-1 and WD-6 passed, no regressions. AMZ-8 reproduced on the phone; new SCR-2 (cards appended at the end of Amazon's results briefly in site colors), AMZ-9 (Amazon home deal badges unreadable), PERF-1 (heavy-site smoothness). Deadline moved to Dec 22 (user: a few days late is fine if the app is perfect): S20 the four findings, S21 site sweep, S22 fixes, S23 release; Session 20 prompt written. No code changes.

- **Session 20 (Dec 15, baseline `3b77ea4` = S19, worktree `../Aura-s19`):** AMZ-9 fixed (darkening blends on text are neutral on dark themes; status red/green lifted to 4.5:1, also in card links), AMZ-8 fixed (not phone-only: `<noscript>` text hid the pill from the icon heuristic; added batches decide icon controls; decided icons kept when they expand), SCR-2 fixed (added batches decide on-screen first in their frame, leftovers in the next frames, scrolling or not; screen-reader twins don't hide the visible copy), PERF-1 (scroll frames skip walked cards; the pass yields while scrolling: Amazon at 4x 23 → 18 ms a frame vs 16.7 off). Fixtures deal-badge (new), photo-pill (rebuilt), infinite-scroll (idle batch). Targeted A/B vs S19 passed its gates; typing round not run (disk).
- **Session 21 (Dec 16, baseline `a954055` = S20, worktree `../Aura-s20`):** S20's leftover A/B rounds finished (even). PERF-2 measured first (Chromium, 4x, Aura off vs S20, CDP traces; WebKit still hangs), three general fixes committed as Session 21a (`8426d3e`): the `!important`-background scan and chunked query (Amazon longest task 706 -> 454 ms, scroll 23 -> 19 ms a frame), heavy-page observer work once per frame (CNN Aura -25 %, scroll 42 -> 29 ms), pseudo rules written per slice (CNN 1.5-1.9 -> 0.2 s). Load-7 is mostly script compile and the first slice (minify in S23). Site sweep: 330 sites, 274 reached; 8 theming clusters (text over text on 18 sites, Aura-caused on all sampled; icons; slabs; text and fill out of step; button links; muted controls; Steam layout Δ; meaning fills) and 5 performance clusters (viewport reads in loops first) ranked for S22; 10-site phone spot check written.
- **Dec 16 phone check (S20 build, IMG_0972):** AMZ-9, AMZ-8, SCR-2 and PERF-1 scrolling passed ("looks good"). New Load-7 (very slight load delay vs theming off). SEL-1 (Google AI Mode selection handles can't be dragged) and Type-4 (first words lag a little) also happen with theming off: not Aura's. User asked for a general performance pass (PERF-2) on top of the planned sessions. Re-planned: S21 PERF-2 then the ~300-site sweep with per-site performance; S22 fixes (theming clusters and performance outliers); S23 release, upload still Dec 22. Session 21 prompt written. No code changes.
- **Dec 17 phone check (S21 build, IMG_0976–0982):** "close to App Store ready"; load, smoothness, typing and most spot-check sites passed. Blockers (user: must be zero before submitting): SM-1 smudged text (Apple Music cards, AMC filters; SWP-1 on the phone) and SEE-1 see-through menu (Apple Music). Also TB-1 (Safari toolbar takes a bottom ad's white), AMZ-10 (brief dark-text flash on new Amazon content, a possible S21a regression), FAN-1, SOFI-1, NFL slower than plain Safari. Decided: blockers to zero with overrides as the fallback, upload stays Dec 22; Release minify approved for S23 (pbxproj); Amazon flash fixed in the engine. Session 22 prompt written. No code changes.
- **Session 22 (Dec 17–18):** the two blockers traced on the live markup and fixed in the engine: SM-1 = a twin the site hides with a transparent text color, revealed by Aura's text colors (mirrored now); SEE-1 = `backdrop-filter` removal plus a frosted panel read as a scrim (filter kept, panel opaque). Layer-walk blind spots fixed on 9 more sites. New detectors (form controls in text over text; a screenshot-pixel see-through check). 333-site rerun: 0 Aura-caused text over text and see-through layers. TB-1, AMZ-10, FAN-1, SWP-6, SWP-7 fixed; SOFI-1 by `SITE_FIXES`; P-2, P-3 in, P-1 dropped (not measurably better). Fixture A/B vs S21: layout Δ 0, detectors not up. Not fixed: CNN's meaning chunk, pre-FCP and typing task goals, SWP-3/4/8. See "Session 22 (Dec 17–18)".
- **Dec 19–22 phone findings (S22 build, IMG_0986–0988, IMG_1026):** partial phone check, what was tested looked good. New blockers from real use: BL-1 (Toast checkout at order.burgerlounge.com: every focused field turns white and typed text can't be seen), RD-2 (Reddit: a maroon indent column and community bar in the community's own color), plus BL-2 (white strip above the keyboard) and R-6 (small box over reply lines again). Decided: S23 fixes these in the engine and adds coverage (states, site-color fills, deep pages and forms); release moves to S24; S22's phone check moves to after S23. Session 23 prompt written. No code changes.
- **Session 23 (Dec 22):**
  - **BL-1:** Toast's focused fields paint white with an inset box-shadow from a sheet on another domain. Every field is now decided in passes and at focus (next frame and 260 ms later too). Readable state rules are mirrored ahead of time with their text color, and a field's own text must read on what's under it.
  - **RD-2 / R-6:** fills in a dark site's page color take the theme's page color on any element, pseudo-element or shadow root; community colors on large surfaces and undecided dark neutrals on dark themes are themed.
  - **BL-2:** borders, fields and site colors are decided in added batches. Not reproduced: the fixture passes on S22 too.
  - **Coverage:** new state and site-color detectors, deep pages, 63 form and thread pages, the dark scheme on every run. Six gate runs.
  - **Gate not zero:** forced hover states in sheets Aura can't read, or under its own inline text colors (40 / 60); see "Session 23 (Dec 22)".
  - **Fixture A/B vs S22:** checks better or equal, layout Δ 0, hydration even after a light-preset fix.
  - **Second pass (Dec 23):** the user asked for the rest to be fixed before the phone check, and declined `host_permissions` for cross-origin sheets.
    - **Engine:** Aura's contrast and meaning text colors became rules that copied state rules outrank, with an inline fallback under CSP. The site's own state pairing shows. Variables set on components are resolved. Neutral borders and pale tints are themed on both presets. Dark bars take the page color. First-screen site colors and borders. Lichess' meaning text was read mid-fade.
    - **Gate on the 68 still-flagged sites:** state failures 20 / 21, site colors 24 / 13, text over text 3 / 4, see-through 3 / 1. A 60-site regression sample has only single, explained flags.
    - **Speed:** first failed against S23's first pass (CNN, Amazon, NFL's flick). Bisected and fixed; now at or below it.
  - **Committed Dec 23 on the user's word.** Tests, A/B and speed passed; the gate isn't zero (each leftover is listed under "Still not zero" in the S23 section).
- **Dec 23 phone check (S23 build, IMG_1057–1058):** partial; "looks pretty good", CNN and NFL no different from Aura off. New BL-3: the orange Checkout pill in Toast's cart drawer (order.burgerlounge.com) loses its fill on the dark preset, so the white label shows no button (S22 too). New goal: Dark Mode and Light Mode match Google's own dark and light themes (today's Dark Mode differs mostly in links), and many more presets. Decided: S24 does BL-3 with a "control lost its shape" detector, then the themes; release moves to S25. Session 24 prompt written. No code changes.
- **Session 24 (Dec 23, overnight, user asleep):** BL-3 traced on Toast's own markup and sheet (no cart added) and fixed in the engine; `fixture-brand-cta` (second-origin sheet) fails on S23, passes now. New `shape.js` "control lost its shape" detector; full corpus (396 sites, no deep pages) then a rerun of the 94 flagged sites: lost shapes 63 / 79 → 56 / 61 sites (dark / light), chromatic → neutral 52 / 41 → 19 / 20; not zero, leftovers listed. Dark Mode and Light Mode set to Google's colors (sign-in page measured; Search walls Playwright) with optional visited / muted tokens; 28 new presets, readability unit test, 6 old presets fixed; Swift copies generated from one source. Fixture A/B better or equal, layout Δ 0; Aura time at or below S23. Committed Dec 24 on the user's word, the gate not at zero.
- **Dec 24 phone check (S24 working tree, IMG_1069–1072, IMG_1074–1077):** partial; most sites fine. With Google's own footer "Dark theme" set to off, Google sends light CSS and Aura's theming of it shows white separator lines and Google's light-theme blue on titles, two link colors per result on High contrast (G-12). The search pill may lose its shape (G-13). On a UC Davis article, a dark bar under the header grows with scroll and covers text (UCD-1). Decided: S24b fixes these first (short, Google-targeted gates, no corpus), then S25 as planned. Session 24b prompt written. No code changes.
- **Session 24b (Dec 24, user around):** Google's phone markup captured in both of its own states from the user's device-toolbar tab (the user's Google setting changed for the capture on their word and put back). G-12: box-shadow rings are borders now; only a link's own chromatic ink is link text (visited through the sheet); gray secondary text reaches 4.5:1 with the muted token; subtle separators stay subtle. G-13: field shells are control faces, and same-color underlines follow the ink. UCD-1 (read live): thin fixed lines take the meaning fill. All general. New `fixture-google-light` and `fixture-progress-bar`; `fixture-google-dark` extended. They fail on S24, pass now. Shape detector 0 lost on Google; tests 447/447; A/B (21 fixtures, both schemes) better or equal, layout Δ 0. Speed even on the heavy Google fixtures, +1–2 % on real pages (noise), +14 ms on the small light fixture. Phone check list in TEST_SITES.
- **S24b second round (Dec 24, after the user's phone check of the S24b build):** "looks the same now, but very slow to load" (Google's dark theme off), the AI Overview "Show more" band, Wikipedia's see-through banner-close tooltip. G-15: the screens below the first are decided right after it (text within 4 screens, borders and rings page-wide, scroll-ahead borders). G-14: Aura's own Show more rule was read as Google's paint (probe exemption). W-6: a clear popover painted by its child. New `fixture-google-showmore`, `fixture-wiki-donate`; real "aura" page snapshot (gitignored). Tests 448/448; A/B better or equal, layout Δ 0; speed about even.
- **S24b third round (Dec 24, phone check: IMG_1092–1093):** "Big improvement", but switching Images → All on Blush left the AI Overview unthemed for seconds, and the search pill was darker than the page. G-17: added batches split once per scroll position (no per-frame layouts); the parse-end pass starts at `readystatechange`; the last chunk's surface steps are left to it; 50 ms first-screen slices; text on painted controls and near scrims decided early (source chips, the Overview fade). G-16: field shells lighter than their page stay lighter on light themes, with a soft shadow. Sweep: scoped passes no longer move Aura's sheet ("more results" frame 767 → ~475 ms at 4x). Tests 450/450; A/B 21 better / 0 worse per scheme, layout Δ 0; speed even (±1 %).
- **Dec 25 phone check (S24b third-round build, `9c2fe2a`):** a quick pass over every site on the S24b and S24 lists, "not with too much depth": no issues seen. The Walmart search button still shows as plain text ("not that bad"). Decided: still fix that class in S25, because Burger Lounge (BL-3) showed how serious a control without its shape gets. Session 25 prompt written. No code changes.

## Root-cause details (Session 1 audit)
Line numbers are from baseline commit `0d47537`. Paths are relative to `ios/TintExtension Extension/Resources/`. Confidence levels are stated per item. "Hypothesis" means the HUD (Session 2) must confirm it.

### How the engine runs (context for all blockers)
- manifest.json injects 5 scripts into every frame (`all_frames: true`) at `document_start`.
- `injected.js` paints a hard-coded `#121212` html/body shield, then `storage.local.get`, then paints html/body in theme colors.
- `content.js` `init()` (5187) does its own `storage.local.get`, then `applyTheme()` injects ~400 lines of CSS (`#aura-core-engine`). That CSS includes the universal rule (every layout tag gets `background-color: transparent !important`) plus SITE_FIXES (~427–740).
- `runSafetyPasses(root)` (4263) runs `handleShadowDOM` plus ~14 synchronous passes, a sliced 5-visitor walk, and a contrast walk. Most passes re-opaque what the universal rule stripped.
- Triggers:
  - MutationObserver on `<html>` (subtree; attributes include `style`/`class`), 150 ms debounce
  - `change`/`transitionend`/`toggle` listeners
  - scroll listener (200 ms throttle)
  - `visibilitychange` native sync
  - a 60 s timer
  - on Google, extra per-element MutationObservers
- `background.js` polls native messaging every 5 s and rebroadcasts UPDATE_THEME to all tabs when data changes.

### 1. Input lag on Reddit and Google AI (high confidence)
Each mutation batch, including the ones typing produces, triggers a full engine pass.
1. **Scope collapses to `<html>`.** `findCommonMutationAncestor` (themeHeuristics.js:91) takes the common ancestor of *all* records in the 150 ms window. Unrelated site mutations (timestamps, ads, lazy components, the AI stream) land in the same window. So do Aura's own inline-style writes: `pendingMutationRecords` keeps queuing while `ignoreMutations` is true (content.js:5216–5226, 4323–4335). The root becomes `<html>`, so every keystroke burst costs a full-document pass.
2. **Self-retriggering loop (hypothesis).** `finish()` re-arms dispatch if records arrived during the pass (content.js:4333). Several passes mutate even when nothing changed:
   - `visitInlineHighlightElement` (~4200) and `visitLoaderBgElement` (~3965) remove, then set, on every pass.
   - `visitPseudoBgElement` (~3927) rewrites `#aura-pseudo-overrides` textContent every pass.
   - `promoteEngineStylesheet` (~4246) re-appends our `<style>` whenever the site added a style after it. That is a childList mutation plus a full style recalc, and Reddit/Google add styles constantly.

   Result: passes may chain every ~200 ms indefinitely. Confirm with the HUD's passes/sec while idle.
3. **O(n²) heuristics.** Per-element functions scan each element's whole subtree:
   - `classifyNavDrawerState` runs for every element in `visitOverlayModalWalk` (1781). It calls `navSignalsFromElement` (themeHeuristics.js:936), which runs `querySelectorAll('a[href]')` on the subtree.
   - `classifyNavMenuPanelState` does the same (synchronous, up to 4000 elements).
   - `classifyExpandedContentPanelState` calls `modalCardInfoFromElement` (themeHeuristics.js:860), which does `el.textContent` + regex per element. For `<body>` that is the whole page's text, repeated for every ancestor.
   - `visitInlineHighlightElement` reads the parent's full textContent for every `<span>`.
   - Visitors interleave `getComputedStyle`/`getBoundingClientRect` reads with inline-style writes, which causes layout thrash.
4. **Long synchronous phase.** Only the 5-visitor walk is sliced (`forEachSliced`, FRAME_SLICE 300). Everything else runs in one task, and input events wait behind it:
   - `handleShadowDOM` (4805): a full stylesheet compare plus passes per shadow root
   - shells, pseudo, loader, logo, highlights, overlays, top chrome
   - `restoreAuthoredChromeOpacity`: scans up to 15k CSS rules (5 s TTL, or whenever the sheet count changes), then runs a 300-selector `querySelectorAll`
   - the panel passes and the Google passes
5. **Scroll handler.** On iOS, focusing or typing in a field scrolls the page. Every 200 ms, the handler runs unscoped, unsliced, full-document `reopaqueTopChrome` (2971) and `reopaqueStickyFixed` walks.
6. **Google only.**
   - SITE_FIXES use `body:has(...)` and unscoped `div:has(~ div [aria-controls="m-x-content"]):empty` (~477–499). A `:has()` whose subject is `body` makes WebKit re-check invalidation on almost any DOM change, which adds style-recalc cost to every keystroke.
   - `attachDedicatedGoogleRepaintObserver` (2472) synchronously rewrites the inline style of every div/p/li/span in the AI answer card on each mutation inside it. That happens continuously while AI Mode streams.
   - `rethemeAskAnythingComposer` / `rethemeGoogleAiChatSurface` run on composer keystrokes.
7. **Shadow roots.** Each shadow root (Reddit has hundreds) gets a full copy of the ~400-line stylesheet, which multiplies style-recalc cost.

### 2. Inconsistent 1–2 s theme-load flash (medium-high confidence; confirm with HUD timings)
- Only the html/body shield paints synchronously. Everything else waits on async `browser.storage.local.get`, which is called **twice** (injected.js and content.js). When the extension process is warm this takes milliseconds; when it is cold, much longer.
- **Late injection (likely main cause of the inconsistency).** Apple's developer forums document that `document_start` is unreliable with Preload Top Hit, prerendering, and after extension wake. In those loads the page paints unthemed before any of our scripts run.
- **Cold-cache path.** If `tintThemeData` is missing, the code waits 100 ms, messages background, then makes a native round trip with a 3 s timeout. That alone can produce a 1–2 s flash.
- **Light themes flash dark first.** The shield is hard-coded `#121212` (injected.js:~50).
- **Storage churn (hypothesis).** `background.js` detects changes by comparing `JSON.stringify` of native data. Swift dictionary key order isn't stable, so it may write storage about every 5 s. Each write fires `onChanged` in every tab, which writes html/body styles, which mutates the DOM, which runs a full pass. Cheap fix: compare a key-sorted stringify. Confirm with the HUD's onChanged counter.

### 3. Google AI Overview / AI Mode parity (high confidence)
- Live inspection: Google SERP and AI surfaces are token-driven, with ~58 `:root` color custom properties. Examples: `--xhUGwc` (page bg), `--bbQxAb`/`--YLNNHc` (text), `--JKqx2` (link), `--DEeStf`/`--TSWZIb`/`--XKMDxc` (surfaces). The names are the same in Google's light and dark modes; only the values differ.
- The universal rule deletes Google's surfaces. About 450–600 lines of geometry heuristics then repaint pieces: the Ask-anything climb, disclaimer-text anchoring, dedicated observers, and `:has()` fades. The result is visual drift from the Aura-off look, plus the lag in 1.6.
- Decision (Oct 22): fix the lag sources first while keeping the transparency rule (now Session 6). Token mode was cut on Oct 23.

### 4. Reddit sticky header transparent (medium confidence; needs the on-device selector)
- The universal rule strips the bar. `visitStickyElement` (2222) should repaint it, but likely bails for one of these reasons:
  - `shouldSkipStickyElement` (themeHeuristics.js:1869): `childCoverageFrac < 0.5` (avatar + short text + `…` button in a wide bar) or the z-index ≥ 2000 rule
  - the bar lives inside a shadow root, which only gets sticky handling during passes that include its host
- The existing `shreddit-subreddit-header` SITE_FIX (~731) is an unverified guess. Chrome can't load reddit.com from my tooling, so get the real element from the HUD inspector.
- The screenshot shows an ad scrolling under "Open App", so the subreddit bar has the same problem.

### 5. Light buttons on dark themes, e.g. Reddit "Save" (high confidence; general bug)
- Buttons are never repainted (BUTTON is in `BRIGHT_SKIP_TAGS`), but their **text** is force-recolored:
  - `[role=dialog] *` sets `color` and `-webkit-text-fill-color` to `var(--aura-text)`.
  - The follow-up "fix" sets `color: revert` on buttons (content.js:1072–1082). `revert` rolls back to the **user-agent** stylesheet, not the site's CSS. Under forced `color-scheme: dark`, UA `ButtonText` is light, so you get light text on the button's authored light background.
- The contrast safety net (`visitContrastElement`, 3646) would catch it, except:
  - (a) it never runs inside shadow roots, where Reddit's buttons live; `handleShadowDOM` runs only the sticky/overlay/panel passes
  - (b) `effectiveBackground` (themeHeuristics.js:1998) ignores background-image and CSS-variable fills
  - (c) it skips gradient buttons entirely
- Light themes have the mirror risk: dark buttons get dark text.

### 6. Wikipedia left drawer turns transparent (high confidence; reproduced in code)
- Live DOM (Minerva, phone width): `#mw-mf-page-left.menu` is `position: fixed`, 300×657, z-index 2, inside `nav.navigation-drawer`. It contains `.donate-banner`, an opaque white card with text, a link, and an animated gif that loads late.
- At phone width the drawer is ≥ 75% vw and ≥ 45% vh, so `isOverlayCoveringSheet` returns true.
- `visitStickyElement` (content.js:2252–2260) has a branch for fixed + covering-sheet + non-ARIA. When `findInnerModalCard` finds a card inside, it calls `paintOverlayScrimAsTransparent`, which writes inline `background-color: transparent !important` on the drawer and drops it from `modalCardOpaqueModified`.
- Before the banner renders there is no inner card, so the drawer looks right. Once the banner appears, it qualifies as the "inner card", the drawer gets scrim treatment, and nothing repaints it (no open transition, and it's no longer tracked). This matches "the donation banner may be involved".
- `visitOverlayModalWalk` (1781) has the same flaw on two paths: its fall-through for the 'ambiguous' nav state, and the non-ARIA fixed covering-sheet scrim branch added in the baseline commit.
- Other MediaWiki/Fandom sites with fixed drawers that contain a card take the same path.

### 8. Layers & overlays: geometry guessing instead of authored paint (high confidence from code; Airbnb specifics to confirm with HUD inspect)
- **The flaw.** The universal rule (content.js:986) sets `background-color: transparent !important` and `backdrop-filter: none` on every layout tag before any JS runs. After that, `getComputedStyle` can't tell whether the site's original layer was opaque, so every repaint decision is a geometry guess.
- **Fixed/sticky** (`visitStickyElement` 2222 → `shouldSkipStickyElement` themeHeuristics.js:1869) paints `--aura-bg` unless a geometry veto fires:
  - `childOpaqueCoverageFrac >= 0.35`: the Airbnb explore header contains a full-width white search pill → counted as "self-opaque" → skipped → see-through header. Also kills frosted (translucent + blur) headers.
  - `childCoverageFrac < 0.5`: a 3-item bottom tab bar (Explore/Wishlists/Log in) → skipped → transparent toolbar. Same rule suspected for Reddit (#4).
- **Overlays.** `isOverlayCoveringSheet` (≥ 75% vw and ≥ 45% vh) is treated as "scrim". `paintOverlayScrimAsTransparent` (1551) then makes the element transparent and paints whatever `findInnerModalCard` picks.
  - **Airbnb cookie card** (~87% vw × 57% vh) qualifies → the card goes transparent and its text block becomes the "inner card" → only the text column is opaque; the login form shows at the card edges ("cut off").
  - **Wikipedia drawer (#6):** same path; the donate banner is the "inner card".
- **Layout.** No Aura CSS rule or inline `setProperty` changes geometry: all inline writes are color/background/visibility/filter (grep, Oct 23). The only geometry declarations are the Wikipedia `border` lines. The "header touches search bar" look is most likely the missing opaque header band rather than real spacing. Session 2's layout diff confirms or refutes this.
- **How others avoid it.** Dark Reader/Noir-style engines never strip-then-guess. They transform each authored color, so opaque stays opaque, a dark translucent scrim stays a scrim, and a white card becomes a dark card, without any layout classification. Session 4 gets the same ground truth cheaply with the authored-paint probe instead of rewriting every stylesheet.

### 7. Light themes (untested; known gaps)
- The shield is always dark (see 2).
- `--aura-border` is `rgba(255,255,255,.15)`, invisible on light backgrounds.
- `visitBrightElement` returns early on light themes, which is fine, but nothing checks for **dark** surfaces left behind on light themes.
- Several Google/Reddit SITE_FIX fills assume a dark theme.
- Every fix must pass the light column in TEST_SITES.md.

### Dead or unnecessary code (approved cuts marked ✂)
| Cut | Why | ~Lines |
|---|---|---|
| ✂ `reopaqueExpandedContentPanels` + `classifyExpandedContentPanelState` | O(n²) textContent; only for the booking.com date picker | 250 |
| ✂ `reopaqueExpandedNavMenuPanels` (or restrict to nav candidates) | O(n²) link counts | 120 |
| Nav-drawer classification on every element → fixed/sticky only | O(n²) | refactor |
| ✂ `rethemeInlineHighlights` | parent textContent per span; churn | 80 |
| ✂ `rethemeLogoContrast` | canvas sampling per IMG; niche | 150 |
| ✂ `clearLoaderBackgroundImages` | churn every pass; niche | 60 |
| `promoteEngineStylesheet` every pass → rarely | full style recalc | small |
| Google JS passes → slim down (Session 6) | lag + drift | ~600 |
| `restoreAuthoredChromeOpacity` QSA per bar | duplicate 300-selector QSA | refactor |
| `tryDirectNativeSync`, 100 ms startup sync, visibilitychange sync | duplicate paths; background already syncs | 80 |
| ✂ Time-based day/night (content 60 s timer + background) | only set from Focus Mode screens | 60 |
| **Keep** `nativeDarkModeEnabled` / `gatherNativeDarkModeInfo` | Shipping UI exposes it: the "Dark Mode" switch in `src/screens/SafariScreen.tsx:234` (registered in App.tsx:53). Not cut, per your rule. Optional perf: cache the stylesheet scan per page. | — |
| `all_frames: true` for ad frames | engine runs in every iframe | config |
| Kept: split themes | user-facing presets | — |
