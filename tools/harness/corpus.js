#!/usr/bin/env node
// Live corpus (Session 17): ~100 public sites by category, each driven
// through the states users reach (load, scroll, search + 3 letters, the
// first select / combobox / date field, the ☰ menu, the first accordion or
// carousel, any popup that shows on its own), with every detector run in
// every state. Phone-shaped: iPhone 15 Pro, dark scheme, P3, Safari's
// computed style emulated, Aura's content-blocker lists emulated (block
// rules aborted, hiding rules injected). View only: nothing is submitted,
// no site popup is accepted or dismissed, no sign-in.
//
//   node corpus.js --run none,s16=<Resources dir>:dark,new=<dir>:dark,new:light
//                  [--sites id,id] [--cats games,news] [--workers 3] [--out dir]
//   node corpus.js --table <out dir>      the triage table of a run
'use strict';

const fs = require('fs');
const path = require('path');
const pw = require('playwright');

const HERE = __dirname;
const REPO = path.resolve(HERE, '../..');
const RES = path.join(REPO, 'ios/TintExtension Extension/Resources');

// search / select / menu / more: optional selectors; generic ones are tried
// after them. A site that walls a headless browser is noted, not fought.
const CORPUS = [
    // News
    { id: 'nytimes', cat: 'news', url: 'https://www.nytimes.com/' },
    { id: 'bbc', cat: 'news', url: 'https://www.bbc.com/news' },
    { id: 'guardian', cat: 'news', url: 'https://www.theguardian.com/us' },
    { id: 'cnn', cat: 'news', url: 'https://www.cnn.com/' },
    { id: 'apnews', cat: 'news', url: 'https://apnews.com/' },
    { id: 'npr', cat: 'news', url: 'https://www.npr.org/' },
    { id: 'nbcnews', cat: 'news', url: 'https://www.nbcnews.com/' },
    { id: 'aljazeera', cat: 'news', url: 'https://www.aljazeera.com/' },
    { id: 'washpost', cat: 'news', url: 'https://www.washingtonpost.com/' },
    // Shopping
    { id: 'amazon', cat: 'shopping', url: 'https://www.amazon.com/', search: ['#nav-search-keywords', 'input[name="k"]'] },
    { id: 'target', cat: 'shopping', url: 'https://www.target.com/' },
    { id: 'bestbuy', cat: 'shopping', url: 'https://www.bestbuy.com/' },
    { id: 'ebay', cat: 'shopping', url: 'https://www.ebay.com/' },
    { id: 'etsy', cat: 'shopping', url: 'https://www.etsy.com/' },
    { id: 'ikea', cat: 'shopping', url: 'https://www.ikea.com/us/en/' },
    { id: 'homedepot', cat: 'shopping', url: 'https://www.homedepot.com/' },
    { id: 'costco', cat: 'shopping', url: 'https://www.costco.com/' },
    { id: 'zara', cat: 'shopping', url: 'https://www.zara.com/us/' },
    { id: 'walmart', cat: 'shopping', url: 'https://www.walmart.com/' },
    // Search
    { id: 'bing', cat: 'search', url: 'https://www.bing.com/search?q=weather+tomorrow' },
    { id: 'duckduckgo', cat: 'search', url: 'https://duckduckgo.com/?q=weather+tomorrow' },
    { id: 'yahoo', cat: 'search', url: 'https://search.yahoo.com/search?p=weather+tomorrow' },
    { id: 'ecosia', cat: 'search', url: 'https://www.ecosia.org/search?q=weather+tomorrow' },
    // Social
    { id: 'reddit', cat: 'social', url: 'https://www.reddit.com/r/iphone/' },
    { id: 'tumblr', cat: 'social', url: 'https://www.tumblr.com/explore/trending' },
    { id: 'mastodon', cat: 'social', url: 'https://mastodon.social/explore' },
    { id: 'bluesky', cat: 'social', url: 'https://bsky.app/' },
    { id: 'quora', cat: 'social', url: 'https://www.quora.com/' },
    // Video
    { id: 'youtube', cat: 'video', url: 'https://m.youtube.com/' },
    { id: 'vimeo', cat: 'video', url: 'https://vimeo.com/watch' },
    { id: 'twitch', cat: 'video', url: 'https://m.twitch.tv/' },
    { id: 'dailymotion', cat: 'video', url: 'https://www.dailymotion.com/us' },
    // Games and puzzles
    { id: 'wordle', cat: 'games', url: 'https://www.nytimes.com/games/wordle/index.html' },
    { id: 'connections', cat: 'games', url: 'https://www.nytimes.com/games/connections' },
    { id: 'spellingbee', cat: 'games', url: 'https://www.nytimes.com/puzzles/spelling-bee' },
    { id: 'minicrossword', cat: 'games', url: 'https://www.nytimes.com/crosswords/game/mini' },
    { id: 'lichess', cat: 'games', url: 'https://lichess.org/' },
    { id: 'chesscom', cat: 'games', url: 'https://www.chess.com/play/computer' },
    { id: 'sudoku', cat: 'games', url: 'https://sudoku.com/' },
    { id: 'play2048', cat: 'games', url: 'https://play2048.co/' },
    { id: 'worldle', cat: 'games', url: 'https://worldle.teuteuf.fr/' },
    // Education
    { id: 'rmp', cat: 'education', url: 'https://www.ratemyprofessors.com/', search: ['input[placeholder="Your school"]'] },
    { id: 'ucdavis', cat: 'education', url: 'https://www.ucdavis.edu/' },
    { id: 'mit', cat: 'education', url: 'https://www.mit.edu/' },
    { id: 'harvard', cat: 'education', url: 'https://www.harvard.edu/' },
    { id: 'canvaslogin', cat: 'education', url: 'https://canvas.instructure.com/login/canvas' },
    { id: 'khan', cat: 'education', url: 'https://www.khanacademy.org/' },
    { id: 'coursera', cat: 'education', url: 'https://www.coursera.org/' },
    { id: 'quizlet', cat: 'education', url: 'https://quizlet.com/' },
    { id: 'duolingo', cat: 'education', url: 'https://www.duolingo.com/' },
    // Government
    { id: 'usagov', cat: 'government', url: 'https://www.usa.gov/' },
    { id: 'irs', cat: 'government', url: 'https://www.irs.gov/' },
    { id: 'ssa', cat: 'government', url: 'https://www.ssa.gov/' },
    { id: 'cadmv', cat: 'government', url: 'https://www.dmv.ca.gov/portal/' },
    { id: 'cdc', cat: 'government', url: 'https://www.cdc.gov/' },
    { id: 'weathergov', cat: 'government', url: 'https://www.weather.gov/' },
    { id: 'govuk', cat: 'government', url: 'https://www.gov.uk/' },
    // Banking and insurance (landing pages only)
    { id: 'chase', cat: 'banking', url: 'https://www.chase.com/' },
    { id: 'bofa', cat: 'banking', url: 'https://www.bankofamerica.com/' },
    { id: 'wellsfargo', cat: 'banking', url: 'https://www.wellsfargo.com/' },
    { id: 'capitalone', cat: 'banking', url: 'https://www.capitalone.com/' },
    { id: 'geico', cat: 'banking', url: 'https://www.geico.com/' },
    { id: 'progressive', cat: 'banking', url: 'https://www.progressive.com/' },
    { id: 'statefarm', cat: 'banking', url: 'https://www.statefarm.com/' },
    { id: 'paypal', cat: 'banking', url: 'https://www.paypal.com/us/home' },
    // Travel
    { id: 'airbnb', cat: 'travel', url: 'https://www.airbnb.com/' },
    { id: 'booking', cat: 'travel', url: 'https://www.booking.com/' },
    { id: 'expedia', cat: 'travel', url: 'https://www.expedia.com/' },
    { id: 'kayak', cat: 'travel', url: 'https://www.kayak.com/' },
    { id: 'delta', cat: 'travel', url: 'https://www.delta.com/' },
    { id: 'southwest', cat: 'travel', url: 'https://www.southwest.com/' },
    { id: 'tripadvisor', cat: 'travel', url: 'https://www.tripadvisor.com/' },
    // Food and recipes
    { id: 'allrecipes', cat: 'food', url: 'https://www.allrecipes.com/' },
    { id: 'seriouseats', cat: 'food', url: 'https://www.seriouseats.com/' },
    { id: 'foodnetwork', cat: 'food', url: 'https://www.foodnetwork.com/' },
    { id: 'doordash', cat: 'food', url: 'https://www.doordash.com/' },
    { id: 'ubereats', cat: 'food', url: 'https://www.ubereats.com/' },
    { id: 'yelp', cat: 'food', url: 'https://www.yelp.com/' },
    { id: 'starbucks', cat: 'food', url: 'https://www.starbucks.com/menu' },
    // Docs and wikis
    { id: 'wikipedia', cat: 'docs', url: 'https://en.m.wikipedia.org/wiki/Moon' },
    { id: 'mdn', cat: 'docs', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/color' },
    { id: 'pythondocs', cat: 'docs', url: 'https://docs.python.org/3/library/functions.html' },
    { id: 'github', cat: 'docs', url: 'https://github.com/microsoft/vscode' },
    { id: 'stackoverflow', cat: 'docs', url: 'https://stackoverflow.com/questions' },
    { id: 'fandom', cat: 'docs', url: 'https://minecraft.fandom.com/wiki/Minecraft_Wiki' },
    { id: 'wikihow', cat: 'docs', url: 'https://www.wikihow.com/Main-Page' },
    { id: 'britannica', cat: 'docs', url: 'https://www.britannica.com/' },
    // Forums
    { id: 'hackernews', cat: 'forums', url: 'https://news.ycombinator.com/' },
    { id: 'superuser', cat: 'forums', url: 'https://superuser.com/questions' },
    { id: 'discourse', cat: 'forums', url: 'https://meta.discourse.org/' },
    { id: 'gamefaqs', cat: 'forums', url: 'https://gamefaqs.gamespot.com/' },
    { id: 'lemmy', cat: 'forums', url: 'https://lemmy.world/' },
    // Web apps with a public demo
    { id: 'excalidraw', cat: 'apps', url: 'https://excalidraw.com/' },
    { id: 'codepen', cat: 'apps', url: 'https://codepen.io/trending' },
    { id: 'todomvc', cat: 'apps', url: 'https://todomvc.com/examples/react/dist/' },
    { id: 'fullcalendar', cat: 'apps', url: 'https://fullcalendar.io/demos' },
    { id: 'reactselect', cat: 'apps', url: 'https://react-select.com/home' },
    { id: 'muiautocomplete', cat: 'apps', url: 'https://mui.com/material-ui/react-autocomplete/' },
    { id: 'shadcn', cat: 'apps', url: 'https://ui.shadcn.com/' },
    { id: 'flatpickr', cat: 'apps', url: 'https://flatpickr.js.org/examples/' },
    // Heavy cookie / consent flows
    { id: 'theverge', cat: 'consent', url: 'https://www.theverge.com/' },
    { id: 'cnet', cat: 'consent', url: 'https://www.cnet.com/' },
    { id: 'weathercom', cat: 'consent', url: 'https://weather.com/' },
    { id: 'buzzfeed', cat: 'consent', url: 'https://www.buzzfeed.com/' },
    { id: 'dailymail', cat: 'consent', url: 'https://www.dailymail.co.uk/home/index.html' },
    { id: 'spiegel', cat: 'consent', url: 'https://www.spiegel.de/' },
    { id: 'lemonde', cat: 'consent', url: 'https://www.lemonde.fr/' },
    { id: 'independent', cat: 'consent', url: 'https://www.independent.co.uk/' },
    { id: 'elpais', cat: 'consent', url: 'https://elpais.com/' },
];

const GENERIC = {
    search: ['input[type="search"]', 'input[name="q"]', 'input[aria-label*="earch" i]', 'input[placeholder*="earch" i]', '[role="searchbox"]', 'input[role="combobox"]'],
    searchOpen: ['button[aria-label*="earch" i]', 'a[aria-label*="earch" i]', '[data-testid*="search" i] button'],
    select: ['select', '[role="combobox"]:not(input[type="search"])', 'input[type="date"]', '[aria-haspopup="listbox"]', '[class*="datepicker" i] input', '[class*="select__control"]'],
    menu: ['button[aria-label*="menu" i]', 'button[aria-label*="navigation" i]', '[class*="hamburger" i]', 'button[class*="menu-toggle" i]', '[aria-controls*="menu" i]', '[aria-label*="Open menu" i]'],
    more: ['details > summary', 'button[aria-expanded="false"]:not([aria-label*="menu" i])', 'button[aria-label*="next" i]', '[class*="accordion" i] button'],
};

// ---- the content blocker, emulated ----------------------------------------

function blockerRules() {
    const dir = path.join(REPO, 'ios/ContentBlockerExtension');
    const block = [];
    const hide = [];
    for (const f of ['ads', 'trackers', 'annoyances']) {
        const rules = JSON.parse(fs.readFileSync(path.join(dir, `blocklist-${f}.json`), 'utf8'));
        for (const r of rules) {
            let re;
            try { re = new RegExp(r.trigger['url-filter']); } catch (e) { continue; }
            const t = { re, third: (r.trigger['load-type'] || []).includes('third-party'), ifDomain: r.trigger['if-domain'], unlessDomain: r.trigger['unless-domain'] };
            if (r.action.type === 'block') block.push(t);
            else if (r.action.type === 'css-display-none') hide.push(Object.assign(t, { selector: r.action.selector }));
        }
    }
    return { block, hide };
}
function domainMatch(host, list) {
    return (list || []).some(d => { const x = d.replace(/^\*/, ''); return host === x || host.endsWith('.' + x.replace(/^\./, '')) || host.endsWith(x); });
}
function ruleApplies(t, url, pageHost) {
    if (!t.re.test(url)) return false;
    if (t.ifDomain && !domainMatch(pageHost, t.ifDomain)) return false;
    if (t.unlessDomain && domainMatch(pageHost, t.unlessDomain)) return false;
    if (t.third) { try { if (new URL(url).hostname.endsWith(pageHost.replace(/^www\./, ''))) return false; } catch (e) {} }
    return true;
}

// ---- in-page detectors ----------------------------------------------------

// Meaning fills (WD-1's class): small boxes whose own fill, with Aura's
// sheets off, is colored or differs from a same-class peer in another
// state, and that show no such fill with Aura on.
function meaningLostInPage() {
    const vh = innerHeight, vw = innerWidth;
    const rgb = s => { const m = String(s).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const chroma = c => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    const sat = c => { const mx = Math.max(c.r, c.g, c.b) / 255, mn = Math.min(c.r, c.g, c.b) / 255, l = (mx + mn) / 2, d = mx - mn; return d ? d / (1 - Math.abs(2 * l - 1)) : 0; };
    const colored = c => c && c.a >= 0.5 && chroma(c) >= 20 && sat(c) >= 0.2;
    const STATE = /^(aria-(selected|checked|current|pressed|expanded|disabled)|data-[\w-]*(state|status|level|rank|selected|active|current|checked|variant|tone|kind|intent|color|type)|hidden)$/;
    const sig = el => (typeof el.className === 'string' ? el.className : '') + Array.from(el.attributes).filter(a => STATE.test(a.name)).map(a => a.name + '=' + a.value).join('|');
    const els = Array.from(document.querySelectorAll('div, li, td, th, a, span, section, article, figure, ul, ol, tr')).filter(el => {
        const w = el.offsetWidth, h = el.offsetHeight;
        if (!(w >= 4 && h >= 4) || Math.min(w, h) > 120 || w * h > 25000) return false;
        // A bar across the screen (a nav, a header shadow) isn't a meaning box.
        if (w >= vw * 0.85 && h > 12) return false;
        const r = el.getBoundingClientRect();
        return r.bottom > 0 && r.top < vh * 1.5 && r.right > 0 && r.left < vw;
    }).slice(0, 1500);
    const shown = els.map(el => rgb(getComputedStyle(el).backgroundColor));
    const sheets = Array.from(document.querySelectorAll('style[id^="aura"], style[data-aura], #aura-core-engine, #aura-pseudo-overrides')).map(s => s.sheet).filter(Boolean);
    const keep = Array.from(document.querySelectorAll('[data-aura-keep]'));
    // What each box sits on (the nearest ancestor with an opaque fill),
    // as authored and as shown (Session 18: a neutral fill is compared
    // with what it sat on, not with "transparent").
    const under = el => { for (let n = el.parentElement; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c && c.a >= 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
    const shownUnder = els.map(under);
    let authored, authoredUnder;
    try {
        sheets.forEach(s => { s.disabled = true; });
        authored = els.map(el => rgb(getComputedStyle(el).backgroundColor));
        authoredUnder = els.map(under);
    } finally {
        sheets.forEach(s => { s.disabled = false; });
    }
    const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const Lstar = c => { const y = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b); return y <= 216 / 24389 ? y * 24389 / 27 : 116 * Math.cbrt(y) - 16; };
    const near = (a, b) => !!a && !!b && Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b)) <= 3;
    const visible = (c, u) => !!c && c.a >= 0.5 && !near(c, u);
    const firstClass = el => (typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '') || '';
    const groups = new Map();
    els.forEach((el, i) => { const k = el.tagName + '.' + firstClass(el) + (firstClass(el) ? '' : '@' + (el.parentElement ? Array.from(el.parentElement.parentElement ? el.parentElement.parentElement.children : []).indexOf(el.parentElement) : 0)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); });
    const items = [];
    let checked = 0;
    els.forEach((el, i) => {
        const a = authored[i];
        if (!a || a.a < 0.5) return;
        const k = el.tagName + '.' + firstClass(el) + (firstClass(el) ? '' : '@' + (el.parentElement ? Array.from(el.parentElement.parentElement ? el.parentElement.parentElement.children : []).indexOf(el.parentElement) : 0));
        const peers = groups.get(k) || [];
        const key = c => c && c.a >= 0.5 ? c.r + ',' + c.g + ',' + c.b : 'none';
        const SC = /(^|[-_])(is|has)[-_]|active|selected|current|checked|disabled|--|__?(on|off)$/i;
        const base = e => (typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(t => t && !SC.test(t)).sort().join(' ') : '');
        const distinct = !!firstClass(el) && peers.some(j => j !== i && base(els[j]) === base(el) && key(authored[j]) !== key(a) && sig(els[j]) !== sig(el));
        if (!colored(a) && !distinct) return;
        // Theme first: a neutral state fill that sat on its surface's own
        // color showed nothing on the site either.
        if (!colored(a) && Math.abs(Lstar(a) - Lstar(authoredUnder[i])) < 3) return;
        checked++;
        const s = shown[i];
        // A neutral fill turned into a theme shade is not a loss; one that
        // now blends into what it sits on is.
        const lost = colored(a) ? (!s || s.a < 0.5 || !colored(s)) : !visible(s, shownUnder[i]);
        if (lost) items.push(window.__AH.describeNode(el) + ' ' + key(a) + ' -> ' + key(s));
    });
    // States collapsed (Session 18): two states of one component (same
    // base classes, different state) that differed as authored, as fill
    // or as fill vs nothing, now show the same.
    const shownAs = i => (shown[i] && shown[i].a >= 0.5) ? shown[i] : shownUnder[i];
    const authoredAs = i => (authored[i] && authored[i].a >= 0.5) ? authored[i] : authoredUnder[i];
    const collapsed = [];
    groups.forEach(idx => {
        const reps = new Map();
        idx.forEach(i => { const k = sig(els[i]); if (!reps.has(k)) reps.set(k, i); });
        const list = Array.from(reps.values()).slice(0, 8);
        for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
            const i = list[x], j = list[y];
            const ai = authoredAs(i), aj = authoredAs(j);
            const differed = Math.abs(Lstar(ai) - Lstar(aj)) >= 3 || (colored(ai) !== colored(aj)) || Math.max(Math.abs(ai.r - aj.r), Math.abs(ai.g - aj.g), Math.abs(ai.b - aj.b)) >= 40;
            if (differed && near(shownAs(i), shownAs(j))) collapsed.push(window.__AH.describeNode(els[i]) + ' ~ ' + window.__AH.describeNode(els[j]));
        }
    });
    void keep;
    return { checked, lost: items.length, items: items.slice(0, 12), collapsed: collapsed.length, collapsedItems: collapsed.slice(0, 8) };
}

function popupsInPage() {
    return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]'))
        .filter(d => { const r = d.getBoundingClientRect(); return r.width > 40 && r.height > 40 && getComputedStyle(d).visibility !== 'hidden'; })
        .slice(0, 4).map(d => window.__AH.describeNode(d));
}

// ---- one site, one mode ------------------------------------------------------

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function firstVisible(page, sels) {
    for (const sel of sels) {
        try {
            const loc = page.locator(sel);
            const n = Math.min(await loc.count(), 6);
            for (let i = 0; i < n; i++) {
                const l = loc.nth(i);
                if (await l.isVisible({ timeout: 100 })) return l;
            }
        } catch (e) {}
    }
    return null;
}

// Layout Δ (Aura's sheets on vs off) is a whole-page read: at load and
// with the menu open only.
async function detect(page, R, withLayout) {
    const out = {};
    const t0 = Date.now();
    out.read = await page.evaluate(R.lowContrastInPage).catch(e => ({ error: String(e.message).slice(0, 120) }));
    out.meaning = await page.evaluate(meaningLostInPage).catch(e => ({ error: String(e.message).slice(0, 120) }));
    if (withLayout) out.layout = await page.evaluate(R.layoutDiffInPage).catch(e => ({ error: String(e.message).slice(0, 120) }));
    out.ms = Date.now() - t0;
    out.popups = await page.evaluate(popupsInPage).catch(() => []);
    // Layers the engine's backstop decided (its catch rate).
    out.backstop = await page.evaluate(() => Array.from(document.querySelectorAll('[data-aura-backstop]')).slice(0, 8)
        .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/)[0] : ''))).catch(() => []);
    const strip = x => x && !x.error ? {
        overlap: x.overlap, overlapItems: (x.overlapItems || []).slice(0, 6), low: x.low, items: (x.items || []).slice(0, 6),
        lowControl: x.lowControl, controlItems: (x.controlItems || []).slice(0, 6), lowIcon: x.lowIcon, iconItems: (x.iconItems || []).slice(0, 6),
        slab: x.slab, slabItems: (x.slabItems || []).slice(0, 6), checked: x.checked,
    } : x;
    out.read = strip(out.read);
    if (out.layout && !out.layout.error) out.layout = { changed: out.layout.changed, checked: out.layout.checked, top: out.layout.top.slice(0, 4) };
    return out;
}

async function runSite(browser, site, mode, R, blockerAll) {
    let blocker = blockerAll;
    const res = { site: site.id, cat: site.cat, mode: mode.label, theme: mode.theme, states: {}, notes: [] };
    const ctx = await browser.newContext({ ...pw.devices['iPhone 15 Pro'], colorScheme: 'dark' });
    try {
        const themed = mode.theme !== 'none';
        await ctx.addInitScript({ content: 'window.__AH_CONFIG = ' + JSON.stringify({ themed, themeData: themed ? R.themeData(R.THEMES[mode.theme]) : null }) + ';' });
        await ctx.addInitScript({ path: path.join(HERE, 'probe.js') });
        await ctx.addInitScript({ path: path.join(HERE, 'safari-cs.js') });
        if (themed) for (const s of mode.scripts) await ctx.addInitScript({ content: s });
        let pageHost = new URL(site.url).hostname;
        if (mode.raw) blocker = { block: [], hide: [] };
        const hideCss = blocker.hide.filter(t => ruleApplies(t, site.url, pageHost)).map(t => t.selector + ' { display: none !important; }').join('\n');
        if (hideCss) await ctx.addInitScript({ content: `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(hideCss)};(document.head||document.documentElement).appendChild(s);document.addEventListener('DOMContentLoaded',function(){document.head.appendChild(s);});})();` });
        let blocked = 0;
        await ctx.route('**/*', route => {
            const u = route.request().url();
            if (blocker.block.some(t => ruleApplies(t, u, pageHost))) { blocked++; return route.abort(); }
            return route.continue();
        });
        const page = await ctx.newPage();
        page.setDefaultTimeout(8000);
        try {
            const cdp = await ctx.newCDPSession(page);
            await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'color-gamut', value: 'p3' }, { name: 'prefers-color-scheme', value: 'dark' }] });
        } catch (e) {}
        const errors = [];
        page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)));
        let resp = null;
        try { resp = await page.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 30000 }); } catch (e) { res.notes.push('goto: ' + String(e.message).split('\n')[0].slice(0, 80)); }
        res.status = resp ? resp.status() : null;
        await sleep(5000);
        const title = await page.title().catch(() => '');
        const bodyText = await page.evaluate(() => (document.body && document.body.innerText || '').slice(0, 400)).catch(() => '');
        if ((res.status && res.status >= 400) || /captcha|are you a robot|access denied|verify you are human|unusual traffic|blocked|pardon our interruption/i.test(title + ' ' + bodyText)) {
            res.wall = true;
            res.notes.push('bot wall / error ' + res.status);
            return res;
        }
        res.states.load = await detect(page, R, true);
        // The page's own fill (theming off): which sites are already dark.
        if (mode.theme === 'none') res.pageFill = await page.evaluate(() => {
            for (const el of [document.body, document.documentElement]) {
                if (!el) continue;
                const c = getComputedStyle(el).backgroundColor;
                if (!/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(c)) return c;
            }
            return 'rgb(255, 255, 255)';
        }).catch(() => null);
        // Scroll one screen (touch emulation ignores the wheel).
        await page.evaluate(() => window.scrollBy(0, innerHeight * 0.9)).catch(() => {});
        await sleep(1500);
        res.states.scroll = await detect(page, R);
        // A page that can't scroll (a hidden consent banner whose script
        // still locks the page, an overlay left on): scrollY stays 0.
        res.scrollLock = await page.evaluate(() => {
            if (window.scrollY > 0) return null;
            const docH = document.documentElement.scrollHeight;
            if (docH <= innerHeight * 1.2) return null;
            const ov = el => getComputedStyle(el).overflowY;
            return { html: ov(document.documentElement), body: document.body ? ov(document.body) : '', htmlClass: String(document.documentElement.className).slice(0, 80), bodyClass: document.body ? String(document.body.className).slice(0, 80) : '' };
        }).catch(() => null);
        await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {});
        await sleep(600);
        // Search: focus the main field and type 3 letters.
        let field = await firstVisible(page, (site.search || []).concat(GENERIC.search));
        if (!field) {
            const opener = await firstVisible(page, GENERIC.searchOpen);
            if (opener) { await opener.tap({ timeout: 3000 }).catch(() => {}); await sleep(900); field = await firstVisible(page, (site.search || []).concat(GENERIC.search)); }
        }
        if (field) {
            await field.tap({ timeout: 3000 }).catch(() => field.focus().catch(() => {}));
            await sleep(300);
            await page.keyboard.type('new', { delay: 140 }).catch(() => {});
            await sleep(1600);
            res.states.search = await detect(page, R);
            await page.keyboard.press('Escape').catch(() => {});
            await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()).catch(() => {});
            await sleep(500);
        } else res.notes.push('no search field');
        // The first select / combobox / date field.
        const sel = await firstVisible(page, (site.select || []).concat(GENERIC.select));
        if (sel) {
            await sel.tap({ timeout: 3000 }).catch(() => {});
            await sleep(1200);
            res.states.select = await detect(page, R);
            await page.keyboard.press('Escape').catch(() => {});
            await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()).catch(() => {});
            await sleep(500);
        }
        // The ☰ menu: opened, read, closed with the same control.
        const menu = await firstVisible(page, (site.menu || []).concat(GENERIC.menu));
        if (menu) {
            await menu.tap({ timeout: 3000 }).catch(() => {});
            await sleep(1500);
            res.states.menu = await detect(page, R, true);
            await menu.tap({ timeout: 2000 }).catch(() => page.keyboard.press('Escape').catch(() => {}));
            await sleep(700);
        } else res.notes.push('no menu');
        // The first accordion, disclosure or carousel arrow.
        const more = await firstVisible(page, (site.more || []).concat(GENERIC.more));
        if (more) {
            await more.tap({ timeout: 3000 }).catch(() => {});
            await sleep(1200);
            res.states.more = await detect(page, R);
        }
        // Whatever showed on its own by now (read only).
        await sleep(2500);
        const pops = await page.evaluate(popupsInPage).catch(() => []);
        if (pops.length) res.states.popup = await detect(page, R);
        res.errors = errors.slice(0, 5);
        res.blocked = blocked;
    } catch (e) {
        res.notes.push('error: ' + String(e.message).split('\n')[0].slice(0, 100));
    } finally {
        await ctx.close().catch(() => {});
    }
    return res;
}

// ---- driver ---------------------------------------------------------------

function engineScripts(dir) {
    process.env.AURA_EXT_DIR = dir;
    delete require.cache[require.resolve('./run.js')];
    const R = require('./run.js');
    return { R, scripts: R.auraScripts() };
}

async function main() {
    const argv = process.argv.slice(2);
    const opt = { workers: 3 };
    for (let i = 0; i < argv.length; i++) {
        const k = argv[i];
        if (k === '--run') opt.run = argv[++i];
        else if (k === '--sites') opt.sites = argv[++i].split(',');
        else if (k === '--cats') opt.cats = argv[++i].split(',');
        else if (k === '--workers') opt.workers = parseInt(argv[++i], 10);
        else if (k === '--out') opt.out = argv[++i];
        else if (k === '--table') opt.table = argv[++i];
        else throw new Error('unknown arg ' + k);
    }
    if (opt.table) { console.log(table(opt.table)); return; }
    // Modes: none | label=<dir>:theme | label:theme (dir: this tree).
    const modes = (opt.run || 'none,new:dark').split(',').map(m => {
        if (m === 'none') return { label: 'off', theme: 'none', dir: RES };
        if (m === 'raw') return { label: 'raw', theme: 'none', dir: RES, raw: true };
        const [lhs, theme] = m.split(/:(?=[a-z]+$)/);
        const [label, dir] = lhs.split('=');
        return { label, theme, dir: dir ? path.resolve(dir) : RES };
    });
    for (const m of modes) { const e = engineScripts(m.dir); m.scripts = e.scripts; m.R = e.R; }
    const R = modes[0].R;
    let sites = CORPUS;
    if (opt.sites) sites = sites.filter(s => opt.sites.includes(s.id));
    if (opt.cats) sites = sites.filter(s => opt.cats.includes(s.cat));
    const out = opt.out || path.join(HERE, 'out', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '-corpus');
    fs.mkdirSync(out, { recursive: true });
    const blocker = blockerRules();
    const launch = { headless: true };
    if (process.env.AURA_HARNESS_BROWSER_PATH) launch.executablePath = process.env.AURA_HARNESS_BROWSER_PATH;
    const browser = await pw.chromium.launch(launch);
    // Resume: a site and mode already in the results file is skipped.
    const file0 = path.join(out, 'results.jsonl');
    const doneKeys = new Set(fs.existsSync(file0) ? fs.readFileSync(file0, 'utf8').trim().split('\n').filter(Boolean).map(l => { const r = JSON.parse(l); return r.site + '|' + r.mode + ':' + r.theme; }) : []);
    const jobs = [];
    for (const s of sites) for (const m of modes) if (!doneKeys.has(s.id + '|' + m.label + ':' + m.theme)) jobs.push([s, m]);
    let next = 0, done = 0;
    const file = path.join(out, 'results.jsonl');
    async function worker() {
        while (next < jobs.length) {
            const [s, m] = jobs[next++];
            const r = await runSite(browser, s, m, m.R || R, blocker);
            fs.appendFileSync(file, JSON.stringify(r) + '\n');
            done++;
            process.stdout.write(`[${done}/${jobs.length}] ${s.id} ${m.label}:${m.theme} ${r.wall ? 'WALL' : Object.keys(r.states).join(',')}\n`);
        }
    }
    await Promise.all(Array.from({ length: opt.workers }, worker));
    await browser.close();
    fs.writeFileSync(path.join(out, 'table.md'), table(out));
    console.log('Output: ' + out);
}

// Per site and mode: each detector's count summed over states, and the
// states a finding shows in; Aura-caused = more than with theming off in
// the same state.
function table(dir) {
    const rows = fs.readFileSync(path.join(dir, 'results.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const by = new Map();
    for (const r of rows) { if (!by.has(r.site)) by.set(r.site, {}); by.get(r.site)[r.mode + ':' + r.theme] = r; }
    const modes = Array.from(new Set(rows.map(r => r.mode + ':' + r.theme)));
    const metric = (st, k) => {
        if (!st) return 0;
        if (k === 'meaning') return st.meaning && st.meaning.lost || 0;
        if (k === 'collapsed') return st.meaning && st.meaning.collapsed || 0;
        if (k === 'layout') return st.layout && st.layout.changed || 0;
        return st.read && st.read[k] || 0;
    };
    const KEYS = ['overlap', 'low', 'lowControl', 'lowIcon', 'slab', 'meaning', 'collapsed', 'layout'];
    const L = [];
    L.push('| Site | Cat | Mode | States | Text over text | Text < 3:1 | Control < 4.5 | Icons < 3 | Bright slabs | Meaning lost | States collapsed | Layout Δ | Aura-caused (vs off, by state) |');
    L.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const [site, m] of by) {
        const off = m['off:none'];
        for (const mk of modes) {
            const r = m[mk];
            if (!r) continue;
            if (r.wall) { L.push(`| ${site} | ${r.cat} | ${mk} | wall | | | | | | | | | ${r.notes.join('; ')} |`); continue; }
            if (r.scrollLock) r.notes.push('scroll locked (' + JSON.stringify(r.scrollLock).slice(0, 120) + ')');
            const sums = KEYS.map(k => Object.values(r.states).reduce((n, st) => n + metric(st, k), 0));
            const caused = [];
            if (mk !== 'off:none' && off && !off.wall) {
                for (const [stName, st] of Object.entries(r.states)) {
                    const o = off.states[stName];
                    const ks = KEYS.filter(k => metric(st, k) > metric(o, k) + (k === 'low' ? 1 : 0));
                    if (ks.length) caused.push(stName + ':' + ks.map(k => k + '+' + (metric(st, k) - metric(o, k))).join('/'));
                }
            }
            L.push(`| ${site} | ${r.cat} | ${mk} | ${Object.keys(r.states).join(',')} | ${sums.join(' | ')} | ${caused.join(' ')}${r.scrollLock ? ' **scroll locked**' : ''} |`);
        }
    }
    return L.join('\n');
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
else module.exports = { CORPUS };
