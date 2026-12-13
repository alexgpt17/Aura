/**
 * @jest-environment jsdom
 */
/**
 * Content blocker hiding rules (Session 13b, BB-1): a rule may hide an
 * element on the page, never the page itself. Best Buy's iOS smart-banner
 * code puts `upper-smart-banner-sticky` on <body>; the annoyances rule
 * `[class*='smart-banner']` then hid <body>, and every page went blank
 * (white with theming off, flat theme color with it on). Every
 * css-display-none selector carries `:not(html):not(body)`.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '../ios/ContentBlockerExtension');
const LISTS = fs.readdirSync(DIR).filter(f => /^blocklist-.*\.json$/.test(f));
const GUARD = ':not(html):not(body)';

function hidingSelectors() {
  const out = [];
  for (const f of LISTS) {
    for (const rule of JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))) {
      if (rule.action.type !== 'css-display-none') continue;
      for (const part of rule.action.selector.split(',')) out.push([f, part.trim()]);
    }
  }
  return out;
}

// Every token a selector looks for (`[class*='x']`, `.x`, `[id^='x']`, `#x`),
// so <html>/<body> can be given all of them at once.
function tokens(sel) {
  const t = { cls: [], id: [] };
  sel.replace(/\[class[*^$]?=['"]([^'"]+)['"]\]/g, (m, v) => t.cls.push(v));
  sel.replace(/\[id[*^$]?=['"]([^'"]+)['"]\]/g, (m, v) => t.id.push(v));
  sel.replace(/(^|[^\w-])\.([\w-]+)/g, (m, p, v) => t.cls.push(v));
  sel.replace(/(^|[^\w-])#([\w-]+)/g, (m, p, v) => t.id.push(v));
  return t;
}

describe('content blocker hiding rules never hide the page', () => {
  const sels = hidingSelectors();

  test('the lists have hiding rules to check', () => {
    expect(sels.length).toBeGreaterThan(50);
  });

  test('every css-display-none selector excludes html and body', () => {
    const missing = sels.filter(([, s]) => !s.endsWith(GUARD));
    expect(missing).toEqual([]);
  });

  test('no selector matches <html> or <body> carrying the tokens it looks for', () => {
    const hits = [];
    for (const [f, s] of sels) {
      const t = tokens(s);
      for (const el of [document.documentElement, document.body]) {
        el.className = t.cls.map(c => 'x-' + c + '-sticky ' + c).join(' ');
        el.id = t.id[0] || '';
        let matched = false;
        try { matched = el.matches(s); } catch (e) { hits.push([f, s, 'invalid']); }
        if (matched) hits.push([f, s, el.tagName]);
        el.className = '';
        el.removeAttribute('id');
      }
    }
    expect(hits).toEqual([]);
  });

  test("BB-1: Best Buy's body class is no longer hidden", () => {
    const sel = sels.find(([, s]) => s.startsWith("[class*='smart-banner']"))[1];
    document.body.className = 'bby-ghp upper-smart-banner-sticky';
    expect(document.body.matches(sel)).toBe(false);
    const banner = document.createElement('div');
    banner.className = 'smart-banner';
    document.body.appendChild(banner);
    expect(banner.matches(sel)).toBe(true);
    banner.remove();
    document.body.className = '';
  });
});

// Session 17 audit (A-5): hiding rules that match a site's own UI were
// dropped: generic modal wrappers (a site's sign-in or address dialog sits
// inside its `popup-overlay`), Sourcepoint's generic `.message-component`
// (its container rule stays), and substrings that match ordinary words
// ("parameter-", "diameter-", a piano site's `piano-keys`).
test('no hiding rule matches generic modal wrappers or common words', () => {
  const sels = hidingSelectors().map(([, s]) => s);
  for (const bad of ["[class*='popup-overlay']", "[class*='overlay-modal']", '.message-component', "[class*='meter-']", "[class*='piano-']"]) {
    expect(sels.some(s => s.startsWith(bad))).toBe(false);
  }
});
