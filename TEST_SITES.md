# Aura daily Safari test checklist (~15 min)
Run each row with **one dark preset** and **one light preset** (D / L). Mark ✅ / ❌, and attach a screenshot for any ❌.
Before testing, force-quit Safari once (cold start). In debug builds, add `#aura-debug` to a URL to see HUD numbers (from Session 2 on). For any layout row (A-2, or anything that "looks squashed"), tap **Layout diff** in the HUD: it must report 0 elements moved or resized.

| # | Site / action | Pass criteria | D | L |
|---|---|---|---|---|
| Load-1 | Cold-launch Safari → open reddit.com (a site visited before) | No unthemed (white) or wrong-theme frame. Text colors are right in the first themed frame: no gray/dark text turning light 1–2 s later, including posts that load while you watch. Also repeat visits to airbnb.com: no frame in the site's original colors. Debug build (added Nov 17): open the site once with `#aura-debug` in the tab; if a flash happens, read the HUD `cache` line (hit/miss + reason, `ok`/`LATE`, host) | | |
| Load-2 | Type "wikipedia" in the address bar, tap the top hit (Preload Top Hit) | Same as Load-1 | | |
| Load-4 | Theme off in the app → reload the Safari tab → theme on in the app, back to Safari (no reload) | Page and the bottom bar/status bar take the theme right away | | |
| Load-5 | Dark theme: load a few sites (airbnb.com, walmart.com, reddit.com), scroll so new content loads, tap buttons and open menus | No white flash over buttons, text or surfaces at any point (added Nov 16) | | |
| Load-3 | Switch theme in the app → back to the Safari tab, then reload | New theme applies within ~1 s, no flicker loop. The strip at the bottom of the screen (and the status bar / toolbar tint) shows the new theme, not the old one. After the reload, at most one old-theme frame (first load after a change), never on the next load | | |
| Type-1 | reddit.com post → write a 2-line comment fast | Characters appear instantly, no stutter | | |
| Type-2 | google.com → AI Mode → type a long question | No lag; composer looks like the Aura-off version | | |
| Type-3 | google.com main search box typing + suggestions | No lag; suggestions dropdown doesn't flash | | |
| G-1 | Google search with AI Overview → "Show more" | Same layout as Aura-off; text readable; no white cards | | |
| G-2 | AI Mode answer streaming + a follow-up question | Bubbles/chips/icons visible, no flicker | | |
| G-3 | Google Images → open an image | Viewer opaque, grid not showing through | | |
| G-4 | Google search results in Safari while the "Keep things dark while you browse" Google-app promo sheet shows (it appears at the bottom of google.com results, mostly logged out or on early visits; skip if it doesn't appear) | Sheet opaque; results/AI Overview don't show through; "Stay in browser" / "Continue" readable | | |
| G-6 | Google search with an AI Overview, before tapping "Show more": try several searches, e.g. "what is ashwagandha" and an entity panel such as "uc davis". **iPhone in dark mode** (Google then sends its dark CSS) and once in light mode | Collapsed text fades into the theme background above the button, like Google's own dark mode (IMG_0726): no gray or white band over the text, no dark or white bar under the button (failing Nov 18: IMG_0719 white, IMG_0725 gray) | | |
| G-7 | AI Mode: tap the composer, type a little, stop | The page behind the expanded composer is dimmed (a visible tint), as with Aura off | | |
| G-5 | AI Mode answer, scroll; then tap the composer and type | Sticky top bar (G logo + chevron) opaque, nothing scrolls under it; composer text field opaque (answer text not visible through it); band under the composer is the theme color, not dark gray | | |
| R-1 | reddit.com post page, scroll | Top header and username/post bar opaque; nothing visibly scrolls under them. HUD inspect on the bar shows its authored-opaque layer painted | | |
| R-2 | Subreddit page, scroll | Subreddit bar ("Open App") opaque. HUD inspect shows its authored-opaque layer painted | | |
| R-3 | Start a comment → Cancel → "Save Draft?" sheet | Sheet themed; Save/Discard readable; the backdrop behind the sheet is a dimmed scrim (as with Aura off), not solid theme color; both Save and Discard keep a fill that stands apart from the sheet (neither blends in) | | |
| R-4 | reddit.com post → comment thread with "N more replies" | No black (or any off-theme) squares at the thread-line connectors, at the "N more replies" corners or the "+" expand nodes (failing Nov 19 with iOS in dark mode: IMG_0728, 0730, 0731, 0741) | ✅ Nov 20 | |
| R-5 | reddit.com post: scroll down / load more comments | No black squares at the thread connector beside "N more replies" on comments loaded after scrolling (new Nov 22: IMG_0789; 0790 clean) | ⚠️ Nov 23 (S12): squares gone after a moment; they still flash briefly when scrolling / loading comments (decided at the next pass, not on insert). S13. S13: late masks decided as rows arrive (fixture: 48 → 0 masked frames). Phone check | |
| R-6 | reddit.com post with nested replies (several threads; view only) | No small box over the thread lines where they curve, on first load or on rows loaded later (R-4/R-5 again, "sometimes", Dec 22; no screenshot) | 🔧 S23 harness: the ⊖/⊕ icons (`svg.collapse-container`, `svg.uncollapse-icon`, `bg-neutral-background`) carried the page's own #0e1113; svg fills are now decided (site colors step). Live Reddit, pixel detector: S22 flags them, S23 0; `fixture-community-theme` m1–m3 and late rows 0 | phone |
| RD-2 | reddit.com thread in a community with its own color (r/DatingProfileHelp, red), iPhone in dark mode | The indent column beside replies and the community bar ("r/… / Open App") take the theme, with no block in the community's color (new Dec 22: IMG_1026, a maroon column and bar on the teal theme) | 🔧 S23 harness: community colors only show signed in, so `fixture-community-theme` brings them in by every route (token, inline var on a custom element, shadow root, `::before`, late rows): S22 9 dark / 14 light → S23 0 / 0; avatar, Open App and badge keep their colors | phone |
| W-1 | en.m.wikipedia.org article → open ☰ menu, wait 3 s | Menu stays opaque, including after the donate banner appears. HUD inspect on `#mw-mf-page-left` shows it painted | | |
| W-2 | Wikipedia infobox + tables + search field | Readable, no white boxes | | |
| W-3 | Another MediaWiki/Fandom wiki → open menu | Menu opaque | | |
| W-5 | www.wikipedia.org (the portal, not en.m) while a fundraising banner shows (only during a campaign; skip if none), light theme too | Banner opaque; no banner text over the language list; WIKIPEDIA wordmark readable | | |
| W-4 | en.m.wikipedia.org article with the fundraising banner showing | No bordered "Banner logo" alt-text box. If it appears, check with Aura off for that site, then HUD inspect the box (tag/class/src) | | |
| A-1 | airbnb.com → Log in (cookie popup appears) | Whole card opaque; nothing shows through or sticks out at its edges; "Accept all" / "Only necessary" readable; backdrop dimmed, not solid | | |
| A-2 | airbnb.com explore page, scroll slowly then fast | Header, search bar and category chips stay opaque; no content shows through; spacing between header and search bar matches Aura-off (HUD layout diff = 0) | | |
| A-3 | airbnb.com bottom tab bar, on login and explore, while scrolling | Bar opaque; Explore/Wishlists/… labels readable | | |
| A-5 | airbnb.com explore: the pills on listing photos ("Guest favorite", "Prices include all fees") | Look like Aura-off (not see-through); text readable on the photo (added Nov 16; "Prices include all fees" still see-through Nov 20: IMG_0751) | ❌ Nov 23 (S12): "Guest favorite" / "Prices include all fees" still see-through. S13. S13: fixed (the photo layer was never seen as "over" the photo; pills now a theme shade at the site's 93% alpha). Live read confirmed. Phone check | |
| A-4 | airbnb.com category chips under the search bar | No square boxes around the emoji icons; labels readable | | |
| B-1 | Light buttons: Amazon "Add to Cart", GitHub "Sign up", a cookie banner "Accept" | Button text readable | | |
| B-3 | amazon.com product page → "Similar products" grid | Product photos look like Aura-off, not darkened to near-black. On a dark theme each photo sits on its own white background (the light-gray tile behind it isn't kept); on a light theme they blend as with Aura off | | |
| B-2 | bearbottomclothing.com product page → "Find my size" | Panel opaque (no swatches showing through), backdrop dimmed, not solid | | |
| X-1 | youtube.com, x.com, amazon.com search, github.com mobile menu | No white slabs, menus opaque, header readable | | |
| X-2 | News site with ads + cookie banner (fox5sandiego.com) | No solid curtain; ads untouched; banner card opaque | | |
| X-3 | Google Maps | No full-screen theme curtain | | |
| X-4 | Turn the theme off for one site in the app | Site returns fully to its original look | | |
| X-5 | App → Safari settings → turn on "Dark Mode" (native) → open github.com and wikipedia | Site uses its own dark mode; turning it off restores the Aura theme | | |
| X-7 | github.com with Aura on (homepage + ☰ menu) | Safari status bar and bottom toolbar take the theme color, not white (failing Nov 14) | | |
| X-8 | Edge fades, dark theme: github.com homepage carousel rows, airbnb.com "Inspiration for future getaways" category row, webmd.com drug page tab row (right edge) | Fades go into the theme color, no white strip | | |
| X-9 | Light buttons/chips: Reddit "Save Draft?" Save button, airbnb.com category chips (All/Homes/Hotels) | Text readable on its fill (or the fill themed); look out for other light buttons with light text | | |
| X-10 | webmd.com drug page (e.g. Alpha-GPC) hero: title, authors, generic names | Section themed and readable; no light decorative image under light text | | |
| X-11 | walmart.com: open/close the ☰ menu (popups moved to X-12) | No flash on the top bar or menu when it opens/closes; in particular no white "English" row or "language and currency" pill while the drawer slides in (failing Nov 19, iOS dark: IMG_0743) | ✅ Nov 20 | |
| U-1 | urbanplates.com menu: scroll past "Beverages" (and the other category bars, e.g. "Plates"); also the top header | The sticky category bar and the header are opaque; no item text under them | | S15: the search label's focus fade (`transition: all .3s` to #f7f8f4) is read at its end now; frozen S15 before the fix left near-white under white text in one A/B run (fixture check: 7–42 frames → 0). Phone: tap the search field, the floating label stays on the theme. |
| X-12 | walmart.com homepage: "Spanish / Español" popup and the "switch to another country" popup | Popup card opaque; no page text through it; the arrow matches the card, not a dark-blue diamond (added Nov 16; failing Nov 19, iOS dark: IMG_0742) | ✅ Nov 20 | |
| X-6 | walmart.com order / tracking page | "Spanish/Español" tooltip opaque; no white full-width strips; "Give feedback" readable | | |
| F-4 | accounts.google.com sign-in: tap "Email or phone", then (if it appears) the password field; don't sign in | The field's outline breaks around the floated label, as with Aura off; no line through the label text (failing Nov 18: IMG_0720, IMG_0721) | | |
| X-13 | appointments.ucdavis.edu (or any site with light-yellow/pastel header bars and white text), gray and dark themes | Header text readable on its bar (failing before 8b: IMG_0711, IMG_0712; needs the page behind login, not reproduced) | | |
| X-14 | registrar.ucdavis.edu page with a wide table that scrolls sideways | No white strips at the table's left/right edges ("scroll shadows"; failing before 8b: IMG_0710) | | |
| X-15 | sky.shiiyu.moe profile page, scroll | Header opaque; nothing scrolls under it (IMG_0717, IMG_0718, before 8b) | | |
| Load-6 | Dark theme: airbnb.com, reddit.com, github.com, wikipedia; cold load, watch the text | No text stays dark (black/gray) on the dark theme for more than a moment, including the cookie banner at the bottom (failing Nov 18: up to 2–3 s on airbnb.com) | | |
| F-2 | A checkout/login form with floating labels on the input border (urbanplates.com guest checkout "First Name", and the restaurant search field "Search by city or zip"); dark theme especially | Label text sits on the border cleanly like Aura-off: no white box over the label (failing Nov 18: IMG_0723), label not shifted | ✅ Nov 19 | |
| BL-1 | order.burgerlounge.com (Toast) checkout → Contact: tap Email, First name, Last name, Phone and type | A focused field keeps the theme's fill, typed text is readable, the floating label isn't covered (new Dec 22: IMG_0986–0988, every focused field turns into a white box and typed text can't be seen). Also two other Toast restaurants and a sign-up form on another site | 🔧 S23 harness: Toast fills its fields with `box-shadow: 0 0 0 30px #fff inset` (0 px tall until focus or a value); Aura never decided inset shadows. Live Toast sign-in fields (same component, focus only): S22 white box over the label, S23 themed; `fixture-field-states` S22 fails, S23 0 of 12 | phone |
| BL-2 | Same page, keyboard open | No white strip between the page and the keyboard's bar (IMG_0986–0988, about 4 px, full width) | 🔧 S23 harness: the strip is Toast's `.checkoutForm .separator` (`border-top: 4px solid #f7f7f7`, full width) between Contact and Pickup, not the keyboard; read from the markup (the page needs a cart). Borders are now decided for content added after the passes too; fixture 0 of 2 (S22 passes it too, so the phone miss isn't reproduced: likely the border step not reaching the separator on the phone) | phone |
| BL-3 | order.burgerlounge.com (Toast): add an item, open the cart drawer ("YOUR PICKUP ORDER"), dark preset | The orange "Checkout" pill keeps its fill (or a readable brand shade) and reads as a button (new Dec 23: IMG_1057 theming off vs IMG_1058 dark preset, the fill is gone and the white label sits on the page color; S22 too) | 🔧 S24 harness: the pill is a full-width `div` inside a clear link, so the meaning step called it a bar, the strip cleared it and S23's site-color step painted it the page color; in the drawer the label's forced text fill stayed white. A control's face now keeps its brand fill with a 4.5:1 label; faint rings take the theme border. `fixture-brand-cta` (Toast's markup and sheet, second origin): S23 fails, S24 0 of 11 on both presets | phone |
| G-12 | google.com/search?q=agave with Google's own footer "Dark theme" set to **off** (Google then sends its light CSS), iPhone in dark mode: Dark Mode, High contrast dark, one colored dark preset; scroll results, People also ask, People also search for, the footer | Looks like Google's own dark theme (IMG_1074): faint separators, titles and site names in the preset's link color (one link color per result), visited titles in the visited color, readable grey snippets (new Dec 24: IMG_1069–1071 Dark Mode and IMG_1077 High contrast show bright white double lines between results and Google's light-theme blue on titles; site names blue on Dark Mode, yellow on High contrast) | ❌ Dec 24 | 🔧 S24b harness, from the phone markup (Chrome device toolbar, iPhone UA, Google's setting off and on, read Dec 24): the light results are white cards outlined by a box-shadow ring `rgb(235,237,239) 0 0 0 1px` on a gray page; Aura painted cards and page and kept the rings (the white double lines). Each result is one `<a>` around site name, URL and a classed title (#1558d6): text in an `<a>` took the link color, and the title kept Google's blue as a "status hue". Snippets #6c6c6c were left at 3.2:1. Now rings are borders (theme border when they'd show or were faint on their card), only the link's own ink is link text (marked, so `a:visited` colors visited titles), other text in links is text or muted, and secondary grays reach 4.5:1 with the muted token. `fixture-google-light` fails on S24, passes now |
| G-13 | google.com results, Google's "Dark theme" on and off, Dark Mode | The search box at the top shows as a pill (a fill or an outline), as with theming off (new Dec 24, possible: no pill visible in IMG_1072, visible in IMG_1069; confirm which state each is) | ❌ Dec 24 (to confirm) | 🔧 S24b harness: with Google's dark CSS the pill is `div.zGVn2e` (#4d5156, radius 25, no border or shadow), stripped to nothing (the shape detector flags it on the real page; light CSS passes). With the light CSS its only shape is a drop shadow, which doesn't show on a dark theme. A text field's shell is now a control face (a theme shade; the faintest standing-apart shade when its shape was a shadow, dark themes only); the active tab's underline (`text-decoration-color` = its text color) follows the ink. `fixture-google-dark` and `-light` fail on S24, pass now |
| UCD-1 | ucdavis.edu article "Agave: The New Drought-Tolerant California Crop?" (from the Google results for "agave"), Dark Mode; scroll slowly | Nothing under the sticky header covers text; the reading-progress bar (if that's what it is) keeps its own color and height (new Dec 24: IMG_1076, a dark band under the header grows to the right while scrolling and hides the top half of the line under it) | ❌ Dec 24 | 🔧 S24b harness, read live (Playwright, iPhone, view only): `div.scroll-line__progress-bar` is fixed, 10 px tall, full width, gold #ffbf00 (`var(--category-brand)`), grown by `scaleX`; the layer rule painted it `var(--aura-bg)` like a header, a page-colored slab over the line under it. A thin empty line in a fixed or sticky layer (≤ 12 px) now takes the meaning rule's fill: its hue kept, a neutral one a theme shade, its own height. Live page: gold as with theming off. `fixture-progress-bar` fails on S24, passes now |
| G-14 | google.com/search?q=aura (an AI Overview with "Show more"), several presets (Blush, Slate, a warm dark one, High contrast dark); reload a few times | The "Show more" pill sits on the page color: no full-width band of another shade behind it, on every load (new Dec 24: a darker band on Blush, a lighter one on a dark preset, on some loads and not others) | ❌ Dec 24 | 🔧 S24b harness, from the phone markup of this page (Google's dark theme on): the full-width `div.Jzkafd[role=button][aria-controls="m-x-content"]` is painted `--aura-bg` by Aura's own Google rule, which had no probe exemption, so the button step read Aura's paint as Google's (a page-colored fill on Google's dark block) and gave it a distinct shade when it ran before the backing `.zNsLfb` was painted. The rule is probe-exempt now. Real page at 4x CPU: S24 bands on Blush, High contrast; now none at any time. `fixture-google-showmore` (samples 6 s) fails on S24 at 4x CPU, passes now |
| W-6 | en.wikipedia.org article on the phone when the fundraising banner shows: close the banner, dark preset | The note "You can donate at any time from this menu." under the ☰ has a solid themed card with readable text (new Dec 24: see-through, its text over the article title) | ❌ Dec 24 | 🔧 S24b harness, built live with Wikipedia's own OOUI (as the banner's `frb.showDonateLinkTooltip` does): an OOUI PopupWidget appended to `<body>` (absolute, z-index 5, clear) around `.oo-ui-popupWidget-popup` (white, bordered). The popover step read the clear wrapper as not hanging off an anchor and released it; a clear stacked layer whose child covers it with an opaque fill is a popover now. Live: themed card. `fixture-wiki-donate` fails on S24 on every theme, passes now |
| G-15 | google.com/search?q=agave with Google's "Dark theme" off, a dark preset: scroll down soon after the page opens | Results below the first screen are already themed when they scroll in: no dark site names, Google-blue titles or white double lines that fix themselves seconds later (new Dec 24, IMG_1078–1080; with Google's dark theme on there's nothing to change, so it looked instant) | ❌ Dec 24 | 🔧 S24b harness: the pass decided text below the first screen only at its end (~5 s at 1x, 9-15 s at 2-4x CPU on the 3,000-element page) and rings only in the walk. Now, right after the first screen: buttons and text within 4 screens, borders and rings of the whole page; the scroll-ahead step decides the borders and rings of each block it reaches. Real page, 2x CPU: bright lines in view at every stop S24 1-8, now 0; text left after load 60 until ~9.7 s on S24, 22 (the AI Overview's source chips) from 2.4 s now |
| G-16 | google.com results on a light preset (Blush, Light Mode), Google's "Dark theme" on and off | The search box is lighter than the page (or as light, with a soft shadow), as people know it; never a darker slab (new Dec 24, IMG_1092–1093: a darker mauve pill on Blush) | ❌ Dec 24 | 🔧 S24b third round: under Google's dark CSS the pill `div.zGVn2e` (#4d5156 on #22242a) took the neutral state shade, which mixes toward the theme's text: darker on a light theme. A field shell lighter than what it sits on now stays lighter on a light theme: nearly white (the theme page mixed 70 % toward white) with a soft shadow in the theme's text, like Google's own light pill; Google's light pill (white, shaped by its shadow) lifts the same. Blush #FCEEF0 page → #FEFAFB pill; dark themes unchanged (lighter gray). New check "G-16 search pill darker than the page" on both Google fixtures |
| G-17 | google.com: switch from Images (or another tab) back to All, a light preset (Blush), Google's dark theme on; the page has an AI Overview | The AI Overview is themed when it shows: no white or ghosted text, no dark fade band, for more than a moment (new Dec 24, IMG_1092: blank Overview and a black-to-gray band for a few seconds; with no theme about a second) | ❌ Dec 24 | 🔧 S24b third round, emulated by streaming the real phone page in two chunks at 2x and 4x CPU (harness `stream` script, the Overview in the second chunk): time from the Overview arriving until all its text reads and no dark fill is left: agave page S24 not within 7 s at 4x, 6.7 s at 2x; morning build 3.0 s / 1.2 s; now ~2.05 s / 1.0–1.3 s ("aura" page: S24 never / 4.3 s at 2x → now ~2.1 s / 1.0 s). Causes: per-frame rect reads after writes in the added-node queue, the last chunk decided twice, the parse-end pass waiting for DOMContentLoaded, the source chips' labels and the Overview fade waiting for the walk. "More results" at the bottom: the scoped pass no longer moves Aura's sheet (a whole-page restyle); longest frame at 4x 767 → ~475 ms (no theme ~200) |
| F-3 | urbanplates.com: restaurant search with no results ("No suggested addresses found" dropdown); guest checkout with empty fields ("Enter First Name, Last Name, Email, Phone" bar) | Dropdown and bar opaque, no text behind them showing through; no stray white lines up the card edges (added Nov 16); the bottom "Enter First Name…" bar is frosted with Aura off: themed it should be opaque | | |
| F-1 | A Google Form with checkboxes (docs.google.com/forms) | Checked vs unchecked boxes clearly distinct; radio buttons and switches visible; "Autosave" dialog fully opaque, no overlapping text | | |
| GM-1 | mail.google.com (mobile web, logged in), black and one colored theme: open an email; open the ☰ menu | The arrow-shaped "Primary" back button and the account selector at the top of the menu are themed or keep a fill their text reads on: no white button with light text (new Nov 19: IMG_0747, 0745) | ✅ Nov 23 (S12 build: "Gmail looks good") | |
| GM-2 | Gmail ☰ menu, scroll to the bottom | No light strip at the bottom of the menu; the second account selector there is readable (new Nov 19: IMG_0746) | ✅ Nov 23 (S12) | |
| GM-3 | Gmail: open an email → "Details" | The "To:" value is readable, like "Date:" (new Nov 19: IMG_0748) | ✅ Nov 23 (S12) | |
| GM-4 | Gmail inbox and ☰ menu, scroll up and down several times | The top bar ("Gmail is better on the app" banner + toolbar) stays opaque; no list or menu text visible through it (new Nov 19: IMG_0744, 0746) | ✅ Nov 23 (S12) | |
| G-8 (v1.0.1) | google.com AI Mode answer → tap the composer (focused, keyboard up) | The strip under the composer (the search-pill bar, e.g. "uc davis") takes the theme like the unfocused state, not dark gray; the dim tint over the page stays (new Nov 19, low priority: IMG_0739 vs 0740) | | |
| N-1 (untested) | chatgpt.com logged out: type a long prompt fast, let the answer stream, open a code block | No typing lag; streamed text readable as it arrives; composer pill and the fade above it opaque/themed, no gray band | | |
| N-2 (untested) | m.youtube.com watch page: open the description sheet and the comments sheet; one Short | Sheets opaque, video not curtained, overlay text on Shorts readable | | |
| N-3 (untested) | instagram.com logged out: a post, then the login nag modal | Modal card opaque, backdrop dimmed not solid; top bar opaque | | |
| N-4 (untested) | m.facebook.com logged out: feed and a post's comments | No white slabs; comment sheet opaque; buttons readable | | |
| N-5 (untested) | target.com product page → open the cart/fulfillment drawer (no checkout) | Drawer opaque; red buttons readable; no see-through popovers | | |
| N-6 (untested) | doordash.com: address sheet, a store, an item sheet (don't order) | Sheets opaque; floating labels clean (F-2 shape); sticky category bar opaque | | |
| N-7 (untested) | booking.com: search, date picker, results with sticky filter bar | Date picker opaque and selected dates distinct; sticky bars opaque; tooltip nubs match | | |
| N-8 (untested) | cnn.com article with video; the consent sheet | Ads untouched; sticky video player not curtained; consent card opaque | | |
| N-9 (untested) | espn.com scores and one game page | Team-colored score bugs keep readable text; sticky score strip opaque; live updates not dark text | | |
| N-10 (untested) | docs.google.com: open a shared doc in view mode, open comments | Page readable (no theme behind a white canvas or a curtain); comment sheet opaque | | |
| N-11 (untested) | bing.com search with a Copilot answer | Answer card fade into the theme (G-6 shape); sticky tabs opaque | | |
| N-12 (untested) | outlook.live.com inbox → a mail → compose (don't send) | Mail body readable; toolbar buttons readable; compose sheet opaque | | |
| N-13 (untested) | A public notion.so page with callouts, colored blocks and a table | Colored blocks keep a fill their text reads on; no see-through callouts | | |
| N-14 (untested) | gemini.google.com chat: streaming answer + composer | Composer band themed; no lag; gradient text readable | | |
| N-15 (untested) | perplexity.ai: ask, scroll the sources carousel, follow-up bar | Carousel edge fades into theme; sticky follow-up bar opaque | | |
| N-16 (untested) | x.com: a post's replies, the image viewer, the bottom "Sign up" bar | Viewer opaque; bottom bar opaque; replies readable | | |
| N-17 (untested) | tiktok.com: a video page and the comments sheet | No curtain over video; sheet opaque | | |
| N-18 (untested) | nytimes.com article until the regwall | Fade over article into the theme; sheet opaque; backdrop dimmed | | |
| N-19 (untested) | ebay.com listing → image viewer; search → filter sheet | Viewer and sheet opaque; buttons readable | | |
| N-20 (untested) | shein.com or temu.com home with coupon pop-ups | Pop-ups opaque, backdrop dimmed, no curtain | | |
| N-21 (untested) | ubereats.com store → item modal (don't order) | Modal opaque; option checkboxes distinct | | |
| N-22 (untested) | expedia.com search form + date picker | Floating labels clean; date picker opaque | | |
| N-23 (untested) | chase.com sign-in page (don't type) | Field labels clean on the border (F-4 shape); no white boxes | | |
| N-24 (untested) | Your Canvas (instructure) dashboard, a course, the ☰ menu | Course card color headers kept; menu opaque; embedded frames readable | | |
| N-25 (untested) | weather.com today + radar | Radar map not curtained; ads untouched; hero readable | | |
| A-6 | airbnb.com explore → "Inspiration for future getaways" tab row, tap the ‹ › arrows | Arrow buttons and the edge fades take the theme; no white squares or white fade (new Nov 20: IMG_0752 vs 0754) | ⚠️ Nov 23 (S12, IMG_0820): arrows and fades themed; going right, the left fade flashes white for < 1 s before it re-themes (a fade shown/re-rendered on scroll, decided late). S13 (likely many carousels). S13: the left arrow and its fade are decided as they are inserted (fixture: 6 → 0 white frames). Phone check | |
| X-16 | github.com: reload, open the ☰ menu the **first** time | Safari top and bottom bars take the theme on the first open, as on later opens (new Nov 20: IMG_0756 vs 0757) | ✓ Nov 21 (S11 build) | |
| X-17 | github.com homepage: the auto-advancing chapter pill ("Approve and merge", "Review changes") | Text readable while the progress fill sweeps through the pill (new Nov 20: IMG_0758) | ✅ Nov 23 (S12: "GitHub is good") | |
| X-18 | github.com homepage: "Next chapter" tooltip under the › button | No dark bar through the tooltip text; arrow matches the tooltip (new Nov 20: IMG_0758) | ✅ Nov 23 (S12) | |
| X-19 | github.com homepage, scroll to the grid-pattern sections ("Let Copilot handle the models") | Section takes the theme, no light slab (new Nov 20: IMG_0758, 0759) | ❌ Nov 20 | |
| X-20 | Close buttons after opening a menu: github.com ☰ X, amazon.com menu X | No colored square around the X unless the site shows one with Aura off (new Nov 20: IMG_0757, 0763) | ⚠️ Nov 23 (S12): github.com ✅; amazon.com not checked yet Nov 28 (S14, IMG_0869/0870): amazon.com X shows a blue square while the menu is open and after closing (see AM-6). S15: the stuck X after closing is AM-6 (fixed); the square while open still to check | |
| G-9 | google.com AI Mode: open the composer the **first** time after load | Composer and the bottom toolbar take the theme at once. Nov 21: they keep Google's gray until you focus the box and then **leave** it, so the blur path re-themes but mount/focus don't (IMG_0762, 0765, 0778, 0783) | ❌ Nov 23 (S12): unchanged; the bottom toolbar is themed only after opening and closing the box. S13 needs a screen recording of the first open | |
| G-10 | google.com AI Mode: open the composer several times | The dim behind the composer stays translucent and is a dark shade of the theme: never an opaque theme curtain (Nov 20, intermittent: IMG_0766), never plain gray (Nov 21: IMG_0783) | ✓ Nov 21 (S11 build) | |
| G-11 | google.com AI Mode: tap into the composer the first time | The box stays themed: no gray flash before it re-themes (new Nov 21, S11 build; minor) | ❌ Nov 23 (S12): unchanged (see G-9) | |
| AM-1 | amazon.com: type in the search box | Suggestions dropdown opaque; no nav text through it (new Nov 20: IMG_0769, 0770) | ⚠️ Nov 23 (S12): opaque, but only after "a couple seconds" (decided at the next pass, not when shown). S13: decide on show. S13: the dropdown is decided when the box gains focus, before typing (fixture: 8 → 0 see-through frames). Phone check | |
| AM-2 | amazon.com search box | Search button shows its magnifier, readable (new Nov 20: IMG_0769) | ❌ Nov 21: S11 read: dark sprite magnifier on a cleared light box, a dark-icon case (C9, S12) | |
| AM-3 | amazon.com search box edges | No blue slivers at the field's corners (new Nov 20: IMG_0769) | Nov 22: Amazon's own focused-field shape (Aura off, IMG_0811 shows it too); Aura recolors it. Cosmetic, S13 | |
| CG-1 | chatgpt.com: open the ☰ menu | Menu takes the theme and keeps it. Nov 21: (a) items flash the theme's link color, then switch to its text color; (b) header and footer bands keep ChatGPT's gray (#212121) with a gradient fade into the themed middle; search and gear circles gray (IMG_0771, 0772, 0787, 0788) | Nov 23 (S12, IMG_0815 sunset / 0816 off): (a) ✅ no link-color flash; (b) ❌ header and footer bands still `#212121` with the gradient fade, search and gear circles gray; the selected "Chat" pill lost its blue fill (CG-3). S13. S13: (b) cause found: iPhones are P3 screens and ChatGPT's P3 colors (oklch) weren't readable to Aura. Fixed; reproduced and verified with P3 emulated. Phone check. ❌ Nov 27 (S13 build, IMG_0858/0859): (b) still fails on the phone: the bottom band behind "Chat" and the gear ends dark gray with the gradient fade, after a brief themed moment (CG-5). Session 14 | |
| CG-2 | chatgpt.com home | No black bar flashing mid-screen under the composer, by the "What can I ask" button (new row Nov 21; seen before S11 too, per user) | ? Nov 22 S12 fix (the band is revealed by a class flip; now themed in the same frame): check on phone | |
| TG-1 | target.com search results: scroll under the sticky Filter/Sort chips | Chip row opaque; the › scroll disc and its fade themed, not white (new Nov 20: IMG_0773, 0775) | ⚠️ Nov 23 (S12, IMG_0821 ✅ / 0822 ❌): the first chip row is fine; scrolled to the second set, the ‹ disc is white and the last chip ("Shop in store") has dark text on the dark theme (TG-4). S13. S13: see TG-4 | |
| TG-2 | target.com product page: tap "Label info" (expanded/active row) | Active row readable, not light with light text (new Nov 20: IMG_0774) | ✓ Nov 21 (user: S10 fixes look right; confirm this row in the S11 phone check) | |
| TG-3 | target.com product page: description "Show more" fade | Fade into the theme, no gray glow (new Nov 20: IMG_0774) | ❌ Nov 20 | |
| BK-1 | booking.com date picker: "Done" before picking both dates (disabled) | Disabled button readable (new Nov 20: IMG_0777) | ✅ Nov 23 (S12; new BK-2 found on booking.com) | |
| DP-1 | depop.com home: the selected "Buy" / "Sell" toggle pill | Selected pill readable: not a light gradient (white → pale lavender) under white text (new Nov 21, pre-S10 build: IMG_0779) | ✅ Nov 23 (S12) | |
| DP-2 | depop.com home: feature icons (shirt, sparkle, shield) above "49M+ Items for sale" | Icons visible on dark themes, not dark gray on black (new Nov 21: IMG_0779) | ❌ Nov 21 (C9, S12) | |
| RL-1 | ralphlauren.com product page header: search, bag, ☰ icons | Icons visible on dark themes, not navy (#041e3a-ish) on black; the white chat bubble stays as is (new Nov 21, pre-S10 build: IMG_0780) | ❌ Nov 21 (C9, S12) | |
| KR-1 | krillion.io results page | Safari's top and bottom bars take the theme, as on crowdict.com and eraly.io (new Nov 22: IMG_0791 Aura off, 0792 on; eraly fine: IMG_0793) | ❌ Nov 23 (S12, as expected): cause found (krillion's fixed navy loading-screen gradient sets Safari's bars before Aura's first pass; the page never scrolls). S13 | |
| CW-1 | crowdict.com question screen | The see-through panels behind the question, the top icon pills and the bottom control area stay, as a theme shade at the site's own transparency (blur kept), so text over the picture stays readable (new Nov 22: IMG_0794 Aura off, 0795 on) | ❌ Nov 22: carried to S13 (C11). S13: same rule as A-5 (canvas counts as media). Not verifiable without playing a round. Phone check | |
| CG-3 | chatgpt.com ☰ menu: the selected "Chat" item at the bottom | Keeps a fill that marks it as selected (Aura off: a blue pill), readable (new Nov 23: IMG_0815 vs 0816) | ❌ Nov 23 (S12). S13. S13: fixed (the current item keeps its blue fill; its text re-picked white). Phone check S14: on a light theme "Chat" showed black at 4.41:1. The cause was general: inside menus and drawers the sheet forces the text fill color, so a decision written to `color` alone never showed. Fixed (white, 4.77:1). Phone check ✅ Nov 28 (S14): blue pill, white text, dark and light themes (0871, 0876) | |
| AM-4 | amazon.com search results: the filter button (sliders icon) left of the chip row | Button and icon visible: no dark icon on a dark fill (new Nov 23: IMG_0817 starts white with a dark icon, 0818 then dark fill, icon invisible) | ❌ Nov 23 (S12). S13. S13: fixed (the icon is inverted in the same step as its box is cleared; the search magnifier too). Phone check | |
| BK-2 | booking.com search results: the "How relevant are the search results" 5…1 rating boxes | Boxes readable on dark themes: not white boxes with pale theme text (new Nov 23: IMG_0819, forest) | ❌ Nov 23 (S12). S13 (C12). S13: covered by the C12 rule, but the markup couldn't be read (the survey didn't appear). Phone check | |
| TG-4 | target.com search results: scroll the chip row to its second set | The ‹ scroll disc is themed (not white) and every chip label is readable ("Shop in store" was dark on dark) (new Nov 23: IMG_0822; 0821 first set fine) | ❌ Nov 23 (S12). S13. S13: white chips and the ‹ disc become theme shades with light labels (fixture). The exact phone state wasn't reproduced off the phone. Phone check | |
| X-21 | Light buttons on dark themes, any site (airbnb.com Homes/Hotels chips IMG_0820, target.com "Ask Target" IMG_0821, booking.com BK-2) | On a dark theme no control stays a bright white/light slab that looks out of place, and none has text that is hard to read; compare with Aura off (new Nov 23, user: "making sure there are no readability issues anywhere") | ❌ Nov 23 (S12). S13 emphasis (C12). S13: C12 rule for every site: no light control slabs on dark themes; detector count 46 → 0 over 54 offline pages. Phone check | |
| BB-1 | bestbuy.com, every page (home, a product): wait 15 s, then scroll | The page stays visible: never a flat theme-colored (or, with theming off, white) screen with only Safari's bar left (new Nov 24: IMG_0823/0825 fine, then 0824/0826 flat; release blocker) | ❌ Nov 24 (S12). **Cause: the content blocker, not the theme engine.** Best Buy's iOS banner code adds `upper-smart-banner-sticky` (and similar) to `<body>`; the Annoyances rule `[class*='smart-banner']` matched the body and Safari hid the whole page. **Fix (13b):** every hiding selector in the blocker lists now excludes html and body (`:not(html):not(body)`); confirmed on live bestbuy.com with the complete lists (body hidden → shown; the banner itself still hidden); unit test; 29-site sweep found no hiding rule matching page-sized content. Engine unchanged. Phone check (toggle a blocker category once after installing, so Safari reloads the rules) | |
| LT-1 | Content that loads while scrolling: amazon.com search results (scroll fast through several pages of cards), airbnb.com explore, other long feeds | New cards are themed the moment they appear: no site-colored (dark) text for a second or two before the theme takes over. Should feel already loaded (new Nov 27, S13 build: IMG_0861 mid-load, 0862 the same cards themed; user: **#1 priority**) | ❌ Nov 27 (S13). Likely cause (to verify): the added-content fast path gives up on any batch over 300 elements, so a page of cards waits for the debounced pass. Session 14, first S14: confirmed (batches of 375–3,217 elements bailed, and a pass already running had collected its elements before the insert). Fixed: big batches decided in the frame they first paint (on-screen text first), the rest in short slices before it scrolls in; on dark themes a late card's light surfaces are cleared in the same step. Fixture: 12 → 0 on-screen low frames; live Amazon: cards themed in their first frame. Phone check ✅ Nov 28 (S14): "felt a lot better/good", "seems like a win"; Airbnb good. More testing by the user; at phone speed far-prefetched cards may still lag (C8, Session 15) | |
| CG-5 | chatgpt.com: open the ☰ menu, several times | The drawer is themed from its first frame and stays that way: no dark fade first, no flash of the theme color, no return to the fade (new Nov 27, S13 build: IMG_0858 mid-slide themed, 0859 settled with the dark band and fade) | ❌ Nov 27 (S13). Session 14 S14: not reproduced in Chromium with P3 (bands stay themed on S13 through two opens). Lead: the drawer token isn't matched in Safari, and the fallback paints the band spans once, so re-mounted spans come back gray. **Waiting for a screen recording** (open, ~3 s, close, reopen; Aura on, then off) ❌ Nov 28 (S14, screenshots IMG_0871 dark / 0876 light / 0872 off): settled state, header and bottom bands still ChatGPT's gray with the fade on both themes; on the light theme the gear is invisible and "Log in" is low. Chromium themes those bands, so it's a Safari-only CSS path. Session 15 S15: not a CSS path. The engine finds the drawer's color token by listing computed custom properties, which Safari's computed style doesn't do the way Chromium's does; emulated in Chromium, the live page reproduced 0871 and 0876 exactly on S14. The fallback (paint the drawer's leaves that match its fill) now runs after every decision of the drawer and when the layer rule releases a band; both opens themed in every frame over 7 s (`fixture-chatgpt-bands`). Still open: the drawer's "Log in" on the light theme (~2.8:1, a translucent dark fill counted as opaque: CG-6, proposed)  ❌ Dec 1 (S15, IMG_0889, navy preset): the header band is themed now; the bottom still isn't. A fade from the theme into ChatGPT's gray runs from under "Log in" through the Chat / gear row, and the bottom band stays gray. The emulated fixture passes, so it misses the shape (lead: a gradient from the drawer's token, which the leaf fallback doesn't repaint) S16: still not reproduced in Chromium (Safari's computed style emulated: both bottom bands themed; no drawer-token gradient inside the drawer; the touch media rules already apply). One last guess shipped, unverified: the drawer's fallback paint now also takes a fill a rounding step off the drawer's color and a fade drawn only in the drawer's color. If the phone still shows gray, carried (user: not a huge deal) | |
| CG-4 | chatgpt.com with the ☰ menu open | Safari's bottom toolbar matches the Aura-off look (with Aura off it matches the page); it doesn't turn darker than the theme (new Nov 27: IMG_0858/0859) | ❌ Nov 27 (S13). Session 14 S14: likely the same gray bottom band (Safari samples the bottom edge for its toolbar). With the CG-5 recording ❌ Nov 28 (S14): toolbar black on the green theme (0871), dark gray-brown on the light theme (0876); Aura off black, matching the page (0872). It follows the bottom band (CG-5). Session 15 S15: the bands are themed now (CG-5), so the bottom-most paint is the theme; can't be checked off the phone | |
| AM-5 | amazon.com search results: "See options" buttons on product cards, dark theme | Readable: not a white button with pale mint text (new Nov 27: IMG_0861/0862) | ❌ Nov 27 (S13): a light slab the C12 rule didn't reach on the phone. Session 14 (with C12b) S14: a late card's white `span.a-button` waited for a pass's light-surface step (seconds on Amazon at phone speed). Fixed: cleared as the card is added (fixture: 6 → 0 white-button frames). Chromium's Amazon shows "Add to cart" there, so phone check | |
| SY-1 | account.sony.com "Recover Your Account" (date-of-birth step, reached from Sony's password-reset email; don't submit anything), dark theme | The Month / Day / Year and "Date of Birth" dropdowns aren't white with pale text: themed with readable text, or white with dark text. Compare the "Go to Content" box over the SONY logo and the disabled "Continue" (navy, gray text) with Aura off (new Nov 27: IMG_0849, 0850) | ❌ Nov 27. Same family as X-21, but form fields (`select`/`input`/`textarea`) aren't covered by the C12 slab rule or the harness slab detector: Aura gives fields theme text and a transparent fill, and the select still shows white on the phone (iOS native select look or a white wrapper, unread). Session 14 (C12b) S14: fields are now C12 slab controls (a light gradient or white wrapper under theme text takes a theme shade), plus field detectors. S13 already themed plain white selects in Chromium; the phone's mint text (the theme's link color) suggests a link-styled dropdown or a gradient field, both covered by `fixture-fields`. Phone check | |
| AM-6 | amazon.com search page: open the ☰ menu for the first time, wait, tap X, then tap ☰ again | The menu is themed and opaque from its first frame; after X nothing of it stays on the page; ☰ opens it again (new Nov 28, S14 build: IMG_0868 first open transparent and wider, text over the page; 0869 loaded; 0870 an X left over the ☰, menu can't be reopened) | ❌ Nov 28 (S14). **Breaks the site: release blocker.** Still happens with the content blocker off (user, Nov 28), so not the blocker; with theming off the menu works, so Aura causes it. Not known yet whether S13 does the same. Session 15, first S15: S13 does the same (not S14). Two causes: Aura's no-transition mark (`transition: none`) cancelled Amazon's closing slide, so its transitionend never fired and the closed menu (transparent backdrop, X at its edge) stayed over the ☰; and a fixed layer revealed or built late waited seconds for the pass, so the first open had no fill or scrim. Fixed: the mark is zero duration (running transitions finish), and a newly shown fixed layer is decided in the next frame before it paints. Live (Playwright iPhone): closes, reopens, opaque from frame 1 at 4× CPU; `fixture-amazon-menu` | |
| PS-1 | playstation.com Support → "Account & Security" page, on load, dark theme | From the first frame the hero and the category cards are dark with readable text: never pale text on the white cards (new Nov 28, S14 build: IMG_0873 white cards with pale theme text and the bright blue-to-white hero, 0874 a see-through gray step, 0875 settled and correct) | ❌ Nov 28 (S14). Text changes before the fill under it is decided. Session 15 S15: the cards are a white gradient with a 0.4-alpha stop over a blur, which the text decision didn't count as a fill, so pale text was written at 1.5 s and the card decided ~10 s later (0873); then a shell step cleared Aura's own card fill (0874). Fixed: text waits when it wouldn't read on see-through paint, the cards' fill and text change in one step, Aura's own fills are never cleared, the hero photo is decided at the start of the pass. Live: cards themed with their text at 1.4 s, no flip after; hero scrim at 2.6 s (was ~9 s); `fixture-playstation-support` | |
| CG-6 | chatgpt.com ☰ menu on a **light** theme: the "Log in" button under "Get responses tailored to you" | Readable: white text on a fill it reads on, or dark text (new Nov 28: IMG_0876) | ❌ Nov 28 (S14). S15: a translucent dark fill (`oklch(37.5% 0 0 / .5)`) over the light sheet shows mid-gray; the contrast model counts any fill ≥ 0.5 alpha as opaque, so white was picked (~2.8:1). The general fix (blend translucent fills over what's under them) changes contrast decisions everywhere: proposed, not built | | |
| SW-1 | solatwestvillage.com home: wait for the "Get on the VIP List" popup (appears by itself a few seconds after load; don't type into it or close it to test) | The popup is a solid panel (the theme color) with its photo on the left; its heading, email field, SUBMIT / NO THANKS and small print are readable and nothing of the page shows through (new Dec 1, S15 build: IMG_0882 no fill at all, text over the hero photo; 0883 the page before it) | ❌ Dec 1 (S15). Session 16 S16: Aura caused it. The popup's panel is a fixed box inside a dialog wrapper that is 0 px tall; Aura painted the empty wrapper, stripped the panel's white and skipped the panel as "part of the dialog". Fixed (general): a fixed layer inside a dialog whose box doesn't hold it is decided as its own layer, in the frame it appears. Live (Playwright iPhone, termly.io blocked like the phone's annoyances list): opaque and readable. Known: SUBMIT shows as text without its pill (the popup script copies its colors from the page and copies Aura's cleared fill); `fixture-vip-popup` | |
| SW-2 | solatwestvillage.com home: the bottom bar (CALL · APPLY NOW) | Both cells are solid; no photo shows through CALL (new Dec 1: IMG_0883) | ❌ Dec 1 (S15). S16: the 80 px CALL cell was too narrow for the bar's layer walk and the sheet stripped its white. Fixed: a cell as tall as its bar is part of the bar however narrow. Live: CALL themed like APPLY NOW | |
| SW-3 | solatwestvillage.com: open ☰ | The close X and the RESOURCES / RESIDENTS icons are visible on the dark menu; the announcement banner on top isn't the site's light-blue gradient (new Dec 1: IMG_0884) | ❌ Dec 1 (S15). S16: reproduced (the X is a navy-stroked SVG, the icons black-filled SVGs). That's C9 (dark icons on dark fills), a new pass over every page's icons: carried. Banner: noted, carried | |
| LH-1 | Resident services portal (landmark.homebody.com, signed in): "Local Services" with the address form showing (a first-visit step) | The form is a solid sheet; only its own labels and fields are visible, nothing of the page under it (new Dec 1: IMG_0886, three layers of text) | ❌ Dec 1 (S15). S16: the portal is React + Tailwind with shadcn/Radix-style parts (not Ionic, no shadow roots). The form couldn't be brought up again (first-visit flow), so the fix is from the screenshot: the dim covers only the content area, so the layers sit in a content container. Two shapes fail on S15 and pass on S16 in `fixture-portal-dialogs`: a dialog root with no box and fixed children (same fix as SW-1), and a covering absolute sheet with no role (new: decided like a popover, in the frame it appears). Needs the phone if the form shows again | |
| LH-2 | Same portal: the "Thank you" / "Welcome!" dialogs (first visit) | Each dialog is a solid card over the dim; the dim covers what it covers with Aura off (new Dec 1: IMG_0885, two dialogs without a fill over the form) | ❌ Dec 1 (S15). S16: see LH-1 (`fixture-portal-dialogs` B, C, D; a batch of five new layers is now decided in one frame, not four) | |
| SW-1 | solatwestvillage.com home, dark theme: the "Get on the VIP List" popup that appears on load (view only, don't fill or dismiss it) | The popup is opaque and readable from its first frame: only its own text visible, on its own fill, with the page dimmed or covered behind it (new Dec 1, S15 build: IMG_0882, no fill; heading, form and consent text drawn over the hero photo, its photo panel and logo on top of the page) | ❌ Dec 1 (S15) | |
| SW-2 | solatwestvillage.com home: the bottom bar (CALL / APPLY NOW) | Both cells opaque; no photo showing through (new Dec 1: IMG_0883, CALL see-through, APPLY NOW themed) | ❌ Dec 1 (S15) | |
| SW-3 | solatwestvillage.com: open the ☰ menu | Close X and the RESOURCES / RESIDENTS icons visible on the menu; the announcement banner on the theme (new Dec 1: IMG_0884, X and icons dark on dark, banner the site's light-blue gradient) | ❌ Dec 1 (S15), minor | |
| LH-1 | landmark.homebody.com (resident portal, signed in; view only): "Local Services" with the address form showing | The form is opaque and readable; the page under it never shows through (new Dec 1, S15 build: IMG_0886, no fill, three layers of text blended) | ❌ Dec 1 (S15) | |
| LH-2 | Same page, the "Thank you" / "Welcome!" dialogs | Each dialog opaque and readable; the backdrop covers the whole page (new Dec 1: IMG_0885, two dialogs with no fill over the form and the page; the dim covers only the middle of the screen) | ❌ Dec 1 (S15) | |
| WD-1 | nytimes.com/games/wordle with a few guesses in (dark preset, then light) | Every guessed tile keeps a fill that shows its state: gray (not in the word), yellow (wrong spot), green (right spot), letters readable on it; also right after each new guess (the tiles flip) and after a reload (new Dec 11: IMG_0880 bare letters on the page, no tile colors; 0881 the expected look). **S17:** fixed engine-wide (colors that carry meaning keep the site's fill; pale tints are toned on dark themes). Live Wordle in Playwright on dark, light and gray presets; fixture-wordle-board first-frame checks pass. Letters keep Wordle's own pairing (white on yellow is 2.5:1 on the site itself). Also check the on-screen keyboard keys keep their colors | ❌ Dec 11 | |
| WD-2 | nytimes.com/games/wordle, the top bar | One even themed bar: no near-black boxes around ☰ or the hint / stats / help / settings icons (new Dec 11: IMG_0880; still Dec 13: IMG_0926 on S17) **S18:** fixed (theme first): a neutral button that sat on its container's own color goes clear and shows the themed bar (live Wordle: header boxes clear in every frame, also across the toast). fixture-wordle-board WD-2 check: S17 3, now 0. | ❌ Dec 13 | |
| RMP-1 | ratemyprofessors.com home: type a school name, then (on a school page) a professor name | The suggestion list is a solid panel from its first frame; only its own text visible, none of the hero photo or page text through it (new Dec 11: IMG_0891, 0892, list drawn over the page). **S17:** fixed: a popup that drops from a focused field is decided in the next frame while you type. Live RMP in Playwright: the list is solid within a frame; fixture-typing-popups passes | ❌ Dec 11 | |
| RMP-2 | ratemyprofessors.com → a professor → "Rate" (Add Rating): open the course dropdown | The options list is solid and readable over the form; the field fits the screen as it does with theming off (new Dec 11: IMG_0893, options over the form; the field runs off the right edge). **S17:** the list is fixed by the same rule as RMP-1. The right-edge overflow isn't Aura's: layout is identical with theming on and off. Likely Safari zooming in on focus (font under 16 px); compare with theming off on the phone | ❌ Dec 11 | |
| RMP-3 | Same site, the "Join the RMP family" sign-up popup (view only, don't sign up or close it for the test) | Close X and the password eye visible on the popup; the carousel arrow on the popup's own fill, not a gray column; the carousel dots show as dots (new Dec 11: IMG_0894). **S17:** dark one-color icons now get the theme text color or a readable shade of their own hue (logos kept), and dots keep their fills (meaning colors). Fixtures pass; not seen live (the popup needs a state we don't trigger) | ❌ Dec 11 | |
| WD-3 | nytimes.com/games/wordle: the on-screen keyboard, and a typed row not yet submitted (try WWWWW) | Keys are theme shades, not Wordle's own grays: unused keys one shade, used "not in the word" keys a clearly different (darker) shade, yellow / green keys keep their hue. Every tile of a typed row looks the same, during and after the "pop" as each letter lands. Submitted rows: green and yellow show, absent tiles themed (as on S17) (new Dec 13: IMG_0926/0930 keys keep #818384 and dark gray; IMG_0931 middle W and IMG_0929 fourth tile lighter than their row) **S18:** fixed. Keys are theme shades from one rule (`neutralStateShade`: as far from what they sit on as on the site): unused a light shade, used-absent the same shade as an absent tile, yellow / green kept. A typed tile was Wordle's page color: no fill of its own now in any frame of the pop (the meaning step reads a running animation's end, and one decision per component and state). fixture-wordle-board: S17 23 neutral faults, now 0. | ❌ Dec 13 | |
| WD-4 | nytimes.com/games/wordle: tap ☰ | The NYT Games drawer is solid from its first frame: the promo, "NEWS" and the game links on a fill, none of the board or keyboard showing through (new Dec 13: IMG_0927, drawn straight over the board) **S18:** fixed: a covering layer that's clear itself and painted by its child is evaluated, not released (live: solid in its first frame). Older than S17 (S16 never filled it; S17's backstop filled it after ~1.4 s in Chromium, not on the phone). | ❌ Dec 13 | |
| WD-5 | nytimes.com/games/wordle: type a word that isn't a word (e.g. CRIVE) and press ENTER | The "Not in word list" toast is a solid box with readable text over the tiles (new Dec 13: IMG_0928/0929, text sits on the tiles) **S18:** fixed: a box dropped into a stacked absolute layer is decided with that layer in the insert's frame (live: themed, readable from frame 1). Older than S17. | ❌ Dec 13 | |
| AMZ-7 | amazon.com cold load: search results, a product page (dark preset) | The first screen's text is themed with its cards: no dark Amazon text on themed dark cards for ~2 s. Status text (green "Arrives before Christmas") keeps a readable green (new Dec 13: IMG_0918 dark text, IMG_0919 themed ~2 s later, green turned white) **S18:** first-screen text decided from a hit-test grid at the start of each pass; the meaning frame path and the backstop wait for the first readable screen. Offline at 4x CPU: Amazon results readable at ~1.7 s (S16 ~7 s, S17 ~5.8 s). Older than S17 (S16 the same on the results page). Status greens / reds keep their hue at 4.5:1. | ❌ Dec 13 | |
| RD-1 | reddit.com feed, scroll (view only, never vote) | Vote up / down arrows look the same on every post and every load: no lighter circles behind some arrows and not others (new Dec 13: IMG_0922 and 0923 circles, IMG_0920 none) **S18:** a vote button the pill's own gray now shows the themed pill (no circle), re-decided in the press's frame. Not reproducible live (Reddit blocks both browsers); fixture-vote-pills models the shape (S17 8 + 6 faults, now 0). | ❌ Dec 13 | |
| OAS-1 | oasis.ucdavis.edu (signed in, the user's own; view only) Academic Record | The "Totals" panel header and the nav tabs are themed (or keep a light fill with dark text): every label readable, none light-on-light (new Dec 13: IMG_0924 vs off IMG_0925; light blue gradient header with light text, light yellow tabs with salmon text). Never record the page's content **S18:** a small text box with a light, flat image fill (tabs, header bars) drops the image on dark themes, so the label sits on the theme. Older than S17 (S16 the same). fixture-sliding-tabs (gray preset: S17 5, now 0). |  ❌ Dec 13 | |
| CSP-1 | mastodon.social/explore (dark preset, then light): the page itself, then type "cat" into search (don't search) | The page is themed (not the site's own colors) and the suggestion box is solid, the trending list not readable through it (new S17 corpus: the box was see-through in the harness, where the site's Content-Security-Policy blocks Aura's styles). **S17:** Aura's colors are set on the page root when its styles are blocked; live in Playwright the box is solid; fixture-csp-tokens passes. Unknown on Safari whether the styles are blocked at all: tell me if the page looks unthemed | | |
| CORP-1 | Corpus sites Aura changed in S17 (dark preset): tumblr.com search (3 letters), airbnb.com / booking.com / homedepot.com / target.com / weather.com load and ☰, khanacademy.org ☰, amazon.com long result list scrolled | No text drawn over other text; menus and suggestion lists solid; Amazon's red deal badges stay red after scrolling. **S17:** corpus text over text 91 → 24 on these sites (backstop); Amazon badges after scrolling 72 → 99–104 of 133 (harness) | | |
| SCR-1 | amazon.com search, reddit.com feed (dark preset): flick fast through 5+ screens | New cards are themed as they come on screen: no dark site text on themed cards, no blank cards, no site-colored cards first (new Dec 14: IMG_0934–0937) **S19:** each scroll frame decides what's on screen first: queued new cards, then text the first pass hasn't reached (a sparse hit-test grid). Offline at 4x CPU, Amazon results: unthemed frames 45 → ~9 of ~50, none after the flick. Reddit's live feed can't be read (blocked), so the vote-pill catch-up is phone-only.  **Dec 15 phone (S19):** flicks much better; no 2–3 s of dark text. What's left is the batch Amazon loads at the end of the page (SCR-2). | ✅ Dec 15 (much better) | |
| GG-1 | google.com search "dinosaurs" (dark preset), the AI Overview with a photo | The fade over the photo ends in the theme background, and "Show more" sits on solid theme color from the first frames: no gray band first, no photo showing through the fade or the button (new Dec 14: IMG_0945–0947) **S19:** first-screen scrims and the band under the button are decided at the start of the pass; Google's fade rule is solid from 60 %, and Google's own gradient is repainted. fixture-google-aio-photo: 8 → 3 early frames (4x CPU), settled 0. Live Google not read (captcha).  **Dec 15 phone (S19):** passed. | ✅ Dec 15 | |
| AMZ-8 | amazon.com search grid (dark preset): the "More like this" pill on product photos, once it expands | The pill's label is readable: a themed pill with theme text, or a white pill with dark text (new Dec 14: IMG_0937, cream text on white) **S19:** not reproduced off the phone (snapshot, live Chromium and 4 fixture variants all read at 4.5:1). fixture-photo-pill kept as a guard. Needs a phone read.  **Dec 15 phone (S19):** reproduced, IMG_0956 (brown preset, search grid): the expanded pill is still white with the theme's pale label; collapsed pills are fine. The fixture never reproduces it. **S20 (cause found, not phone-only):** the pill (`div.mlt-icon-container`, role=button, Amazon's white 32 px circle) holds a `<noscript>` image fallback, which is raw text with scripts on: its textContent was 127 characters, so it never counted as an icon control, and the sheet left it stripped, i.e. see-through (IMG_0955-0956 pixels: the pill is exactly the photo behind it). Only the backstop sweep or a later pass painted some. In the cards Amazon appends at the end, 93 of 93 pills were still see-through 18 s later (live Chromium). An expanded pill a pass had painted was also released, its shape no longer an icon's. Fixed: text measured without noscript/script/style/template (`shownText`); added batches decide their icon controls in the batch frame; a decided icon stays one while it floats. Live after: appended pills painted 22 at insert, 52 of 58 by 5 s (the rest in display:none columns).  **Dec 16 phone (S20):** passed (looked good, nothing noticed). | ✅ Dec 16 | |
| WD-6 | nytimes.com/games/wordle (purple, then gray preset): the keyboard | Unused keys show the theme's text color (not black) on a shade lighter than the used keys; used keys match the gray tiles (new Dec 14: black letters on the mid shade) **S19:** the key shade is capped where the theme text reads at 4.5:1. fixture-wordle-board WD-6: 14 → 0 on every dark preset. Live (Playwright, signed out, ad screen tapped through with your OK, guess CRANE): unused keys 4.55–4.63:1 with the theme text on gray / dark / purple, lighter than used keys, used keys = absent tiles (gray: 2 RGB levels apart), no slabs.  **Dec 15 phone (S19):** passed. | ✅ Dec 15 | |
| SCR-2 | amazon.com search (dark preset): scroll to the very bottom and wait for Amazon to load the next cards | The new cards' text is themed in the frame they appear: no dark site text, gray secondary lines or site green on themed cards (new Dec 15: IMG_0955, a brief moment, settled correctly in IMG_0956; much shorter than SCR-1 was) **S20:** verified: Amazon's batch lands after the scroll stops, so S19's scroll-ahead never ran, and the batch's first frame spent its 12 ms on near and below-screen nodes before any on-screen text, which then waited in the slice queue behind the pass. Fixed: an added batch decides what's on screen first (surfaces, then text) in its frame with the scroll budget, and on/near-screen leftovers go on in the next frames, scrolling or not. Also Amazon's struck list price (visible copy beside its `a-offscreen` twin) was skipped as a stacked duplicate label; decided now. Amazon snapshot, idle append at 4x: S19 10 of 10 frames with site-colored text (up to 18 elements), S20 0 in 7 of 8 runs.  **Dec 16 phone (S20):** passed (looked good, nothing noticed). | ✅ Dec 16 | |
| AMZ-9 | amazon.com home, signed out (dark preset): the "Save on Amazon Devices" deal cards | The "41% off" badge and the "Limited time deal" label are readable: a red badge with light text (or a themed one), and the label in a readable red (new Dec 15: IMG_0957, near-black badge with dark red text, dark red label on the navy page) **S20 (cause found live):** the tile's text column (`_bnBhY_asin-metadata`) has `mix-blend-mode: multiply` over a #f7f7f7 tile Aura strips; on a dark page everything in it multiplies into the page (#CC0C39 x #0B1A2A = 9,1,9; white x navy = navy, exactly IMG_0957's pixels). Aura neutralized darkening blends only around media. And the label's #CC0C39 is 3.1:1 on navy, over the 3:1 gate. Fixed: darkening blends on boxes with text are neutral on dark themes; status red/green text is lifted to 4.5:1 (hue kept), also inside a card link. Live after (aurora preset): red badges with white text, readable red label.  **Dec 16 phone (S20):** passed (looked good, nothing noticed). | ✅ Dec 16 | |
| PERF-1 | amazon.com search, reddit.com feed: scroll at normal speed, then flick | Scrolling feels as smooth with Aura as without it. Aura-off Amazon still lags sometimes, so compare with theming off (new Dec 15: "feels smoother and more natural" than before, but heavy sites could be smoother) **S20 (measured, Amazon search snapshot, 4x CPU, normal scroll 4 s / flick):** Aura off: mean frame 16.7 ms. S19: 23.2-23.5 ms, 67-70 dropped frames; Aura 2.4 s of the 4 s, half of it scroll frames hit-testing a grid that found nothing new (148 of 184 frames), half the pass's back-to-back 8 ms slices. S20: 17.8-18.3 ms (+7-10 %), 15-21 dropped, flick 17.9-18.0 ms; no Aura task over 50 ms in the scroll window in 6 of 7 runs (one 68 ms). Reddit post snapshot: no drops on any engine. Felt smoothness is phone-only.  **Dec 16 phone (S20):** Amazon looked good, but a very slight loading delay remains compared with theming off (now Load-7 / PERF-2). | ✅ Dec 16 (scroll); load: Load-7 | |
| SEL-1 | google.com AI Mode (dark preset): type a few words in the composer, then double-tap a word to select it and drag a selection handle | The selection handles move and the selection grows or shrinks, as with theming off (new Dec 16: IMG_0972, "Can't drag this": the handles show but can't be dragged). First check: does it work with theming off for google.com? Also try a Reddit comment box and a plain search box: is it every field or only Google's composer? **Dec 16 (user):** it can't be dragged with theming off either, so it isn't Aura's. Closed. | n/a (not Aura) | |
| Type-4 | google.com AI Mode composer, then a reddit.com comment box: tap the field and type the first few letters right away | The first letters appear as fast as the later ones, as with theming off (new Dec 16: the first few letters feel laggy before typing stabilizes; worst in Google's AI chat, milder on Reddit) **Dec 16 (user):** a little lag on the first words with theming off too, so no specific Aura input-lag issue. Folded into the general performance work (PERF-2): Aura must add nothing measurable on top of it. **S21 (measured):** keydown -> next frame within a frame of theming off on the AI Mode and hydration fixtures (first 5 keys 18-23 vs 20 ms; 61-70 vs 70 ms). AI Mode: no Aura task over 16 ms while typing. Hydration-heavy pages (Reddit-shaped): 7-8 Aura tasks of 17-36 ms while typing, single pass steps a typing slice can't split (S22 list). | folded into PERF-2 | |
| Load-7 | amazon.com home and search, reddit.com, google.com AI Mode: cold load, theming on vs off | The page is usable as quickly with Aura as without it: no extra beat before content shows or responds (new Dec 16: "very slight loading delays unlike with no theme", Amazon; Amazon otherwise looked good) **S21 (measured, 4x CPU, Chromium):** with a cached theme, first paint is +10 to +18 % on the Amazon search and Reddit snapshots (live pages too noisy to rank). Most of it is fixed per-page cost: compiling 745 KB of content scripts before the page parses (~35-40 ms at 4x; a minified Release build would recover about half, needs an Xcode build phase: S23, your call) and Aura's first pass slice just before the first paint (~45 ms). S21a cut Aura's longest load tasks (Amazon search 706 -> 454 ms) and its total work on heavy pages (CNN -25 %, Amazon search -11 %). Phone read after S21a. | ❌ Dec 16 (slight) | |
| PERF-2 | amazon.com search and home, reddit.com feed, cnn.com, google.com AI Mode: cold load, scroll, flick, type; theming on vs off | Load, scroll and typing feel the same as theming off (new Dec 16: "themes should feel smoother overall"). **S21a (4x CPU, medians of 3, Aura off / S20 / S21):** Amazon search longest Aura task 706 -> 454 ms, normal scroll 23 -> 19 ms a frame (off 17), dropped 65 -> 25; CNN Aura per load 4.3 -> 3.2 s, scroll 42 -> 29 ms (off 18); Reddit unchanged (its 456 ms meaning step is on the S22 list); typing unchanged and within a frame of off. Felt smoothness is phone-only. | | |
| SWP-1 | music.apple.com (menu, editorial cards), sofi.com (menu), pluto.tv (footer, mini-player), homedepot.com, apnews.com (footer), archive.org, notion.so, shein.com, stanford.edu, tumblr.com, kayak.com, booking.com, lemonde.fr, progressive.com, openstreetmap.org, primevideo.com, temu.com, time.com | No layer's text draws over another's (new Dec 16, S21 sweep: "text over text" on 18 sites on dark and 16 on light; Aura-caused on all 19 sampled with theming off). An open menu covers the page with its own fill. | 🔧 S22 harness: sweep 18 → 0 Aura-caused (9 flagged, all site-own or not repeating; MSN was a detector miss) | phone |
| SWP-2 | cnn.com, aljazeera.com, abcnews.go.com, airbnb.com, amazon.com, applemusic, bbcgoodfood.com, fandom.com, guardian, + 33 more (dark); 30 sites on light | Icons read on the theme: no black ☰ or arrow on the dark theme, no white icon on the light one (S21 sweep: 42 sites dark, 16 of 20 sampled Aura-caused; 30 light, 11 of 16). Cause read on CNN and Al Jazeera: the icon step is the last step of a pass that runs 9-15 s or never finishes on heavy pages. | 🟡 S22: icons decided with the first screen (P-2); sweep icons < 3:1 dark 420 → 259, light 264 → 248 | S23 |
| SWP-3 | airbnb.com, amtrak.com, maps.apple.com, archive.org, asana.com, bbcgoodfood.com, buzzfeed.com, calendly.com, crazygames.com, deepl.com, dev.to, dictionary.com, geico.com, nbcnews.com, target.com + 14 more | No bright slab on the dark theme (S21 sweep: 29 sites, 11 of 14 sampled Aura-caused). | ❌ sweep (slabs dark 87 → 74; not worked on) | S23 |
| SWP-4 | airbnb.com (search popup "Where?"), ikea.com (search "Close"), target.com, harvard.edu, vanguard.com; music.apple.com "PLAY" (light); fandom.com nav and community bar (dark) | Text and the fill it sits on change together: no theme-white text on a fill that stayed white, no site-white label on a stripped dark button on the light theme, no site-dark text left on the dark theme (S21 sweep: 17 / 20 / 15 sites; 8 of 9, 10 of 11, 8 of 8 sampled Aura-caused). | 🟡 S22: Fandom part fixed (FAN-1); the rest not worked on | S23 |
| SWP-5 | amazon.com "Sign in securely", budgetbytes.com "Sign Up", lichess.org "Register", duolingo.com "Get started", tumblr tags; dark: amtrak, poki, vanguard | A link styled as a button keeps a readable label on its own fill: not the theme's link color on a yellow, green or blue button (S21 sweep: 17 sites light, 7 of 8 sampled Aura-caused; 18 dark). Lichess read: fixed a few seconds later, when the pass reaches the button. | 🟡 S22: on-screen buttons decided with the first screen (P-2); not traced per site | S23 |
| SWP-6 | airbnb.com, cnn.com, newegg.com, nfl.com, notion.so, weather.com + 14 more | On the dark theme, small gray or colored control text reads at 4.5:1 (S21 sweep: 20 sites at 3-4.5:1; 5 of 10 sampled Aura-caused: the site's gray, 5:1 on white, kept on the dark theme). On light the same counts are the sites' own (0 of 6). | 🔧 S22 harness: control text lifted to 4.5:1 on the theme (sweep control text dark 648 → 439; Airbnb 5 → 1, CNN 2 → 0) | phone |
| SWP-7 | store.steampowered.com: open the page, look at the top | The page lays out as with theming off (S21 sweep: the search-suggestions box jumps 62 px to the top of the screen with Aura on, both themes: Aura's sheet removes the frosted header's `backdrop-filter`, which was the containing block of that fixed box). | 🔧 S22 harness: `backdrop-filter` kept (layout Δ 3 → 0) | phone |
| SWP-8 | bsky.app (light), dictionary.com, fullcalendar.io, urbanplates.com, twitch.tv | Colored state fills (selected tabs, counters, calendar events) keep their color (S21 sweep: meaning-lost counts 71 / 42 / 30 / 10). | ❌ sweep (meaning lost dark 249 → 231, light 334 → 228; not worked on) | S23 |
| PERF-3 | nfl.com, rottentomatoes.com, npr.org, cnn.com, chatgpt.com, wikipedia.org portal, macrumors.com, espn.com: load, then scroll | No stall while the page loads or scrolls that theming off doesn't have (S21 sweep, 1x CPU: scroll frames vs theming off NFL 19 -> 779 ms, Wikipedia portal 17 -> 621, NPR 17 -> 611, MacRumors 18 -> 467; longest Aura tasks ChatGPT 1.4 s, Epicurious 1.4 s, WebMD 1.3 s; Rotten Tomatoes a 5 s DOMContentLoaded task in a rerun). Causes measured: viewport reads in per-element loops forcing recalcs (NFL 0.7 s, Rotten Tomatoes 3.0 s), the meaning step, the remaining unsliced steps. | 🟡 S22: P-1/P-2/P-3 in; NFL not measurably faster in the harness; CNN meaning chunk can still block ~1.3 s | phone |
| SM-1 | music.apple.com (editorial cards under "New"), amctheatres.com showtimes (filter bar), and every SWP-1 site | **Blocker.** No smudged text: each text shows once, never two copies drawn over each other (Dec 17, IMG_0979 and IMG_0982: a blue copy of the card link over the eyebrow and title; every AMC filter label doubled). Likely a copy the site hides (transparent text, a native select over its label, a screen-reader twin) revealed by Aura's color; unverified | 🔧 S22 harness: Apple Music and AMC 12 → 0 doubled texts each; sweep 0 Aura-caused | phone |
| SEE-1 | music.apple.com: tap ☰; any site's opened menu, drawer or sheet | **Blocker.** An open menu covers the page: no page text or images showing between its items (Dec 17, IMG_0978: menu items drawn straight over the page). Likely the menu's translucent fill plus `backdrop-filter`, with Aura removing the filter; unverified | 🔧 S22 harness: Apple Music menu opaque; sweep see-through 0 Aura-caused | phone |
| TB-1 | nextchessmove.com, minecraft.fandom.com: scroll until a bottom ad shows (view only; don't close it) | Safari's bottom toolbar stays the theme color with a bottom ad showing (Dec 17, IMG_0976 and IMG_0981: the toolbar turns white with the ad, dark without it, IMG_0977). The ad itself is left as it is | 🔧 S22 harness: the fixed box around an edge ad takes the theme fill (only the phone shows Safari's toolbar) | phone |
| AMZ-10 | amazon.com search: scroll to the bottom and watch the next cards arrive; scroll fast through new content | New content shows themed text from its first frame (Dec 17: a very short dark-text flash; S20 passed SCR-2 on Dec 16, so possibly an S21a regression). Engine fix, not Amazon-specific | 🔧 S22 harness: low-contrast element-frames scrolling into new cards S20 25–29, S21 115–131, S22 27–30 | phone |
| FAN-1 | minecraft.fandom.com, dark | The top bar's "Minecraft Wiki" reads (Dec 17, IMG_0981: dark purple on black), and no article text shows through around the bottom "Utility / Just for You / Popular Pages" bar | 🔧 S22 harness: title and bottom bar fixed | phone |
| SOFI-1 | sofi.com home, dark | The hero's fill covers all of its disclaimer text, as with theming off (Dec 17, IMG_0980: the blue stops mid-line). Compare with theming off first; close it if it's the site's own. "Personal Loans" on the dark card reads | 🔧 S22: Aura-caused (theming off keeps the turquoise); `SITE_FIXES` sofi.com keeps the hero box color | phone |

## Phone check after Session 12 (purple and one dark preset; one light preset where noted)
1. **Gmail** (`mail.google.com`, mobile web): GM-1 (☰ menu account selector; open an email: "Primary" back button), GM-2 (☰ menu bottom strip and second selector), GM-3 (email → Details → "To:"), GM-4 (scroll the menu and the inbox up and down: banner and toolbar stay opaque).
2. **ChatGPT:** CG-2 (home, watch under the composer while it loads), CG-1 (☰: labels never flash the link color; header/footer bands and circles themed).
3. **Amazon:** AM-1 (type in the search box with the keyboard up; scroll the suggestions).
4. **Reddit:** R-5 (a long thread: scroll, load more comments; no black squares at "N more replies").
4b. **Opaque headers (new S12 rule):** GitHub (github.com, logged out), Airbnb, Amazon and Urban Plates: the top bar matches the page at rest, stays opaque when content scrolls under it, and no hero picture is hidden behind it.
5. **Google AI Mode:** G-9 (first composer open after load: box, band and Safari's bottom bar), G-11 (first tap). No change in S12; if either fails, a screen recording of the first open helps.
6. **Unconfirmed S10/S11 rows:** DP-1, BK-1 (light preset too), A-5, A-6, X-17, X-18, TG-1, TG-2, X-20 (compare with Aura off for that site).
7. **Scrim rows:** R-3, A-1, B-2, G-7, W-1, X-11.
8. **Carried, expected to still fail:** KR-1, CW-1, AM-3 (cosmetic).

## Phone check after Sessions 13 + 13b (one build; a dark preset and a colored one, e.g. Purple or Forest; Aura off for comparison where it says so)
Plain-language: what to open, what to do, what passes. "Slab" = a bright white or light-gray button sitting on the dark theme.

**First, after installing:** open the Aura app → Content Blocker, turn any category off and back on once. Safari only picks up the corrected block lists when the app reloads them.

**Nov 27 results (S13 + 13b build):** Airbnb looks fine (chips, photo pills, fade), apart from the late-content lag (LT-1). Amazon: late text on scroll (LT-1), "See options" slab (AM-5). ChatGPT ☰: flash then dark band (CG-5, CG-1b ❌), toolbar darker (CG-4). Sony fields (SY-1).

**Before the next agent session (short list, Nov 27):**
1. **Best Buy (BB-1):** items 1–3 below (home, a product, theming off), plus the gray slab under "Add to cart".
2. **No curtain anywhere:** item 4 below.
3. **Sony (SY-1), new:** if you have a Sony reset email, open the recovery page once with Aura on and once with Aura off. Don't submit anything. Screenshot both.
   - With Aura on, are the Month / Day / Year fields white with pale text?
   - With Aura off, is the "Go to Content" box over the SONY logo there too?
   - Is the disabled "Continue" just as dim with Aura off?
   - Tap a field: is the iOS picker that opens readable?
4. **Other form fields, new:** on a dark theme, look at dropdowns and text fields anywhere (a sign-in page, a checkout's state/country dropdown, booking.com's date or guest fields). Screenshot any white field with pale text, plus the same page with Aura off.
5. **Then the Session 13 checks** below (items 1–16 under "New in Session 13" and "Still not checked from Session 12").

**Session 13b: Best Buy (BB-1, release blocker).** Content blocker on as you normally use it (Annoyances included).
1. **Best Buy home.** Open bestbuy.com and wait 15 s without touching it, then scroll down and back up.
   - Passes: the page stays visible the whole time: header, logo, search, content. It never turns into one flat color with only Safari's bar left.
2. **Best Buy product.** Open any product (e.g. the Glorious mouse from IMG_0823), wait 15 s, scroll.
   - Passes: same as above. Also look at the bottom of the page under "Add to cart": no light gray button slab (IMG_0823 showed one). If it's there, screenshot it, and the same page with Aura off.
3. **Best Buy, theming off.** Turn Aura's theme off for bestbuy.com (blocker still on), reload, wait 15 s.
   - Passes: the page stays visible; never a blank white screen. (This was the white screen you saw on Nov 24.)
4. **No curtain anywhere.** On every site you open during this check (and the sites you use daily), wait ~15 s after each load.
   - Passes: no page ever turns into one flat color (theme color, white or black) with its content gone, with theming on or off. If one does: screenshot it, then turn off the content blocker's Annoyances, reload, and tell me whether it comes back.

**New in Session 13 (not yet checked on the phone)**
1. **ChatGPT menu (CG-1b, CG-3).** Open chatgpt.com, tap ☰.
   - Passes: the strip behind "ChatGPT" at the top and the strip behind "Chat" at the bottom are the theme color, with no gray band and no gray fade into the theme.
   - The round search and gear buttons are a theme shade, not gray.
   - "Chat" at the bottom still has its own colored pill (blue, as with Aura off) and readable white text.
   - (Cause: your phone's P3 screen makes ChatGPT use colors Aura couldn't read before.)
   - On a **light** Aura theme, look at "Chat" too. The harness gives it black text at 4.41:1, just short of the target; it's on the Session 14 list.
2. **Airbnb chips (X-21).** airbnb.com home, the Homes / Hotels / Experiences chips under the search box.
   - Passes: no white chips. The selected one ("All") stands out a bit more than the others, and every label is readable.
3. **Airbnb carousel fade (A-6).** airbnb.com home, scroll down to "Inspiration for future getaways" and tap › a few times, then ‹.
   - Passes: no white flash at either edge of the tab row at any moment.
4. **Airbnb photo pills (A-5).** Search a city (e.g. Davis) and look at the "Guest favorite" pills on listing photos.
   - Passes: each pill is a solid theme-colored pill with readable text, not see-through text on the photo.
5. **Amazon filter button (AM-4) and search button (AM-2).** Search "nike hat".
   - Passes: the sliders button left of the chips is a dark box with a light icon, from the moment it appears.
   - The magnifier in the search bar is visible.
   - Also look at the Prime switch and the small "compare" icon on product cards; those are Session 14 if still dark-on-dark.
6. **Amazon suggestions (AM-1).** Tap the search box and type one letter.
   - Passes: the suggestion list is solid right away, with no see-through moment before it fills in.
7. **Reddit late rows (R-5).** Open a long thread, scroll down and tap "N more replies" a few times.
   - Passes: no black square flashes beside the new rows, not even briefly.
8. **Target (TG-4, X-21).** target.com, search "test".
   - Passes: "Ask Target" is a dark pill that keeps its red/purple ring.
   - Swipe the chip row to its end: the ‹ disc is a dark circle with a light arrow, and every chip (including "Shop in store") is readable.
9. **booking.com survey (BK-2).** Search results with dates. If the "How relevant are the search results" box shows up:
   - Passes: the 5…1 boxes are dark with readable numbers.
   - If it never shows, say so; it's random.
10. **Readability anywhere (X-21).** On any site you use, on a dark theme:
    - Passes: no white or light-gray button slabs, and no text or icon you have to squint at.
    - Screenshot anything that fails, with the same page with Aura off.
11. **Urban Plates store list.** urbanplates.com/order (or the location picker).
    - Passes: the store names, addresses and hours are readable, never black or gray on the dark theme. Open a store's details too (phone and address icons).
    - Also on Airbnb: the red Airbnb logo stays red after the page loads; it never turns blue.

**Still not checked from Session 12**
12. **Opaque top bars (4b)** on Airbnb, Amazon and Urban Plates. Scroll the page up and down several times.
    - Passes: the top bar matches the page when still, nothing shows through it while content scrolls under it, and no picture is hidden behind it.
13. **Target "Label info" (TG-2).** Open any product, expand "Label info".
    - Passes: the opened row isn't a light bar with light text.
14. **Amazon menu close button (X-20).** Open Amazon's ☰ menu.
    - Passes: the X has no colored square around it (compare with Aura off).
15. **ChatGPT black band (CG-2).** Open chatgpt.com and watch under the message box while the page finishes loading.
    - Passes: no black bar flashes by the "What can I ask" button.
16. **Dims behind popups (scrim rows).**
    - Passes everywhere: the page behind dims to a dark theme shade and is never a solid curtain or a plain gray.
    - **R-3** Reddit: start a comment, type, cancel ("Save draft?").
    - **A-1** Airbnb: the login page with its dark backdrop.
    - **B-2** Bear Bottom: the fit-finder popup.
    - **G-7** Google AI Mode: tap the box.
    - **W-1** Wikipedia: ☰ menu.
    - **X-11** Walmart: ☰ menu.

**Carried to Session 14, expected unchanged:** G-9/G-11 (please record the first composer open after a fresh load, if you can), KR-1, CW-1 (if you play a crowdict round, check that the panels stay dark and see-through), AM-3 (cosmetic).

## Phone check after Session 14 (one build; a dark preset and a colored one, e.g. Purple; Aura off for comparison where it says so)
**Nov 28 results (S14 build, IMG_0868–0876):** late content feels much better (LT-1 ✅), Airbnb good, no regressions noticed, CG-3 ✅. New: Amazon ☰ (AM-6, breaks the menu), PlayStation Support first frames (PS-1). ChatGPT bands still the site's gray (CG-5, CG-4 ❌, screenshots instead of a recording). Not reported: SY-1, AM-5 and the Session 13 list (still to check).

**1. Late content (LT-1, your #1).** A dark theme.
- **Amazon:** search "covid test" (or anything with many results). Scroll down steadily through at least 4–5 screens of cards, then fast.
  - Passes: every new card shows light text from the moment you see it. No card with dark (black or gray) titles, prices or "Sponsored" that turns light a second later.
  - Also look at the **"See options"** buttons (AM-5): they should be dark buttons with readable text from the start, not white buttons with pale mint text.
  - If a card still flashes dark, note roughly how far you'd scrolled and how fast. A screenshot helps, even a blurry one mid-scroll.
- **Airbnb:** scroll the home page down through all the rows, then search a city and scroll the results.
  - Passes: the same, no listing title or price shows dark first.
  - Known and expected: the "Explore" label in the bottom bar fades between two colors when it changes (Airbnb's own animation).
- **Any long feed you use** (news, Reddit, a shop): the same check.

**2. ChatGPT menu (CG-5, CG-1b, CG-4). Please record the screen first.** The harness can't reproduce it, so the recording is what Session 15 builds from.
- Record: open chatgpt.com, tap ☰, wait ~3 s, close it, open it again. Do it once with Aura on, then once with Aura off. Put both videos in Downloads and tell me the names.
- What I expect to see (not fixed yet): the bottom strip behind "Chat" and the gear going dark gray after a moment, and Safari's bottom bar darker than the theme while the menu is open.
- On a **light** theme: "Chat" keeps its blue pill with **white** text now (it was black before).

**3. Readability: form fields (SY-1) and buttons.** A dark theme.
- **Sony** (only if you have a recovery email handy; don't submit anything): on the date-of-birth step, the Month / Day / Year and "Date of Birth" dropdowns should be dark with readable text, or white with dark text, never white with pale text.
  - Compare the "Go to Content" box and the dim "Continue" with Aura off: if they look the same as with Aura off, they're fine.
  - Tap a dropdown: is the iOS picker readable?
- **Other dropdowns and fields:** a sign-in page, a checkout's state/country dropdown, booking.com's date or guest fields.
  - Passes: no white field with pale text anywhere. Screenshot any that fail, plus the same page with Aura off.
  - Small known gap: a dropdown's little ▼ arrow can be dark on a dark field (on the list).

**4. Then the Session 13 checks still untested:** items 1–16 under "New in Session 13" and "Still not checked from Session 12" above. Item 1 (ChatGPT) is covered by step 2 here. The Best Buy list (Session 13b) still applies too.

## Phone check after Session 15 (one build; a dark preset like Forest or Green, and the light preset; Aura off for comparison where it says so)
**1. Amazon menu (AM-6, the release blocker).** A dark theme. Search for something (e.g. "nike hat") so you're on a results page.
- Tap ☰ right away, the first time on that page.
  - Passes: the menu slides in already dark and solid, with the page behind it dimmed. No menu text drawn over the page, no see-through moment, no extra-wide look.
- Tap the X.
  - Passes: the menu slides away and nothing stays behind. No X left top-left, no blue box, no dark strip down the left edge.
- Tap ☰ again. Passes: it opens. Close it and open it a third time: the same.
- Then once with **theming off**, to compare how the slide looks (it should look the same, just in Amazon's colors).
- Also note: the blue square around the X while the menu is open (X-20). Is it there with Aura off too?

**2. PlayStation Support (PS-1).** A dark theme. playstation.com → Support → Account & Security. Reload it a couple of times and watch the first second.
- Passes: the category cards never show pale text on a white card. Either they're still PlayStation's (white with dark text) for a moment and then turn dark green together with their text, or they're dark from the start.
- Passes: no gray see-through step between white and dark; each card changes once.
- Known: the big hero picture may stay bright for up to ~2 s before it dims (Aura has to look at the picture first). Tell me if it's longer than that.

**3. ChatGPT menu (CG-5, CG-1b, CG-4).** Open chatgpt.com, tap ☰, wait ~3 s, close, open again.
- Dark theme passes: the strip at the top (behind "ChatGPT" and search) and the strip at the bottom (behind "Chat" and the gear) are the theme color like the rest of the menu, with no gray band and no gray fade, on both opens and for as long as the menu stays open.
- Safari's bottom bar (CG-4) while the menu is open: does it now match the theme instead of black?
- Light theme passes: the bottom strip is light like the menu and the gear is visible. Known, not fixed: "Log in" is still a mid-gray button with white text (CG-6; I proposed a fix, see below).
- If any strip is still gray, a screen recording would settle it (Aura on, then off).

**4. Late content at phone speed (LT-1, C8).** Amazon search "covid test": scroll steadily through 5+ screens, then fast; Airbnb home and a city search.
- Passes: as good as the S14 build or better (cards light from the moment you see them); scrolling feels no heavier.

**4b. Fades on tap (from the A/B, U-1).** urbanplates.com, a dark theme: tap the "Search by city or zip" field.
- Passes: the label moves up onto the field's edge and stays on the theme color. No white or near-white box behind it, not even for a moment.
- Also, anywhere: a menu, sheet or label that fades in on tap shows the theme from its first frame, not the site's color fading in first.

**5. Still untested** (carried, unchanged): SY-1 Sony fields and other dropdowns, AM-5 "See options", the Session 13 list (items 1–16 above), the Best Buy list (Session 13b), G-9/G-11, KR-1, X-20 on Amazon (item 1 above).


## Phone check after Session 16 (one build; a dark preset, then the light preset; theming off where it says so)
**1. Sol popup (SW-1, a see-through popup).** solatwestvillage.com, a dark theme. Load the home page and wait for the "Get on the VIP List" popup (a few seconds). Don't type into it or close it for the test.
- Passes: the popup is a solid dark panel with the pool photo on its left. The heading, email field, SUBMIT, NO THANKS and the small print are readable, and none of the page (hero photo, banner, logo) shows through it.
- Known: SUBMIT may show as plain text without its blue pill. Readable is the pass here.
- Also the light theme: the same, a solid light panel.
- If it fails: a screenshot, and one with theming off.

**2. Rent portal (LH-1, LH-2).** If the "Local Services" address form or the "Thank you" / "Welcome!" dialogs ever show again (they look like a first-visit flow):
- Passes: each one is a solid sheet or card; you only see its own text, on a fill it reads on. The dim behind a dialog is fine; text from the page behind isn't.
- Any other sheet, popup or dialog in the portal (menus, pickers, confirmations): the same test. Don't tap anything that pays, books or agrees.
- If anything is see-through: a screenshot, and one with theming off.

**3. Any site with a popup, cookie sheet or dialog.** The rule now: a layer that covers the page is never see-through. Note any that are, with the site name.

**4. ChatGPT menu bottom (CG-5).** chatgpt.com, the navy preset, tap ☰.
- Passes: from under "Log in" down through the Chat / gear row and the strip at the very bottom, it's all the theme color: no fade into gray, no gray band.
- This one is a guess; if it's still gray, tell me and it's carried (not a blocker).

**5. Sol leftovers.**
- SW-2: the bottom bar's CALL cell is solid (themed like APPLY NOW), no photo showing through.
- SW-3 (not fixed, carried): the menu's close X and the RESOURCES / RESIDENTS icons will still be dark on the dark menu, and the announcement banner stays light blue. Just confirm nothing else in the menu got worse.

**6. Quick regression pass** (things this build touches): Amazon ☰ open / close / reopen (AM-6), Google and Walmart popups and cookie sheets, any site's bottom bar with small buttons (should now be solid like the rest of the bar).

**7. Still untested** (carried): CG-6 (after release), SY-1 Sony fields and other dropdowns, AM-5 "See options", the Session 13 list, the Best Buy list (Session 13b), G-9/G-11, KR-1, X-20 on Amazon.

## Phone check after Session 17 (one build; a dark preset, then the light preset; the gray preset for Wordle; theming off where it says so)
**1. Wordle (WD-1).** nytimes.com/games/wordle, a dark preset. Play two or three guesses (or open a game already in progress).
- Passes: every guessed tile shows its color: gray (not in the word), yellow (wrong spot), green (right spot), with its letter readable. Watch a row as it flips: each tile shows its color as it turns over, never a bare letter on the page.
- Reload the page: the guessed rows come back already colored.
- The on-screen keyboard: used keys show gray / yellow / green too, and unused keys are still visible as keys.
- Then the light preset, then the gray preset (its background is Wordle's own gray: the "not in the word" tiles and keys must still stand out).
- Expected and on purpose: the letters keep Wordle's own white on yellow / green, which is a bit low in contrast on the site itself too.
- Known, not fixed (WD-2): the ☰ and icon boxes in the top bar may still be near-black boxes.
- If it fails: a screenshot, and one with theming off.

**2. RateMyProfessors dropdowns (RMP-1, RMP-2).** ratemyprofessors.com, a dark preset.
- Type a school name into the home page search, slowly, a letter at a time. Passes: the suggestion list is a solid panel from the moment it appears; you never see the hero photo or the page's text through it, even while you type.
- Open a school, type a professor name: the same.
- On a professor's page, tap "Rate" and open the course dropdown (don't submit anything). Passes: the options list is solid and readable over the form.
- The course field running off the right edge: please compare with theming off. If it does the same with theming off, it's Safari zooming in, not Aura.

**3. RMP sign-up popup (RMP-3).** If the "Join the RMP family" popup shows by itself (don't sign up or close it for the test): the close X and the password eye are visible, and the carousel dots show as dots with the current one standing out.

**4. Light preset: link colors.** Any site with blue links (Wikipedia, GitHub, Google results) on the light preset. Links are now a slightly deeper blue so they read clearly on the light background. Passes: links are easy to read and still clearly blue. Tell me if the color looks wrong to you.

**5. Colors that mean something.** Browse a few sites with badges, tags, status labels, colored buttons or calendars (Amazon deal badges, GitHub labels, a weather site's alerts, any calendar). Passes: they keep their colors, with readable text. Note anything that lost its color, or any colored box that shouldn't be there.

**6. Dark icons.** On a dark preset, icons in menus and popups (Sol's ☰ menu X and RESOURCES / RESIDENTS icons, close buttons, search icons, password eyes) are visible. Logos keep their colors.

**7. Quick regression pass.** Walmart: the "Español" / language popup on the light preset (readable dark text on a light card). GitHub: a repo page's tab bar (Code, Issues, Pull requests) shows its icons as with theming off. Amazon ☰ open / close / reopen. Sol's VIP popup (still solid). Gmail on the dark preset (as before).

**8. Settings fixes (from the code audit).**
- In the app, set a site's theme (or turn Aura off for it) by typing the plain domain, e.g. "wikipedia.org". Passes: it now applies on en.m.wikipedia.org and www. too.
- A checkout or sign-in page with a card field or a captcha box (if you happen to hit one; don't pay or submit): the card field and captcha look like they do with theming off.
- Any site that used to look zoomed out or cut off with Aura on: it should now look the same as with theming off.

**9. Mastodon (CSP-1), a dark preset, then the light preset.** mastodon.social/explore. This site blocks styles it didn't write itself, and I can't tell from the computer whether Safari lets Aura's styles through there.
- First: does the page look themed at all (the theme's background and text), or like the site with theming off? Please tell me either way, with a screenshot. It decides a fix for Session 18.
- Tap the search box and type "cat" (don't search). Passes: the suggestion box under the field is solid; you can't read the trending list through it.

**10. Sites the corpus says Aura changed (quick look, a dark preset; nothing to sign into or submit).**
- tumblr.com: search box, type 3 letters: the suggestions are solid, nothing shows through.
- airbnb.com, booking.com, homedepot.com, target.com, weather.com: on load and with the ☰ menu open, no text drawn over other text.
- khanacademy.org: ☰ menu solid.
- amazon.com search results: scroll down a long list; the red deal badges keep their red (they may turn red a moment after you stop scrolling).

**11. Still untested** (carried): WD-2, CG-6, SY-1 and other dropdowns, AM-5, the Session 13 list, the Best Buy list, G-9/G-11, KR-1, X-20 on Amazon.

## Phone check after Session 18 (one build; your dark green preset first, then the light preset; theming off where it says so)

**1. Wordle first** (nytimes.com/games/wordle, the dark green preset).
- **The menu (WD-4).** Tap ☰. Passes: the games menu is one solid panel from the moment it slides in. You never see the tiles or the keyboard through the promo, "NEWS" or the game links. Close it and open it again: the same.
- **The toast (WD-5).** Type a word that isn't a word (for example CRIVE) and tap ENTER. Passes: "Not in word list" shows on a solid box, readable, not drawn straight onto the tiles.
- **Typed rows (WD-3).** Type WWWWW (don't submit), then delete it and type another repeated-letter row. Passes: all five tiles look the same as each letter pops in and afterwards. No single tile turns lighter. They look like empty tiles with a letter in them, as on S16.
- **Submitted rows.** Gray, yellow and green still show as before, also right after a row flips and after a reload.
- **The keyboard (WD-3).** Keys are now shades of your theme, not Wordle's own grays. Unused keys are a lighter shade. Used "not in the word" keys are a darker shade, the same as the gray tiles on the board. Yellow and green keys keep their colors. Passes: you can tell unused keys from used ones at a glance.
- **The top bar (WD-2).** No near-black boxes around ☰ or the hint / stats / help / settings icons, before or after typing.
- Then the light preset: the same checks, quickly.
- If anything fails: a screenshot, and one with theming off.

**2. Amazon cold load (AMZ-7).** Close Safari's Amazon tab, then open amazon.com fresh, search for something (e.g. "beanie"), and open a product.
- Passes: the text on the first screen is readable as soon as the cards are themed. No dark Amazon text on dark cards for a second or two.
- The green "Arrives before …" / delivery text stays green (a lighter green that reads), not white.
- Scroll a little: new results are themed in time, as before.

**3. Reddit feed (RD-1).** reddit.com, scroll the feed a few screens (view only: don't vote or tap the arrows).
- Passes: the up / down arrows look the same on every post: no lighter circles behind some arrows and not others. Reload once and check again. I couldn't read Reddit's live feed (it blocks my browsers), so this check is the real test.

**4. OASIS (OAS-1).** Your Academic Record page, a dark preset (the one from IMG_0924), view only.
- Passes: the nav tabs ("Academic Record", "Advising Record", …) and the "Totals" panel header are readable. The light yellow tab backgrounds and the light blue header bar are gone on dark presets, so the labels sit on the theme.
- Please don't send me anything showing your records; a yes / no is enough, or a cropped screenshot of just the tabs or the header.

**5. Quick regression pass.** A few sites with gray buttons (GitHub, Google, Walmart): buttons are theme shades and still look like buttons, and their text reads. Amazon ☰ open / close / reopen (AM-6). Gmail inbox on the dark preset.
- Black or white buttons on a light site, on the dark preset: Reddit's "Join" and share buttons on a post, Depop's "Buy". Passes: they're a mid shade of your theme with readable text. No white or black boxes.
- Urban Plates' order menu: the item names are themed text, not green. Amazon's delivery line stays green (that's plain status text).

**Dec 14 result:** 1, 2, 3 and 5 passed on the phone (Wordle all checks; Amazon first screen; Reddit arrows consistent; no regressions seen). 4 (OASIS) not reported yet. New findings, for Session 19:
- **SCR-1** fast scroll on high-content feeds (Amazon, Reddit, any infinite feed): new content partly unthemed ~2 s (site's dark text on themed cards, blank cards, Reddit's own near-black cards first). IMG_0934–0938.
- **GG-1** Google AI Overview with an image ("dinosaurs"): 3-stage load, ends with the photo showing through the fade and "Show more". IMG_0945–0947.
- **AMZ-8** Amazon "More like this" pill on product photos: white pill, cream text. IMG_0938.
- **WD-6** Wordle unused keys: black letters on the mid shade; should be the theme text. IMG_0939.

**6. Still carried:** Mastodon (CSP-1: does mastodon.social look themed at all?), CG-6, SY-1, AM-5, the Session 13 list, the Best Buy list.

## Phone check after Session 19 — Dec 15 result
**Passed on the phone:** SCR-1 (much better: no 2–3 s of dark text in a flick), GG-1 Google photo scrim, WD-6 Wordle keys, and the regression items. Still failing or new (screenshots in ~/Downloads, IMG_0955–0957):
- **AMZ-8** reproduced: in the search grid the expanded "More like this" pill is still white with the theme's pale label (IMG_0956, brown preset). Collapsed pills are fine.
- **SCR-2** new: when Amazon loads the next cards at the bottom of the results, their text shows briefly in the site's colors on themed cards (dark text, gray secondary lines, Amazon green) before being themed (IMG_0955, then settled in IMG_0956).
- **AMZ-9** new: on the Amazon home page (signed out, navy preset), the "Save on Amazon Devices" deal cards' "41% off" badges are a near-black box with dark red text, and the "Limited time deal" label is dark red on navy: unreadable (IMG_0957).
- **PERF-1** note: scrolling heavy sites feels smoother and more natural than before, but could still be smoother. Aura-off Amazon also lags sometimes, so compare against theming off.

## Phone check after Session 19 (one build; your dark purple preset; theming off where it says so)

1. **Fast scroll (SCR-1).** On amazon.com, search something with many results (e.g. "baseball cap") and flick fast through 5–10 screens. Then do the same on reddit.com's feed (view only). Passes: cards are themed as they come on screen, with text readable as it arrives. No dark Amazon text on themed cards, no blank cards, no Reddit cards in the site's own near-black first, and the vote pill matches the other pills while it catches up. If a flick still shows it, a screen recording helps most.
2. **Google "dinosaurs" (GG-1).** Search dinosaurs and watch the AI Overview load. Passes: the fade over the photo ends in your theme's purple, and "Show more" sits on solid purple from the start. No gray band first, and the photo doesn't show through the fade or the button. Text-only overviews still look as before.
3. **Amazon "More like this" pill (AMZ-8).** In the grid results, wait for a pill on a product photo to expand into "More like this". Passes: its label reads. If it doesn't, I couldn't reproduce it off the phone. One question decides the fix: with theming off, is the pill itself white, or is it see-through over a white photo? A screenshot with theming on and one with it off answers that.
4. **Wordle keyboard (WD-6).** Purple, then the gray preset. Passes: unused keys have your theme's light letters (not black) on a shade a bit lighter than the used keys. Used "not in the word" keys match the gray tiles. Yellow and green are unchanged.


## Site sweep (Session 21, Dec 16): covered sites
Playwright Chromium 1243, iPhone 15 Pro, dark scheme, P3, the content blocker emulated, signed out, view only (AURA_SWEEP: no select fields, no accordions, no Escape). Per site and preset (dark, light): load, 2 s of scroll at 20 px a frame, a flick (3 screens per 150 ms for 1 s), the detectors at load, after the flick and after one screen, the main search with 3 letters typed, the ☰ menu opened and closed with the same control, and any popup that showed on its own (read only). Performance at 1x CPU with 3 sites in parallel: compare sites with each other, not with the phone. Aura off ran on 100 sites (every 5th, the top 10 % by Aura time or longest task, and the 25 worst for theming): FCP and scroll frame deltas, and "Aura-caused" = more findings than with theming off in the same state.

Counts are summed over the states each site reached; "over" = text over text, "low" = text under 3:1, "control" = control text under 4.5:1, "icon" = icons under 3:1, "slab" = bright slabs on dark, "meaning" = colored state fills lost, "layout" = layout Δ. A wall is a bot wall, a login wall or an error page (56 of 330).

| Site | Category | Dark (over / low / control / icon / slab / meaning / layout) | Light (same) | Aura-caused, dark vs off | Aura at load ms (longest task) | Scroll frame ms normal / flick | vs off: FCP, normal, flick | Notes |
|---|---|---|---|---|---|---|---|---|
| nytimes | news | wall | wall | | | | | bot wall / error 403 |
| bbc | news | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1141 (98) | 17.2 / 17.5 |  | no search field |
| guardian | news | 0 / 1 / 20 / 5 / 0 / 9 / 0 | 0 / 20 / 0 / 0 / 0 / 9 / 0 | load:lowIcon+5 flick:lowControl+5 scroll:lowControl+5 search:lowControl+5 | 3431 (361) | 18.7 / 16.7 | -6 %, +11 %, +0 % | no menu |
| cnn | news | 0 / 0 / 6 / 6 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1726 (148) | 34.7 / 29.8 |  |  |
| apnews | news | 3 / 0 / 0 / 5 / 0 / 1 / 0 | 0 / 0 / 14 / 0 / 0 / 0 / 0 | load:overlap+3 load:lowIcon+1 scroll:lowIcon+4 | 7670 (680) | 230.5 / 82.6 | +140 %, +885 %, +120 % | no search field; no menu |
| npr | news | 0 / 0 / 0 / 3 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 4150 (259) | 611.1 / 440.3 | +5 %, +3559 %, +2537 % | no search field |
| nbcnews | news | 0 / 0 / 0 / 2 / 1 / 0 / 0 | 0 / 0 / 0 / 1 / 0 / 0 / 0 | flick:lowIcon+1 scroll:lowIcon+1 menu:slab+1 | 2230 (423) | 114.8 / 214.3 | +139 %, -40 %, +36 % |  |
| aljazeera | news | 0 / 0 / 0 / 4 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2181 (90) | 29.3 / 26.2 |  | no search field |
| washpost | news | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 103 (49) | 16.7 / 16.7 |  | goto: page.goto: net::ERR_HTTP2_PROTOCOL |
| amazon | shopping | 0 / 0 / 0 / 2 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 1 / 0 |  | 1739 (215) | 110.5 / 61.6 |  | no menu |
| target | shopping | 0 / 1 / 0 / 9 / 2 / 0 / 0 | 0 / 1 / 1 / 0 / 0 / 0 / 0 | load:lowIcon+7 load:slab+1 flick:lowIcon+2 flick:slab+1 | 2629 (500) | 353.7 / 201.4 | +98 %, +15 %, -25 % | no search field; no menu |
| ebay | shopping | wall | wall | | | | | bot wall / error 403 |
| etsy | shopping | wall | wall | | | | | bot wall / error 403 |
| bestbuy | shopping | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1873 (88) | 17.4 / 20.7 |  | goto: page.goto: Timeout 30000ms exceede |
| ikea | shopping | 0 / 1 / 1 / 11 / 0 / 0 / 0 | 0 / 3 / 1 / 0 / 0 / 4 / 0 | search:lowControl+1 search:lowIcon+11 | 5708 (463) | 70.7 / 65.5 | -45 %, +113 %, +49 % |  |
| homedepot | shopping | 2 / 0 / 0 / 9 / 0 / 0 / 0 | 0 / 0 / 0 / 3 / 0 / 0 / 0 | load:overlap+2 load:lowIcon+7 search:lowIcon+2 | 1215 (144) | 113 / 153.7 | +34 %, +528 %, +134 % | no menu |
| zara | shopping | wall | wall | | | | | bot wall / error 403 |
| costco | shopping | 0 / 0 / 0 / 3 / 0 / 2 / 0 | 0 / 0 / 0 / 0 / 0 / 2 / 0 |  | 1409 (112) |  /  |  | no menu |
| walmart | shopping | 0 / 0 / 1 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 1809 (173) | 57.4 / 28.4 |  |  |
| bing | search | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1051 (108) |  /  |  | no search field |
| duckduckgo | search | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 8 / 0 / 0 / 0 |  | 251 (15) | 16.7 / 16.7 | +15 %, +0 %, +0 % | no menu |
| ecosia | search | wall | wall | | | | | bot wall / error 403 |
| reddit | social | wall | wall | | | | | bot wall / error 200 |
| yahoo | search | 0 / 1 / 2 / 0 / 3 / 0 / 0 | 0 / 0 / 0 / 1 / 0 / 0 / 0 |  | 2058 (113) | 17.4 / 18.4 |  |  |
| tumblr | social | 2 / 3 / 3 / 27 / 0 / 0 / 0 | 2 / 31 / 11 / 0 / 0 / 0 / 0 | load:overlap+2 | 2781 (278) | 35.3 / 208.3 | +7 %, +110 %, +621 % |  |
| mastodon | social | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 5 / 0 / 0 / 0 / 0 |  | 1655 (259) | 42.7 / 48 | +52 %, +156 %, +70 % | no menu |
| bluesky | social | 0 / 0 / 21 / 5 / 0 / 12 / 0 | 0 / 0 / 23 / 3 / 0 / 71 / 0 |  | 2367 (164) | 31.7 / 29.8 | -27 %, +29 %, -48 % | no search field |
| quora | social | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 452 (59) | 16.7 / 16.7 |  | no search field; no menu |
| youtube | video | 0 / 0 / 3 / 0 / 0 / 0 / 0 | 0 / 0 / 3 / 0 / 0 / 0 / 0 |  | 1192 (161) | 16.7 / 16.7 |  | no menu |
| vimeo | video | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1549 (62) | 16.7 / 16.7 |  | no menu |
| twitch | video | 0 / 0 / 0 / 0 / 0 / 16 / 0 | 0 / 0 / 3 / 9 / 0 / 12 / 0 |  | 965 (177) | 44.5 / 193.8 | +30 %, -6 %, +827 % | no search field; no menu |
| wordle | games | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1214 (231) | 16.7 / 17.9 |  | no search field; no menu |
| dailymotion | video | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1205 (177) | 71.1 / 41.1 |  |  |
| connections | games | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1122 (113) | 16.8 / 16.7 |  | no search field |
| spellingbee | games | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 908 (89) | 16.9 / 16.7 |  | no search field |
| minicrossword | games | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1070 (142) | 16.7 / 16.7 | +28 %, +0 %, +0 % | no search field |
| lichess | games | 0 / 1 / 6 / 0 / 0 / 0 / 0 | 0 / 1 / 6 / 0 / 0 / 0 / 0 |  | 1684 (72) | 17.4 / 16.9 |  | no search field; no menu |
| chesscom | games | 0 / 0 / 1 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1883 (236) | 20.8 / 26.7 |  | no search field; no menu |
| sudoku | games | 0 / 0 / 1 / 0 / 0 / 1 / 0 | 0 / 2 / 1 / 0 / 0 / 1 / 0 |  | 2163 (273) | 42.3 / 32.4 |  | no search field; no menu |
| play2048 | games | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1717 (145) | 50.9 / 16.7 |  | no search field; no menu |
| worldle | games | 0 / 0 / 3 / 0 / 0 / 8 / 0 | 0 / 0 / 1 / 0 / 0 / 8 / 0 | load:lowControl+1 flick:lowControl+1 menu:lowControl+1 | 1346 (112) | 18.2 / 16.7 | +102 %, +9 %, +0 % | no search field |
| rmp | education | 0 / 6 / 2 / 1 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 312 (33) | 16.7 / 16.7 |  | no menu |
| ucdavis | education | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3152 (278) | 17.2 / 16.7 |  |  |
| mit | education | 0 / 10 / 2 / 0 / 0 / 0 / 0 | 0 / 12 / 2 / 0 / 0 / 0 / 0 |  | 716 (49) | 16.7 / 16.7 |  | no menu |
| canvaslogin | education | wall | wall | | | | | bot wall / error 503 |
| harvard | education | 0 / 3 / 0 / 0 / 0 / 0 / 0 | 0 / 2 / 6 / 0 / 0 / 0 / 0 |  | 1835 (103) | 17.1 / 17.4 |  | no menu |
| khan | education | 0 / 3 / 2 / 0 / 0 / 0 / 0 | 0 / 1 / 1 / 0 / 0 / 0 / 0 |  | 1341 (136) | 204.2 / 20.7 |  | no search field |
| coursera | education | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 1 / 0 |  | 3429 (253) | 21.6 / 17.2 |  |  |
| quizlet | education | 0 / 0 / 6 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1675 (73) | 16.7 / 16.7 |  |  |
| duolingo | education | 0 / 4 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 / 0 |  | 1994 (162) | 56.6 / 166.7 |  | no search field; no menu |
| usagov | government | 0 / 0 / 3 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 | flick:lowControl+1 scroll:lowControl+1 menu:lowControl+1 | 1684 (166) | 16.7 / 16.7 | +20 %, +0 %, +0 % | no search field |
| irs | government | 0 / 5 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2320 (361) | 16.7 / 16.7 |  |  |
| ssa | government | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1358 (99) | 16.7 / 16.7 |  | no search field |
| cadmv | government | 0 / 2 / 0 / 5 / 0 / 0 / 0 | 0 / 0 / 0 / 1 / 0 / 0 / 0 |  | 1611 (52) | 16.7 / 16.7 |  | no menu |
| cdc | government | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1219 (131) | 16.7 / 16.7 |  | no search field; no menu |
| weathergov | government | 0 / 30 / 201 / 0 / 0 / 3 / 0 | 0 / 3 / 0 / 0 / 0 / 3 / 0 | load:low+7 load:lowControl+64 flick:low+7 flick:lowControl+64 | 592 (66) | 16.7 / 16.7 | +49 %, +0 %, +0 % | no search field; no menu |
| chase | banking | 0 / 0 / 0 / 6 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2558 (72) | 16.8 / 16.7 |  | no search field; no menu |
| govuk | government | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 613 (45) | 16.7 / 16.7 |  |  |
| bofa | banking | wall | wall | | | | | bot wall / error 403 |
| wellsfargo | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 3 / 0 / 0 / 0 / 0 / 0 |  | 1367 (90) | 16.7 / 16.7 |  | no search field |
| capitalone | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 1732 (77) | 17.4 / 22.6 | +72 %, -22 %, -10 % | no search field |
| geico | banking | 0 / 1 / 0 / 1 / 1 / 1 / 0 | 0 / 0 / 0 / 0 / 0 / 1 / 0 |  | 1185 (83) | 34.2 / 32.9 |  | no search field |
| statefarm | banking | wall | wall | | | | | bot wall / error 403 |
| progressive | banking | 2 / 0 / 0 / 0 / 0 / 0 / 0 | 2 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2175 (126) | 16.7 / 16.7 |  | no menu |
| paypal | banking | wall | wall | | | | | bot wall / error 403 |
| airbnb | travel | 0 / 24 / 17 / 16 / 4 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 | load:lowControl+5 load:lowIcon+4 load:slab+4 flick:lowControl+3 | 2812 (206) | 53.4 / 50 | +152 %, +103 %, +140 % | no search field; no menu |
| expedia | travel | wall | wall | | | | | bot wall / error 429 |
| booking | travel | 2 / 0 / 3 / 3 / 0 / 2 / 0 | 2 / 0 / 6 / 0 / 0 / 0 / 0 |  | 900 (326) | 110.7 / 206.7 |  | no search field |
| delta | travel | wall | wall | | | | | bot wall / error 444 |
| kayak | travel | 3 / 0 / 0 / 10 / 0 / 2 / 0 | 3 / 0 / 0 / 0 / 0 / 3 / 0 |  | 2300 (317) | 53.1 / 19.9 |  | no search field; no menu |
| tripadvisor | travel | wall | wall | | | | | bot wall / error 403 |
| southwest | travel | 0 / 2 / 8 / 12 / 0 / 6 / 0 | 0 / 0 / 11 / 1 / 0 / 6 / 0 | load:lowIcon+1 scroll:lowIcon+5 | 847 (85) | 23.5 / 17.9 | -9 %, +30 %, +6 % | no menu |
| allrecipes | food | 0 / 0 / 0 / 10 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2464 (122) | 17.4 / 18.5 |  |  |
| seriouseats | food | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2489 (109) | 17.5 / 17.6 |  | no menu |
| foodnetwork | food | 0 / 0 / 16 / 0 / 0 / 0 / 0 | 0 / 0 / 2 / 0 / 0 / 0 / 0 |  | 2088 (114) | 31.4 / 24.8 |  |  |
| doordash | food | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 1 / 0 / 0 / 0 |  | 1103 (113) | 34.1 / 16.7 | -21 %, -76 %, -87 % | no search field; no menu |
| ubereats | food | 4 / 0 / 0 / 4 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1893 (124) | 24.7 / 48.8 |  | no search field |
| yelp | food | wall | wall | | | | | bot wall / error 403 |
| starbucks | food | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 868 (40) | 18 / 18.5 |  | no search field |
| wikipedia | docs | 0 / 1 / 25 / 0 / 0 / 0 / 0 | 0 / 29 / 1 / 0 / 0 / 0 / 0 | flick:lowControl+24 | 3612 (156) | 17.2 / 16.7 | -4 %, +3 %, +0 % | no search field; no menu |
| mdn | docs | 0 / 0 / 5 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 | load:lowControl+2 scroll:lowControl+1 menu:lowControl+2 | 2801 (150) | 19.5 / 17.4 | +32 %, +17 %, +4 % | no search field |
| pythondocs | docs | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 20 / 0 / 0 / 0 / 0 / 0 |  | 3662 (181) | 16.8 / 16.7 | +20 %, +1 %, +0 % | no menu |
| stackoverflow | docs | wall | wall | | | | | bot wall / error 403 |
| github | docs | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 2 / 0 / 2 / 0 / 0 / 0 |  | 2398 (91) | 16.7 / 16.7 |  | no search field |
| wikihow | docs | 0 / 10 / 5 / 0 / 0 / 0 / 0 | 0 / 13 / 3 / 0 / 0 / 0 / 0 | scroll:lowControl+1 | 3083 (139) | 16.7 / 18.1 | +17 %, +0 %, +8 % | no menu |
| fandom | docs | 0 / 220 / 0 / 3 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 | load:low+54 flick:low+56 scroll:low+56 menu:low+54 | 4632 (126) | 18.3 / 17.6 | +25 %, +10 %, +5 % | no search field |
| britannica | docs | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1539 (94) | 18.2 / 18.4 |  |  |
| hackernews | forums | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 519 (93) | 16.7 / 16.7 |  | no menu |
| superuser | forums | wall | wall | | | | | bot wall / error 403 |
| discourse | forums | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 12 / 0 / 0 / 0 / 0 |  | 1959 (144) | 17.2 / 16.7 |  |  |
| gamefaqs | forums | 0 / 0 / 16 / 0 / 0 / 0 / 0 | 0 / 3 / 13 / 0 / 0 / 0 / 0 | flick:lowControl+14 | 2200 (128) | 16.7 / 16.7 | +59 %, +0 %, +0 % | no search field; no menu |
| lemmy | forums | wall | wall | | | | | bot wall / error 403 |
| codepen | apps | wall | wall | | | | | bot wall / error 403 |
| excalidraw | apps | 0 / 0 / 0 / 6 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 442 (99) | 16.7 / 16.7 |  | no search field; no menu |
| todomvc | apps | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 77 (18) | 16.7 / 16.7 |  | no search field; no menu |
| fullcalendar | apps | 0 / 0 / 0 / 0 / 2 / 30 / 0 | 0 / 0 / 0 / 0 / 0 / 30 / 0 |  | 1345 (178) | 17.4 / 161.5 | +3 %, -16 %, +273 % | no search field |
| reactselect | apps | 0 / 0 / 10 / 0 / 2 / 0 / 0 | 0 / 0 / 20 / 0 / 0 / 0 / 0 |  | 670 (37) | 18.6 / 17.4 |  | no menu |
| muiautocomplete | apps | 0 / 0 / 6 / 3 / 0 / 0 / 0 | 0 / 4 / 6 / 6 / 0 / 0 / 0 |  | 1877 (94) | 20 / 20.8 |  |  |
| shadcn | apps | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2126 (65) | 18.1 / 16.7 |  | no search field; no menu |
| flatpickr | apps | 0 / 4 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1074 (44) | 16.7 / 16.9 |  | no menu |
| cnet | consent | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3576 (256) | 17.9 / 16.7 |  | no search field |
| theverge | consent | 0 / 0 / 0 / 0 / 0 / 1 / 0 | 0 / 0 / 1 / 8 / 0 / 1 / 0 |  | 2487 (629) | 20.5 / 32.7 | +87 %, +3 %, +3 % | no search field; no menu |
| weathercom | consent | 0 / 8 / 13 / 3 / 7 / 0 / 0 | 0 / 2 / 13 / 2 / 0 / 0 / 0 | load:lowControl+3 load:slab+2 flick:lowControl+6 scroll:lowControl+2 | 2401 (291) | 35.6 / 38.1 | +141 %, +24 %, +89 % | no search field |
| dailymail | consent | wall | wall | | | | | bot wall / error 403 |
| buzzfeed | consent | 0 / 0 / 2 / 6 / 10 / 0 / 0 | 0 / 0 / 2 / 4 / 0 / 0 / 0 |  | 2739 (100) | 17.2 / 34.3 |  | no search field |
| spiegel | consent | 0 / 0 / 0 / 2 / 0 / 4 / 0 | 0 / 0 / 0 / 0 / 0 / 2 / 0 | load:lowIcon+1 flick:lowIcon+1 | 2937 (255) | 20.6 / 18.6 | -33 %, +23 %, +11 % | no search field; no menu |
| lemonde | consent | 1 / 0 / 0 / 0 / 0 / 0 / 0 | 1 / 0 / 2 / 0 / 0 / 0 / 0 |  | 2740 (227) | 16.8 / 16.9 |  | no search field |
| independent | consent | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1922 (79) | 16.7 / 18.3 |  | no search field |
| elpais | consent | wall | wall | | | | | bot wall / error 403 |
| googlesearch | search | wall | wall | | | | | bot wall / error 200 |
| brave | search | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2582 (172) | 17.1 / 16.7 | -61 %, -10 %, -73 % | no menu |
| aolsearch | search | wall | wall | | | | | bot wall / error 404 |
| startpage | search | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 2 / 0 / 0 / 0 / 0 / 0 |  | 2113 (129) | 16.7 / 16.7 |  |  |
| perplexity | search | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 2 / 0 / 0 / 0 |  | 687 (81) | 20 / 16.9 |  | no search field; no menu |
| chatgpt | search | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3068 (1375) | 16.7 / 16.7 | -81 %, -25 %, +0 % | no search field; no menu |
| gemini | search | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 4926 (60) | 17.2 / 16.7 | -19 %, +3 %, +0 % | no search field |
| xcom | social | wall | wall | | | | | bot wall / error 403 |
| copilot | search | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 772 (22) | 16.7 / 16.7 |  | no search field; no menu |
| instagram | social | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 585 (42) | 16.7 / 16.7 |  | no search field; no menu |
| facebook | social | 0 / 0 / 9 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 298 (72) | 16.7 / 16.7 |  | no search field; no menu |
| linkedin | social | 0 / 0 / 0 / 0 / 0 / 3 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1074 (108) | 25 / 16.7 | -66 %, -82 %, -42 % | no search field; no menu |
| pinterest | social | 0 / 0 / 0 / 0 / 1 / 0 / 0 | 0 / 6 / 3 / 0 / 0 / 0 / 0 |  | 1270 (132) | 23.4 / 140.7 |  | no search field; no menu |
| threads | social | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 4 / 0 / 0 / 0 / 0 |  | 926 (152) | 21.9 / 24.6 |  | no search field; no menu |
| tiktok | social | 0 / 0 / 4 / 0 / 0 / 0 / 0 | 0 / 33 / 20 / 15 / 0 / 0 / 0 |  | 3116 (96) | 45.2 / 17.5 | +21 %, +96 %, -5 % | no search field |
| snapchat | social | 0 / 0 / 1 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 1286 (105) | 20.8 / 16.7 |  | no search field |
| nextdoor | social | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 906 (31) | 16.8 / 16.7 |  | no search field; no menu |
| discord | social | 0 / 0 / 0 / 0 / 0 / 2 / 0 | 0 / 0 / 0 / 0 / 0 / 2 / 0 |  | 2460 (143) | 39.4 / 46.5 | -65 %, +28 %, -47 % | no search field |
| whatsapp | social | 0 / 1 / 0 / 2 / 0 / 0 / 0 | 0 / 0 / 0 / 3 / 0 / 0 / 0 |  | 1970 (121) | 16.7 / 16.9 |  | no search field; no menu |
| telegram | social | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 643 (28) | 17.4 / 16.7 |  | no search field; no menu |
| netflix | streaming | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1072 (211) | 20.8 / 17.9 |  | no search field; no menu |
| hulu | streaming | 0 / 1 / 0 / 0 / 0 / 0 / 0 | 0 / 9 / 2 / 0 / 0 / 0 / 0 |  | 1231 (137) | 17.2 / 19.9 | +57 %, +3 %, +19 % | no search field |
| max | streaming | wall | wall | | | | | bot wall / error 403 |
| disneyplus | streaming | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3087 (213) | 85.8 / 94.9 |  | no search field; no menu |
| peacock | streaming | 0 / 3 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 6 / 0 / 0 / 0 / 0 |  | 2541 (265) | 23.3 / 17.3 |  | no search field; no menu |
| primevideo | streaming | 1 / 1 / 0 / 1 / 0 / 0 / 0 | 0 / 1 / 0 / 2 / 0 / 0 / 0 |  | 1714 (157) | 66.1 / 244.4 |  |  |
| paramountplus | streaming | 0 / 1 / 0 / 0 / 0 / 0 / 0 | 0 / 2 / 0 / 0 / 0 / 0 / 0 |  | 2524 (766) | 42.3 / 28.9 | +92 %, +136 %, +45 % | no search field; no menu |
| crunchyroll | streaming | 0 / 4 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 6 / 0 / 0 / 0 / 0 |  | 234 (41) | 16.8 / 16.7 |  | no search field; no menu |
| tubi | streaming | 0 / 0 / 4 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1412 (62) | 22.4 / 100 |  | no menu |
| plutotv | streaming | 14 / 0 / 0 / 0 / 0 / 0 / 0 | 21 / 0 / 0 / 3 / 0 / 0 / 0 | scroll:overlap+4 menu:overlap+5 popup:overlap+5 | 597 (79) | 16.9 / 16.7 | +59 %, -13 %, -2 % | no search field |
| spotify | streaming | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2688 (327) | 16.7 / 16.7 |  | no search field |
| soundcloud | streaming | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 923 (77) | 16.7 / 16.7 | +19 %, +0 %, +0 % | no search field; no menu |
| pandora | streaming | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 462 (33) | 16.7 / 16.7 |  | no search field; no menu |
| imdb | streaming | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 38 (9) | 16.7 / 16.7 |  | no search field; no menu |
| applemusic | streaming | 12 / 0 / 3 / 3 / 2 / 0 / 0 | 12 / 7 / 0 / 32 / 0 / 4 / 0 | load:overlap+2 flick:overlap+2 flick:lowIcon+1 scroll:overlap+2 | 6213 (798) | 24 / 16.7 | +55 %, +44 %, +0 % | no search field |
| foxnews | news | 0 / 3 / 0 / 0 / 0 / 1 / 0 | 0 / 0 / 0 / 0 / 0 / 3 / 0 | flick:low+2 | 3956 (643) | 88.7 / 137 | +54 %, +205 %, +174 % | no search field; no menu |
| rottentomatoes | streaming | 0 / 8 / 4 / 5 / 0 / 0 / 0 | 0 / 9 / 4 / 7 / 0 / 0 / 0 | scroll:lowIcon+3 | 2701 (801) | 21.9 / 24.5 | +26 %, +13 %, +7 % |  |
| usatoday | news | wall | wall | | | | | bot wall / error 402 |
| wsj | news | wall | wall | | | | | bot wall / error 401 |
| reuters | news | wall | wall | | | | | bot wall / error 401 |
| bloomberg | news | wall | wall | | | | | bot wall / error 403 |
| abcnews | news | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 2 / 0 / 1 / 0 / 0 / 0 | load:lowIcon+1 | 4746 (1066) | 122.2 / 35 | +188 %, +443 %, +34 % | no search field; no menu |
| cnbc | news | 0 / 4 / 40 / 0 / 0 / 0 / 0 | 0 / 4 / 58 / 0 / 0 / 0 / 0 |  | 3332 (117) | 208.3 / 50.2 | +23 %, +164 %, -34 % |  |
| cbsnews | news | 0 / 0 / 2 / 0 / 0 / 0 / 0 | 0 / 0 / 2 / 0 / 0 / 0 / 0 |  | 2619 (186) | 60 / 40.3 |  | no menu |
| latimes | news | 0 / 0 / 0 / 2 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 | load:lowIcon+2 | 5457 (438) | 19.5 / 42.1 | +74 %, +17 %, +142 % | no search field; no menu |
| nypost | news | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 3 / 0 / 0 / 1 / 0 |  | 2807 (125) | 26.8 / 37.7 |  | no search field |
| axios | news | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3647 (318) | 33.6 / 55.8 | +4 %, +86 %, +219 % |  |
| politico | news | 0 / 0 / 0 / 1 / 0 / 5 / 0 | 0 / 0 / 0 / 0 / 0 / 5 / 0 |  | 1012 (123) | 18.9 / 17 |  | no search field |
| theatlantic | news | 0 / 0 / 0 / 3 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1447 (152) | 19 / 18.4 |  | no search field |
| time | news | 4 / 4 / 0 / 1 / 0 / 0 / 0 | 4 / 0 / 5 / 1 / 0 / 0 / 0 |  | 1431 (108) | 37.7 / 22.2 |  | no search field |
| huffpost | news | 0 / 0 / 2 / 1 / 0 / 0 / 0 | 0 / 0 / 2 / 3 / 0 / 0 / 0 |  | 1674 (136) | 27.8 / 24.4 |  | no search field |
| vox | news | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2042 (627) | 19.6 / 22.6 | +217 %, +11 %, -12 % | no search field; no menu |
| forbes | news | wall | wall | | | | | bot wall / error 403 |
| businessinsider | news | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1681 (289) | 19.6 / 49.3 |  |  |
| googlenews | news | 0 / 2 / 0 / 10 / 0 / 4 / 0 | 0 / 0 / 0 / 2 / 0 / 4 / 0 | flick:low+2 flick:lowIcon+4 scroll:lowIcon+6 | 3500 (677) | 22.6 / 41.1 | +114 %, +14 %, -33 % | no menu |
| yahoonews | news | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 2 / 0 / 0 / 0 |  | 4988 (213) | 20.4 / 68.1 | -23 %, +15 %, +270 % | no search field |
| msn | news | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 21 / 0 / 6 / 0 / 0 / 0 |  | 430 (57) | 20.4 / 44.1 | +121 %, +12 %, +116 % | no search field; no menu |
| fox5sandiego | news | wall | wall | | | | | bot wall / error 403 |
| espn | sports | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3880 (531) | 287.9 / 128.3 | +24 %, +1239 %, +475 % | no search field; no menu |
| sfchronicle | news | 0 / 2 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 1 / 0 / 0 / 0 |  | 2093 (156) | 89.7 / 126.4 |  | no search field |
| si | sports | 0 / 0 / 0 / 2 / 0 / 0 / 0 | 0 / 0 / 0 / 17 / 0 / 0 / 0 |  | 8074 (2410) | 172.2 / 331.5 | +6 %, +435 %, +237 % | no search field |
| bleacherreport | sports | 0 / 0 / 0 / 0 / 0 / 4 / 0 | 0 / 0 / 5 / 0 / 0 / 0 / 0 |  | 2534 (214) | 27.1 / 20.6 | +67 %, +33 %, -45 % | no search field |
| nba | sports | wall | wall | | | | | bot wall / error 403 |
| nfl | sports | 0 / 0 / 24 / 0 / 2 / 0 / 0 | 0 / 10 / 7 / 0 / 0 / 0 / 0 | load:lowControl+14 load:slab+2 flick:lowControl+5 | 2864 (985) | 779.1 / 209.5 | -69 %, +3937 %, +190 % | no search field; no menu |
| mlb | sports | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 2 / 0 / 0 / 0 |  | 2939 (187) | 28.2 / 20.1 |  |  |
| nhl | sports | 0 / 1 / 0 / 2 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 1 / 0 |  | 1665 (373) | 361.5 / 309.5 |  |  |
| cbssports | sports | 0 / 3 / 0 / 1 / 0 / 4 / 0 | 0 / 0 / 0 / 0 / 0 / 4 / 0 | load:low+2 load:lowIcon+1 | 4148 (1195) | 193.2 / 166.7 | -19 %, +446 %, +38 % | no search field; no menu |
| foxsports | sports | 0 / 4 / 0 / 0 / 0 / 0 / 0 | 0 / 8 / 0 / 0 / 0 / 0 / 0 |  | 2413 (201) | 36.7 / 64.2 |  | no menu |
| yahoosports | sports | 0 / 0 / 0 / 0 / 0 / 6 / 0 | 0 / 0 / 0 / 1 / 0 / 12 / 0 |  | 1964 (289) | 30.3 / 26.8 |  |  |
| accuweather | weather | wall | wall | | | | | bot wall / error 403 |
| goal | sports | 0 / 3 / 0 / 0 / 0 / 3 / 0 | 0 / 1 / 0 / 0 / 0 / 3 / 0 | flick:low+3 | 3531 (380) | 127.2 / 158.3 | +62 %, -9 %, +144 % | no search field; no menu |
| wunderground | weather | 0 / 0 / 2 / 0 / 0 / 0 / 0 | 0 / 0 / 6 / 0 / 0 / 0 / 0 | load:lowControl+1 search:lowControl+1 | 1572 (168) | 31.2 / 16.7 | -10 %, -46 %, +0 % | no menu |
| weatherbug | weather | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 985 (83) | 40.1 / 31.7 |  | no menu |
| windy | weather | 0 / 0 / 0 / 0 / 0 / 1 / 0 | 0 / 0 / 0 / 0 / 0 / 1 / 0 |  | 393 (85) | 590 / 477.7 |  | no search field |
| metoffice | weather | 0 / 7 / 5 / 0 / 0 / 0 / 0 | 0 / 6 / 6 / 0 / 0 / 0 / 0 |  | 1970 (195) | 29.6 / 25.8 |  | no menu |
| googlemaps | travel | 0 / 0 / 16 / 0 / 0 / 12 / 0 | 0 / 0 / 12 / 0 / 0 / 12 / 0 | load:lowControl+3 flick:lowControl+3 scroll:lowControl+3 menu:lowControl+3 | 1551 (159) | 16.7 / 19.4 | +6 %, +0 %, +13 % | no search field |
| applemaps | travel | 0 / 0 / 0 / 0 / 6 / 0 / 0 | 0 / 0 / 3 / 0 / 0 / 0 / 0 |  | 368 (41) | 69.5 / 16.8 | -71 %, -66 %, +1 % | no menu |
| openstreetmap | travel | 3 / 0 / 0 / 0 / 0 / 0 / 0 | 3 / 3 / 0 / 0 / 0 / 0 / 0 |  | 467 (25) | 17.1 / 16.7 |  | no search field; no menu |
| mapquest | travel | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 636 (26) | 26.9 / 78.9 |  |  |
| united | travel | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 21 (13) | 16.7 / 16.7 |  | goto: page.goto: net::ERR_HTTP2_PROTOCOL |
| aa | travel | wall | wall | | | | | bot wall / error 403 |
| vrbo | travel | wall | wall | | | | | bot wall / error 429 |
| hotels | travel | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 22 (16) | 16.7 / 16.7 | –, +0 %, +0 % | goto: page.goto: net::ERR_HTTP2_PROTOCOL |
| priceline | travel | wall | wall | | | | | bot wall / error 403 |
| uber | travel | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1560 (168) | 62.1 / 32.8 |  | no search field |
| lyft | travel | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 4 / 0 / 0 / 0 / 0 / 0 |  | 1776 (148) | 16.7 / 16.7 |  | no search field |
| marriott | travel | wall | wall | | | | | bot wall / error 403 |
| amtrak | travel | 0 / 12 / 5 / 0 / 4 / 0 / 0 | 0 / 15 / 2 / 1 / 0 / 0 / 0 | load:slab+2 flick:lowControl+1 flick:slab+2 search:lowControl+1 | 1198 (187) | 64.5 / 75.5 | -14 %, -3 %, -18 % |  |
| kroger | shopping | wall | wall | | | | | bot wall / error 403 |
| hilton | travel | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 8 (5) | 16.7 / 16.7 |  | no search field; no menu |
| safeway | shopping | 0 / 5 / 0 / 1 / 4 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 1588 (101) | 60.5 / 118.9 |  |  |
| traderjoes | shopping | wall | wall | | | | | bot wall / error 403 |
| aldi | shopping | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 2 / 0 |  | 331 (69) | 16.7 / 16.7 |  | no search field; no menu |
| instacart | shopping | 0 / 0 / 4 / 0 / 0 / 0 / 0 | 0 / 0 / 4 / 0 / 0 / 0 / 0 | load:lowControl+1 search:lowControl+1 menu:lowControl+1 popup:lowControl+1 | 5237 (169) | 17.5 / 16.7 | -20 %, -24 %, -1 % |  |
| cvs | shopping | wall | wall | | | | | bot wall / error 403 |
| publix | shopping | 0 / 0 / 0 / 7 / 0 / 0 / 0 | 0 / 0 / 4 / 0 / 0 / 0 / 0 |  | 1548 (80) | 20.3 / 20.1 |  |  |
| lowes | shopping | wall | wall | | | | | bot wall / error 200 |
| macys | shopping | wall | wall | | | | | bot wall / error 403 |
| walgreens | shopping | 0 / 19 / 1 / 10 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 | load:low+4 flick:low+3 search:low+4 search:lowControl+1 | 2187 (181) | 21 / 32.3 | +105 %, +17 %, -29 % |  |
| nordstrom | shopping | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 44 (22) | 16.7 / 16.7 |  | no search field; no menu |
| kohls | shopping | wall | wall | | | | | bot wall / error 403 |
| wayfair | shopping | wall | wall | | | | | bot wall / error 429 |
| shein | shopping | 0 / 35 / 0 / 10 / 0 / 8 / 0 | 5 / 1 / 12 / 3 / 0 / 6 / 0 | flick:low+11 flick:lowIcon+3 scroll:low+12 scroll:lowIcon+4 | 10253 (232) | 147.8 / 553.7 | +126 %, +74 %, -5 % | no search field; no menu |
| temu | shopping | 0 / 0 / 11 / 0 / 0 / 0 / 0 | 1 / 2 / 10 / 3 / 0 / 6 / 0 | flick:lowControl+4 scroll:lowControl+4 | 5874 (213) | 456.9 / 261.5 | +81 %, +107 %, -34 % | no menu |
| aliexpress | shopping | wall | wall | | | | | bot wall / error 200 |
| adidas | shopping | wall | wall | | | | | bot wall / error 403 |
| nike | shopping | 0 / 0 / 0 / 0 / 1 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1252 (150) | 107.6 / 306.7 |  |  |
| apple | shopping | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1559 (50) | 17.8 / 26.5 |  | no menu |
| sephora | shopping | wall | wall | | | | | bot wall / error 403 |
| samsung | shopping | 0 / 0 / 0 / 6 / 1 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1839 (311) | 26 / 31.5 |  | no search field |
| chewy | shopping | wall | wall | | | | | bot wall / error 403 |
| ulta | shopping | 0 / 0 / 2 / 12 / 1 / 0 / 0 | 0 / 0 / 4 / 0 / 0 / 3 / 0 |  | 2869 (235) | 550 / 498.5 |  |  |
| uniqlo | shopping | wall | wall | | | | | bot wall / error 403 |
| gap | shopping | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 2 / 0 / 0 / 0 |  | 1383 (105) | 72.8 / 43.4 |  |  |
| hm | shopping | wall | wall | | | | | bot wall / error 403 |
| craigslist | shopping | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1527 (110) | 40.5 / 60.8 | -5 %, +143 %, +264 % | no menu |
| newegg | shopping | 0 / 21 / 5 / 1 / 0 / 5 / 0 | 0 / 6 / 3 / 0 / 0 / 4 / 0 | load:low+21 flick:lowControl+1 scroll:lowIcon+1 | 2297 (279) | 300 / 400 | -34 %, +63 %, +1170 % |  |
| offerup | shopping | 0 / 0 / 8 / 0 / 0 / 0 / 0 | 0 / 0 / 7 / 0 / 0 / 0 / 0 |  | 1213 (100) | 20.4 / 16.9 |  |  |
| depop | shopping | 0 / 0 / 6 / 6 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 2077 (125) | 16.9 / 16.7 |  |  |
| ralphlauren | shopping | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 87 (11) | 17.4 / 16.7 |  | no search field; no menu |
| zillow | shopping | wall | wall | | | | | bot wall / error 403 |
| bearbottom | shopping | 0 / 9 / 0 / 5 / 0 / 10 / 0 | 0 / 0 / 0 / 0 / 0 / 8 / 0 | menu:low+6 menu:lowIcon+5 | 2781 (183) | 27.1 / 78.1 | +7 %, +60 %, +368 % | no search field |
| redfin | shopping | 0 / 0 / 2 / 8 / 0 / 0 / 0 | 0 / 0 / 2 / 0 / 0 / 0 / 0 |  | 2067 (110) | 19.4 / 16.9 |  |  |
| dictionary | reference | 0 / 0 / 3 / 0 / 1 / 42 / 0 | 0 / 0 / 4 / 0 / 0 / 39 / 0 | scroll:slab+1 | 1388 (143) | 39 / 67.9 | -9 %, +96 %, +191 % |  |
| merriamwebster | reference | 0 / 0 / 2 / 1 / 0 / 3 / 0 | 0 / 0 / 4 / 1 / 0 / 0 / 0 | load:lowControl+1 search:lowControl+1 | 6515 (204) | 18.1 / 20.5 | +99 %, +8 %, +23 % | no menu |
| wolframalpha | reference | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1765 (252) | 16.7 / 16.7 |  | no search field; no menu |
| archiveorg | reference | 1 / 11 / 0 / 10 / 2 / 0 / 0 | 1 / 13 / 1 / 17 / 0 / 0 / 0 | load:lowIcon+1 flick:lowIcon+6 scroll:low+9 scroll:lowIcon+1 | 254 (17) | 16.7 / 20.5 | -16 %, +0 %, +13 % |  |
| pubmed | reference | 0 / 0 / 1 / 1 / 0 / 0 / 0 | 0 / 1 / 0 / 2 / 0 / 0 / 0 |  | 634 (51) | 16.7 / 16.7 |  | no menu |
| mayoclinic | reference | wall | wall | | | | | bot wall / error 403 |
| webmd | reference | 0 / 2 / 1 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 | menu:lowControl+1 | 4941 (1265) | 17.5 / 17.2 | +41 %, +5 %, +1 % |  |
| investopedia | reference | 0 / 1 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3601 (204) | 206.1 / 48.5 | +132 %, +1134 %, +190 % | no search field |
| healthline | reference | 0 / 3 / 0 / 0 / 0 / 0 / 0 | 0 / 5 / 0 / 4 / 0 / 2 / 0 |  | 2093 (197) | 77.8 / 65.7 |  |  |
| genius | reference | 0 / 0 / 1 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 2091 (206) | 26 / 23.7 |  | no menu |
| goodreads | reference | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1287 (133) | 16.8 / 16.7 |  | no menu |
| wiktionary | reference | 0 / 1 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 1450 (41) | 16.8 / 16.7 |  | no search field; no menu |
| deepl | reference | 0 / 0 / 1 / 0 / 3 / 0 / 0 | 0 / 8 / 0 / 2 / 0 / 5 / 0 |  | 2343 (264) | 469.4 / 3174.9 |  | no search field |
| wikipediaportal | reference | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2269 (462) | 620.8 / 16.7 | +111 %, +3617 %, +0 % | no menu |
| bonappetit | food | 0 / 1 / 2 / 0 / 0 / 0 / 0 | 0 / 0 / 2 / 0 / 0 / 0 / 0 |  | 968 (202) | 51.7 / 44.4 |  | no menu |
| nytcooking | food | wall | wall | | | | | bot wall / error 403 |
| epicurious | food | 0 / 1 / 0 / 2 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 | load:lowIcon+1 flick:lowIcon+1 | 3229 (1354) | 110.3 / 145.5 | +55 %, +43 %, +642 % | no menu |
| food52 | food | 0 / 0 / 2 / 5 / 0 / 0 / 0 | 0 / 0 / 4 / 0 / 0 / 0 / 0 |  | 1655 (166) | 40 / 27.9 |  |  |
| simplyrecipes | food | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2888 (326) | 17.2 / 25 | +154 %, -1 %, +48 % | no menu |
| delish | food | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 6 / 0 / 1 / 0 / 0 / 0 |  | 2422 (312) | 27.1 / 32.8 |  | no search field |
| bbcgoodfood | food | 0 / 1 / 3 / 30 / 1 / 2 / 0 | 0 / 0 / 3 / 6 / 0 / 2 / 0 | load:lowIcon+5 flick:lowIcon+1 scroll:lowIcon+18 search:lowControl+1 | 1675 (142) | 31.8 / 21.6 | +97 %, +89 %, -23 % |  |
| budgetbytes | food | 0 / 1 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 2270 (114) | 20 / 26 |  |  |
| urbanplates | food | 0 / 0 / 0 / 0 / 0 / 10 / 0 | 0 / 0 / 0 / 0 / 0 / 10 / 0 |  | 1641 (63) | 16.7 / 16.7 |  | no search field |
| mcdonalds | food | wall | wall | | | | | bot wall / error 403 |
| chipotle | food | 0 / 0 / 0 / 0 / 0 / 3 / 0 | 0 / 16 / 4 / 0 / 0 / 3 / 0 |  | 1031 (111) | 78.4 / 20.3 | -2 %, +304 %, -40 % | no search field |
| fidelity | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 23 (15) | 16.7 / 16.7 |  | goto: page.goto: net::ERR_HTTP2_PROTOCOL |
| grubhub | food | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 802 (135) | 17.2 / 16.7 |  | no menu |
| schwab | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 10 (7) | 16.7 / 16.7 |  | no search field; no menu |
| robinhood | banking | 0 / 0 / 0 / 0 / 0 / 1 / 0 | 0 / 0 / 7 / 0 / 0 / 0 / 0 |  | 1149 (135) | 18.3 / 17.1 |  | no search field |
| vanguard | banking | 0 / 6 / 4 / 0 / 0 / 1 / 0 | 0 / 4 / 0 / 0 / 0 / 0 / 0 | load:low+2 load:lowControl+1 flick:lowControl+1 search:lowControl+1 | 2060 (65) | 18.1 / 19 | -10 %, +8 %, +14 % |  |
| coinbase | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 4 / 1 / 0 / 0 / 0 / 0 |  | 3134 (881) | 21.7 / 26.7 | +56 %, +30 %, +49 % | no search field; no menu |
| venmo | banking | 0 / 0 / 2 / 3 / 0 / 0 / 0 | 0 / 0 / 2 / 1 / 0 / 0 / 0 |  | 2157 (262) | 28.8 / 19.9 |  | no search field |
| citi | banking | 0 / 0 / 4 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3390 (151) | 16.7 / 16.7 |  | no search field; no menu |
| usbank | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 / 0 |  | 4897 (292) | 16.7 / 16.9 | +135 %, -1 %, +1 % | no search field; no menu |
| discover | banking | 0 / 0 / 2 / 0 / 0 / 0 / 0 | 0 / 3 / 2 / 0 / 0 / 0 / 0 |  | 2626 (128) | 18.2 / 16.7 |  | no search field; no menu |
| amex | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  |  () |  /  |  | no search field |
| ally | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 862 (294) | 24.3 / 17.4 |  | no search field |
| sofi | banking | 10 / 9 / 0 / 0 / 0 / 2 / 0 | 0 / 0 / 2 / 0 / 0 / 1 / 0 | menu:overlap+10 menu:low+8 | 1967 (163) | 43.4 / 47.3 | +13 %, +4 %, -2 % | no search field |
| marketwatch | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | – |  | 21 (9) | 16.7 / 16.7 |  | goto: page.goto: Timeout 30000ms exceede |
| yahoofinance | banking | 0 / 0 / 1 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 / 0 | menu:lowControl+1 | 2012 (183) | 32.2 / 21 | -16 %, -40 %, +19 % |  |
| nerdwallet | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 1 / 0 / 0 / 0 |  | 3253 (175) | 19.5 / 36.1 |  | no search field; no menu |
| turbotax | banking | 0 / 0 / 0 / 2 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1308 (158) | 20.6 / 17.5 |  |  |
| creditkarma | banking | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2069 (89) | 16.7 / 16.7 |  | no search field |
| gmail | mail | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2319 (73) | 16.7 / 16.7 | -99 %, -14 %, -7 % | no search field; no menu |
| yahoomail | mail | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 4 / 0 / 0 / 0 |  | 1087 (101) | 16.7 / 16.7 |  | no search field |
| outlook | mail | 0 / 0 / 0 / 0 / 0 / 1 / 0 | 0 / 1 / 0 / 2 / 0 / 5 / 0 |  | 78 (24) | 152.6 / 310.6 |  | no menu |
| protonmail | mail | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 2735 (145) | 17 / 18.8 |  | no search field |
| icloudmail | mail | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 584 (79) | 16.7 / 16.7 |  | no search field; no menu |
| googledocs | productivity | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1487 (71) | 16.7 / 16.7 | -12 %, +0 %, +0 % | no search field; no menu |
| trello | productivity | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1887 (177) | 30.8 / 19.3 |  | no search field; no menu |
| notion | productivity | 0 / 2 / 2 / 12 / 4 / 0 / 0 | 1 / 2 / 3 / 6 / 0 / 0 / 0 | load:lowIcon+1 load:slab+1 flick:lowIcon+2 flick:slab+3 | 2591 (549) | 108.7 / 47.3 | -70 %, +466 %, +180 % |  |
| asana | productivity | 0 / 0 / 0 / 5 / 1 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 5 / 0 |  | 1708 (208) | 35.4 / 24.7 |  | no search field |
| slack | productivity | 0 / 3 / 0 / 2 / 1 / 0 / 0 | 0 / 0 / 3 / 0 / 0 / 0 / 0 |  | 1929 (196) | 107.9 / 44.6 |  | no search field |
| zoom | productivity | 1 / 10 / 2 / 0 / 0 / 3 / 0 | 1 / 0 / 2 / 0 / 0 / 5 / 0 | load:lowControl+1 menu:overlap+1 menu:low+7 menu:lowControl+1 | 4276 (257) | 22.8 / 55.7 | +54 %, +35 %, +60 % | no search field |
| microsoft365 | productivity | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 1 / 0 / 0 / 0 |  | 2373 (282) | 16.9 / 106.4 |  | no search field; no menu |
| dropbox | productivity | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1442 (155) | 208.3 / 333.3 |  | no search field |
| figma | productivity | 0 / 0 / 0 / 4 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1567 (161) | 196.7 / 243 |  | no search field |
| canva | productivity | 0 / 1 / 1 / 8 / 0 / 0 / 0 | 0 / 1 / 5 / 0 / 0 / 0 / 0 |  | 2921 (210) | 27.5 / 51.7 |  | no search field |
| evernote | productivity | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1806 (181) | 30.3 / 54.7 | +80 %, +74 %, +148 % | no search field; no menu |
| todoist | productivity | 0 / 0 / 1 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3143 (303) | 16.7 / 16.7 |  | no search field |
| mathse | forums | wall | wall | | | | | bot wall / error 403 |
| xda | forums | wall | wall | | | | | bot wall / error 403 |
| macrumors | forums | 0 / 7 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 / 0 |  | 3344 (238) | 466.6 / 16.7 | +697 %, +2566 %, +0 % |  |
| calendly | productivity | 0 / 0 / 0 / 10 / 3 / 0 / 0 | 0 / 0 / 3 / 24 / 0 / 0 / 0 | load:slab+3 | 5056 (1154) | None / 125.7 | -36 %, –, +25 % | no search field |
| steamcommunity | forums | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 4 / 0 / 0 / 0 / 0 |  | 2994 (165) | 24.7 / 20.1 |  | no search field; no menu |
| medium | forums | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1029 (133) | 16.7 / 16.7 |  | no search field; no menu |
| substack | forums | 0 / 13 / 4 / 0 / 0 / 0 / 0 | 0 / 4 / 10 / 0 / 0 / 0 / 0 | load:low+3 | 2586 (423) | 16.8 / 18.1 | -27 %, -61 %, -2 % | no search field; no menu |
| devto | forums | 0 / 1 / 0 / 0 / 1 / 0 / 0 | 0 / 1 / 11 / 0 / 0 / 0 / 0 |  | 3247 (245) | 17.2 / 18.7 |  | no search field |
| producthunt | forums | wall | wall | | | | | bot wall / error 403 |
| nasa | government | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 0 / 2 / 0 / 0 / 0 |  | 3605 (181) | 22.5 / 96.3 | +68 %, +24 %, +139 % | no search field |
| tomshardware | forums | 0 / 3 / 1 / 0 / 0 / 0 / 0 | 0 / 2 / 1 / 0 / 0 / 0 / 0 |  | 2422 (193) | 110.9 / 49.1 |  |  |
| nih | government | 0 / 0 / 10 / 0 / 0 / 0 / 0 | 0 / 3 / 9 / 5 / 0 / 0 / 0 |  | 1973 (244) | 17.5 / 16.7 |  | no search field; no menu |
| studentaid | government | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 40 (16) | 16.7 / 16.7 |  | goto: page.goto: net::ERR_HTTP2_PROTOCOL |
| uscis | government | 0 / 0 / 0 / 0 / 0 / 2 / 0 | 0 / 0 / 0 / 0 / 0 / 2 / 0 |  | 1866 (40) | 16.7 / 16.7 | -88 %, -69 %, +0 % | no menu |
| medicare | government | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1630 (125) | 17.3 / 18.9 |  |  |
| usps | government | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 / 0 |  | 1136 (61) | 16.7 / 16.7 |  |  |
| nps | government | 0 / 2 / 0 / 0 / 0 / 0 / 0 | 0 / 4 / 0 / 0 / 0 / 0 / 0 |  | 1351 (80) | 16.7 / 16.7 |  |  |
| census | government | 0 / 3 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1461 (149) | 16.7 / 16.7 |  |  |
| stanford | education | 3 / 5 / 0 / 0 / 0 / 0 / 0 | 4 / 1 / 0 / 2 / 0 / 0 / 0 | flick:overlap+3 | 2408 (204) | 16.7 / 23 | +7 %, -19 %, -35 % | no search field |
| berkeley | education | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1713 (196) | 21.3 / 24.8 |  | no search field; no menu |
| ucla | education | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 3179 (145) | 16.7 / 20 |  |  |
| edx | education | 0 / 0 / 1 / 0 / 0 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 2408 (149) | 16.7 / 17 |  | no menu |
| chegg | education | wall | wall | | | | | bot wall / error 403 |
| collegeboard | education | 0 / 2 / 1 / 10 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 / 0 | search:lowControl+1 search:lowIcon+10 | 1702 (84) | 16.7 / 16.7 | -58 %, -1 %, +0 % | no menu |
| ucdavisregistrar | education | 0 / 3 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 12 / 0 |  | 979 (66) | 16.7 / 16.7 |  | no search field |
| brilliant | education | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 6 / 0 / 0 / 0 / 0 / 0 |  | 2092 (137) | 49.6 / 29.6 |  | no search field; no menu |
| strands | games | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 |  | 1032 (74) | 16.7 / 16.7 |  | no search field |
| poki | games | 0 / 3 / 11 / 0 / 2 / 0 / 0 | 0 / 0 / 7 / 0 / 0 / 0 / 0 |  | 2430 (235) | 18 / 18.4 |  | no menu |
| crazygames | games | 0 / 0 / 0 / 0 / 12 / 0 / 0 | 0 / 0 / 1 / 0 / 0 / 0 / 0 |  | 3959 (236) | 25 / 20.7 | +41 %, +45 %, +24 % | no search field; no menu |
| coolmath | games | 0 / 8 / 6 / 0 / 0 / 10 / 0 | 0 / 37 / 10 / 2 / 0 / 4 / 0 | load:lowControl+5 flick:low+5 scroll:lowControl+1 | 3586 (518) | 229.6 / 302.1 | +3 %, +378 %, +251 % | no menu |
| globle | games | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 1 / 0 / 0 / 0 / 0 / 0 |  | 581 (51) | 103.3 / 125 |  | no search field; no menu |
| steamstore | games | 10 / 1 / 3 / 1 / 0 / 3 / 3 | 10 / 16 / 5 / 4 / 0 / 3 / 3 | search:overlap+10 search:lowControl+1 | 2641 (105) | 35.1 / 31.7 | +30 %, +63 %, +90 % | no menu |
| ign | games | 0 / 0 / 0 / 0 / 2 / 0 / 0 | 0 / 0 / 0 / 2 / 0 / 0 / 0 |  | 1030 (197) | 24.6 / 95.8 |  |  |
| polygon | games | 0 / 0 / 6 / 0 / 0 / 0 / 0 | 0 / 2 / 7 / 0 / 0 / 0 / 0 |  | 2419 (311) | 70.1 / 45.5 | +77 %, +308 %, +172 % | no menu |
| playstation | games | 0 / 13 / 0 / 16 / 0 / 0 / 0 | 0 / 0 / 0 / 12 / 0 / 0 / 0 |  | 1895 (116) | 17.4 / 16.7 |  |  |
| solwestvillage | testsites | 0 / 0 / 0 / 4 / 0 / 0 / 0 | 0 / 0 / 4 / 4 / 0 / 0 / 0 |  | 1351 (84) | 17.1 / 17.2 |  | no search field |
| homebody | testsites | 0 / 0 / 0 / 0 / 0 / 0 / 0 | 0 / 0 / 3 / 0 / 0 / 0 / 0 |  | 142 (16) | 16.7 / 16.7 |  | no search field; no menu |
| crowdict | testsites | 0 / 0 / 0 / 1 / 0 / 0 / 0 | 0 / 0 / 3 / 0 / 0 / 0 / 0 |  | 1706 (100) | 16.9 / 16.7 |  | no search field; no menu |

### Session 23 additions (Dec 22): deep pages, forms and comment threads
Same setup as the table above, plus the phone's dark scheme on every run and `AURA_GATE=1` (every detector in every state). Every site now also opens **one deep page** (an article, product, listing, recipe or thread, pinned so theming off, dark and light read the same page), scrolls it to the bottom and opens comments or "more" sections to read them, view only. Visible fields are focused (never typed in), and the controls get forced `:hover` / `:active` / `:focus-within` / `:focus-visible` (CDP; no event reaches the page). Of 396 sites, 320 were reached and 76 walled. 241 opened a deep page, 45 had comments or "more" to open, and 5 deep pages weren't reached.

The rows below are the 63 sites new in S23. The counts are Aura-caused, from each site's latest gate run (theming off from the same run): state failures / fills in the site's own colors / text over text / see-through layers. Fills in the site's own colors have no theming-off reading, so every one is counted and was judged by hand (see RELEASE_PLAN "Session 23"). Reddit is walled in Playwright, so its threads are covered by `fixture-community-theme` and Reddit snapshots.

| Site | Category | Deep page | Dark (states / site colors / over / see-through) | Light (same) | Notes |
|---|---|---|---|---|---|
| f-toast-home | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |  |
| f-toast-checkout | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-toast-local | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-grubhub | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no menu |
| f-order-online | forms | — | wall | wall | bot wall / error 404 |
| f-chownow | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no menu |
| f-square-online | forms | — | 0 / 2 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-olo | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no menu |
| f-opentable | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | goto: page.goto: net::ERR_HTTP2_PROTOCOL_ERROR at https://www.opentable.com/; no |
| f-resy | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field |
| f-github-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-github-signup | forms | — | wall | wall | bot wall / error 403 |
| f-ms-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-linkedin-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-netflix-login | forms | — | wall | wall | bot wall / error 200 |
| f-dropbox-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-discord-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-pinterest-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-atlassian-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-paypal-login | forms | — | wall | wall | bot wall / error 403 |
| f-wiki-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-amazon-signin | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-instagram-login | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-mozilla-news | forms | — | 0 / 2 / 0 / 0 | 0 / 1 / 0 / 0 | no search field; no menu |
| f-npr-news | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field |
| f-hubspot-contact | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-typeform | forms | — | wall | wall | bot wall / error 404 |
| f-united | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | goto: page.goto: net::ERR_HTTP2_PROTOCOL_ERROR at https://www.united.com/en/us;  |
| f-aa | forms | — | wall | wall | bot wall / error 403 |
| f-alaska | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |  |
| f-jetblue | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no menu |
| f-hotels | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | goto: page.goto: net::ERR_HTTP2_PROTOCOL_ERROR at https://www.hotels.com/; no se |
| f-marriott | forms | — | wall | wall | bot wall / error 403 |
| f-hilton | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | goto: page.goto: Timeout 30000ms exceeded.; no search field; no menu |
| f-hyatt | forms | — | wall | wall | bot wall / error 403 |
| f-enterprise | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field |
| f-hertz | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-amtrak | forms | — | 0 / 0 / 0 / 0 | 1 / 0 / 0 / 0 |  |
| f-vrbo | forms | — | wall | wall | bot wall / error 429 |
| f-redfin | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |  |
| f-apartments | forms | — | wall | wall | bot wall / error 403 |
| f-starbucks-stores | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |  |
| f-mcd-locator | forms | — | wall | wall | bot wall / error 403 |
| f-walgreens-stores | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |  |
| f-cvs-stores | forms | — | wall | wall | bot wall / error 403 |
| f-ikea-stores | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |  |
| f-usps-track | forms | — | wall | wall | bot wall / error 403 |
| f-ups-track | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | goto: page.goto: Download is starting; no search field; no menu |
| f-etsy-cart | forms | — | wall | wall | bot wall / error 403 |
| f-target-cart | forms | — | 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| f-bestbuy-cart | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | goto: page.goto: Timeout 30000ms exceeded.; no search field |
| f-amazon-cart | forms | — | 0 / 0 / 0 / 0 | wall | no menu |
| f-shopify-checkout | forms | — | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field |
| t-reddit-thread | threads | — | wall | wall | bot wall / error 200 |
| t-reddit-permalink | threads | — | wall | wall | bot wall / error 200 |
| t-reddit-askreddit | threads | — | wall | wall | bot wall / error 200 |
| t-reddit-iphone | threads | — | wall | wall | bot wall / error 200 |
| t-lobsters | threads | lobste.rs/s/ptiq4n/i_want_write_good_documentation_how_do_i | 0 / 0 / 0 / 0 | 1 / 0 / 0 / 0 | no search field; no menu |
| t-slashdot | threads | tech.slashdot.org/story/26/12/11/1720238/bill-gates-says-cyb | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| t-metafilter | threads | www.metafilter.com/215580/Heiress-Sparks-Renewed-Interest-in | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no menu |
| t-tildes | threads | tildes.net/~games/1xfk/what_games_have_you_been_playing_and_ | 1 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field; no menu |
| t-dev-to | threads | dev.to/thethirdcup/whats-your-chinese-zodiac-animal-join-the | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no search field |
| t-guardian-comments | threads | www.theguardian.com/commentisfree/2026/dec/22/the-best-year- | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 | no menu |

## Phone check after Session 20 — Dec 16 result
**Passed on the phone:** AMZ-9, AMZ-8, SCR-2 and the scrolling half of PERF-1. "Looks good, didn't really notice any issues." New (screenshot in ~/Downloads, IMG_0972):
- **SEL-1** (IMG_0972, "Can't drag this"): selection handles in Google's AI Mode composer can't be dragged. **Same with theming off: not Aura's, closed.**
- **Type-4:** the first few words typed lag a little before typing settles (Google's AI chat, milder on Reddit). **Also with theming off**, so not a specific Aura issue; folded into PERF-2.
- **Load-7** new: a very slight loading delay with theming on that isn't there with theming off (Amazon). The user may accept some cost from injecting, but wants it as small as it can be.
- **Asked for (Dec 16):** keep the planned sweep, and add a general performance pass (PERF-2) on top: themes should feel smoother. Load, scroll and typing measured against theming off. No specific input-lag bug.

## Phone check after Session 20 (one build; your dark presets as named; theming off where it says so)
1. **Amazon home deal badges (AMZ-9).** amazon.com signed out, the navy preset (the one from IMG_0957), scroll to "Save on Amazon Devices" or any deal row. Passes: "41% off" is a red badge with white text and "Limited time deal" is a readable red on the page. Also check one deal row on the brown preset.
2. **"More like this" pill (AMZ-8).** amazon.com search "baseball cap" (grid), brown preset. Wait for a pill on a photo to expand, then scroll to the very bottom until the next cards load and wait for one of their pills to expand. Passes: every pill is a dark themed pill (not white, not see-through over the photo) with a readable label, collapsed and expanded, in the first cards and in the loaded ones.
3. **Cards loaded at the bottom (SCR-2).** Same search: scroll to the very bottom, stop, and watch the next cards arrive. Passes: their text appears already themed: no dark Amazon text, gray lines or Amazon green on the themed cards, not even briefly. The struck "List: $…" prices read too.
4. **Smoothness (PERF-1).** Amazon search and the Reddit feed (view only): scroll at a normal pace for a few screens, then flick. Compare with theming off for the same site (Disabled in the app). Passes: no stutter you can tell apart from theming off. If you can still feel a difference, say where (during a flick, right after load, after the flick stops).
5. **Things these fixes touched (quick look).** Amazon search results right after a scroll stops: text on screen themed (the pass now waits while you scroll). Any site with colored status text (Amazon's "Only 2 left", green delivery lines): readable, hue kept. Product photos on Amazon home and search: not darkened.
6. **Still carried:** OASIS (OAS-1), Mastodon (CSP-1), and the Session 19 list.

## Phone check after Session 21 — Dec 17 result
**Passed on the phone:** Load-7 and the PERF-1 recheck (no difference the user could point to), Type-4, and the spot check on cnn.com, airbnb.com, bsky.app (light), store.steampowered.com, rottentomatoes.com and npr.org. "Overall pretty good, close to App Store ready." Failing or new (screenshots in ~/Downloads, IMG_0976–0982, a dark preset): SM-1 and SEE-1 (**blockers**: "we cannot have any smudged text or see-through elements"), TB-1, FAN-1, SOFI-1, AMZ-10, and PERF-3 on nfl.com (noticeably slower than plain Safari, still usable). Details in RELEASE_PLAN "Plan after the Dec 17 phone check".

## Phone check after Session 21 (one build of `Session 21` / 21a; your dark presets as named; theming off where it says so)
The engine changes in this build are performance only (S21a). The sweep's theming findings (SWP-1 to SWP-8) are S22's fixes; the spot check below tells me which of them you see on the phone and how bad they look.

1. **Loading (Load-7).** amazon.com home, then a search, cold (close the tab first), theming on, then the same with theming off (Disabled). Passes: you can't tell the two apart, or the gap is smaller than on Dec 16. If you still see it, say when: before anything shows, while the page fills in, or right after.
2. **Smoothness (PERF-1 recheck).** Amazon search and the Reddit feed: scroll at a normal pace, then flick, right after the page loads and again 10 s later. Compare with theming off. Passes: no stutter you can tell apart from theming off.
3. **Typing (Type-4).** google.com AI Mode composer and a reddit.com comment box (view only: don't post): tap and type the first few words right away, theming on and then off. Passes: the first letters lag the same with theming on as off (some lag with both is the site's, Dec 16).
4. **Spot check, 10 sites** (the sweep's worst for theming or smoothness; view only, dark preset unless it says so). For each: is it fine, or does it show the finding?
   - **cnn.com:** the ☰ icon top left is visible (SWP-2), and scrolling the home page right after load is smooth (PERF-3).
   - **airbnb.com:** tap the search pill: the "Where?" panel is dark with readable text, not white with white text (SWP-4); no white boxes on the home page cards (SWP-3).
   - **music.apple.com:** open the menu: it covers the page with its own fill, no menu text over the page's heading (SWP-1).
   - **sofi.com:** open the menu: same, no menu text over the photo (SWP-1).
   - **minecraft.fandom.com:** the top bar ("Minecraft Wiki") and the menu's items read on the dark theme (SWP-4).
   - **bsky.app, light preset:** like counts, selected tabs and buttons keep their colors (SWP-8).
   - **store.steampowered.com:** the top of the page looks the same as with theming off; nothing sits above the header (SWP-7).
   - **nfl.com:** load, then scroll right away: smooth like theming off? (PERF-3; my worst scroll measurement.)
   - **rottentomatoes.com:** does the page freeze for a moment while loading, theming on vs off? (PERF-3)
   - **npr.org:** scroll right after load: smooth like theming off? (PERF-3)
5. **Still carried:** OASIS (OAS-1), Mastodon (CSP-1), and the Session 19 list.

## Phone check after Session 24b (one build of the S24b working tree; re-select Dark Mode first)
- **Dec 25:** done quickly, all sites; no issues seen. Walmart's search button still has no shape ("not that bad"); the class goes to S25.
**First, re-select Dark Mode** in the app: a saved theme keeps its old colors until it's tapped again. (In IMG_1069–1071 titles were a saturated blue, close to the old Dark Mode link #0A84FF; Dark Mode's link is now #99C3FF.)
1. **Google with its own dark theme off (G-12, G-13).** google.com/search?q=agave; at the bottom of the results set "Dark theme: off" (the page sends its light CSS). On **Dark Mode**, then **High contrast dark**, then **one colored dark preset** (e.g. Purple):
   - Between results: faint gray lines, like IMG_1074, no bright white double lines. Same above and below the location row, and between "People also ask" rows.
   - Each result: the title in the preset's link color (Dark Mode light blue, High contrast yellow), the site name in the text color, the URL and snippet a step dimmer but easy to read. One link color per result, never a blue title next to a yellow site name.
   - Open one result, come back: its title is in the visited color (Dark Mode purple, High contrast pink).
   - The search box at the top shows as a pill (a gray shape), and the active "All" tab has a visible underline.
   - People also ask, People also search for (chips keep their pill shape), the footer.
2. **Then Google's dark theme on** ("Dark theme: on", or device default): the same list; it should look the same as before S24b, the pill still a gray pill.
3. **Light Mode** with Google's theme off, then on: white page, dark text, blue titles; the search pill shows; with Google's theme on, no black lines around results.
4. **The UC Davis article (UCD-1).** From those results, "Agave: The New Drought-Tolerant California Crop?" (ucdavis.edu), Dark Mode: scroll slowly. The gold bar under the header grows to the right as with Aura off; no dark band, and no line of text is cut.
5. **Loading with Google's dark theme off (G-15).** Open google.com/search?q=agave fresh and start scrolling right away: results should already look themed as they come in (it may still take a moment on the very first screen). Tell me if anything flips from unthemed to themed while you watch.
6. **"Show more" (G-14).** google.com/search?q=aura on Blush, Slate and a dark preset; reload each a few times: never a band of another shade behind the pill.
7. **Wikipedia (W-6).** An article while the fundraising banner shows: close it; the "You can donate at any time from this menu." note has a solid card (it fades after 5 s).
8. **Tab switches (G-17).** On Blush (Google's dark theme on), a search with an AI Overview: Images, then All; Videos, then All; a few times. The Overview should be themed as it appears (at most a brief moment of white text). Then scroll right away.
9. **The search pill on light presets (G-16).** Blush and Light Mode, Google's dark theme on, then off: the search box is lighter than the page, with a soft shadow.
10. **Then the rest of the S24 list below.**

## Phone check after Session 24 (one build of the S24 working tree; Dark Mode and Light Mode re-selected first; theming off where it says so)
**First, re-select Dark Mode** in the app (and Light Mode when it says so): a saved theme keeps the old colors until it's tapped again.
- **BL-3 first.** order.burgerlounge.com, dark preset: add one item, open the cart. The "Checkout $…" pill is orange with a dark label; the "+" and "Add items" outlines show. Tap and hold Checkout (don't release onto checkout if you'd rather not): it darkens, it doesn't vanish. Then the light preset. Then one other Toast restaurant's cart.
- **Other buttons that had lost their fill:** duolingo.com "GET STARTED" (green, dark label), amazon.com home "Sign in securely" (yellow), lichess.org pool tiles on the light preset (a gray tile, not bare text). Also tell me any button that shows only as text.
- **Theme side by side:** iPhone in dark mode, Google in Safari with Aura off for google.com (or Disabled for the site): a results page. Then Wikipedia under Dark Mode. Background, text, links (light blue; visited purple) and gray secondary text should look like the same system. Same with the iPhone in light mode and Light Mode (white page, dark-blue links). The harness sheet is `tools/harness/out/sidebyside/sidebyside.html` (Google's sign-in page, since Search walls the harness).
- **Browse the presets:** the new NEUTRALS section and the new presets in every section; search ("mint", "contrast"); favorite one. Theme Selection and Website Settings show the same list; a site set to a new preset keeps it.
- **Focus Filter:** in iOS Settings → Focus, add the Aura filter with a new preset (e.g. Night Sky), turn the Focus on, open a site: the new preset applies. Then Dark Mode through the filter: links are light blue, visited purple.
- **Known, not fixed (tell me how bad they look):** white or black pill buttons inside a colored header or search box can show as plain text (walmart.com and bestbuy.com search buttons, booking.com search fields, wellsfargo.com "Sign On"); OneTrust's red "Accept Cookies" label on Light Mode is a bit dark.
- **Then the unfinished S23 list below.**
- **Dec 24 (partial):** most sites fine; Google with its own dark theme off failed (G-12, G-13), and UCD-1 is new. Not yet done: the rest of this list.

## Phone check after Session 23 (one build of `Session 23`; your dark presets as named, the light preset where it says so; theming off where it says so). Moved Dec 22: S22's check was only partly done, so it runs after S23 with S23's items first
**S23 items first:**
- **order.burgerlounge.com checkout** (BL-1, BL-2; the harness never had a cart, so this is the first real test of the checkout page itself):
  - Tap each Contact field (first name, last name, phone, email) and type a few letters.
  - Passes: the field stays the theme's color from the first frame, your text reads, and the floating label moves up without a white box behind it.
  - When the keyboard is up, there's no white strip between the form and the keyboard. Scroll a little with the keyboard up and look again.
  - Then do the same on the restaurant's sign-in sheet (tap only, don't sign in), one other Toast restaurant's ordering page, and one sign-up form, such as github.com/signup (tap and type, don't submit).
- **Reddit threads** (RD-2, R-6, signed in):
  - r/DatingProfileHelp and two other communities with strong colors. Open a thread with nested replies and a highlighted comment (open one from a notification or a "Continue this thread" link), and scroll through.
  - Passes: no maroon or other community-colored column, bar or header, and no small dark boxes where reply lines curve (⊕ / ⊖). Avatars and the orange "Open App" / join buttons keep their colors.
  - Then the light preset on the same thread.
- **Fields on other sites (BL-1's family):** in each one, tap the search or email field and type a few letters (don't submit):
  - wellsfargo.com: the email sign-up field's text is readable.
  - costco.com: the email field's floating label doesn't turn white.
  - metafilter.com: in the search box, white text isn't on a light-blue box.
  - mastodon.social, light preset: in the search field, the text is dark and readable.
- **Hover / tap states (the gate's biggest group, 164 flags; second pass Dec 23: Aura's text colors are now rules the pressed state can beat):** tap and hold, then release, on a few buttons that link elsewhere and come back. Passes: no button turns light under white text, or dark under black text, while pressed. Do this on:
  - discord.com: the "Download" buttons.
  - zoom.com: "Sign up free".
  - cnet.com: "See at …" buttons.
  - investor.vanguard.com: the header buttons.
  - dmv.ca.gov: the blue buttons (light preset too). While pressed, they show the site's mint with dark-blue text, not white on mint.
  - target.com: a store or ZIP link in the header and the "Order details" style accordion buttons (light preset too).
  - wikihow.com: the yellow buttons (dark preset).
  - nike.com and twitch.tv, light preset: buttons that are link blue at rest aren't link blue on gray while pressed.
- **lichess.org:** the blue "Register" button's label reads at rest (black on the blue, dark preset). The light preset's buttons don't turn dark under black text while pressed.
- **Borders (second pass):**
  - census.gov: the line under the header is a faint theme line on both presets, not a bright light-gray stripe on the dark one.
  - On a light-preset site with cards (ulta.com search results), card and section lines are faint gray, not cream or tinted.
- **apnews.com:** any article with a photo carousel: the "Read More" on a caption reads on the dark preset, and no caption text shows under it. On the home page, scroll down: the black header doesn't become a mid-gray band.
- **squareup.com/us/en/online-ordering:** the ☰ in the header is visible on the dark preset. It should take a second or two after load (it took 7–20 s before): say how long.

**Then S22's list (unchanged):**
The blockers first. Any smudged text or see-through layer anywhere is a fail: tell me the site and what was opened.

1. **The 7 Dec 17 screenshot cases** (IMG_0976–0982), same sites and presets:
   - **nextchessmove.com and minecraft.fandom.com** with a bottom ad showing (view only; don't close it): Safari's bottom toolbar stays the theme color, with or without the ad (TB-1; IMG_0976, 0977, 0981).
   - **music.apple.com ☰** (IMG_0978): the open menu has its own solid fill, with no page text or images between its items (SEE-1).
   - **music.apple.com editorial cards under "New"** (IMG_0979): each eyebrow and title shows once; no blue copy over it (SM-1).
   - **sofi.com home** (IMG_0980): the hero's turquoise covers all of its disclaimer text, as with theming off (SOFI-1).
   - **minecraft.fandom.com** (IMG_0981): "Minecraft Wiki" in the top bar reads; no article text shows around the bottom "Utility / Just for You / Popular Pages" bar (FAN-1).
   - **amctheatres.com showtimes** (IMG_0982): every filter label shows once (SM-1).
2. **Apple Music menu, again on the light preset:** open ☰, scroll inside it. Passes: solid, readable, nothing from the page behind.
3. **AMC filters:** open each filter dropdown and pick nothing (view only). Passes: no doubled labels, open or closed.
4. **Fandom toolbar:** minecraft.fandom.com, scroll down and back up. Passes: the top bar and the bottom bar stay themed and readable the whole way.
5. **Amazon new cards (AMZ-10):** amazon.com search, scroll to the bottom and watch the next cards arrive, then flick through them. Passes: no dark-text flash on the new cards, not even briefly.
6. **Heavy sites vs theming off:** nfl.com, cnn.com and rottentomatoes.com. Load, then scroll right away and again 10 s later, theming on and then off (Disabled). Passes: nfl.com feels like plain Safari; the other two no worse than with theming off. On cnn.com, say if a stutter shows a few seconds after load.
7. **10 sites that changed most in the rerun** (dark preset unless it says so; open ☰ where there is one):
   - **zoom.com:** open ☰. The drawer is solid from its first frame, with no page text under the menu items.
   - **stanford.edu:** scroll down to the pull quote and past it. The news cards slide over the quote with their own fill; no quote text shows through the cards.
   - **pluto.tv:** the mini-player bar and the footer don't draw over each other.
   - **store.steampowered.com:** the top of the page looks as it does with theming off.
   - **tumblr.com:** the fixed header is solid.
   - **bsky.app, light preset:** like counts, tabs and buttons keep their colors.
   - **cnbc.com:** small gray labels (times, bylines) read on the dark theme.
   - **kayak.com:** if a cookie card shows, it's solid and readable (don't accept or dismiss it).
   - **time.com:** open ☰. Solid, readable menu.
   - **airbnb.com:** home page cards and the search pill read; small gray text is readable.
8. **Still carried:** OASIS (OAS-1), Mastodon (CSP-1), and the Session 19 list.
