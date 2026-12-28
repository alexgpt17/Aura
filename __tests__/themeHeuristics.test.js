/**
 * @jest-environment jsdom
 */
'use strict';

const path = require('path');
const H = require(path.join(
  __dirname,
  '../ios/TintExtension Extension/Resources/themeHeuristics.js'
));

describe('parseCssRgb / relativeLuminance / isNearWhiteSurface', () => {
  test('parses rgb and rgba', () => {
    expect(H.parseCssRgb('rgb(255, 255, 255)')).toEqual({
      r: 255, g: 255, b: 255, a: 1,
    });
    expect(H.parseCssRgb('rgba(10,20,30,0.5)')).toEqual({
      r: 10, g: 20, b: 30, a: 0.5,
    });
    expect(H.parseCssRgb('transparent')).toBeNull();
  });

  test('white and near-white clear; mid tones and brand blues do not', () => {
    expect(H.isNearWhiteSurface(H.parseCssRgb('rgb(255,255,255)'))).toBe(true);
    expect(H.isNearWhiteSurface(H.parseCssRgb('rgb(250,250,250)'))).toBe(true);
    expect(H.isNearWhiteSurface(H.parseCssRgb('rgb(128,128,128)'))).toBe(false);
    // Wikipedia infobox header #B2C8FF
    expect(H.isNearWhiteSurface(H.parseCssRgb('rgb(178,200,255)'))).toBe(false);
    expect(H.isNearWhiteSurface(H.parseCssRgb('rgba(255,255,255,0.5)'))).toBe(false);
  });

  test('relative luminance of white is 1', () => {
    expect(H.relativeLuminance(255, 255, 255)).toBeCloseTo(1, 5);
  });
});

describe('contrast helpers', () => {
  test('parseHexColor handles 6 and 3 digit hex', () => {
    expect(H.parseHexColor('#ffffff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(H.parseHexColor('#000')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(H.parseHexColor('nope')).toBeNull();
  });

  test('pickReadableAgainstBoth keeps preferred when it works on both wedges', () => {
    const picked = H.pickReadableAgainstBoth('#ffffff', '#000000', '#333333', 3.0);
    expect(picked.toLowerCase()).toBe('#ffffff');
  });

  test('pickReadableAgainstBoth falls back when preferred fails both wedges', () => {
    const picked = H.pickReadableAgainstBoth('#808080', '#000000', '#ffffff', 4.5);
    expect(['#ffffff', '#000000']).toContain(picked.toLowerCase());
  });

  test('hasPoorContrast detects black on near-black', () => {
    const fg = H.parseCssRgb('rgb(20,20,20)');
    const bg = H.parseCssRgb('rgb(0,0,0)');
    expect(H.hasPoorContrast(fg, bg, 3.0)).toBe(true);
    const white = H.parseCssRgb('rgb(255,255,255)');
    expect(H.hasPoorContrast(white, bg, 3.0)).toBe(false);
  });
});

describe('shouldSkipBrightElement', () => {
  test('skips syntax-highlighted code blocks (pre/code) — background + token colors are a co-designed pair', () => {
    // Confirmed on dev.to: Rouge output uses bare single/double-letter token
    // classes (c1/k/nf/s2/...) that no generic selector could target, so
    // clearing just the (often near-white) background strips the half of
    // that pair token colors were tuned against.
    expect(H.shouldSkipBrightElement({ tag: 'PRE', width: 400, height: 200 })).toBe(true);
    expect(H.shouldSkipBrightElement({ tag: 'CODE', width: 400, height: 200 })).toBe(true);
  });

  test('skips controls, icons, tiny tiles, overlays, floaters', () => {
    expect(H.shouldSkipBrightElement({ tag: 'BUTTON', width: 100, height: 40 })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', role: 'button', width: 100, height: 40,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', className: 'nav-icon', width: 100, height: 40,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 20, height: 20,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 200, height: 80, overlayRoot: true,
    })).toBe(true);
    // Descendants inside dialogs are NOT skipped — white inners may clear.
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 200, height: 80, overlayRoot: false,
    })).toBe(false);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 200, height: 80, floatingBannerRoot: true,
    })).toBe(true);
  });

  test('overlay root skipped; overlay descendant may clear', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 280, height: 160, overlayRoot: true,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 260, height: 40, overlayRoot: false,
    })).toBe(false);
  });

  test('floating banner root skipped so sheet stays opaque', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 400, height: 72, floatingBannerRoot: true,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 360, height: 48, floatingBannerRoot: false,
    })).toBe(false);
  });

  test('allows large near-white content surfaces', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 300, height: 120, visibility: 'visible', opacity: '1',
      mask: 'none',
    })).toBe(false);
  });

  test('still skips small role=button chips', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', role: 'button', width: 100, height: 40,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', role: 'button', width: 80, height: 36, hasSearchField: true,
    })).toBe(true);
  });

  test('does not skip large role=button composer shells with a search field', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'DIV',
      role: 'button',
      hasSearchField: true,
      width: 320,
      height: 52,
      visibility: 'visible',
      opacity: '1',
      mask: 'none',
    })).toBe(false);
  });

  test('never clears html or body', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'HTML', width: 400, height: 800,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'BODY', width: 400, height: 800,
    })).toBe(true);
  });

  test('icon-sized svg stays skipped (glyph colors protected)', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'SVG', width: 24, height: 24,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'SVG', width: 47, height: 200,
    })).toBe(true);
  });

  test('large svg is eligible for background-color clearing, not blanket-skipped', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'SVG', width: 96, height: 133, visibility: 'visible', opacity: '1', mask: 'none',
    })).toBe(false);
  });

  test('a large svg is still skipped if it fails another gate (overlay root, hidden, etc.)', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'SVG', width: 96, height: 133, overlayRoot: true,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'SVG', width: 96, height: 133, visibility: 'hidden',
    })).toBe(true);
  });

  test('elements nested inside an svg (paths/rects) stay skipped regardless of size', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'RECT', width: 96, height: 133, inSvg: true, visibility: 'visible', opacity: '1', mask: 'none',
    })).toBe(true);
  });

  test('a small icon-only button (mic/send-style composer control) is no longer skipped', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'BUTTON', width: 40, height: 40, textLength: 0,
      visibility: 'visible', opacity: '1', mask: 'none',
    })).toBe(false);
  });

  test('a text-labeled button ("Sign in with Google") stays skipped — the core regression guard', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'BUTTON', width: 200, height: 40, textLength: 17,
      visibility: 'visible', opacity: '1', mask: 'none',
    })).toBe(true);
  });

  test('a small icon-only button whose own className contains "icon" is still not skipped', () => {
    // Regression guard: the pre-existing className-icon-hint gate would
    // otherwise immediately re-skip the exact element the BUTTON carve-out
    // above just let through.
    expect(H.shouldSkipBrightElement({
      tag: 'BUTTON', width: 40, height: 40, textLength: 0, className: 'mic-icon-button',
      visibility: 'visible', opacity: '1', mask: 'none',
    })).toBe(false);
  });

  test('a small icon-only button that is also an overlay/modal-card root is still skipped', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'BUTTON', width: 40, height: 40, textLength: 0, overlayRoot: true,
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'BUTTON', width: 40, height: 40, textLength: 0, modalCard: true,
    })).toBe(true);
  });

  test('an identically-shaped INPUT/SELECT stays skipped — the carve-out is BUTTON-only', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'INPUT', width: 40, height: 40, textLength: 0,
      visibility: 'visible', opacity: '1', mask: 'none',
    })).toBe(true);
    expect(H.shouldSkipBrightElement({
      tag: 'SELECT', width: 40, height: 40, textLength: 0,
      visibility: 'visible', opacity: '1', mask: 'none',
    })).toBe(true);
  });
});

describe('isLikelySmallIconOnlyButtonInfo', () => {
  test('icon-sized, textless button qualifies', () => {
    expect(H.isLikelySmallIconOnlyButtonInfo({ width: 40, height: 40, textLength: 0 })).toBe(true);
  });

  test('same shape with a visible label does not qualify', () => {
    expect(H.isLikelySmallIconOnlyButtonInfo({ width: 40, height: 40, textLength: 12 })).toBe(false);
  });

  test('too small does not qualify', () => {
    expect(H.isLikelySmallIconOnlyButtonInfo({ width: 10, height: 10, textLength: 0 })).toBe(false);
  });

  test('bad aspect ratio does not qualify', () => {
    expect(H.isLikelySmallIconOnlyButtonInfo({ width: 100, height: 30, textLength: 0 })).toBe(false);
  });

  test('undefined/missing info does not qualify', () => {
    expect(H.isLikelySmallIconOnlyButtonInfo(undefined)).toBe(false);
    expect(H.isLikelySmallIconOnlyButtonInfo({})).toBe(false);
  });
});

describe('isLikelyInlineHighlightSpanInfo', () => {
  test('true positive: mid-tone wash inline in prose (the reported bug shape)', () => {
    // isLightContentSurface would miss this — it only fires on near-white
    // fills, and this background is a mid-tone dark wash, not white.
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 50, g: 48, b: 45, a: 0.4 },
      ownTextLength: 20,
      parentHasSiblingText: true,
    })).toBe(true);
  });

  test('non-SPAN tag never qualifies', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'DIV',
      backgroundColor: { r: 50, g: 48, b: 45, a: 0.4 },
      ownTextLength: 20,
      parentHasSiblingText: true,
    })).toBe(false);
  });

  test('inside pre/code is excluded (protects syntax-highlighted tokens)', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 50, g: 48, b: 45, a: 0.4 },
      ownTextLength: 20,
      parentHasSiblingText: true,
      inCodeOrPre: true,
    })).toBe(false);
  });

  test('inside a button/role=button control is excluded (chrome, not prose)', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 50, g: 48, b: 45, a: 0.4 },
      ownTextLength: 20,
      parentHasSiblingText: true,
      inButtonControl: true,
    })).toBe(false);
  });

  test('icon className hint is excluded', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 50, g: 48, b: 45, a: 0.4 },
      ownTextLength: 20,
      parentHasSiblingText: true,
      hasIconClassHint: true,
    })).toBe(false);
  });

  test('alpha below the floor is excluded (effectively transparent)', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 10, g: 10, b: 10, a: 0.05 },
      ownTextLength: 20,
      parentHasSiblingText: true,
    })).toBe(false);
  });

  test('a vivid/high-chroma background is left alone (assumed intentional color-coding)', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 220, g: 20, b: 20, a: 0.9 },
      ownTextLength: 20,
      parentHasSiblingText: true,
    })).toBe(false);
  });

  test('too-short own text (icon-only/near-empty span) is excluded', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 50, g: 48, b: 45, a: 0.4 },
      ownTextLength: 1,
      parentHasSiblingText: true,
    })).toBe(false);
  });

  test('no sibling text — span is the sole content of its container (a chip/badge, not prose)', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: { r: 50, g: 48, b: 45, a: 0.4 },
      ownTextLength: 20,
      parentHasSiblingText: false,
    })).toBe(false);
  });

  test('null background is excluded', () => {
    expect(H.isLikelyInlineHighlightSpanInfo({
      tag: 'SPAN',
      backgroundColor: null,
      ownTextLength: 20,
      parentHasSiblingText: true,
    })).toBe(false);
  });
});

describe('classifyMutationBatchInfo', () => {
  test('missing/undefined info falls back to full', () => {
    expect(H.classifyMutationBatchInfo(undefined)).toBe('full');
    expect(H.classifyMutationBatchInfo({})).toBe('full');
  });

  test('a small, localized batch (typing/streaming) is scoped', () => {
    expect(H.classifyMutationBatchInfo({ recordCount: 5, addedNodeCount: 5, removedNodeCount: 0 })).toBe('scoped');
  });

  test('more than the record-count threshold falls back to full', () => {
    expect(H.classifyMutationBatchInfo({ recordCount: 81, addedNodeCount: 5, removedNodeCount: 0 })).toBe('full');
  });

  test('within the record-count threshold but over the node-count threshold falls back to full', () => {
    expect(H.classifyMutationBatchInfo({ recordCount: 10, addedNodeCount: 100, removedNodeCount: 21 })).toBe('full');
  });
});

describe('findCommonMutationAncestor (jsdom)', () => {
  function buildTree() {
    const root = document.createElement('div');
    const parent = document.createElement('div');
    const childA = document.createElement('span');
    const childB = document.createElement('span');
    parent.appendChild(childA);
    parent.appendChild(childB);
    root.appendChild(parent);
    document.body.appendChild(root);
    return { root, parent, childA, childB };
  }

  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('targets sharing the same direct parent return that parent', () => {
    const { parent, childA, childB } = buildTree();
    expect(H.findCommonMutationAncestor([childA, childB], parent)).toBe(parent);
  });

  test('a single, repeated target returns that element', () => {
    const { parent, childA } = buildTree();
    expect(H.findCommonMutationAncestor([childA, childA], parent)).toBe(childA);
  });

  test('a target that IS the root returns the root', () => {
    const { root, childA } = buildTree();
    expect(H.findCommonMutationAncestor([root, childA], root)).toBe(root);
  });

  test('empty targets array falls back to root', () => {
    const { root } = buildTree();
    expect(H.findCommonMutationAncestor([], root)).toBe(root);
  });

  test('a disconnected node does not throw and falls back to root', () => {
    const { root } = buildTree();
    const orphan = document.createElement('span');
    expect(() => H.findCommonMutationAncestor([orphan], root)).not.toThrow();
    expect(H.findCommonMutationAncestor([orphan], root)).toBe(root);
  });

  test('scattered targets across unrelated branches fall back to root', () => {
    const root = document.createElement('div');
    const branchA = document.createElement('div');
    const branchB = document.createElement('div');
    const leafA = document.createElement('span');
    const leafB = document.createElement('span');
    branchA.appendChild(leafA);
    branchB.appendChild(leafB);
    root.appendChild(branchA);
    root.appendChild(branchB);
    document.body.appendChild(root);
    expect(H.findCommonMutationAncestor([leafA, leafB], root)).toBe(root);
  });
});

describe('near-white thresholds', () => {
  test('lum 0.90 boundary and alpha gate', () => {
    // Pure white clears
    expect(H.isNearWhiteSurface({ r: 255, g: 255, b: 255, a: 1 })).toBe(true);
    // Slightly off-white still clears
    expect(H.isNearWhiteSurface({ r: 245, g: 245, b: 245, a: 0.9 })).toBe(true);
    // Semi-transparent white does not
    expect(H.isNearWhiteSurface({ r: 255, g: 255, b: 255, a: 0.84 })).toBe(false);
    // Mid gray does not
    expect(H.isNearWhiteSurface({ r: 200, g: 200, b: 200, a: 1 })).toBe(false);
  });
});

describe('shouldSkipStickyElement', () => {
  test('skips sticky table header tags — governed by the dedicated :is(thead) CSS rule instead', () => {
    // Confirmed on coingecko's markets table: position:sticky <thead>/<th>/
    // <td>. Letting the generic chrome-bar heuristic also paint these risks
    // an inline --aura-bg JS write overriding the purpose-built elevated
    // shade that rule gives sticky headers.
    ['THEAD', 'TR', 'TH'].forEach((tag) => {
      expect(H.shouldSkipStickyElement({
        position: 'sticky', tag, mask: 'none', visibility: 'visible', opacity: '1',
        width: 400, height: 40, vh: 800, vw: 400,
      })).toBe(true);
    });
  });

  test('keeps short chrome bars', () => {
    expect(H.shouldSkipStickyElement({
      position: 'sticky',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      width: 400,
      height: 56,
      vh: 800,
      vw: 400,
    })).toBe(false);
    expect(H.shouldSkipStickyElement({
      position: 'sticky',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      width: 400,
      height: 130,
      top: 0,
      left: 0,
      vh: 800,
      vw: 400,
    })).toBe(false);
  });

  test('modest z-index (1000-1999) no longer trips the overlay-tier gate — real chrome commonly uses this range', () => {
    // Confirmed real false positives at the old z>=1000 threshold:
    // bbc.com's live-match tab bar (role="tablist", z-index:1003) and
    // workspace.google.com's shadow-DOM "Sign in / Get Gmail" bottom action
    // bar (z-index:1016, no ARIA role at all — an ordinary bottom bar).
    // Neither is a notification/CMP tier; both are raised to 2000, below
    // which ordinary framework-convention chrome (Bootstrap's own scale
    // tops out ~1090) now paints normally regardless of ARIA role.
    expect(H.shouldSkipStickyElement({
      position: 'sticky', mask: 'none', visibility: 'visible', opacity: '1',
      width: 390, height: 45, top: 0, left: 0, vh: 664, vw: 390,
      zIndex: '1003', hasTablistRole: true,
    })).toBe(false);
    expect(H.shouldSkipStickyElement({
      position: 'fixed', mask: 'none', visibility: 'visible', opacity: '1',
      width: 390, height: 62, top: 616, left: 0, vh: 678, vw: 390,
      zIndex: '1016', hasTablistRole: false,
    })).toBe(false);
  });

  test('skips AMP consent / sticky-ad / popupOverlay chrome', () => {
    expect(H.shouldSkipStickyElement({
      position: 'fixed',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      tag: 'AMP-STICKY-AD',
      width: 390,
      height: 54,
      top: 790,
      left: 0,
      vh: 844,
      vw: 390,
      zIndex: '11',
    })).toBe(true);
    expect(H.shouldSkipStickyElement({
      position: 'fixed',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      tag: 'DIV',
      id: 'myConsentFlow',
      className: 'popupOverlay',
      width: 390,
      height: 200,
      top: 0,
      left: 0,
      vh: 844,
      vw: 390,
      zIndex: 'auto',
    })).toBe(true);
  });

  test('skips fixed media shells', () => {
    expect(H.shouldSkipStickyElement({
      position: 'fixed',
      tag: 'IFRAME',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      width: 300,
      height: 80,
      vh: 800,
      vw: 400,
    })).toBe(true);
    expect(H.shouldSkipStickyElement({
      position: 'fixed',
      tag: 'VIDEO',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      width: 300,
      height: 80,
      vh: 800,
      vw: 400,
    })).toBe(true);
  });

  test('skips invisible and non-fixed/sticky', () => {
    expect(H.shouldSkipStickyElement({
      position: 'relative', width: 100, height: 40, vh: 800, vw: 400,
    })).toBe(true);
    expect(H.shouldSkipStickyElement({
      position: 'fixed',
      visibility: 'hidden',
      opacity: '1',
      width: 100,
      height: 40,
      vh: 800,
      vw: 400,
    })).toBe(true);
  });

  test('a genuine wide chrome bar whose content spans most of its width still paints', () => {
    expect(H.shouldSkipStickyElement({
      position: 'sticky',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      width: 390,
      height: 64,
      top: 0,
      left: 0,
      vh: 844,
      vw: 390,
      zIndex: '7',
      childCoverageFrac: 0.85,
    })).toBe(false);
  });

  test('childCoverageFrac is ignored (gate never applies) when null, or the element is narrow', () => {
    expect(H.shouldSkipStickyElement({
      position: 'sticky', width: 390, height: 64, vh: 844, vw: 390, zIndex: '7',
      childCoverageFrac: null,
    })).toBe(false);
    // Under the 150px width floor — a small badge, already handled by
    // other gates; this new one must not additionally affect it.
    expect(H.shouldSkipStickyElement({
      position: 'fixed', width: 60, height: 24, vh: 844, vw: 390, zIndex: '7',
      childCoverageFrac: 0.1,
    })).toBe(false);
  });

  test('a genuine chrome bar whose children have no authored background still paints, even with high width coverage', () => {
    // Plain text nav links spanning most of the bar's width but with no
    // background of their own — the bar still needs painting for legibility.
    expect(H.shouldSkipStickyElement({
      position: 'sticky',
      mask: 'none',
      visibility: 'visible',
      opacity: '1',
      width: 390,
      height: 56,
      top: 0,
      left: 0,
      vh: 844,
      vw: 390,
      zIndex: '7',
      childCoverageFrac: 0.85,
      childOpaqueCoverageFrac: 0,
    })).toBe(false);
  });

  test('childOpaqueCoverageFrac is ignored (gate never applies) when null, or the element is narrow', () => {
    expect(H.shouldSkipStickyElement({
      position: 'sticky', width: 390, height: 56, vh: 844, vw: 390, zIndex: '7',
      childCoverageFrac: 0.9,
      childOpaqueCoverageFrac: null,
    })).toBe(false);
    // Under the 150px width floor — a small badge, already handled by
    // other gates; this new one must not additionally affect it.
    expect(H.shouldSkipStickyElement({
      position: 'fixed', width: 60, height: 24, vh: 844, vw: 390, zIndex: '7',
      childOpaqueCoverageFrac: 1,
    })).toBe(false);
  });
});

describe('isCoveringSheetRect', () => {
  test('matches wide tall visible sheets', () => {
    expect(H.isCoveringSheetRect(
      { width: 400, height: 640, top: 0, left: 0 }, 800, 400
    )).toBe(true);
    expect(H.isCoveringSheetRect(
      { width: 100, height: 640, top: 0, left: 0 }, 800, 400
    )).toBe(false);
    expect(H.isCoveringSheetRect(
      { width: 400, height: 200, top: 0, left: 0 }, 800, 400
    )).toBe(false);
  });
});

describe('isTopChromeBarInfo', () => {
  const vh = 800;
  const vw = 400;
  const bar = {
    tag: 'HEADER',
    role: null,
    hasSearchField: false,
    top: 0,
    width: 400,
    height: 140,
    vh,
    vw,
    visibility: 'visible',
    opacity: '1',
  };

  test('matches a full-width top header / search bar', () => {
    expect(H.isTopChromeBarInfo(bar)).toBe(true);
    expect(H.isTopChromeBarInfo({
      ...bar, tag: 'DIV', role: 'search', hasSearchField: true, height: 76,
    })).toBe(true);
  });

  test('rejects page-sized shells and mid-page cards', () => {
    expect(H.isTopChromeBarInfo({
      ...bar, height: 700,
    })).toBe(false);
    expect(H.isTopChromeBarInfo({
      ...bar, top: 240, tag: 'DIV', hasSearchField: true,
    })).toBe(false);
    expect(H.isTopChromeBarInfo({
      ...bar, tag: 'DIV', hasSearchField: false, role: null,
    })).toBe(false);
  });

  test('semantic header/nav tags get a taller allowance (TOP_CHROME_MAX_VH_SEMANTIC 0.55)', () => {
    // ~45% of 800px — beyond the generic 0.32 cap but within the 0.55
    // semantic-tag allowance (multi-row university/publisher headers).
    expect(H.isTopChromeBarInfo({
      ...bar, height: 360,
    })).toBe(true);
    expect(H.isTopChromeBarInfo({
      ...bar, tag: 'NAV', height: 360,
    })).toBe(true);
    // ~60% of 800px — too tall even for the relaxed semantic cap.
    expect(H.isTopChromeBarInfo({
      ...bar, height: 480,
    })).toBe(false);
  });

  test('rejects tall non-semantic bars beyond TOP_CHROME_MAX_VH (0.32)', () => {
    // ~45% of 800px — too tall for a role/search-field-matched DIV, which
    // keeps the tighter generic cap (no <header>/<nav> tag signal).
    expect(H.isTopChromeBarInfo({
      ...bar, tag: 'DIV', role: 'search', hasSearchField: true, height: 360,
    })).toBe(false);
    // Still within 0.32 * 800 = 256
    expect(H.isTopChromeBarInfo({
      ...bar, tag: 'DIV', role: 'search', hasSearchField: true, height: 240,
    })).toBe(true);
  });
});

describe('isLikelyFloatingIconControlInfo', () => {
  const chip = {
    visibility: 'visible',
    opacity: '1',
    position: 'absolute',
    width: 36,
    height: 36,
    textLength: 0,
    isActionable: true,
  };

  test('matches a small icon-only control positioned over media', () => {
    expect(H.isLikelyFloatingIconControlInfo(chip)).toBe(true);
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, position: 'fixed' })).toBe(true);
    // Slightly rectangular (a rounded "..." pill) is still fine.
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, width: 44, height: 32 })).toBe(true);
  });

  test('rejects an ordinary icon button left in normal document flow', () => {
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, position: 'static' })).toBe(false);
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, position: 'relative' })).toBe(false);
  });

  test('rejects non-icon shapes and sizes', () => {
    // Too small (a notification dot, not an actionable control).
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, width: 10, height: 10 })).toBe(false);
    // Too large (not an icon-sized control).
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, width: 120, height: 120 })).toBe(false);
    // Too elongated to be an icon chip (a wide pill/button).
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, width: 140, height: 32 })).toBe(false);
    // Real text content, not an icon-only glyph (e.g. "Track price").
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, textLength: 24 })).toBe(false);
  });

  test('requires the element to be actionable', () => {
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, isActionable: false })).toBe(false);
  });

  test('rejects hidden elements', () => {
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, visibility: 'hidden' })).toBe(false);
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, opacity: '0' })).toBe(false);
  });

  test('rejects an icon control docked inside a text-entry composer shell, even if fixed/absolute', () => {
    // A mic/send-style icon docked inside a chat/search input pill sits on
    // an already-themed, predictable background — unlike a photo/video/map,
    // it never needs a legibility scrim, and painting one only adds a stray
    // dark pill artifact (the reported Google AI-chat composer bug).
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, inTextInputShell: true })).toBe(false);
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, position: 'fixed', inTextInputShell: true })).toBe(false);
  });

  test('a matching control outside any text-entry shell is unaffected by the new field', () => {
    expect(H.isLikelyFloatingIconControlInfo({ ...chip, inTextInputShell: false })).toBe(true);
    expect(H.isLikelyFloatingIconControlInfo(chip)).toBe(true);
  });
});

describe('isLikelyFloatingIconControl (jsdom) — text-input-shell exclusion', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('a mic/send icon button docked next to a composer textarea is excluded', () => {
    document.body.innerHTML = `
      <div id="composer">
        <textarea id="ask" placeholder="Ask anything"></textarea>
        <button id="mic" style="position:absolute;" aria-label="Use microphone"></button>
      </div>
    `;
    const mic = document.getElementById('mic');
    mic.getBoundingClientRect = () => ({ width: 40, height: 40, top: 0, left: 0, right: 40, bottom: 40 });
    expect(H.isLikelyFloatingIconControl(mic, getComputedStyle, { vh: 800, vw: 400 })).toBe(false);
  });

  test('an icon control positioned over media with no nearby text field is unaffected', () => {
    document.body.innerHTML = `
      <div id="photoCard">
        <img src="x.jpg">
        <button id="close" style="position:absolute;" aria-label="Close"></button>
      </div>
    `;
    const closeBtn = document.getElementById('close');
    closeBtn.getBoundingClientRect = () => ({ width: 40, height: 40, top: 0, left: 0, right: 40, bottom: 40 });
    expect(H.isLikelyFloatingIconControl(closeBtn, getComputedStyle, { vh: 800, vw: 400 })).toBe(true);
  });
});

describe('elementHasSearchField placeholder fallback', () => {
  test('matches a plain text input with Search/Find placeholder wording', () => {
    document.body.innerHTML = '<div id="bar1"><input type="text" placeholder="Find a place"></div>' +
      '<div id="bar2"><input type="text" placeholder="Search maps"></div>' +
      '<div id="bar3"><input type="text" placeholder="Enter your name"></div>';
    expect(H.elementHasSearchField(document.getElementById('bar1'))).toBe(true);
    expect(H.elementHasSearchField(document.getElementById('bar2'))).toBe(true);
    expect(H.elementHasSearchField(document.getElementById('bar3'))).toBe(false);
    document.body.innerHTML = '';
  });

  test('matches role="searchbox"', () => {
    document.body.innerHTML = '<div id="bar4"><div role="searchbox"></div></div>';
    expect(H.elementHasSearchField(document.getElementById('bar4'))).toBe(true);
    document.body.innerHTML = '';
  });
});

describe('isLikelyAuthoredSurfaceInfo', () => {
  const compact = {
    visibility: 'visible', opacity: '1', width: 90, height: 36, top: 200, left: 20, vh: 800, vw: 400,
  };

  test('accepts a compact authored surface well below the modal-card size floor', () => {
    expect(H.isLikelyAuthoredSurfaceInfo(compact)).toBe(true);
  });

  test('accepts a wide, short pill shape isLikelyModalCard would reject on height alone', () => {
    // width 180 >= MODAL_MIN_WIDTH (160) but height 48 < MODAL_MIN_HEIGHT (80) —
    // demonstrates why this predicate exists independent of isLikelyModalCard.
    // (Kept under this predicate's own 50vw ceiling — 200 here — unlike the
    // covering-sheet-adjacent case below, which deliberately exceeds it.)
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, width: 180, height: 48 })).toBe(true);
  });

  test('rejects when invisible', () => {
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, visibility: 'hidden' })).toBe(false);
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, opacity: '0' })).toBe(false);
  });

  test('rejects a degenerate near-zero-size surface', () => {
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, width: 2, height: 2 })).toBe(false);
  });

  test('rejects a full-viewport-sized surface', () => {
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, width: 380, height: 780 })).toBe(false);
  });

  test('rejects a covering-sheet-sized surface', () => {
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, width: 320, height: 400 })).toBe(false);
  });

  test('rejects a wide-but-short promo card under the covering-sheet floor but over this predicate\'s own ceiling', () => {
    // ~90% vw x 35% vh: fails isCoveringSheetRect's 45% vh floor, but should
    // still be rejected by AUTHORED_SURFACE_MAX_WIDTH_FRAC/HEIGHT_FRAC —
    // otherwise a hero/promo card that should stay themed would get restored
    // on the authored-!important signal alone.
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, width: 360, height: 280 })).toBe(false);
  });

  test('rejects an element with a repeated-class sibling (card-grid batch shape)', () => {
    expect(H.isLikelyAuthoredSurfaceInfo({ ...compact, hasSiblingWithSameClass: true })).toBe(false);
  });
});

describe('isLikelyAuthoredSurface (live DOM)', () => {
  test('excludes anything inside an ARIA overlay/dialog', () => {
    document.body.innerHTML = '<div role="dialog"><div id="chip"></div></div>';
    const chip = document.getElementById('chip');
    jest.spyOn(chip, 'getBoundingClientRect').mockReturnValue({ width: 90, height: 36, top: 200, left: 20 });
    expect(H.isLikelyAuthoredSurface(chip, () => ({ visibility: 'visible', opacity: '1' }), { vh: 800, vw: 400 })).toBe(false);
    document.body.innerHTML = '';
  });

  test('detects a repeated-class sibling via the live DOM', () => {
    document.body.innerHTML = '<div><div class="card" id="a"></div><div class="card" id="b"></div></div>';
    const a = document.getElementById('a');
    const b = document.getElementById('b');
    jest.spyOn(a, 'getBoundingClientRect').mockReturnValue({ width: 90, height: 36, top: 200, left: 20 });
    jest.spyOn(b, 'getBoundingClientRect').mockReturnValue({ width: 90, height: 36, top: 200, left: 120 });
    const style = () => ({ visibility: 'visible', opacity: '1' });
    expect(H.isLikelyAuthoredSurface(a, style, { vh: 800, vw: 400 })).toBe(false);
    expect(H.isLikelyAuthoredSurface(b, style, { vh: 800, vw: 400 })).toBe(false);
    document.body.innerHTML = '';
  });

  test('accepts a lone compact surface with no matching sibling', () => {
    document.body.innerHTML = '<div><div class="signin-btn" id="c"></div></div>';
    const c = document.getElementById('c');
    jest.spyOn(c, 'getBoundingClientRect').mockReturnValue({ width: 70, height: 36, top: 10, left: 300 });
    expect(H.isLikelyAuthoredSurface(c, () => ({ visibility: 'visible', opacity: '1' }), { vh: 800, vw: 400 })).toBe(true);
    document.body.innerHTML = '';
  });
});

describe('isLightContentSurface', () => {
  test('clears light gray and off-white; skips mid gray and brand color', () => {
    expect(H.isLightContentSurface(H.parseCssRgb('rgb(255,255,255)'))).toBe(true);
    expect(H.isLightContentSurface(H.parseCssRgb('rgb(232,232,232)'))).toBe(true);
    expect(H.isLightContentSurface(H.parseCssRgb('rgb(200,200,200)'))).toBe(true);
    expect(H.isLightContentSurface(H.parseCssRgb('rgb(128,128,128)'))).toBe(false);
    // Saturated brand blue
    expect(H.isLightContentSurface(H.parseCssRgb('rgb(0,122,255)'))).toBe(false);
    // Wikipedia infobox header #B2C8FF
    expect(H.isLightContentSurface(H.parseCssRgb('rgb(178,200,255)'))).toBe(false);
    expect(H.isLightContentSurface(H.parseCssRgb('rgba(232,232,232,0.5)'))).toBe(true);
    expect(H.isLightContentSurface(H.parseCssRgb('rgba(232,232,232,0.4)'))).toBe(true);
    expect(H.isLightContentSurface(H.parseCssRgb('rgba(232,232,232,0.2)'))).toBe(false);
  });
});

describe('isLikelyModalCardInfo', () => {
  const base = {
    position: 'fixed',
    zIndex: 20,
    visibility: 'visible',
    opacity: '1',
    width: 320,
    height: 220,
    vh: 800,
    vw: 400,
    textLength: 40,
    hasAction: true,
  };

  test('accepts a centered promo card', () => {
    expect(H.isLikelyModalCardInfo(base)).toBe(true);
  });

  test('rejects a full-viewport scrim', () => {
    expect(H.isLikelyModalCardInfo({
      ...base, width: 400, height: 800,
    })).toBe(false);
  });

  test('rejects a covering-sheet wrapper that is not quite fullscreen', () => {
    expect(H.isLikelyModalCardInfo({
      ...base, width: 400, height: 640, top: 0, left: 0,
    })).toBe(false);
    expect(H.isInnerModalCardInfo({
      ...base, width: 400, height: 640, top: 0, left: 0,
    })).toBe(false);
  });

  test('accepts a mid-size bottom sheet under a scrim', () => {
    expect(H.isInnerModalCardInfo({
      ...base, position: 'relative', width: 360, height: 320, top: 400, left: 20,
    })).toBe(true);
  });

  test('rejects a short sticky header', () => {
    expect(H.isLikelyModalCardInfo({
      ...base, position: 'sticky', height: 56, textLength: 4, hasAction: false,
    })).toBe(false);
    expect(H.isLikelyModalCardInfo({
      ...base, position: 'fixed', height: 56, textLength: 4, hasAction: false,
    })).toBe(false);
  });

  test('rejects absolute carousel / shopping tiles', () => {
    expect(H.isLikelyModalCardInfo({
      ...base, position: 'absolute', zIndex: 2,
    })).toBe(false);
  });

  test('rejects search / AI composer chrome', () => {
    expect(H.isLikelyModalCardInfo({
      ...base, height: 96, hasSearchField: true, textLength: 12,
    })).toBe(false);
    expect(H.isSearchChromeInfo({
      role: 'search', height: 64, hasSearchField: true,
    })).toBe(true);
  });

  test('inner card under a scrim may be in-flow', () => {
    expect(H.isInnerModalCardInfo({
      ...base, position: 'relative', zIndex: 'auto',
    })).toBe(true);
  });
});

describe('isLikelyNavDrawerInfo', () => {
  const vh = 800;
  const vw = 400;

  test('accepts a full-screen <nav> hamburger drawer', () => {
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed',
      visibility: 'visible',
      opacity: '1',
      width: 400,
      height: 800,
      vh, vw,
      isNavTagOrRole: true,
    })).toBe(true);
  });

  test('accepts a side drawer (80% width, full height) via role="navigation"', () => {
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed',
      visibility: 'visible',
      opacity: '1',
      width: 320,
      height: 800,
      vh, vw,
      isNavTagOrRole: true,
    })).toBe(true);
  });

  test('accepts a plain DIV drawer with a real list of nav links (>= 5)', () => {
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed',
      visibility: 'visible',
      opacity: '1',
      width: 400,
      height: 800,
      vh, vw,
      linkCount: 6,
    })).toBe(true);
  });

  test('rejects a covering DIV with no nav signal at all (curtain shape only)', () => {
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed',
      visibility: 'visible',
      opacity: '1',
      width: 400,
      height: 800,
      vh, vw,
    })).toBe(false);
  });

  test('rejects a CMP-style surface with a few buttons, not a real link list', () => {
    // OneTrust / cookie banners commonly have 2-4 buttons, well under the
    // NAV_DRAWER_MIN_LINKS (5) bar, and no <nav> tag or role.
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed',
      visibility: 'visible',
      opacity: '1',
      width: 400,
      height: 800,
      vh, vw,
      linkCount: 3,
    })).toBe(false);
  });

  test('rejects a small account/user dropdown even with nav semantics', () => {
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed',
      visibility: 'visible',
      opacity: '1',
      width: 100,
      height: 150,
      vh, vw,
      isNavTagOrRole: true,
    })).toBe(false);
  });

  test('rejects hidden / invisible / non-fixed elements', () => {
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed', visibility: 'hidden', opacity: '1',
      width: 400, height: 800, vh, vw, isNavTagOrRole: true,
    })).toBe(false);
    expect(H.isLikelyNavDrawerInfo({
      position: 'fixed', visibility: 'visible', opacity: '0',
      width: 400, height: 800, vh, vw, isNavTagOrRole: true,
    })).toBe(false);
    expect(H.isLikelyNavDrawerInfo({
      position: 'static', visibility: 'visible', opacity: '1',
      width: 400, height: 800, vh, vw, isNavTagOrRole: true,
    })).toBe(false);
  });
});

describe('isNavDrawerCollapsedInfo', () => {
  const vh = 800;
  const vw = 400;

  test('display:none / hidden attribute / aria-hidden are collapsed', () => {
    expect(H.isNavDrawerCollapsedInfo({ display: 'none', width: 400, height: 800, vh, vw })).toBe(true);
    expect(H.isNavDrawerCollapsedInfo({ hiddenAttr: true, width: 400, height: 800, vh, vw })).toBe(true);
    expect(H.isNavDrawerCollapsedInfo({ ariaHidden: true, width: 400, height: 800, vh, vw })).toBe(true);
  });

  test('visibility:hidden / near-zero opacity are collapsed', () => {
    expect(H.isNavDrawerCollapsedInfo({ visibility: 'hidden', width: 400, height: 800, vh, vw })).toBe(true);
    expect(H.isNavDrawerCollapsedInfo({ opacity: '0', width: 400, height: 800, vh, vw })).toBe(true);
  });

  test('fully off-screen is collapsed even at full drawer size', () => {
    expect(H.isNavDrawerCollapsedInfo({ offscreen: true, width: 400, height: 800, vh, vw })).toBe(true);
  });

  test('near-zero width/height is collapsed', () => {
    expect(H.isNavDrawerCollapsedInfo({ width: 0, height: 800, vh, vw })).toBe(true);
    expect(H.isNavDrawerCollapsedInfo({ width: 400, height: 0, vh, vw })).toBe(true);
  });

  test('confidently tiny relative to viewport (<=5%) is collapsed', () => {
    expect(H.isNavDrawerCollapsedInfo({ width: 10, height: 20, vh, vw })).toBe(true);
  });

  test('a mid-transition size (dead zone, above 5% below 30%) is NOT collapsed', () => {
    expect(H.isNavDrawerCollapsedInfo({ width: 100, height: 150, vh, vw })).toBe(false);
  });

  test('a fully expanded size is NOT collapsed', () => {
    expect(H.isNavDrawerCollapsedInfo({ width: 400, height: 800, vh, vw, visibility: 'visible', opacity: '1' })).toBe(false);
  });
});

describe('classifyNavDrawerStateInfo', () => {
  const vh = 800;
  const vw = 400;

  test('a full expanded drawer shape classifies as expanded', () => {
    expect(H.classifyNavDrawerStateInfo({
      position: 'fixed', visibility: 'visible', opacity: '1',
      width: 400, height: 800, vh, vw, isNavTagOrRole: true,
    })).toBe('expanded');
  });

  test('a hidden/offscreen/tiny shape classifies as collapsed', () => {
    expect(H.classifyNavDrawerStateInfo({
      display: 'none', width: 400, height: 800, vh, vw, isNavTagOrRole: true,
    })).toBe('collapsed');
    expect(H.classifyNavDrawerStateInfo({
      offscreen: true, width: 400, height: 800, vh, vw, isNavTagOrRole: true,
    })).toBe('collapsed');
    expect(H.classifyNavDrawerStateInfo({
      width: 5, height: 5, vh, vw, isNavTagOrRole: true,
    })).toBe('collapsed');
  });

  test('a mid-transition size with nav signal is ambiguous', () => {
    expect(H.classifyNavDrawerStateInfo({
      position: 'fixed', visibility: 'visible', opacity: '1',
      width: 100, height: 150, vh, vw, isNavTagOrRole: true,
    })).toBe('ambiguous');
  });

  test('regression: an ambient position:relative nav bar (wtatennis.com shape) is ambiguous, never expanded', () => {
    // wtatennis.com's <nav class="main-navigation"> is position:relative by
    // default and only ever becomes position:sticky via the site's own
    // scroll-driven class toggle — it never undergoes a hidden/collapsed ->
    // visible/expanded transition the way a real drawer opening does. It
    // must never classify as 'expanded' regardless of its full-width size.
    expect(H.classifyNavDrawerStateInfo({
      position: 'relative', visibility: 'visible', opacity: '1',
      width: 400, height: 60, vh, vw, isNavTagOrRole: true,
    })).toBe('ambiguous');
  });
});

describe('isNavDrawerOpenTransition', () => {
  test('first sighting (no prior history) never counts as an open transition', () => {
    expect(H.isNavDrawerOpenTransition(undefined, 'expanded')).toBe(false);
  });

  test('collapsed -> expanded is a genuine open transition', () => {
    expect(H.isNavDrawerOpenTransition('collapsed', 'expanded')).toBe(true);
  });

  test('already expanded does not retrigger', () => {
    expect(H.isNavDrawerOpenTransition('expanded', 'expanded')).toBe(false);
  });

  test('expanded -> collapsed is not an open transition (closing is handled elsewhere)', () => {
    expect(H.isNavDrawerOpenTransition('expanded', 'collapsed')).toBe(false);
  });

  test('collapsed -> collapsed is not an open transition', () => {
    expect(H.isNavDrawerOpenTransition('collapsed', 'collapsed')).toBe(false);
  });

  test('an ambiguous prior reading can never stand in for a confirmed collapsed baseline', () => {
    expect(H.isNavDrawerOpenTransition('ambiguous', 'expanded')).toBe(false);
  });
});

describe('isLikelyNavMenuPanelInfo / classifyNavMenuPanelStateInfo', () => {
  // Position-agnostic counterpart to isLikelyNavDrawerInfo, for menus that
  // expand in place (e.g. Bootstrap's .navbar-collapse) rather than as a
  // position:fixed/sticky overlay — the UC Davis OASIS shape.

  test('accepts a real <nav>-tagged panel with no position at all', () => {
    expect(H.isLikelyNavMenuPanelInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 400,
      isNavTagOrRole: true,
    })).toBe(true);
  });

  test('accepts a div containing a nav descendant', () => {
    expect(H.isLikelyNavMenuPanelInfo({
      visibility: 'visible', opacity: '1', width: 200, height: 300,
      hasNavDescendant: true,
    })).toBe(true);
  });

  test('accepts a plain panel with a real list of nav links (>= 5), no nav tag/role/descendant', () => {
    // The Bootstrap ".navbar-collapse" shape: a plain <ul>/<div> of <li><a>
    // items with no <nav> wrapper or descendant of its own.
    expect(H.isLikelyNavMenuPanelInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 400,
      linkCount: 5,
    })).toBe(true);
  });

  test('rejects a panel with only a couple of links (below the 5-link floor) and no nav tag/role', () => {
    expect(H.isLikelyNavMenuPanelInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 400,
      linkCount: 3,
    })).toBe(false);
  });

  test('rejects a thin full-width bar even with nav semantics (height floor)', () => {
    // The wtatennis.com shape: a full-width sticky nav bar is not a
    // multi-item dropdown panel and must never qualify here.
    expect(H.isLikelyNavMenuPanelInfo({
      visibility: 'visible', opacity: '1', width: 400, height: 60,
      isNavTagOrRole: true,
    })).toBe(false);
  });

  test('rejects a narrow tall sliver even with nav semantics (width floor)', () => {
    expect(H.isLikelyNavMenuPanelInfo({
      visibility: 'visible', opacity: '1', width: 50, height: 400,
      isNavTagOrRole: true,
    })).toBe(false);
  });

  test('classifyNavMenuPanelStateInfo: display:none is collapsed, full panel is expanded', () => {
    expect(H.classifyNavMenuPanelStateInfo({
      display: 'none', width: 300, height: 400, isNavTagOrRole: true,
    })).toBe('collapsed');
    expect(H.classifyNavMenuPanelStateInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 400, isNavTagOrRole: true,
    })).toBe('expanded');
  });

  test('classifyNavMenuPanelStateInfo: a mid-size shape is ambiguous, not collapsed or expanded', () => {
    expect(H.classifyNavMenuPanelStateInfo({
      visibility: 'visible', opacity: '1', width: 60, height: 40, isNavTagOrRole: true,
    })).toBe('ambiguous');
  });

  test('regression: the wtatennis.com thin-bar shape is ambiguous here too, never expanded', () => {
    expect(H.classifyNavMenuPanelStateInfo({
      visibility: 'visible', opacity: '1', width: 400, height: 60, isNavTagOrRole: true,
    })).toBe('ambiguous');
  });
});

describe('isLikelyNavMenuInfo', () => {
  // No position field at all — WordPress/Divi-style dropdowns commonly
  // expand in place (static/relative/absolute), not as a fixed overlay.
  test('accepts a <nav>-tagged or role="navigation" dropdown regardless of position', () => {
    expect(H.isLikelyNavMenuInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 400,
      isNavTagOrRole: true,
    })).toBe(true);
  });

  test('accepts a plain UL/DIV submenu with a real list of links (>= 3)', () => {
    expect(H.isLikelyNavMenuInfo({
      visibility: 'visible', opacity: '1', width: 200, height: 150,
      linkCount: 4,
    })).toBe(true);
  });

  test('accepts an element that wraps a <nav> descendant', () => {
    expect(H.isLikelyNavMenuInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 60,
      hasNavDescendant: true,
    })).toBe(true);
  });

  test('rejects with no nav signal at all', () => {
    expect(H.isLikelyNavMenuInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 400,
    })).toBe(false);
  });

  test('rejects a CMP-style surface with only 2 buttons, not a real link list', () => {
    expect(H.isLikelyNavMenuInfo({
      visibility: 'visible', opacity: '1', width: 300, height: 150,
      linkCount: 2,
    })).toBe(false);
  });

  test('rejects a tiny sliver or hidden/invisible element', () => {
    expect(H.isLikelyNavMenuInfo({
      visibility: 'visible', opacity: '1', width: 10, height: 5,
      isNavTagOrRole: true,
    })).toBe(false);
    expect(H.isLikelyNavMenuInfo({
      visibility: 'hidden', opacity: '1', width: 300, height: 400,
      isNavTagOrRole: true,
    })).toBe(false);
    expect(H.isLikelyNavMenuInfo({
      visibility: 'visible', opacity: '0', width: 300, height: 400,
      isNavTagOrRole: true,
    })).toBe(false);
  });
});

describe('pickReadableAgainstSurface', () => {
  test('white-on-light-gray picks black, not theme white', () => {
    const lightGray = H.parseCssRgb('rgb(232,232,232)');
    expect(H.pickReadableAgainstSurface(lightGray, '#ffffff', 3.0).toLowerCase())
      .toBe('#000000');
  });

  test('keeps preferred when it already contrasts', () => {
    const dark = H.parseCssRgb('rgb(20,20,20)');
    expect(H.pickReadableAgainstSurface(dark, '#ffffff', 3.0).toLowerCase())
      .toBe('#ffffff');
  });
});

describe('background-image classification', () => {
  test('gradients clear; url() photos do not', () => {
    expect(H.isGradientBackgroundImage('linear-gradient(#111, #333)')).toBe(true);
    expect(H.isGradientBackgroundImage('radial-gradient(circle, #000, #444)')).toBe(true);
    expect(H.isGradientBackgroundImage('url("https://cdn.example/hero.jpg")')).toBe(false);
    expect(H.isPhotographicBackgroundImage('url("https://cdn.example/hero.jpg")')).toBe(true);
    expect(H.isPhotographicBackgroundImage('linear-gradient(#111, #333)')).toBe(false);
    expect(H.isGradientBackgroundImage('none')).toBe(false);
  });

  test('isLoaderBackgroundImageUrl flags loader/spinner assets, not unrelated images', () => {
    // UC Davis OASIS shape: a static loading-spinner GIF set as an
    // element's background-image, normally hidden behind an opaque
    // covering background-color our own transparency rule strips.
    expect(H.isLoaderBackgroundImageUrl(
      'url(/resources-core/ls/images/loader.circle.meduim.gif)'
    )).toBe(true);
    expect(H.isLoaderBackgroundImageUrl('url("https://cdn.example/spinner.svg")')).toBe(true);
    expect(H.isLoaderBackgroundImageUrl("url('/assets/throbber.png')")).toBe(true);
    // Case-insensitive, and matches regardless of quoting style.
    expect(H.isLoaderBackgroundImageUrl('url(/img/LOADER-dark.png)')).toBe(true);
    // Unrelated photos/hero images must not be swept up.
    expect(H.isLoaderBackgroundImageUrl('url("https://cdn.example/hero.jpg")')).toBe(false);
    // Deliberately narrow: bare "spin"/"load" substrings inside unrelated
    // words must not false-positive (e.g. a "download" or "spindle" asset).
    expect(H.isLoaderBackgroundImageUrl('url(/img/download-icon.png)')).toBe(false);
    expect(H.isLoaderBackgroundImageUrl('url(/img/spindle.png)')).toBe(false);
    expect(H.isLoaderBackgroundImageUrl('none')).toBe(false);
    expect(H.isLoaderBackgroundImageUrl('linear-gradient(#111, #333)')).toBe(false);
    expect(H.isLoaderBackgroundImageUrl('')).toBe(false);
  });

  test('shouldClearLayoutGradient on large layout nodes, never url()', () => {
    expect(H.shouldClearLayoutGradient({
      tag: 'DIV',
      width: 320,
      height: 180,
      vh: 800,
      vw: 400,
      backgroundImage: 'linear-gradient(#fff, #eee)',
    })).toBe(true);
    expect(H.shouldClearLayoutGradient({
      tag: 'APP-MAIN',
      width: 400,
      height: 500,
      vh: 800,
      vw: 400,
      backgroundImage: 'linear-gradient(#111, #222)',
    })).toBe(true);
    expect(H.shouldClearLayoutGradient({
      tag: 'DIV',
      width: 320,
      height: 180,
      vh: 800,
      vw: 400,
      backgroundImage: 'url("https://cdn.example/hero.jpg")',
    })).toBe(false);
    expect(H.isCustomLayoutElement({
      tag: 'APP-MAIN', width: 400, height: 500, vh: 800, vw: 400,
    })).toBe(true);
    expect(H.isCustomElementTag('APP-MAIN')).toBe(true);
    expect(H.isCustomElementTag('DIV')).toBe(false);
  });

  test('never clears html or body gradients', () => {
    const rootGrad = {
      width: 400,
      height: 800,
      vh: 800,
      vw: 400,
      backgroundImage: 'linear-gradient(135deg, #000000 0%, #000000 52%, #ffffff 52%, #ffffff 100%)',
    };
    expect(H.shouldClearLayoutGradient({ ...rootGrad, tag: 'HTML' })).toBe(false);
    expect(H.shouldClearLayoutGradient({ ...rootGrad, tag: 'BODY' })).toBe(false);
    expect(H.shouldClearShellBackground({ ...rootGrad, tag: 'HTML', opaqueFill: true })).toBe(false);
    expect(H.shouldClearShellBackground({ ...rootGrad, tag: 'BODY', opaqueFill: true })).toBe(false);
  });

  test('does not clear AI Overview collapse-fade overlays', () => {
    const fade = {
      tag: 'DIV',
      width: 358,
      height: 120,
      vh: 844,
      vw: 390,
      backgroundImage: 'linear-gradient(rgb(255, 255, 255), rgb(34, 36, 42))',
      opaqueFill: false,
    };
    expect(H.shouldClearLayoutGradient(fade)).toBe(true);
    expect(H.shouldClearLayoutGradient({ ...fade, collapseFade: true })).toBe(false);
    expect(H.shouldClearShellBackground(fade)).toBe(true);
    expect(H.shouldClearShellBackground({ ...fade, collapseFade: true })).toBe(false);
    // Session 8c: Safari's `transparent` stop counts, so a fade from it is
    // a fade (kept for the fade rule), not an opaque band to clear.
    const safariFade = { ...fade, backgroundImage: 'linear-gradient(transparent, rgb(34, 36, 42))' };
    expect(H.shouldClearLayoutGradient(safariFade)).toBe(false);
    expect(H.shouldClearShellBackground(safariFade)).toBe(false);
  });
});

describe('SPA shell helpers', () => {
  test('known root ids and large area qualify', () => {
    expect(H.isSpaShellId('app')).toBe(true);
    expect(H.isSpaShellId('app-mount')).toBe(true);
    expect(H.isSpaShellId('__next')).toBe(true);
    expect(H.isSpaShellId('content')).toBe(false);
    expect(H.isLargeLayoutShell({
      id: 'app', width: 10, height: 10, vh: 800, vw: 400,
    })).toBe(true);
    expect(H.isLargeLayoutShell({
      id: '', width: 400, height: 500, vh: 800, vw: 400,
    })).toBe(true);
    expect(H.isLargeLayoutShell({
      id: '', width: 100, height: 40, vh: 800, vw: 400,
    })).toBe(false);
  });

  test('shouldClearShellBackground: gradient and opaque fill; not photos or overlays', () => {
    expect(H.shouldClearShellBackground({
      id: 'app',
      width: 400,
      height: 800,
      vh: 800,
      vw: 400,
      backgroundImage: 'linear-gradient(#313338, #1e1f22)',
      opaqueFill: false,
    })).toBe(true);
    expect(H.shouldClearShellBackground({
      id: 'app',
      width: 400,
      height: 800,
      vh: 800,
      vw: 400,
      backgroundImage: 'none',
      opaqueFill: true,
    })).toBe(true);
    expect(H.shouldClearShellBackground({
      id: 'app',
      width: 400,
      height: 800,
      vh: 800,
      vw: 400,
      backgroundImage: 'url("https://cdn.discordapp.com/bg.png")',
      opaqueFill: true,
    })).toBe(false);
    expect(H.shouldClearShellBackground({
      id: 'app',
      width: 400,
      height: 800,
      vh: 800,
      vw: 400,
      backgroundImage: 'linear-gradient(#000, #111)',
      overlayRoot: true,
    })).toBe(false);
  });
});

describe('isOverlayChrome / isInsideFloatingBanner (jsdom)', () => {
  test('detects dialog roles and descendants', () => {
    document.body.innerHTML = `
      <div role="dialog" id="dlg"><div class="inner" id="inner">Hi</div></div>
      <div role="alertdialog" id="alert">Alert</div>
      <div id="plain">Plain</div>
    `;
    expect(H.isOverlayRoot(document.getElementById('dlg'))).toBe(true);
    expect(H.isOverlayRoot(document.getElementById('inner'))).toBe(false);
    expect(H.isOverlayChrome(document.getElementById('dlg'))).toBe(true);
    expect(H.isOverlayChrome(document.getElementById('inner'))).toBe(true);
    expect(H.isOverlayChrome(document.getElementById('alert'))).toBe(true);
    expect(H.isOverlayChrome(document.getElementById('plain'))).toBe(false);
  });

  test('treats menu and listbox as overlay roots', () => {
    document.body.innerHTML = `
      <div role="menu" id="menu"><button id="mi">Item</button></div>
      <div role="listbox" id="lb"><div role="option" id="opt">One</div></div>
    `;
    expect(H.isOverlayRoot(document.getElementById('menu'))).toBe(true);
    expect(H.isOverlayRoot(document.getElementById('lb'))).toBe(true);
    expect(H.isOverlayRoot(document.getElementById('opt'))).toBe(false);
    expect(H.isOverlayChrome(document.getElementById('mi'))).toBe(true);
    expect(H.isOverlayChrome(document.getElementById('opt'))).toBe(true);
  });

  test('detects non-fullscreen fixed banner roots and ancestors', () => {
    document.body.innerHTML = `
      <div id="banner" style="position:fixed; z-index:100; bottom:0; left:0; right:0; height:80px;">
        <div id="card" style="background:white;">Signed out</div>
      </div>
    `;
    const banner = document.getElementById('banner');
    banner.getBoundingClientRect = () => ({
      width: 400, height: 80, top: 720, left: 0, bottom: 800, right: 400,
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });

    expect(H.isFloatingBannerRoot(banner)).toBe(true);
    expect(H.isFloatingBannerRoot(document.getElementById('card'))).toBe(false);
    expect(H.isInsideFloatingBanner(document.getElementById('card'))).toBe(true);
    expect(H.isInsideFloatingBanner(banner)).toBe(false);
  });

  test('treats native dialog and popover as overlay roots', () => {
    document.body.innerHTML = `
      <dialog id="dlg"><button>OK</button></dialog>
      <div id="tip" popover><button>Close</button></div>
      <div id="plain">Plain</div>
    `;
    expect(H.isOverlayRoot(document.getElementById('dlg'))).toBe(true);
    expect(H.isOverlayRoot(document.getElementById('tip'))).toBe(true);
    expect(H.isOverlayRoot(document.getElementById('plain'))).toBe(false);
    expect(H.isOverlayChrome(document.getElementById('dlg').querySelector('button'))).toBe(true);
  });
});

describe('effectiveBackground (jsdom)', () => {
  // Session 8 (X-9): Airbnb's category pill is a gradient span under a
  // position:relative label. jsdom doesn't parse gradients, so styles are
  // stubbed by id; jsdom rects are all zero, so "covers" holds.
  test('sees an opaque gradient and a fill layer under a positioned node', () => {
    document.body.innerHTML = `
      <a id="chip"><span id="fill"></span><span id="label">Homes</span><span id="flat">Static</span></a>
      <div id="grad"><span id="ongrad">x</span></div>
      <div id="fade"><span id="onfade">x</span></div>
    `;
    const base = { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', position: 'static', visibility: 'visible', opacity: '1' };
    const styles = {
      chip: { position: 'relative' },
      fill: { position: 'absolute', backgroundImage: 'linear-gradient(rgb(255, 255, 255), rgb(245, 245, 245))' },
      label: { position: 'relative' },
      grad: { backgroundImage: 'linear-gradient(rgb(255, 255, 255), rgb(255, 255, 255))' },
      fade: { backgroundImage: 'linear-gradient(rgba(255, 255, 255, 0), rgb(255, 255, 255))' },
    };
    const getStyle = el => ({ ...base, ...(styles[el.id] || {}) });
    const bg = id => H.effectiveBackground(document.getElementById(id), getStyle, '#112233');
    expect(bg('label')).toEqual({ r: 250, g: 250, b: 250, a: 1 });
    // A static node never looks for a layer under it.
    expect(bg('flat')).toEqual({ r: 17, g: 34, b: 51, a: 1 });
    expect(bg('ongrad')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    // A fade isn't a fill.
    expect(bg('onfade')).toEqual({ r: 17, g: 34, b: 51, a: 1 });
  });

  // Session 11 (DP-1): Depop's Buy/Sell toggle. The links are static grid
  // items with z-index 1 over an absolute thumb painted a light gradient.
  test('a z-indexed static item sits on the fill layer under it', () => {
    document.body.innerHTML = `<nav id="track"><span id="thumb"></span><a id="buy"><p id="buyText">Buy</p></a></nav>`;
    const base = { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', position: 'static', zIndex: 'auto', visibility: 'visible', opacity: '1' };
    const styles = {
      track: { position: 'relative' },
      thumb: { position: 'absolute', backgroundImage: 'linear-gradient(rgb(251, 246, 241) 0%, rgb(226, 232, 247) 100%)' },
      buy: { zIndex: '1' },
    };
    const getStyle = el => ({ ...base, ...(styles[el.id] || {}) });
    expect(H.effectiveBackground(document.getElementById('buyText'), getStyle, '#112233')).toEqual({ r: 239, g: 239, b: 244, a: 1 });
    styles.buy = {};
    expect(H.effectiveBackground(document.getElementById('buyText'), getStyle, '#112233')).toEqual({ r: 17, g: 34, b: 51, a: 1 });
  });

  test('walks to the first opaque ancestor, else theme hex', () => {
    document.body.innerHTML = `
      <div id="card" style="background-color: rgb(232, 232, 232);">
        <span id="label" style="background-color: transparent;">Zestimate</span>
      </div>
    `;
    const label = document.getElementById('label');
    const card = document.getElementById('card');
    const fromCard = H.effectiveBackground(label, getComputedStyle, '#112233');
    expect(fromCard).toEqual(H.parseCssRgb(getComputedStyle(card).backgroundColor)
      || H.parseCssRgb('rgb(232, 232, 232)'));
    expect(fromCard.r).toBeGreaterThan(200);

    document.body.innerHTML = `<span id="glass" style="background-color: transparent;">Hi</span>`;
    const fallback = H.effectiveBackground(
      document.getElementById('glass'),
      getComputedStyle,
      '#102030'
    );
    expect(fallback).toEqual({ r: 16, g: 32, b: 48, a: 1 });
  });

  test('an optional cache returns identical results and short-circuits repeat lookups', () => {
    document.body.innerHTML = `
      <div id="card" style="background-color: rgb(232, 232, 232);">
        <span id="labelA" style="background-color: transparent;">A</span>
        <span id="labelB" style="background-color: transparent;">B</span>
      </div>
    `;
    const labelA = document.getElementById('labelA');
    const labelB = document.getElementById('labelB');

    const uncached = H.effectiveBackground(labelA, getComputedStyle, '#112233');

    const cache = new WeakMap();
    let calls = 0;
    const countingGetStyle = (el) => { calls++; return getComputedStyle(el); };

    const cachedA = H.effectiveBackground(labelA, countingGetStyle, '#112233', cache);
    expect(cachedA).toEqual(uncached);
    const callsAfterFirst = calls;
    expect(callsAfterFirst).toBeGreaterThan(0);

    // labelB shares the same resolved ancestor (card) — a second lookup
    // through a sibling should hit the cache before ever reaching `card`
    // again, so it can't cost as many getStyle calls as the first lookup did.
    const cachedB = H.effectiveBackground(labelB, countingGetStyle, '#112233', cache);
    expect(cachedB).toEqual(uncached);
    expect(calls - callsAfterFirst).toBeLessThan(callsAfterFirst);

    // A direct repeat lookup for the same element is served entirely from
    // cache — zero additional getStyle calls.
    const callsBeforeRepeat = calls;
    const cachedARepeat = H.effectiveBackground(labelA, countingGetStyle, '#112233', cache);
    expect(cachedARepeat).toEqual(uncached);
    expect(calls).toBe(callsBeforeRepeat);
  });
});

describe('isLikelyModalCard / findInnerModalCard (jsdom)', () => {
  test('finds the inner card under a full-viewport scrim', () => {
    document.body.innerHTML = `
      <div id="scrim" style="position:fixed; z-index:50; inset:0;">
        <div id="sheet" style="position:fixed; z-index:51;">
          Get the full AI Mode experience with the Google app
          <button>Continue</button>
        </div>
      </div>
    `;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
    const scrim = document.getElementById('scrim');
    const sheet = document.getElementById('sheet');
    scrim.getBoundingClientRect = () => ({
      width: 400, height: 800, top: 0, left: 0, bottom: 800, right: 400,
    });
    sheet.getBoundingClientRect = () => ({
      width: 320, height: 240, top: 200, left: 40, bottom: 440, right: 360,
    });

    expect(H.isLikelyModalCard(scrim)).toBe(false);
    expect(H.isLikelyModalCard(sheet)).toBe(true);
    expect(H.findInnerModalCard(scrim)).toBe(sheet);
  });

  test('finds an in-flow (non-fixed) inner card under a non-ARIA covering scrim (Google scorecard shape)', () => {
    // A custom bottom-sheet widget with no role="dialog"/aria-modal at all —
    // the scrim is a plain position:fixed div, and the card inside it is an
    // ordinary in-flow (position:static) block, not itself position:fixed.
    // findInnerModalCard/isModalCardShape must not require ARIA or a fixed
    // inner card ("any in-flow position is fine" for the inner card).
    document.body.innerHTML = `
      <div id="scrim" style="position:fixed; inset:0;">
        <div id="card" style="position:static;">
          Round of 16 - Arthur Ashe Stadium - Live
          <button>Close</button>
        </div>
      </div>
    `;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    const scrim = document.getElementById('scrim');
    const card = document.getElementById('card');
    scrim.getBoundingClientRect = () => ({
      width: 390, height: 844, top: 0, left: 0, bottom: 844, right: 390,
    });
    card.getBoundingClientRect = () => ({
      width: 350, height: 320, top: 250, left: 20, bottom: 570, right: 370,
    });

    expect(scrim.getAttribute('role')).toBeNull();
    expect(card.getAttribute('role')).toBeNull();
    expect(H.findInnerModalCard(scrim)).toBe(card);
  });
});

describe('isLikelyNavDrawer / isLikelyNavMenu never override ARIA dialogs (jsdom)', () => {
  // Regression: a CMP preference center (OneTrust et al.) is role="dialog"
  // + aria-modal, full-viewport, position:fixed, and commonly contains many
  // links (privacy policy, vendor list, cookie settings) — everything
  // isLikelyNavDrawer looks for. reopaqueOverlays already correctly makes a
  // covering-sheet dialog transparent; isLikelyNavDrawer must not re-claim
  // it and repaint it into a curtain.
  test('a full-viewport role="dialog" consent center is never a nav drawer', () => {
    document.body.innerHTML = `
      <div id="pc-sdk" role="dialog" aria-modal="true" style="position:fixed; inset:0;">
        <nav>
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms</a>
          <a href="/cookies">Cookie Settings</a>
          <a href="/vendors/1">Vendor A</a>
          <a href="/vendors/2">Vendor B</a>
          <a href="/vendors/3">Vendor C</a>
        </nav>
        <button>Accept All</button>
      </div>
    `;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
    const dialog = document.getElementById('pc-sdk');
    dialog.getBoundingClientRect = () => ({
      width: 400, height: 800, top: 0, left: 0, bottom: 800, right: 400,
    });

    expect(H.isLikelyNavDrawer(dialog)).toBe(false);
    expect(H.isLikelyNavMenu(dialog)).toBe(false);
  });

  test('the same shape without dialog semantics IS a nav drawer', () => {
    document.body.innerHTML = `
      <nav id="hamburger" style="position:fixed; inset:0;">
        <a href="/a">A</a><a href="/b">B</a><a href="/c">C</a>
        <a href="/d">D</a><a href="/e">E</a>
      </nav>
    `;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
    const nav = document.getElementById('hamburger');
    nav.getBoundingClientRect = () => ({
      width: 400, height: 800, top: 0, left: 0, bottom: 800, right: 400,
    });

    expect(H.isLikelyNavDrawer(nav)).toBe(true);
    expect(H.isLikelyNavMenu(nav)).toBe(true);
  });
});

describe('classifyNavDrawerState / isNavDrawerOpenTransition (jsdom)', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
  });

  test('a drawer collapsed via display:none, then revealed, is a genuine open transition', () => {
    document.body.innerHTML = `
      <nav id="drawer" style="display:none; position:fixed; inset:0;">
        <a href="/a">A</a><a href="/b">B</a><a href="/c">C</a>
        <a href="/d">D</a><a href="/e">E</a>
      </nav>
    `;
    const nav = document.getElementById('drawer');
    nav.getBoundingClientRect = () => ({
      width: 0, height: 0, top: 0, left: 0, bottom: 0, right: 0,
    });

    const collapsedState = H.classifyNavDrawerState(nav);
    expect(collapsedState).toBe('collapsed');

    nav.style.display = 'block';
    nav.getBoundingClientRect = () => ({
      width: 400, height: 800, top: 0, left: 0, bottom: 800, right: 400,
    });
    const expandedState = H.classifyNavDrawerState(nav);
    expect(expandedState).toBe('expanded');

    expect(H.isNavDrawerOpenTransition(collapsedState, expandedState)).toBe(true);
  });

  test('regression: wtatennis.com-style ambient nav (relative -> sticky) is never a genuine open transition', () => {
    // Reproduces the exact historical failure: an always-visible <nav> that
    // the site's own scroll-driven class toggles from position:relative to
    // position:sticky, with no size/visibility change at all. It must
    // classify as 'ambiguous' both before and after, and the ambiguous ->
    // expanded step must never register as an open transition.
    document.body.innerHTML = `
      <nav id="main-nav" class="main-navigation" style="position:relative; top:0; left:0;">
        <a href="/a">A</a><a href="/b">B</a><a href="/c">C</a>
        <a href="/d">D</a><a href="/e">E</a>
      </nav>
    `;
    const nav = document.getElementById('main-nav');
    nav.getBoundingClientRect = () => ({
      width: 400, height: 60, top: 0, left: 0, bottom: 60, right: 400,
    });

    const beforeState = H.classifyNavDrawerState(nav);
    expect(beforeState).toBe('ambiguous');

    nav.classList.add('scroll-lock');
    nav.style.position = 'sticky';
    // Size/visibility unchanged — only position flips, exactly as the
    // site's own scroll-lock class does.
    const afterState = H.classifyNavDrawerState(nav);
    expect(afterState).toBe('expanded');

    expect(H.isNavDrawerOpenTransition(beforeState, afterState)).toBe(false);
  });
});

describe('classifyNavMenuPanelState (jsdom)', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
  });

  test('regression: a Bootstrap-style collapse-in-place menu (UC Davis OASIS shape) is a genuine open transition', () => {
    // No position:fixed/sticky anywhere — the menu simply toggles
    // display:none -> block in normal document flow, which is exactly what
    // makes it invisible to classifyNavDrawerState (requires a position) but
    // is exactly what this position-agnostic path exists to catch.
    document.body.innerHTML = `
      <ul id="menu" class="navbar-collapse" style="display:none;">
        <li><a href="/schedule-builder">Schedule Builder</a></li>
        <li><a href="/my-schedule">My Schedule</a></li>
        <li><a href="/my-records">My Records</a></li>
        <li><a href="/my-messages">My Messages</a></li>
        <li><a href="/sign-out">Sign Out</a></li>
      </ul>
    `;
    const menu = document.getElementById('menu');
    menu.getBoundingClientRect = () => ({
      width: 0, height: 0, top: 0, left: 0, bottom: 0, right: 0,
    });

    const collapsedState = H.classifyNavMenuPanelState(menu);
    expect(collapsedState).toBe('collapsed');

    menu.style.display = 'block';
    menu.getBoundingClientRect = () => ({
      width: 400, height: 320, top: 60, left: 0, bottom: 380, right: 400,
    });
    const expandedState = H.classifyNavMenuPanelState(menu);
    expect(expandedState).toBe('expanded');

    expect(H.isNavDrawerOpenTransition(collapsedState, expandedState)).toBe(true);
  });

  test('an ordinary always-visible <nav> with no collapsed history is never treated as freshly opened', () => {
    // First sighting: no prior history recorded yet, so even though this
    // already qualifies as 'expanded' on the very first read, there is
    // nothing here for a caller to treat as a transition — the WeakMap in
    // content.js only ever records a baseline on first sight and never
    // paints from that alone (verified at the content.js integration level,
    // not by this pure function, but the state value returned here is what
    // makes that safe: it has no way to distinguish "always was open" from
    // "just opened" on a single read).
    document.body.innerHTML = `
      <nav id="sidebar" style="position:static;">
        <a href="/a">A</a><a href="/b">B</a><a href="/c">C</a>
      </nav>
    `;
    const nav = document.getElementById('sidebar');
    nav.getBoundingClientRect = () => ({
      width: 300, height: 400, top: 0, left: 0, bottom: 400, right: 300,
    });
    expect(H.classifyNavMenuPanelState(nav)).toBe('expanded');
    // isNavDrawerOpenTransition(undefined, 'expanded') is exercised directly
    // in the isNavDrawerOpenTransition describe block above.
  });
});

describe('shouldSkipBrightElement modal card', () => {
  test('skips painted modal-card roots', () => {
    expect(H.shouldSkipBrightElement({
      tag: 'DIV', width: 320, height: 220, modalCard: true,
    })).toBe(true);
  });
});

describe('parseCssRgb space-separated', () => {
  test('parses modern rgb() syntax', () => {
    expect(H.parseCssRgb('rgb(255 255 255)')).toEqual({
      r: 255, g: 255, b: 255, a: 1,
    });
    expect(H.parseCssRgb('rgb(10 20 30 / 0.5)')).toEqual({
      r: 10, g: 20, b: 30, a: 0.5,
    });
  });
});

describe('light-theme / stacked-label helpers', () => {
  test('isThemeBackgroundLight matches Sepia and skips dark fills', () => {
    expect(H.isThemeBackgroundLight('#F1EADF')).toBe(true);
    expect(H.isThemeBackgroundLight('#F2F2F7')).toBe(true);
    expect(H.isThemeBackgroundLight('#000000')).toBe(false);
    expect(H.isThemeBackgroundLight('#1C1C1E')).toBe(false);
  });

  test('SWP-6: mutedTextLift lifts a neutral gray to 4.5:1 on the theme, hue kept; hues and readable text untouched', () => {
    const dark = { r: 28, g: 28, b: 30, a: 1 };
    const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const up = H.mutedTextLift({ r: 108, g: 108, b: 108, a: 1 }, dark, 4.5);
    expect(up).not.toBeNull();
    expect(ratio(up, dark)).toBeGreaterThanOrEqual(4.5);
    expect(Math.max(up.r, up.g, up.b) - Math.min(up.r, up.g, up.b)).toBeLessThanOrEqual(24);
    expect(H.mutedTextLift({ r: 220, g: 220, b: 220, a: 1 }, dark, 4.5)).toBeNull();
    expect(H.mutedTextLift({ r: 200, g: 40, b: 40, a: 1 }, dark, 4.5)).toBeNull();
    const red = H.mutedTextLift({ r: 218, g: 18, b: 73, a: 1 }, dark, 4.5, true);
    expect(ratio(red, dark)).toBeGreaterThanOrEqual(4.5);
    expect(red.r).toBeGreaterThan(red.g);
    const light = { r: 242, g: 242, b: 247, a: 1 };
    const down = H.mutedTextLift({ r: 150, g: 150, b: 150, a: 1 }, light, 4.5);
    expect(ratio(down, light)).toBeGreaterThanOrEqual(4.5);
  });

  test('isStackedDuplicateLabel detects sibling copies of the same caption', () => {
    const parent = document.createElement('div');
    const a = document.createElement('span');
    a.textContent = 'Visit';
    const b = document.createElement('span');
    b.textContent = 'Visit';
    const other = document.createElement('span');
    other.textContent = 'Save';
    parent.appendChild(a);
    parent.appendChild(b);
    parent.appendChild(other);
    document.body.appendChild(parent);
    expect(H.isStackedDuplicateLabel(a)).toBe(true);
    expect(H.isStackedDuplicateLabel(b)).toBe(true);
    expect(H.isStackedDuplicateLabel(other)).toBe(false);
    parent.remove();
  });

  test('painted aria-hidden host stats are not stacked duplicate labels', () => {
    const card = document.createElement('div');
    const srOnly = document.createElement('span');
    srOnly.textContent = '466 reviews';
    const visual = document.createElement('div');
    visual.setAttribute('aria-hidden', 'true');
    const num = document.createElement('span');
    num.textContent = '466';
    const label = document.createElement('span');
    label.textContent = 'Reviews';
    visual.appendChild(num);
    visual.appendChild(label);
    card.appendChild(srOnly);
    card.appendChild(visual);
    document.body.appendChild(card);
    expect(H.isStackedDuplicateLabel(visual)).toBe(false);
    expect(H.isStackedDuplicateLabel(num)).toBe(false);
    expect(H.isStackedDuplicateLabel(label)).toBe(false);
    card.remove();
  });

  test('painted aria-hidden icon wrappers are not stacked duplicate labels', () => {
    const button = document.createElement('button');
    button.setAttribute('aria-label', 'Share');
    const wrap = document.createElement('span');
    wrap.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    wrap.appendChild(svg);
    button.appendChild(wrap);
    document.body.appendChild(button);
    expect(H.isStackedDuplicateLabel(wrap)).toBe(false);
    button.remove();
  });

  test('isUnpaintedForContrast skips hidden and zero-size, not visible aria-hidden', () => {
    expect(H.isUnpaintedForContrast({
      visibility: 'visible',
      opacity: '1',
      display: 'block',
      width: 46,
      height: 16,
    })).toBe(false);
    expect(H.isUnpaintedForContrast({
      visibility: 'hidden',
      opacity: '1',
      display: 'block',
      width: 46,
      height: 16,
    })).toBe(true);
    expect(H.isUnpaintedForContrast({
      visibility: 'visible',
      opacity: '0',
      display: 'block',
      width: 46,
      height: 16,
    })).toBe(true);
    expect(H.isUnpaintedForContrast({
      visibility: 'visible',
      opacity: '1',
      display: 'none',
      width: 46,
      height: 16,
    })).toBe(true);
    expect(H.isUnpaintedForContrast({
      visibility: 'visible',
      opacity: '1',
      display: 'block',
      width: 0,
      height: 16,
    })).toBe(true);
  });

  test('Airbnb-dark body gray on a dark theme background needs a readable rewrite', () => {
    const bodyGray = H.parseCssRgb('rgb(34, 34, 34)');
    const maroon = H.parseHexColor('#300005');
    expect(H.hasPoorContrast(bodyGray, maroon, 3.0)).toBe(true);
    expect(H.pickReadableAgainstSurface(maroon, '#F5D0D8', 3.0).toLowerCase())
      .toBe('#f5d0d8');
  });
});

describe('isAdNetworkHost', () => {
  test('matches GPT / safeframe and common ad networks', () => {
    expect(H.isAdNetworkHost(
      'dd601337fa00fdfc2c2f9bc6fab8b286.safeframe.googlesyndication.com'
    )).toBe(true);
    expect(H.isAdNetworkHost('googlesyndication.com')).toBe(true);
    expect(H.isAdNetworkHost('securepubads.g.doubleclick.net')).toBe(true);
    expect(H.isAdNetworkHost('aax.amazon-adsystem.com')).toBe(true);
    expect(H.isAdNetworkHost('ib.adnxs.com')).toBe(true);
  });

  test('leaves normal sites alone', () => {
    expect(H.isAdNetworkHost('fox5sandiego.com')).toBe(false);
    expect(H.isAdNetworkHost('www.google.com')).toBe(false);
    expect(H.isAdNetworkHost('wikipedia.org')).toBe(false);
    expect(H.isAdNetworkHost('')).toBe(false);
  });

  test('matches newly-added exchange / creative-CDN suffixes', () => {
    expect(H.isAdNetworkHost('secure.indexexchange.com')).toBe(true);
    expect(H.isAdNetworkHost('www8.smartadserver.com')).toBe(true);
    expect(H.isAdNetworkHost('track.adform.net')).toBe(true);
    expect(H.isAdNetworkHost('a.adroll.com')).toBe(true);
    expect(H.isAdNetworkHost('sonobi.com')).toBe(true);
    expect(H.isAdNetworkHost('gumgum.com')).toBe(true);
  });
});

describe('isAmpPrivacyFrameHost', () => {
  test('matches amp-privacy consent portals', () => {
    expect(H.isAmpPrivacyFrameHost('amp-privacy.fox5sandiego.com')).toBe(true);
    expect(H.isAmpPrivacyFrameHost('amp-privacy.example.com')).toBe(true);
  });

  test('leaves the AMP article host and normal sites alone', () => {
    expect(H.isAmpPrivacyFrameHost('fox5sandiego.com')).toBe(false);
    expect(H.isAmpPrivacyFrameHost('www.fox5sandiego.com')).toBe(false);
    expect(H.isAmpPrivacyFrameHost('example.com')).toBe(false);
  });
});

describe('isAmpOverlayChromeInfo', () => {
  test('flags AMP runtime tags and consent overlay classes', () => {
    expect(H.isAmpOverlayChromeInfo({ tag: 'AMP-CONSENT' })).toBe(true);
    expect(H.isAmpOverlayChromeInfo({ tag: 'AMP-STICKY-AD' })).toBe(true);
    expect(H.isAmpOverlayChromeInfo({ tag: 'DIV', className: 'popupOverlay' })).toBe(true);
    expect(H.isAmpOverlayChromeInfo({ tag: 'HEADER', className: 'amp-wp-header' })).toBe(false);
  });
});

describe('hasAdNetworkIframeAmong', () => {
  test('true when any hostname in the list is a known ad network', () => {
    expect(H.hasAdNetworkIframeAmong([
      'example.com',
      'securepubads.g.doubleclick.net',
    ])).toBe(true);
  });

  test('false for an empty list or all-unrelated hostnames', () => {
    expect(H.hasAdNetworkIframeAmong([])).toBe(false);
    expect(H.hasAdNetworkIframeAmong(null)).toBe(false);
    expect(H.hasAdNetworkIframeAmong(['example.com', 'fox5sandiego.com'])).toBe(false);
  });
});

describe('isAdSafeFrameContext', () => {
  test('true when the IAB SafeFrame API or GPT inDapIF flag is present', () => {
    expect(H.isAdSafeFrameContext({ $sf: {} })).toBe(true);
    expect(H.isAdSafeFrameContext({ inDapIF: true })).toBe(true);
  });

  test('false for a normal page window', () => {
    expect(H.isAdSafeFrameContext({})).toBe(false);
    expect(H.isAdSafeFrameContext({ inDapIF: false })).toBe(false);
  });

  test('falls back to the global window when no argument is passed', () => {
    expect(H.isAdSafeFrameContext(null)).toBe(false);
    expect(H.isAdSafeFrameContext()).toBe(false);
  });
});

describe('isLikelyAdSurfaceInfo', () => {
  test('matches GPT / ACM / AdSense / Advertisement wrappers', () => {
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'ASIDE',
      className: 'ad-unit ad-unit--leaderboard ad-unit--billboard',
    })).toBe(true);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'ASIDE',
      className: 'ad-unit ad-unit--adhesion',
    })).toBe(true);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'DIV',
      id: 'google_ads_iframe_/5678/nx.kswb/home_1__container__',
    })).toBe(true);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'DIV',
      id: 'acm-ad-tag-billboard1-billboard1',
      className: 'htl-size-320x50',
    })).toBe(true);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'IFRAME',
      ariaLabel: 'Advertisement',
    })).toBe(true);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'INS',
      className: 'adsbygoogle',
    })).toBe(true);
  });

  test('rejects site chrome and false-positive *ad* words', () => {
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'HEADER',
      id: 'masthead',
      className: 'site-header',
    })).toBe(false);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'SPAN',
      className: 'live-card__badge',
    })).toBe(false);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'DIV',
      className: 'reading-progress',
    })).toBe(false);
    expect(H.isLikelyAdSurfaceInfo({
      tag: 'BUTTON',
      className: 'load-more',
    })).toBe(false);
  });
});

describe('buildAdSurfaceCssNotSelector', () => {
  test('excludes CSS-safe ad tokens as class or id, and aria variants', () => {
    document.body.innerHTML = `
      <div id="root">
        <div class="ad-unit"><span id="inner1">x</span></div>
        <div id="google_ads_iframe_123"><span id="inner2">x</span></div>
        <div class="acm-ad-tag-billboard"></div>
        <ins class="adsbygoogle"></ins>
        <div class="gpt-ad-slot"></div>
        <div class="dfp-ad-box"></div>
        <div class="ad-slot-leaderboard"></div>
        <div class="adslot-bottom"></div>
        <div class="ad-container"></div>
        <div class="adhesion-unit"></div>
        <div aria-label="Advertisement"></div>
        <div aria-label="Sponsored content"></div>
        <div aria-roledescription="advertisement"></div>
        <p class="normal-copy">not an ad</p>
      </div>`;

    const sel = H.buildAdSurfaceCssNotSelector();
    // Unwrap the ":not(:is(...))" to a positive ":is(...)" so .matches()
    // can assert which elements the exclusion is built to catch.
    const positiveSel = sel.replace(/^:not\((.*)\)$/, '$1');

    // Only the CSS-safe subset (AD_SURFACE_CSS_SAFE_TOKENS) is excluded at
    // the stylesheet level — ad-slot/adslot/ad-container/adhesion are
    // deliberately NOT here (see next test).
    const adEls = document.querySelectorAll(
      '.ad-unit, [id^="google_ads_iframe_123"], .acm-ad-tag-billboard, ins.adsbygoogle,' +
      ' .gpt-ad-slot, .dfp-ad-box, [aria-label="Advertisement"],' +
      ' [aria-label="Sponsored content"], [aria-roledescription="advertisement"]'
    );
    expect(adEls.length).toBe(9);
    adEls.forEach((el) => expect(el.matches(positiveSel)).toBe(true));

    expect(document.querySelector('.normal-copy').matches(positiveSel)).toBe(false);

    // Descendants of an ad wrapper are caught too (the "* " fragments).
    expect(document.getElementById('inner1').matches(positiveSel)).toBe(true);
    expect(document.getElementById('inner2').matches(positiveSel)).toBe(true);
  });

  test('collision-prone generic tokens are NOT excluded at the CSS level', () => {
    document.body.innerHTML = `
      <div class="ad-slot-leaderboard"></div>
      <div class="adslot-bottom"></div>
      <div class="ad-container"></div>
      <div class="adhesion-unit"></div>
    `;
    const sel = H.buildAdSurfaceCssNotSelector();
    const positiveSel = sel.replace(/^:not\((.*)\)$/, '$1');
    ['.ad-slot-leaderboard', '.adslot-bottom', '.ad-container', '.adhesion-unit'].forEach((cssSel) => {
      expect(document.querySelector(cssSel).matches(positiveSel)).toBe(false);
    });
  });

  test('regression: a fox5sandiego.com-style covering-sheet curtain carrying a ' +
    'collision-prone ad token is NOT exempted from the universal transparency pass', () => {
    document.body.innerHTML = `
      <div id="curtain" class="adhesion-cookie-consent"
           style="position:fixed;top:0;left:0;width:100vw;height:100vh;background:#fff;"></div>
    `;
    const sel = H.buildAdSurfaceCssNotSelector();
    const positiveSel = sel.replace(/^:not\((.*)\)$/, '$1');
    const curtain = document.getElementById('curtain');
    // Must NOT match the positive ad-surface selector — i.e. must NOT be
    // exempted from getFullStyleSheet's universal
    // `background-color: transparent` rule — even though its class
    // contains the collision-prone "adhesion" token.
    expect(curtain.matches(positiveSel)).toBe(false);
    // Sanity: the JS-only broad matcher still flags it as an ad surface
    // for the additive corrective passes — safe to skip those, unrelated
    // to the curtain bug.
    expect(H.isLikelyAdSurfaceInfo({ tag: 'DIV', className: 'adhesion-cookie-consent' })).toBe(true);
  });

  test('AD_SURFACE_CSS_SAFE_TOKENS is a subset of AD_SURFACE_ID_CLASS_TOKENS', () => {
    H.AD_SURFACE_CSS_SAFE_TOKENS.forEach((token) => {
      expect(H.AD_SURFACE_ID_CLASS_TOKENS).toContain(token);
    });
  });

  test('collision-prone generic tokens are excluded from the CSS-safe subset', () => {
    ['ad-slot', 'adslot', 'ad-container', 'adhesion'].forEach((token) => {
      expect(H.AD_SURFACE_CSS_SAFE_TOKENS).not.toContain(token);
    });
  });

  test('AD_SURFACE_ID_CLASS_TOKENS stays in sync with isLikelyAdSurfaceInfo', () => {
    H.AD_SURFACE_ID_CLASS_TOKENS.forEach((token) => {
      expect(H.isLikelyAdSurfaceInfo({ tag: 'DIV', className: token })).toBe(true);
    });
  });
});

describe('isChatWidgetHost', () => {
  test('matches known chat/support-widget vendors', () => {
    expect(H.isChatWidgetHost('widget.intercom.io')).toBe(true);
    expect(H.isChatWidgetHost('js.intercomcdn.com')).toBe(true);
    expect(H.isChatWidgetHost('static.zdassets.com')).toBe(true);
    expect(H.isChatWidgetHost('js.driftt.com')).toBe(true);
    expect(H.isChatWidgetHost('client.crisp.chat')).toBe(true);
    expect(H.isChatWidgetHost('embed.tawk.to')).toBe(true);
    expect(H.isChatWidgetHost('js-na1.hs-scripts.com')).toBe(true);
  });

  test('leaves normal sites alone', () => {
    expect(H.isChatWidgetHost('fox5sandiego.com')).toBe(false);
    expect(H.isChatWidgetHost('wikipedia.org')).toBe(false);
    expect(H.isChatWidgetHost('')).toBe(false);
  });
});

describe('classifyNativeDarkModeInfo', () => {
  test('GitHub Primer: data-color-mode with dark-theme companion, not yet dark', () => {
    expect(H.classifyNativeDarkModeInfo({
      hasDataColorMode: true, dataColorMode: 'light', hasDarkThemeCompanion: true,
    })).toEqual({ attr: 'data-color-mode', value: 'dark' });
  });

  test('data-color-mode with an ambiguous (non light/dark) value and no companion is not trusted (avoid a false match)', () => {
    // An unrelated attribute that coincidentally shares this name but holds
    // some other value (not the clean light/dark enum) still needs the
    // Primer companion attributes to be trusted.
    expect(H.classifyNativeDarkModeInfo({
      hasDataColorMode: true, dataColorMode: 'auto', hasDarkThemeCompanion: false,
    })).toBeNull();
  });

  test('data-color-mode alone (no Primer companion) is trusted when its value is a clean light/dark enum', () => {
    // Confirmed on joshwcomeau.com: <html data-color-mode="light"> with no
    // data-dark-theme/data-light-theme companion attributes at all — the
    // companion-only check missed this real site's convention entirely.
    expect(H.classifyNativeDarkModeInfo({
      hasDataColorMode: true, dataColorMode: 'light', hasDarkThemeCompanion: false,
    })).toEqual({ attr: 'data-color-mode', value: 'dark' });
    expect(H.classifyNativeDarkModeInfo({
      hasDataColorMode: true, dataColorMode: 'dark', hasDarkThemeCompanion: false,
    })).toEqual({ alreadyDark: true });
  });

  test('already dark returns { alreadyDark: true } — nothing to flip, but the caller must still defer', () => {
    // Distinct from "unrecognized" (plain null) — both used to collapse to
    // null, which made the caller give up and apply Aura's own theme on top
    // of an already-correctly-dark site.
    expect(H.classifyNativeDarkModeInfo({
      hasDataColorMode: true, dataColorMode: 'dark', hasDarkThemeCompanion: true,
    })).toEqual({ alreadyDark: true });
    expect(H.classifyNativeDarkModeInfo({ hasDataBsTheme: true, dataBsTheme: 'dark' }))
      .toEqual({ alreadyDark: true });
    expect(H.classifyNativeDarkModeInfo({ hasDataTheme: true, dataTheme: 'dark' }))
      .toEqual({ alreadyDark: true });
  });

  test('a recognized body-level dark class (e.g. twitch.tv body.dark-theme) returns alreadyDark', () => {
    expect(H.classifyNativeDarkModeInfo({ hasBodyDarkClass: true }))
      .toEqual({ alreadyDark: true });
    expect(H.classifyNativeDarkModeInfo({ hasBodyDarkClass: false })).toBeNull();
  });

  test('a pure CSS prefers-color-scheme dark theme with no DOM signal at all returns alreadyDark', () => {
    // Confirmed live on overreacted.io: no class/data-attribute of any kind,
    // real dark background (rgb(40,44,53)) rendered purely by the site's own
    // @media (prefers-color-scheme: dark) rule matching the OS setting.
    expect(H.classifyNativeDarkModeInfo({ hasPrefersColorSchemeDarkCss: true }))
      .toEqual({ alreadyDark: true });
    expect(H.classifyNativeDarkModeInfo({ hasPrefersColorSchemeDarkCss: false })).toBeNull();
  });

  test('Bootstrap 5.3+ data-bs-theme', () => {
    expect(H.classifyNativeDarkModeInfo({ hasDataBsTheme: true, dataBsTheme: 'light' }))
      .toEqual({ attr: 'data-bs-theme', value: 'dark' });
  });

  test('generic data-theme convention (Docusaurus/VitePress/Daisy UI)', () => {
    expect(H.classifyNativeDarkModeInfo({ hasDataTheme: true, dataTheme: 'light' }))
      .toEqual({ attr: 'data-theme', value: 'dark' });
  });

  test('Tailwind class="dark" only with corroborating evidence, and not if already applied', () => {
    expect(H.classifyNativeDarkModeInfo({ hasDarkClassEvidence: true, hasDarkClassAlready: false }))
      .toEqual({ attr: 'class', value: 'dark' });
    expect(H.classifyNativeDarkModeInfo({ hasDarkClassEvidence: true, hasDarkClassAlready: true }))
      .toEqual({ alreadyDark: true });
  });

  test('no known convention, or no info at all, returns null (fail safe)', () => {
    expect(H.classifyNativeDarkModeInfo({})).toBeNull();
    expect(H.classifyNativeDarkModeInfo(null)).toBeNull();
  });
});

describe('logo-contrast candidate gating', () => {
  test('isLikelyLogoCandidateInfo: small header/nav image qualifies', () => {
    expect(H.isLikelyLogoCandidateInfo({ width: 100, height: 32, inHeaderOrNav: true })).toBe(true);
    expect(H.isLikelyLogoCandidateInfo({ width: 40, height: 40, hasLogoClassHint: true })).toBe(true);
    expect(H.isLikelyLogoCandidateInfo({ width: 60, height: 24, isHomeLinkImage: true })).toBe(true);
  });

  test('isLikelyLogoCandidateInfo: rejects large images (likely a photo/hero) regardless of position', () => {
    expect(H.isLikelyLogoCandidateInfo({ width: 900, height: 600, inHeaderOrNav: true })).toBe(false);
  });

  test('isLikelyLogoCandidateInfo: rejects small images with no logo/position signal', () => {
    expect(H.isLikelyLogoCandidateInfo({ width: 100, height: 32 })).toBe(false);
  });

  test('isLikelyLogoCandidateInfo: rejects tiny (icon-sized) images and missing info', () => {
    expect(H.isLikelyLogoCandidateInfo({ width: 8, height: 8, inHeaderOrNav: true })).toBe(false);
    expect(H.isLikelyLogoCandidateInfo(null)).toBe(false);
  });

  test('isMostlyDarkInkLogoStats: a transparent dark-ink logo with an accent qualifies; opaque or colorful images do not', () => {
    // Wikipedia's anniversary wordmark: see-through background, mostly black ink, a blue accent.
    expect(H.isMostlyDarkInkLogoStats({ transparentShare: 0.55, darkInkShare: 0.8 })).toBe(true);
    // A dark photo: no transparency.
    expect(H.isMostlyDarkInkLogoStats({ transparentShare: 0, darkInkShare: 0.9 })).toBe(false);
    // A colorful logo: little dark ink.
    expect(H.isMostlyDarkInkLogoStats({ transparentShare: 0.5, darkInkShare: 0.3 })).toBe(false);
    expect(H.isMostlyDarkInkLogoStats(null)).toBe(false);
    expect(H.isMostlyDarkInkLogoStats({ rSpread: 1, gSpread: 1, bSpread: 1 })).toBe(false);
  });

  test('isNearMonochromeColorStats: flat-fill logo qualifies, photo-like spread does not', () => {
    expect(H.isNearMonochromeColorStats({ rSpread: 5, gSpread: 3, bSpread: 2 })).toBe(true);
    expect(H.isNearMonochromeColorStats({ rSpread: 200, gSpread: 180, bSpread: 220 })).toBe(false);
    // A single channel with wide spread is enough to reject — no partial credit.
    expect(H.isNearMonochromeColorStats({ rSpread: 5, gSpread: 5, bSpread: 150 })).toBe(false);
  });
});

describe('stickySkipReason', () => {
  // A 56px bar across a phone viewport: painted (no veto).
  const bar = {
    position: 'sticky', tag: 'DIV', mask: 'none', visibility: 'visible', opacity: '1',
    width: 400, height: 56, top: 0, left: 0, vh: 800, vw: 400,
  };

  test('returns null for a plain chrome bar, matching shouldSkipStickyElement', () => {
    expect(H.stickySkipReason(bar)).toBeNull();
    expect(H.shouldSkipStickyElement(bar)).toBe(false);
  });

  test.each([
    ['no-info', null],
    ['not-fixed-or-sticky', { ...bar, position: 'static' }],
    ['skip-tag', { ...bar, tag: 'THEAD' }],
    ['masked', { ...bar, mask: 'url(x.svg)' }],
    ['hidden', { ...bar, opacity: '0' }],
    ['overlay-chrome', { ...bar, overlayChrome: true }],
    ['amp-overlay-chrome', { ...bar, tag: 'AMP-STICKY-AD' }],
    ['zero-size', { ...bar, height: 0 }],
  ])('names the %s veto', (reason, info) => {
    expect(H.stickySkipReason(info)).toBe(reason);
    expect(H.shouldSkipStickyElement(info)).toBe(true);
  });

  // Session 4: size, z-index and child coverage were guesses at whether the
  // site's layer was opaque. content.js decides that from the authored
  // paint now (classifyAuthoredPaint), so none of these veto any more:
  // a curtain stays unpainted because its authored paint is transparent.
  test.each([
    ['full-viewport (routed to the overlay rule)', { ...bar, position: 'fixed', height: 800 }],
    ['covering sheet: Wikipedia drawer, Airbnb cookie card', { ...bar, position: 'fixed', width: 340, height: 460 }],
    ['taller than top chrome: a side drawer', { ...bar, width: 200, height: 300 }],
    ['z-index >= 2000', { ...bar, zIndex: '2147483647' }],
    ['children cover < 50%: Airbnb 3-item tab bar', { ...bar, childCoverageFrac: 0.3 }],
    ['opaque children >= 35%: Airbnb header + search pill', { ...bar, childCoverageFrac: 0.9, childOpaqueCoverageFrac: 0.8 }],
  ])('geometry no longer vetoes: %s', (_label, info) => {
    expect(H.stickySkipReason(info)).toBeNull();
  });
});

describe('themedScrimColor (C10, Session 11)', () => {
  test('a dim keeps its alpha and becomes a dark shade of the theme', () => {
    expect(H.themedScrimColor('color(srgb 0.133333 0.141176 0.164706 / 0.6)'))
      .toBe('color-mix(in srgb, color-mix(in srgb, var(--aura-bg) 40%, #000) 60%, transparent)');
    expect(H.themedScrimColor('rgba(0, 0, 0, 0.45)')).toContain(' 45%, transparent)');
  });
  test('an opaque fill dimmed by its opacity stays opaque; nothing for a clear fill', () => {
    expect(H.themedScrimColor('rgb(0, 0, 0)')).toBe('color-mix(in srgb, var(--aura-bg) 40%, #000)');
    expect(H.themedScrimColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(H.themedScrimColor('transparent')).toBeNull();
  });
});

describe('classifyAuthoredPaint', () => {
  const p = (bg, backdrop = 'none') => ({ bg, backdrop });

  test.each([
    // [label, paint, layer verdict, overlay verdict]
    ['nothing readable', null, 'clear', 'clear'],
    ['transparent', p('rgba(0, 0, 0, 0)'), 'clear', 'clear'],
    ['the keyword transparent', p('transparent'), 'clear', 'clear'],
    ['white bar / drawer / card', p('rgb(255, 255, 255)'), 'opaque', 'opaque'],
    ['Minerva drawer gray', p('rgb(248, 249, 250)'), 'opaque', 'opaque'],
    ['near-opaque white', p('rgba(255, 255, 255, 0.92)'), 'opaque', 'opaque'],
    ['frosted bar: light tint + blur', p('rgba(255, 255, 255, 0.3)', 'blur(20px)'), 'opaque', 'opaque'],
    ['faint tint without blur', p('rgba(255, 255, 255, 0.3)'), 'clear', 'clear'],
    ['dark backdrop (Airbnb cookie scrim)', p('rgba(0, 0, 0, 0.45)'), 'clear', 'scrim'],
    ['heavy dark backdrop', p('rgba(0, 0, 0, 0.8)'), 'opaque', 'scrim'],
    ['solid black sheet is a card, not a scrim', p('rgb(0, 0, 0)'), 'opaque', 'opaque'],
    ['dark backdrop with blur is a frosted card', p('rgba(0, 0, 0, 0.4)', 'blur(8px)'), 'opaque', 'opaque'],
    ['almost invisible wash', p('rgba(0, 0, 0, 0.04)'), 'clear', 'clear'],
    ['space-separated rgb()', p('rgb(255 255 255 / 0.9)'), 'opaque', 'opaque'],
    ['solid gradient band, no color', { bg: 'rgba(0, 0, 0, 0)', img: 'linear-gradient(rgb(255, 255, 255), rgb(255, 255, 255))' }, 'opaque', 'opaque'],
    ['fade into the page color', { bg: 'rgba(0, 0, 0, 0)', img: 'linear-gradient(to right, rgba(255, 255, 255, 0), rgb(255, 255, 255))' }, 'fade', 'fade'],
    ['faint gradient wash', { bg: 'rgba(0, 0, 0, 0)', img: 'linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.2))' }, 'clear', 'clear'],
    ['photo background is not paint', { bg: 'rgba(0, 0, 0, 0)', img: 'url("a.jpg"), linear-gradient(rgb(0, 0, 0), rgb(0, 0, 0))' }, 'clear', 'clear'],
    ['background color wins over a gradient', { bg: 'rgb(255, 255, 255)', img: 'linear-gradient(rgba(0, 0, 0, 0), rgb(0, 0, 0))' }, 'opaque', 'opaque'],
  ])('%s', (_label, paint, layer, overlay) => {
    expect(H.classifyAuthoredPaint(paint, 'layer')).toBe(layer);
    expect(H.classifyAuthoredPaint(paint, 'overlay')).toBe(overlay);
  });
});

describe('mask elements', () => {
  const R = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });
  const side = { top: 0, right: 0, bottom: 0, left: 0 };
  test('a floating label across an input border is a mask', () => {
    const label = R(10, 91, 90, 18);
    const input = { ...side, rect: R(0, 100, 360, 48), top: 1, right: 1, bottom: 1, left: 1 };
    expect(H.isMaskOverLine(label, [input])).toBe(true);
  });
  test('a square across a thread line (border-left) is a mask', () => {
    expect(H.isMaskOverLine(R(4, 200, 16, 16), [{ ...side, rect: R(11, 0, 1, 220), left: 1 }])).toBe(true);
  });
  test('a badge that crosses no line is not', () => {
    expect(H.isMaskOverLine(R(10, 10, 90, 22), [{ ...side, rect: R(0, 0, 360, 160) }])).toBe(false);
    expect(H.isMaskOverLine(R(0, 0, 400, 30), [{ ...side, rect: R(0, 10, 400, 40), top: 1 }])).toBe(false);
  });
  test('the fill must match what it sits on', () => {
    expect(H.isMaskFill({ r: 255, g: 255, b: 255, a: 1 }, null)).toBe(true);
    expect(H.isMaskFill({ r: 14, g: 17, b: 19, a: 1 }, { r: 14, g: 17, b: 19, a: 1 })).toBe(true);
    expect(H.isMaskFill({ r: 255, g: 255, b: 255, a: 1 }, { r: 14, g: 17, b: 19, a: 1 })).toBe(false);
    expect(H.isMaskFill({ r: 255, g: 255, b: 255, a: 0 }, null)).toBe(false);
  });
});

describe('Session 8b: stacked covers, subtle borders, frosted glass', () => {
  const R = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h });
  test('a bar-sized cover is a stacked cover; a page wrapper is not', () => {
    expect(H.isStackedCoverShape(R(16, 800, 358, 48))).toBe(true);
    expect(H.isStackedCoverShape(R(0, 0, 390, 2400))).toBe(false);
    expect(H.isStackedCoverShape(R(0, 0, 20, 20))).toBe(false);
  });
  test('a light hairline close to its fill is subtle; an input outline is not', () => {
    const white = { r: 255, g: 255, b: 255, a: 1 };
    expect(H.isSubtleLightBorder({ r: 233, g: 233, b: 233, a: 1 }, white)).toBe(true);
    expect(H.isSubtleLightBorder({ r: 221, g: 221, b: 221, a: 1 }, { r: 247, g: 248, b: 244, a: 1 })).toBe(true);
    expect(H.isSubtleLightBorder({ r: 204, g: 204, b: 204, a: 1 }, white)).toBe(false);
    expect(H.isSubtleLightBorder({ r: 40, g: 117, b: 40, a: 1 }, white)).toBe(false);
  });
  test('frosted glass with no fill is opaque unless it covers the screen', () => {
    const glass = { bg: 'rgba(0, 0, 0, 0)', backdrop: 'blur(5px)', img: 'none' };
    expect(H.classifyAuthoredPaint(glass, 'layer')).toBe('opaque');
    expect(H.classifyAuthoredPaint(glass, 'overlay')).toBe('opaque');
    expect(H.classifyAuthoredPaint(glass, 'overlay', true)).toBe('clear');
    expect(H.classifyAuthoredPaint({ bg: 'rgba(0, 0, 0, 0)', backdrop: 'none', img: 'none' }, 'layer')).toBe('clear');
  });
});

describe('covering backdrops', () => {
  test('a blurred dark backdrop that covers the screen stays a scrim', () => {
    const p = { bg: 'rgba(0, 0, 0, 0.4)', backdrop: 'blur(2px)' };
    expect(H.classifyAuthoredPaint(p, 'overlay', true)).toBe('scrim');
    expect(H.classifyAuthoredPaint(p, 'overlay', false)).toBe('opaque');
  });
  // Session 8 (G-7): Google dims the page behind its expanded composer
  // with an opaque #000 layer at opacity .6.
  test('opacity makes an opaque black covering layer a scrim', () => {
    expect(H.classifyAuthoredPaint({ bg: 'rgb(0, 0, 0)', opacity: '0.6' }, 'overlay', true)).toBe('scrim');
    expect(H.classifyAuthoredPaint({ bg: 'rgb(0, 0, 0)', opacity: '1' }, 'overlay', true)).toBe('opaque');
    // Only a covering dark layer: a card mid fade-in stays a card.
    expect(H.classifyAuthoredPaint({ bg: 'rgb(0, 0, 0)', opacity: '0.6' }, 'overlay', false)).toBe('opaque');
    expect(H.classifyAuthoredPaint({ bg: 'rgb(255, 255, 255)', opacity: '0.6' }, 'overlay', true)).toBe('opaque');
  });
});

describe('fades (Session 8, G-6 / X-8)', () => {
  const big = { tag: 'DIV', width: 468, height: 148, vh: 800, vw: 400 };
  test('a fade is never cleared as a layout gradient', () => {
    const fade = { ...big, backgroundImage: 'linear-gradient(rgba(0, 0, 0, 0) 0px, rgba(255, 255, 255, 0.9) 52px, rgb(255, 255, 255) 80px)' };
    expect(H.shouldClearLayoutGradient(fade)).toBe(false);
    expect(H.shouldClearShellBackground(fade)).toBe(false);
    // An opaque decorative gradient still is.
    expect(H.shouldClearLayoutGradient({ ...big, backgroundImage: 'linear-gradient(rgb(255, 255, 255), rgb(238, 238, 238))' })).toBe(true);
  });
  test('gradientFadeColor is the most opaque stop', () => {
    expect(H.gradientFadeColor('linear-gradient(to left, rgb(237, 240, 255) 0%, rgb(237, 240, 255) 50%, rgba(237, 240, 255, 0))'))
      .toEqual({ r: 237, g: 240, b: 255, a: 1 });
    expect(H.gradientFadeColor('linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.3))')).toBeNull();
    expect(H.gradientFadeColor('url("a.png")')).toBeNull();
  });
});

describe('themeGradient', () => {
  test('each stop becomes the token at its own alpha', () => {
    expect(H.themeGradient('linear-gradient(to right, rgba(255, 255, 255, 0), rgba(255, 255, 255, 0.5) 40%, rgb(255, 255, 255))', 'var(--aura-bg)'))
      .toBe('linear-gradient(to right, transparent, color-mix(in srgb, var(--aura-bg) 50%, transparent) 40%, var(--aura-bg))');
  });
  test('null for anything but a pure gradient', () => {
    expect(H.themeGradient('none', 'var(--aura-bg)')).toBeNull();
    expect(H.themeGradient('url("a.png")', 'var(--aura-bg)')).toBeNull();
    expect(H.themeGradient('url("a.png"), linear-gradient(rgb(0, 0, 0), rgb(0, 0, 0))', 'var(--aura-bg)')).toBeNull();
  });
});

describe('isStackedDuplicateLabel with a per-pass cache', () => {
  const H = require('../ios/TintExtension Extension/Resources/themeHeuristics.js');
  test('same answers as without the cache, one count per parent', () => {
    const parent = document.createElement('div');
    const texts = ['Visit', 'Visit', 'Save', '  Save  ', 'Reply', 'x'.repeat(120), 'x'.repeat(120)];
    const kids = texts.map(t => { const s = document.createElement('span'); s.textContent = t; parent.appendChild(s); return s; });
    document.body.appendChild(parent);
    const cache = new WeakMap();
    for (const k of kids) expect(H.isStackedDuplicateLabel(k, cache)).toBe(H.isStackedDuplicateLabel(k));
    expect(H.isStackedDuplicateLabel(kids[0], cache)).toBe(true);
    expect(H.isStackedDuplicateLabel(kids[2], cache)).toBe(true);
    expect(H.isStackedDuplicateLabel(kids[4], cache)).toBe(false);
    expect(H.isStackedDuplicateLabel(kids[5], cache)).toBe(false);
    expect(cache.has(parent)).toBe(true);
    parent.remove();
  });
});

describe('buttons and stateful controls', () => {
  const H = require('../ios/TintExtension Extension/Resources/themeHeuristics.js');
  const rgb = (r, g, b, a = 1) => ({ r, g, b, a });
  const dark = { themeBg: '#1C1C1E', themeText: '#FFFFFF' };
  const light = { themeBg: '#F2F2F7', themeText: '#000000' };

  test('firstGradientStop reads computed and hex gradients', () => {
    expect(H.firstGradientStop('linear-gradient(rgb(255, 216, 20), rgb(247, 202, 0))')).toEqual(rgb(255, 216, 20));
    expect(H.firstGradientStop('linear-gradient(135deg, #ffd814 0%, #f7ca00 100%)')).toEqual(rgb(255, 216, 20));
    expect(H.firstGradientStop('url(a.png)')).toBeNull();
    expect(H.firstGradientStop('none')).toBeNull();
  });

  test('transparent button: left to the contrast pass', () => {
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(0, 0, 0, 0), text: rgb(255, 255, 255), widthFrac: 1 }).mode).toBe('none');
  });

  test('full-width white strip on a dark theme becomes a surface (Walmart "See more")', () => {
    const d = H.buttonPaintDecision({ ...dark, fill: rgb(255, 255, 255), text: rgb(46, 47, 50), widthFrac: 1 });
    expect(d).toEqual({ mode: 'surface', color: '#FFFFFF' });
  });

  test('narrow white button with inherited light text gets dark text (Walmart "Give feedback")', () => {
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(255, 255, 255), text: rgb(255, 255, 255), widthFrac: 0.3 })).toEqual({ mode: 'text', color: '#000000' });
  });

  test('light "Save" in a dialog with forced light text (Reddit R-3)', () => {
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(229, 235, 238), text: rgb(255, 255, 255), widthFrac: 0.45 }).mode).toBe('text');
  });

  test('gradient CTA uses its first stop and is never a surface (Amazon "Add to Cart")', () => {
    const d = H.buttonPaintDecision({ ...dark, fill: rgb(0, 0, 0, 0), gradientStop: rgb(255, 216, 20), text: rgb(255, 255, 255), widthFrac: 1 });
    expect(d).toEqual({ mode: 'text', color: '#000000' });
    // The <button>'s UA ButtonFace under the gradient doesn't count.
    const e = H.buttonPaintDecision({ ...dark, fill: rgb(107, 107, 107), gradientStop: rgb(255, 216, 20), text: rgb(255, 255, 255), widthFrac: 1 });
    expect(e).toEqual({ mode: 'text', color: '#000000' });
  });

  test('readable buttons are left alone, colored full-width buttons stay brand', () => {
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(31, 31, 31), text: rgb(255, 255, 255), widthFrac: 0.3 }).mode).toBe('none');
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(10, 68, 155), text: rgb(255, 255, 255), widthFrac: 1 }).mode).toBe('none');
  });

  test('light theme mirror: dark full-width strip becomes a surface, dark button gets light text', () => {
    expect(H.buttonPaintDecision({ ...light, fill: rgb(20, 20, 20), text: rgb(0, 0, 0), widthFrac: 0.9 }).mode).toBe('surface');
    expect(H.buttonPaintDecision({ ...light, fill: rgb(20, 20, 20), text: rgb(0, 0, 0), widthFrac: 0.3 })).toEqual({ mode: 'text', color: '#ffffff' });
  });

  test('a full-width button that stood apart from its sheet stays a control (Reddit R-3 stacked "Save")', () => {
    const sheet = { container: rgb(255, 255, 255), themedContainer: rgb(28, 28, 30), distinctFill: rgb(64, 64, 66) };
    expect(H.buttonPaintDecision({ ...dark, ...sheet, fill: rgb(229, 235, 238), text: rgb(255, 255, 255), widthFrac: 1 }).mode).toBe('text');
    // The Walmart strip blended into its white section: still a surface.
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(255, 255, 255), text: rgb(46, 47, 50), widthFrac: 1, container: rgb(255, 255, 255), themedContainer: rgb(28, 28, 30), distinctFill: rgb(64, 64, 66) }).mode).toBe('surface');
  });

  // Session 11 (CG-1b): ChatGPT's #303030 search circle on its #212121 drawer.
  test('a tonal step of a re-themed container takes the same step from the themed one', () => {
    const purple = { themeBg: '#1C0A2E', themeText: '#F0E6FF' };
    const drawer = { container: rgb(33, 33, 33), distinctFill: rgb(60, 40, 80) };
    expect(H.buttonPaintDecision({ ...purple, ...drawer, themedContainer: rgb(28, 10, 46), fill: rgb(48, 48, 48), text: rgb(240, 230, 255), widthFrac: 0.15 }).mode).toBe('distinct');
    // On a theme that matches the site's gray, nothing to change.
    expect(H.buttonPaintDecision({ ...dark, ...drawer, themedContainer: rgb(28, 28, 30), fill: rgb(48, 48, 48), text: rgb(255, 255, 255), widthFrac: 0.15 }).mode).toBe('none');
    // A brand fill is never a tonal step (ChatGPT's blue "Chat").
    expect(H.buttonPaintDecision({ ...purple, ...drawer, themedContainer: rgb(28, 10, 46), fill: rgb(53, 102, 240), text: rgb(255, 255, 255), widthFrac: 0.3 }).mode).toBe('none');
    // A big jump from the container is a deliberate control, not a step.
    expect(H.buttonPaintDecision({ ...purple, ...drawer, themedContainer: rgb(28, 10, 46), fill: rgb(110, 110, 110), text: rgb(255, 255, 255), widthFrac: 0.3 }).mode).toBe('none');
    expect(H.isTonalStepFill(rgb(48, 48, 48), '#1C0A2E')).toBe(true);
    expect(H.isTonalStepFill(rgb(240, 240, 240), '#1C0A2E')).toBe(false);
  });

  // Session 8 (X-8/X-9): Airbnb's row arrow, a white button on a white row.
  test('a narrow neutral button that blended into its container blends into the themed one', () => {
    const row = { container: rgb(255, 255, 255), themedContainer: rgb(28, 28, 30), distinctFill: rgb(64, 64, 66) };
    expect(H.buttonPaintDecision({ ...dark, ...row, fill: rgb(255, 255, 255), text: rgb(34, 34, 34), widthFrac: 0.05 }))
      .toEqual({ mode: 'surface', color: '#FFFFFF' });
    // Container unknown (the page): only a full-width strip.
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(255, 255, 255), text: rgb(34, 34, 34), widthFrac: 0.05 }).mode).toBe('none');
  });

  test('a fill that stood apart but blends into the themed container gets the distinct fill', () => {
    const d = H.buttonPaintDecision({ ...dark, fill: rgb(30, 30, 32), text: rgb(255, 255, 255), widthFrac: 1,
      container: rgb(255, 255, 255), themedContainer: rgb(28, 28, 30), distinctFill: rgb(64, 64, 66) });
    expect(d).toEqual({ mode: 'distinct', color: '#FFFFFF' });
    // Still apart from the themed sheet (brand blue): kept as authored.
    expect(H.buttonPaintDecision({ ...dark, fill: rgb(10, 68, 155), text: rgb(255, 255, 255), widthFrac: 1,
      container: rgb(255, 255, 255), themedContainer: rgb(28, 28, 30), distinctFill: rgb(64, 64, 66) }).mode).toBe('none');
  });

  test('fillStandsApart', () => {
    expect(H.fillStandsApart(rgb(229, 235, 238), rgb(255, 255, 255))).toBe(true);
    expect(H.fillStandsApart(rgb(247, 247, 247), rgb(255, 255, 255))).toBe(false);
    expect(H.fillStandsApart(rgb(239, 239, 239), rgb(255, 255, 255))).toBe(false);
    expect(H.fillStandsApart(rgb(30, 30, 32), rgb(28, 28, 30))).toBe(false);
    expect(H.fillStandsApart(rgb(200, 40, 40), rgb(40, 120, 40))).toBe(true);
  });

  test('state controls: brand fill kept, neutral fill against the theme mapped by state', () => {
    expect(H.stateControlDecision({ ...dark, fill: rgb(103, 58, 183), on: true })).toBe('keep');
    expect(H.stateControlDecision({ ...dark, fill: rgb(255, 255, 255), on: false })).toBe('clear');
    expect(H.stateControlDecision({ ...dark, fill: rgb(232, 222, 248), on: true })).toBe('highlight');
    expect(H.stateControlDecision({ ...dark, fill: rgb(40, 40, 40), on: true })).toBe('keep');
    expect(H.stateControlDecision({ ...light, fill: rgb(30, 30, 30), on: false })).toBe('clear');
    expect(H.stateControlDecision({ ...dark, fill: null, on: true })).toBe('keep');
  });
});

describe('Session 8c: cover fades over an element\'s own fill', () => {
  test('scroll shadows: white covers over a white fill fade into that fill', () => {
    const img = 'linear-gradient(to right, rgb(255, 255, 255) 30%, rgba(255, 255, 255, 0)), linear-gradient(to right, rgba(255, 255, 255, 0), rgb(255, 255, 255) 70%), radial-gradient(farthest-side at 0% 50%, rgba(0, 0, 0, 0.2), rgba(0, 0, 0, 0))';
    expect(H.selfCoverFadeFill({ bg: 'rgb(255, 255, 255)', img })).toEqual(expect.objectContaining({ r: 255, g: 255, b: 255 }));
  });
  test('a gradient that does not fade into the fill, or no fill, is not one', () => {
    expect(H.selfCoverFadeFill({ bg: 'rgb(255, 255, 255)', img: 'linear-gradient(rgb(0, 0, 0), rgba(0, 0, 0, 0))' })).toBeNull();
    expect(H.selfCoverFadeFill({ bg: 'rgba(0, 0, 0, 0)', img: 'linear-gradient(rgb(255, 255, 255), rgba(255, 255, 255, 0))' })).toBeNull();
    expect(H.selfCoverFadeFill({ bg: 'rgb(255, 255, 255)', img: 'linear-gradient(rgb(255, 255, 255), rgb(250, 250, 250))' })).toBeNull();
    expect(H.selfCoverFadeFill({ bg: 'rgb(255, 255, 255)', img: 'url(a.png)' })).toBeNull();
  });
});

describe('Session 8c: color forms Safari can serialize (G-6)', () => {
  const H = require('../ios/TintExtension Extension/Resources/themeHeuristics.js');
  test('parseCssRgb reads color(srgb …) and hex', () => {
    expect(H.parseCssRgb('color(srgb 0.109804 0.109804 0.117647)')).toEqual({ r: 28, g: 28, b: 30, a: 1 });
    expect(H.parseCssRgb('color(srgb 1 1 1 / 0.5)')).toEqual({ r: 255, g: 255, b: 255, a: 0.5 });
    expect(H.parseCssRgb('#22242a')).toEqual({ r: 34, g: 36, b: 42, a: 1 });
    expect(H.parseCssRgb('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(H.parseCssRgb('#22242ae6').a).toBeCloseTo(0.9, 2);
    expect(H.parseCssRgb('transparent')).toBe(null);
  });
  test("Google's dark collapse fade is a fade in every stop form", () => {
    const forms = [
      'linear-gradient(rgba(0, 0, 0, 0) 0px, rgba(34, 36, 42, 0.9) 52px, rgb(34, 36, 42) 80px)',
      'linear-gradient(transparent 0px, rgba(34, 36, 42, 0.9) 52px, rgb(34, 36, 42) 80px)',
      'linear-gradient(transparent 0px, #22242ae6 52px, #22242a 80px)',
      'linear-gradient(color(srgb 0 0 0 / 0) 0px, color(srgb 0.133 0.141 0.165 / 0.9) 52px, color(srgb 0.133 0.141 0.165) 80px)',
    ];
    for (const img of forms) {
      expect(H.classifyAuthoredPaint({ bg: 'rgba(0, 0, 0, 0)', img }, 'layer')).toBe('fade');
      expect(H.gradientFadeColor(img)).toMatchObject({ r: 34, g: 36, b: 42 });
      expect(H.themeGradient(img, 'var(--aura-bg)')).toBe('linear-gradient(transparent 0px, color-mix(in srgb, var(--aura-bg) 90%, transparent) 52px, var(--aura-bg) 80px)');
    }
  });
});

// Session 13: P3 screens (oklch tokens, CG-1b) and C12 readability.
describe('wide-gamut colors (Session 13, CG-1b)', () => {
  test('oklch / oklab / lab / lch / display-p3 convert to sRGB', () => {
    expect(H.parseCssRgb('oklch(0.247759 0 none)')).toEqual({ r: 33, g: 33, b: 33, a: 1 });
    expect(H.parseCssRgb('oklch(24.7759% 0 none)')).toEqual({ r: 33, g: 33, b: 33, a: 1 });
    expect(H.parseCssRgb('oklch(0.375299 0 0 / 0.5)')).toEqual({ r: 65, g: 65, b: 65, a: 0.5 });
    expect(H.parseCssRgb('oklab(0.627955 0.224863 0.125846)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(H.parseCssRgb('color(display-p3 1 1 1)')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(H.parseCssRgb('lab(100 0 0)')).toMatchObject({ r: 255, g: 255, b: 255 });
    expect(H.parseCssRgb('lch(0 0 0 / 40%)')).toEqual({ r: 0, g: 0, b: 0, a: 0.4 });
    expect(H.parseCssRgb('color(rec2020 1 0 0)')).toBeNull();
  });
  test('gradient stops in oklch are themed', () => {
    expect(H.themeGradient('linear-gradient(oklch(0.25 0 none / 0) 0%, oklch(0.25 0 none) 100%)', 'var(--aura-bg)'))
      .toBe('linear-gradient(transparent 0%, var(--aura-bg) 100%)');
  });
});

describe('C12 light slabs (Session 13)', () => {
  const dark = '#1C0A2E';
  test('light neutral fills are slabs on dark themes only; brand fills are not', () => {
    expect(H.isLightSlabFill({ r: 255, g: 255, b: 255, a: 1 }, dark)).toBe(true);
    expect(H.isLightSlabFill({ r: 214, g: 214, b: 214, a: 1 }, dark)).toBe(true);
    expect(H.isLightSlabFill({ r: 204, g: 0, b: 0, a: 1 }, dark)).toBe(false);
    expect(H.isLightSlabFill({ r: 10, g: 132, b: 255, a: 1 }, dark)).toBe(false);
    expect(H.isLightSlabFill({ r: 255, g: 255, b: 255, a: 0.3 }, dark)).toBe(false);
    expect(H.isLightSlabFill({ r: 255, g: 255, b: 255, a: 1 }, '#F2F2F7')).toBe(false);
  });
  test('recolorLightStops keeps a brand ring and recolors the white center', () => {
    const img = 'linear-gradient(rgb(255, 255, 255), rgb(255, 255, 255)), conic-gradient(rgba(237, 90, 86, 0.52) 0deg, rgba(204, 0, 0, 0.52) 120deg)';
    expect(H.recolorLightStops(img, { r: 50, g: 30, b: 70 }, dark))
      .toBe('linear-gradient(rgb(50, 30, 70), rgb(50, 30, 70)), conic-gradient(rgba(237, 90, 86, 0.52) 0deg, rgba(204, 0, 0, 0.52) 120deg)');
    expect(H.recolorLightStops('linear-gradient(rgb(204, 0, 0), rgb(150, 0, 0))', { r: 0, g: 0, b: 0 }, dark)).toBeNull();
    expect(H.gradientHasLightSlabStop('linear-gradient(175deg, rgb(243, 243, 243) 8%, rgb(255, 255, 255) 53%)', dark)).toBe(true);
  });
  test('a fill Aura changed holds its text to 4.5:1', () => {
    const base = { fill: { r: 28, g: 10, b: 46, a: 1 }, text: { r: 102, g: 102, b: 102, a: 1 }, themeBg: dark, themeText: '#F0E6FF', widthFrac: 0, container: null };
    expect(H.buttonPaintDecision(base).mode).toBe('none');
    expect(H.buttonPaintDecision({ ...base, minText: 4.5 })).toEqual({ mode: 'text', color: '#F0E6FF' });
  });
});

describe('LT-1 late content: collectAddedElements / splitAddedByViewport (jsdom)', () => {
  const card = (i) => {
    const c = document.createElement('div');
    c.className = 'card';
    c.innerHTML = '<a href="#"><span>Title ' + i + '</span></a><span class="price">$1</span>';
    return c;
  };

  test('a container appended, then filled in the same task, counts each element once', () => {
    document.body.innerHTML = '';
    const row = document.createElement('div');
    document.body.appendChild(row);
    const cards = [card(1), card(2), card(3)];
    cards.forEach(c => row.appendChild(c));
    // The records a MutationObserver delivers for that task.
    const records = [{ type: 'childList', addedNodes: [row] }].concat(cards.map(c => ({ type: 'childList', addedNodes: [c] })));
    const els = H.collectAddedElements(records, null, 1000);
    expect(els.length).toBe(1 + 3 * 4);
    expect(new Set(els).size).toBe(els.length);
  });

  test('text nodes, attribute records and skipped nodes are left out; past max is null', () => {
    document.body.innerHTML = '';
    const a = card(1);
    const own = card(2);
    own.id = 'aura-own';
    document.body.append(a, own);
    const records = [
      { type: 'attributes', addedNodes: [] },
      { type: 'childList', addedNodes: [document.createTextNode('x'), a, own] },
    ];
    const skip = n => n.id.indexOf('aura-') === 0;
    expect(H.collectAddedElements(records, skip, 1000)).toEqual([a, ...a.getElementsByTagName('*')]);
    expect(H.collectAddedElements(records, skip, 3)).toBeNull();
  });

  test('on screen first, then near, then the rest; unrendered left out', () => {
    const vh = 800;
    const rects = new Map();
    const el = (name, top, h = 20) => { const e = { name }; rects.set(e, { top, bottom: top + h, width: h ? 100 : 0, height: h }); return e; };
    const below = el('below', 1000);
    const visible = el('visible', 300);
    const far = el('far', 5000);
    const hidden = el('hidden', 100, 0);
    const above = el('above', -300);
    const wayAbove = el('wayAbove', -2000);
    const out = H.splitAddedByViewport([below, visible, far, hidden, above, wayAbove], e => rects.get(e), vh, 1.5);
    expect(out.now.map(e => e.name)).toEqual(['visible', 'below', 'above']);
    expect(out.later.map(e => e.name)).toEqual(['far', 'wayAbove']);
    expect(out.laterText).toBe(2);
  });

  test('on screen first (text, then wrappers: SCR-2), then near text, then near wrappers; the same for the rest', () => {
    const rects = new Map();
    const el = (name, top, text) => { const e = { name, text }; rects.set(e, { top, bottom: top + 20, width: 100, height: 20 }); return e; };
    const els = [el('wrapOn', 10, false), el('nearText', 900, true), el('textOn', 40, true), el('farWrap', 4000, false), el('farText', 4100, true)];
    const out = H.splitAddedByViewport(els, e => rects.get(e), 800, 1.5, e => e.text);
    expect(out.now.map(e => e.name)).toEqual(['textOn', 'wrapOn', 'nearText']);
    expect(out.screen).toBe(2);
    expect(out.later.map(e => e.name)).toEqual(['farText', 'farWrap']);
    expect(out.laterText).toBe(1);
  });
});

// Session 15 (PS-1): PlayStation's support tiles are a white gradient with a
// 0.4-alpha stop over a blur. effectiveBackground doesn't count that as a
// fill, so the fast text paths saw the bare theme and wrote pale text on a
// white card. The see-through paint is blended over the theme instead.
describe('translucentPaintUnder / readsOnTranslucentPaint (jsdom)', () => {
  const base = { backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', position: 'static', visibility: 'visible', opacity: '1' };
  function setup(styles) {
    document.body.innerHTML = `
      <div id="card"><span id="title">Account Recovery</span></div>
      <div id="tint"><span id="onTint">x</span></div>
      <div id="opaque"><div id="glass"><span id="onGlass">x</span></div></div>
      <div id="photo"><span id="onPhoto">x</span></div>
      <div id="plain"><span id="onPlain">x</span></div>
    `;
    return el => ({ ...base, ...(styles[el.id] || {}) });
  }
  const styles = {
    card: { backgroundImage: 'linear-gradient(0deg, rgba(255, 255, 255, 0.88) 0%, rgba(255, 255, 255, 0.4) 100%)' },
    tint: { backgroundColor: 'rgba(255, 255, 255, 0.1)' },
    opaque: { backgroundColor: 'rgb(20, 20, 20)' },
    glass: { backgroundColor: 'rgba(255, 255, 255, 0.3)' },
    photo: { backgroundImage: 'url("hero.jpg")' },
  };
  test('blends the most opaque stop over the theme; nothing for tints, photos or bare text', () => {
    const getStyle = setup(styles);
    const under = id => H.translucentPaintUnder(document.getElementById(id), getStyle, '#1A3D1A');
    // 0.88 white over #1A3D1A.
    expect(under('title')).toEqual({ r: 228, g: 232, b: 228, a: 1 });
    expect(under('onTint')).toBeNull();
    expect(under('onPhoto')).toBeNull();
    expect(under('onPlain')).toBeNull();
    // Over the first opaque fill on the way: 0.3 white over rgb(20, 20, 20).
    expect(under('onGlass')).toEqual({ r: 91, g: 91, b: 91, a: 1 });
  });
  test('pale theme text does not read on the white card; dark text does; bare text always does', () => {
    const getStyle = setup(styles);
    const reads = (c, id) => H.readsOnTranslucentPaint(c, document.getElementById(id), getStyle, '#1A3D1A');
    expect(reads('#C8E6C9', 'title')).toBe(false);
    expect(reads('#000000', 'title')).toBe(true);
    expect(reads('#C8E6C9', 'onPlain')).toBe(true);
    expect(reads('rgb(200, 230, 201)', 'onTint')).toBe(true);
  });
  test('a themed (dark) translucent card reads', () => {
    const getStyle = setup({ card: { backgroundImage: 'linear-gradient(0deg, color(srgb 0.101961 0.239216 0.101961 / 0.88) 0%, color(srgb 0.101961 0.239216 0.101961 / 0.4) 100%)' } });
    expect(H.readsOnTranslucentPaint('#C8E6C9', document.getElementById('title'), getStyle, '#1A3D1A')).toBe(true);
  });
});

// Session 15 (AM-6): Aura's notrans mark must not cancel a transition the
// site is running. `transition: none` cancelled Amazon's closing slide, so
// its transitionend never fired and the closed menu kept covering the ☰.
// content.js isn't loaded by jest; the sheet rule is checked in the source.
describe('notrans sheet rule (content.js source)', () => {
  test('zero duration and delay, never transition: none', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    const rule = src.match(/\[data-aura-notrans\]\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule[1]).toMatch(/transition-duration:\s*0s\s*!important/);
    expect(rule[1]).toMatch(/transition-delay:\s*0s\s*!important/);
    expect(rule[1]).not.toMatch(/transition\s*:\s*none/);
  });

  // With zero duration a probe can land mid-fade (Urban Plates' focused
  // label, U-1): readAuthoredPaint must take the transition's end value.
  test('the authored-paint probe reads a running fade at its end', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    const probe = src.slice(src.indexOf('function readAuthoredPaint('), src.indexOf('function readAuthoredPaint(') + 4000);
    expect(probe).toMatch(/fadeEndPaint\(el, paint\)/);
    const helper = src.slice(src.indexOf('const FADE_END_PROPS'), src.indexOf('function readAuthoredPaint('));
    expect(helper).toMatch(/getKeyframes\(\)/);
    expect(helper).toMatch(/'background-color'/);
    expect(helper).not.toMatch(/\.(cancel|finish)\(\)/);
  });
});

// Session 16 (CG-5, not reproduced off the phone): the drawer's fallback
// leaf paint takes a fill a rounding step apart, and a fade drawn only in
// the drawer's color, as the drawer's paint.
describe('sameDrawerFill / drawerFillGradient', () => {
  const fill = { r: 33, g: 33, b: 33, a: 1 };
  test('a fill within 2 per channel is the drawer fill; further off or translucent is not', () => {
    expect(H.sameDrawerFill({ r: 34, g: 32, b: 33, a: 1 }, fill)).toBe(true);
    expect(H.sameDrawerFill({ r: 36, g: 33, b: 33, a: 1 }, fill)).toBe(false);
    expect(H.sameDrawerFill({ r: 33, g: 33, b: 33, a: 0.5 }, fill)).toBe(false);
  });
  test('a fade into the drawer color is re-tinted; a fade into another color is not', () => {
    expect(H.drawerFillGradient('linear-gradient(rgba(0, 0, 0, 0), oklch(0.247759 0 none))', fill, 'var(--aura-overlay)'))
      .toBe('linear-gradient(transparent, var(--aura-overlay))');
    expect(H.drawerFillGradient('linear-gradient(rgba(0, 0, 0, 0), rgb(255, 0, 0))', fill, 'var(--aura-overlay)')).toBeNull();
    expect(H.drawerFillGradient('none', fill, 'var(--aura-overlay)')).toBeNull();
  });
});

// Session 16 (SW-1, LH-1, LH-2): see-through layers. content.js isn't
// loaded by jest; the two decisions are pulled from the source and run
// against stubs.
describe('see-through layer decisions (content.js source)', () => {
  const fs = require('fs');
  const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
  const fn = name => { const i = src.indexOf('function ' + name + '('); return src.slice(i, src.indexOf('\n    }\n', i) + 6); };
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

  test('a fixed layer inside a dialog whose box does not hold it is its own layer', () => {
    const host = { getBoundingClientRect: () => rect(0, 6750, 393, 0) };
    const el = { parentElement: { closest: () => host } };
    const Hs = { isOverlayChrome: () => true, isOverlayRoot: e => e === host, OVERLAY_SELECTOR: '[role="dialog"]' };
    const f = new Function('H', 'OVERLAY_HOLD_SLOP', fn('isCoveredOverlayChrome') + '\nreturn isCoveredOverlayChrome;')(Hs, 2);
    expect(f(el, { position: 'fixed' }, rect(20, 30, 354, 600))).toBe(false);
    // Held by a full-screen dialog: the dialog's paint covers it.
    host.getBoundingClientRect = () => rect(0, 0, 393, 659);
    expect(f(el, { position: 'fixed' }, rect(20, 30, 354, 600))).toBe(true);
    // Not fixed: the dialog's.
    host.getBoundingClientRect = () => rect(0, 6750, 393, 0);
    expect(f(el, { position: 'static' }, rect(20, 30, 354, 600))).toBe(true);
  });

  test('a covering absolute layer with a positive z-index is a sheet', () => {
    const f = new Function('isOverlayCoveringSheet', 'layoutViewport', fn('isCoveringAbsoluteSheet') + '\nreturn isCoveringAbsoluteSheet;')(
      r => r.width >= 300 && r.height >= 400, () => ({ vh: 852, vw: 393 }));
    expect(f({ position: 'absolute', zIndex: '40' }, rect(0, 120, 393, 640))).toBe(true);
    expect(f({ position: 'absolute', zIndex: 'auto' }, rect(0, 120, 393, 640))).toBe(false);
    expect(f({ position: 'absolute', zIndex: '-1' }, rect(0, 120, 393, 640))).toBe(false);
    expect(f({ position: 'absolute', zIndex: '40' }, rect(0, 120, 200, 100))).toBe(false);
  });

  test('a bar cell as tall as the bar is a layer candidate however narrow (SW-2)', () => {
    const c = fn('collectLayerCandidates');
    expect(c).toMatch(/cellHeight = rootHeight \* 0\.9/);
    expect(c).toMatch(/depth === 1 && r\.width >= MEDIA_PANEL_MIN_WIDTH && r\.height >= cellHeight/);
  });
});

describe('meaning fills (Session 17, WD-1)', () => {
  const rgb = (r, g, b, a = 1) => ({ r, g, b, a });

  test('colored: Wordle green and yellow, pale status tints; not grays or slate', () => {
    expect(H.isChromaticFill(rgb(83, 141, 78))).toBe(true);    // Wordle correct (HSL s .29)
    expect(H.isChromaticFill(rgb(181, 159, 59))).toBe(true);   // Wordle present
    expect(H.isChromaticFill(rgb(254, 226, 226))).toBe(true);  // #fee2e2 error tint
    expect(H.isChromaticFill(rgb(58, 58, 60))).toBe(false);    // Wordle absent
    expect(H.isChromaticFill(rgb(246, 248, 250))).toBe(false); // near-white gray
    expect(H.isChromaticFill(rgb(100, 116, 139))).toBe(false); // slate #64748b
    expect(H.isChromaticFill(rgb(83, 141, 78, 0.3))).toBe(false);
  });

  test('small boxes only: tiles, pills, dots, thin bars; not cards or banners', () => {
    expect(H.isMeaningSizedRect(62, 62)).toBe(true);
    expect(H.isMeaningSizedRect(10, 10)).toBe(true);
    expect(H.isMeaningSizedRect(300, 8)).toBe(true);
    expect(H.isMeaningSizedRect(3, 3)).toBe(false);
    expect(H.isMeaningSizedRect(393, 160)).toBe(false);
    expect(H.isMeaningSizedRect(180, 180)).toBe(false);
    // A bar across the screen: a nav or promo strip, unless thin.
    expect(H.isMeaningSizedRect(393, 40, 393)).toBe(false);
    expect(H.isMeaningSizedRect(393, 8, 393)).toBe(true);
    expect(H.isMeaningSizedRect(300, 40, 393)).toBe(true);
  });

  test('kind: colored, or neutral and apart from a peer in another state', () => {
    expect(H.meaningFillKind({ fill: rgb(83, 141, 78), sized: true, peerDistinct: false })).toBe('chromatic');
    expect(H.meaningFillKind({ fill: rgb(58, 58, 60), sized: true, peerDistinct: true })).toBe('distinct');
    expect(H.meaningFillKind({ fill: rgb(58, 58, 60), sized: true, peerDistinct: false })).toBe(null);
    expect(H.meaningFillKind({ fill: rgb(83, 141, 78), sized: false, peerDistinct: true })).toBe(null);
    expect(H.meaningFillKind({ fill: null, sized: true, peerDistinct: true })).toBe(null);
  });

  test('paint: keep the site color; tone pale tints on dark themes and tints that blend on light ones', () => {
    expect(H.meaningFillPaint({ fill: rgb(83, 141, 78), kind: 'chromatic', themeBg: '#3A3A3C', themeText: '#F2F2F7' })).toEqual({ mode: 'keep' });
    const toned = H.meaningFillPaint({ fill: rgb(254, 226, 226), kind: 'chromatic', themeBg: '#1C1C1E', themeText: '#FFFFFF' });
    expect(toned.mode).toBe('tone');
    expect(H.relativeLuminance(toned.bg.r, toned.bg.g, toned.bg.b)).toBeLessThan(0.1);
    expect(toned.bg.r).toBeGreaterThan(toned.bg.g); // still red
    const light = H.meaningFillPaint({ fill: rgb(253, 226, 225), kind: 'chromatic', themeBg: '#F2F2F7', themeText: '#000000' });
    expect(light.mode).toBe('tone');
    expect(H.fillStandsApart(light.bg, H.parseHexColor('#F2F2F7'))).toBe(true);
  });

  test('paint: a neutral state keeps its distance from the page in theme colors', () => {
    // Wordle absent (#3a3a3c) on its #121212 page, gray preset.
    const d = H.meaningFillPaint({ fill: rgb(58, 58, 60), kind: 'distinct', themeBg: '#3A3A3C', themeText: '#F2F2F7', pageFill: rgb(18, 18, 18) });
    expect(d.mode).toBe('remap');
    expect(H.fillStandsApart(d.bg, H.parseHexColor('#3A3A3C'))).toBe(true);
    // A light gray dot on a white page, dark theme: subtle, still visible.
    const dot = H.meaningFillPaint({ fill: rgb(208, 215, 222), kind: 'distinct', themeBg: '#1C1C1E', themeText: '#FFFFFF', pageFill: null });
    expect(H.fillStandsApart(dot.bg, H.parseHexColor('#1C1C1E'))).toBe(true);
  });

  test('text: the site pairing stays; theme text on a kept fill must read', () => {
    // Wordle yellow with its own near-white letters (2.48:1): kept.
    expect(H.meaningTextColor({ text: rgb(248, 248, 248), bg: rgb(181, 159, 59), mode: 'keep', themeText: '#FFFFFF' })).toBe(null);
    // The sheet's black theme text on a kept blue: white instead.
    expect(H.meaningTextColor({ text: rgb(0, 0, 0), bg: rgb(37, 99, 235), mode: 'keep', themeText: '#000000' })).toEqual({ r: 255, g: 255, b: 255 });
    // A fill Aura chose: 4.5:1.
    const t = H.meaningTextColor({ text: rgb(153, 27, 27), bg: rgb(99, 29, 29), mode: 'tone', themeText: '#FFFFFF' });
    expect(t).toEqual(H.parseHexColor('#FFFFFF'));
  });

  test('engine wiring: the strip skips kept fills; buttons fall back to the page fill', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/:is\(\$\{layoutTags\}\)\$\{overlayNot\}\$\{probeNot\}\$\{stateNot\}\$\{keepNot\}/);
    expect(src).toMatch(/if \(page && \(H\.fillStandsApart\(shownFill, page\) \|\| \(shownFill\.a >= 0\.5 && H\.lightnessStar/);
    expect(src).toMatch(/safePass\(\(\) => settleMeaningChanges\(mutationsList\)\)/);
  });
});

describe('Session 18: theme first for neutral state fills', () => {
  const rgb = (r, g, b, a = 1) => ({ r, g, b, a });
  const green = H.parseHexColor('#1B2E1B');
  const white = H.parseHexColor('#FFFFFF');
  test('WD-3: a typed tile on the page color shows the theme (no fill of its own)', () => {
    // Wordle tbd #121213 on its #121213 page.
    expect(H.neutralStateShade({ fill: rgb(18, 18, 19), under: rgb(18, 18, 19), themedUnder: green, themeText: white })).toBe(null);
    expect(H.meaningFillPaint({ fill: rgb(18, 18, 19), kind: 'distinct', themeBg: '#1B2E1B', themeText: '#FFFFFF', pageFill: rgb(18, 18, 19) })).toEqual({ mode: 'page' });
  });
  test('WD-3: unused and used keys get distinct theme shades in their order', () => {
    const page = rgb(18, 18, 19);
    const unused = H.neutralStateShade({ fill: rgb(129, 131, 132), under: page, themedUnder: green, themeText: white });
    const absent = H.neutralStateShade({ fill: rgb(58, 58, 60), under: page, themedUnder: green, themeText: white });
    const L = c => H.relativeLuminance(c.r, c.g, c.b);
    expect(L(unused)).toBeGreaterThan(L(absent));
    expect(H.fillStandsApart(unused, absent)).toBe(true);
    expect(H.fillStandsApart(absent, green)).toBe(true);
    // Theme shades: mixes of the theme, not the site's gray.
    expect(unused.g).toBeGreaterThan(unused.r);
  });
  test('WD-6: the theme text reads at 4.5:1 on every neutral shade, unused keys still lighter than used', () => {
    const page = rgb(18, 18, 19);
    const L = c => H.relativeLuminance(c.r, c.g, c.b);
    const cr = (a, b) => (Math.max(L(a), L(b)) + 0.05) / (Math.min(L(a), L(b)) + 0.05);
    for (const [bgHex, textHex] of [['#1C0A2E', '#F0E6FF'], ['#3A3A3C', '#F2F2F7'], ['#1C1C1E', '#FFFFFF'], ['#1B2E1B', '#FFFFFF'], ['#F2F2F7', '#000000']]) {
      const themedUnder = H.parseHexColor(bgHex), themeText = H.parseHexColor(textHex);
      const unused = H.neutralStateShade({ fill: rgb(129, 131, 132), under: page, themedUnder, themeText });
      const used = H.neutralStateShade({ fill: rgb(58, 58, 60), under: page, themedUnder, themeText });
      expect(cr(unused, themeText)).toBeGreaterThanOrEqual(4.5);
      expect(cr(used, themeText)).toBeGreaterThanOrEqual(4.5);
      if (L(themedUnder) < 0.5) expect(L(unused)).toBeGreaterThan(L(used) * 1.15);
    }
  });
  test('the same site gray on the same surface maps to the same shade (tile and key)', () => {
    const page = rgb(18, 18, 19);
    const tile = H.meaningFillPaint({ fill: rgb(58, 58, 60), kind: 'distinct', themeBg: '#1B2E1B', themeText: '#FFFFFF', pageFill: page });
    const key = H.neutralStateShade({ fill: rgb(58, 58, 60), under: page, themedUnder: green, themeText: white });
    expect(tile.bg).toEqual(key);
  });
  test('WD-2: a header box the page color goes clear; RD-1: a vote button the pill color too', () => {
    expect(H.neutralStateShade({ fill: rgb(18, 18, 18), under: rgb(18, 18, 19), themedUnder: green, themeText: white })).toBe(null);
    expect(H.neutralStateShade({ fill: rgb(42, 50, 54), under: rgb(42, 50, 54), themedUnder: green, themeText: white })).toBe(null);
  });
  test('engine wiring: same state same paint; animations read at their end; buttons themed first', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/meaningStateDecisions\.get\(stateKey\)/);
    expect(src).toMatch(/if \(decision\.mode === 'page'\) continue;/);
    expect(src).toMatch(/a\.animationName && a\.playState === 'running'/);
    expect(src).toMatch(/H\.neutralStateShade\(\{ fill: own, under, themedUnder, themeText: textParsed \}\)/);
    expect(src).toMatch(/BUTTON_STATE_ATTRS\[rec\.attributeName\] && buttonPaints\.has\(t\)/);
  });
  test('OAS-1: light flat label images go on dark themes; quoted urls parse whole', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/imageFillKinds\.set\(el, 'label'\)/);
    expect(src).toMatch(/if \(kind === 'label' && !\(light && stats\.flat\)\) return;/);
    const m = src.match(/const URL_IN_BG_RE = (\/.*\/i);/);
    const re = eval(m[1]);
    const hit = re.exec(`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E")`);
    expect(hit[1] || hit[2] || hit[3]).toBe("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E");
    const plain = re.exec('url(https://x.test/tab_left.gif)');
    expect(plain[1] || plain[2] || plain[3]).toBe('https://x.test/tab_left.gif');
  });
  test('status text (Amazon green) keeps its hue at 4.5:1; other colored text is left to the theme', () => {
    const bg = H.parseHexColor('#1C1C1E');
    const g = H.statusTextColor({ r: 0, g: 118, b: 0, a: 1 }, bg);
    expect(g.g).toBeGreaterThan(g.r + 60);
    expect(H.contrastRatio(H.relativeLuminance(g.r, g.g, g.b), H.relativeLuminance(bg.r, bg.g, bg.b))).toBeGreaterThanOrEqual(4.5);
    expect(H.statusTextColor({ r: 29, g: 58, b: 110, a: 1 }, bg)).toBe(null);
    expect(H.statusTextColor({ r: 230, g: 120, b: 0, a: 1 }, bg)).toBe(null);
  });
  test('AMZ-7: first-screen text by hit-testing first; meaning frame path and backstop wait for it', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/document\.elementFromPoint\(\(gx \+ 0\.5\) \* vw \/ FIRST_SCREEN_GRID_COLS/);
    expect(src).toMatch(/if \(!fullPassCollected \|\| !firstScreenReadable \|\| !currentTheme/);
    expect(src).toMatch(/!fullPassCollected \|\| !firstScreenReadable\) return;/);
    expect(src).toMatch(/\(\) => \{ if \(parsed\) firstScreenReadable = true; \}/);
  });
  test('A/B: a neutral shade is never a slab against the theme, and far states stay farther', () => {
    const L = c => H.relativeLuminance(c.r, c.g, c.b);
    const dark = H.parseHexColor('#121212');
    const page = rgb(255, 255, 255);
    // Depop's black "Buy" on its white page, a 107 gray, Reddit's #e5ebee.
    const black = H.neutralStateShade({ fill: rgb(0, 0, 0), under: page, themedUnder: dark, themeText: white });
    const gray = H.neutralStateShade({ fill: rgb(107, 107, 107), under: page, themedUnder: dark, themeText: white });
    const pale = H.neutralStateShade({ fill: rgb(229, 235, 238), under: page, themedUnder: dark, themeText: white });
    expect(H.fillAgainstTheme(black, '#121212')).toBe(false);
    expect(L(black)).toBeLessThanOrEqual(0.3);
    expect(L(black)).toBeGreaterThanOrEqual(L(gray));
    expect(L(gray)).toBeGreaterThan(L(pale));
    // Light theme: a near-black chapter button doesn't go near-black.
    const light = H.neutralStateShade({ fill: rgb(21, 27, 35), under: page, themedUnder: page, themeText: rgb(0, 0, 0) });
    expect(H.fillAgainstTheme(light, '#FFFFFF')).toBe(false);
  });
  test('A/B: a container not themed yet reads as the theme; status hues stay plain text only', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/H\.isNeutralFill\(t\) && H\.fillAgainstTheme\(t, currentTheme\.background \|\| '#121212'\)\) themed = '';/);
    expect(src).toMatch(/if \(tag === 'A' \|\| !el\.closest \|\| el\.closest\(STATUS_CONTROL_SEL\)\) return false;/);
  });
  test('AMZ-9: darkening blends on text are neutral on dark; status hues lifted to 4.5:1; card-link spans are status text', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/media = media \|\| !!el\.querySelector\(BLEND_MEDIA_SELECTOR\) \|\| \/\\S\/\.test\(el\.textContent \|\| ''\);/);
    expect(src).toMatch(/H\.hasPoorContrast\(fg, bgParsed, 4\.5\) && isStatusPlainText\(el, tag, style\)/);
    // (Session 24b: unless it's the link's own ink, G-12)
    expect(src).toMatch(/return getComputedStyle\(a\)\.color !== style\.color && !isAnchorInk\(a, H\.parseCssRgb\(style\.color\)\);/);
  });
  test('AMZ-8: shownText skips noscript, script, style and template text', () => {
    const mk = (tag, kids) => { const n = { nodeType: 1, tagName: tag, firstChild: null, nextSibling: null, parentNode: null }; let prev = null; kids.forEach(k => { k.parentNode = n; if (prev) prev.nextSibling = k; else n.firstChild = k; prev = k; }); return n; };
    const tx = d => ({ nodeType: 3, data: d, nextSibling: null, parentNode: null });
    const pill = mk('DIV', [mk('DIV', [mk('SPAN', []), mk('IMG', []),
      mk('NOSCRIPT', [tx('<img alt="More like this" src="https://m.media-amazon.com/images/I/01rrzVoKd5L.svg" height="24px" width="24px"/>')]),
      tx(' '), mk('P', [tx('More like this')]), mk('SCRIPT', [tx('var a = 1;')]), mk('STYLE', [tx('.x{}')]), mk('TEMPLATE', [tx('hidden')])])]);
    expect(H.shownText(pill, 64)).toBe('More like this');
    expect(H.shownText(mk('DIV', [tx('x'.repeat(500))]), 64).length).toBeGreaterThan(64);
  });
  test('AMZ-8: added batches decide their icon controls; a decided icon stays one while it floats', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/safeVisit\(e => visitFloatingIconControlElement\(e, vh, vw, icons\), el\);/);
    expect(src).toMatch(/if \(entry && isStillFloating\(el\)\) \{ out\.push\(el\); return; \}/);
  });
  test('SCR-2: an added batch decides what is on screen first, in its frame; leftovers go on in the next frames, scrolling or not', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/const deadline = performance\.now\(\) \+ \(screen\.length \? SCROLL_FRAME_BUDGET_MS : ADDED_CONTRAST_SYNC_MS\);/);
    expect(src).toMatch(/if \(screen\.length \|\| nearNow\.length\) scheduleScrollAhead\(\);/);
    expect(src).toMatch(/for \(const tier of \[0, 1\]\) if \(run\('bright', tier\)\) run\('text', tier\);/);
    expect(src).toMatch(/if \(left\) scheduleScrollAhead\(\);/);
    expect(src).toMatch(/if \(walkSliceTimer && \(scrolled \|\| scrollAheadCarry\.length\)/);
    expect(src).toMatch(/!hasScreenReaderTwin\(el\) && overlapsSameTextSibling\(el, rect\)\) return null;/);
    expect(src).toMatch(/if \(addedIconTried\.has\(el\) \|\| !isActionableMarkup\(el\)\) continue;/);
  });
  test('PERF-1: the pass yields while the page scrolls; scroll frames skip hit-tests inside walked cards', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/const typing = isUserTyping\(\) \|\| isUserScrolling\(\);/);
    expect(src).toMatch(/return performance\.now\(\) - lastScrollAt < SCROLL_IDLE_MS;/);
    expect(src).toMatch(/for \(const b of scrollAheadKnown\) \{/);
    expect(src).toMatch(/window\.addEventListener\('scroll', onScrollAhead, \{ passive: true \}\);/);
  });
  test('PERF-2: the !important-background scan reads the longhand priority first; the query runs in selector chunks', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    const scan = src.slice(src.indexOf('function collectImportantBgSelectors'), src.indexOf('function getAuthoredOpaqueBgSelectors'));
    expect(scan).toMatch(/if \(st\.getPropertyPriority\('background-color'\) !== 'important'\) continue;\s*bg = st\.getPropertyValue\('background-color'\) \|\| st\.getPropertyValue\('background'\);/);
    expect(scan.indexOf('rule.selectorText')).toBeGreaterThan(scan.indexOf("getPropertyPriority('background-color')"));
    expect(scan).not.toMatch(/getPropertyPriority\('background'\)/);
    expect(src).toMatch(/const chunk = Math\.max\(4, Math\.floor\(AUTHORED_OPAQUE_QUERY_CHECKS \/ size\)\);/);
    expect(src).toMatch(/steps\.push\(\(\) => decideAuthoredOpaque\(Array\.from\(found\)\.sort\(/);
  });
  test('PERF-2: pseudo-background rules are written once per slice, not once per matched element', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    const visit = src.slice(src.indexOf('function visitPseudoBgElement'), src.indexOf('function flushPseudoBgRules'));
    expect(visit).not.toMatch(/textContent = /);
    expect(visit).toMatch(/pseudoBgDirty = true;\s*\}/);
    expect(src).toMatch(/\{ items: capped, visit: el => visitPseudoBgElement\(el, vh, vw\), flush: flushPseudoBgRules, sliceEnd: flushPseudoBgRules \}/);
    expect(src).toMatch(/if \(open && typeof open !== 'function' && open\.sliceEnd && i > 0\) safePass\(open\.sliceEnd\);/);
  });
  test('PERF-2: on a heavy page the observer fast paths run once per frame, not in each callback', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    // AMZ-10 (Session 22): one group per callback.
    expect(src).toMatch(/if \(performance\.now\(\) < heavyCallbacksUntil\) \{[^}]*heavyRecords\.push\(mutationsList\);\s*if \(!heavyFrame\) heavyFrame = requestAnimationFrame\(runHeavyRecords\);\s*\} else \{\s*runFastPaths\(mutationsList\);/);
    expect(src).toMatch(/if \(t1 - t0 > HEAVY_CALLBACK_MS\) heavyCallbacksUntil = t1 \+ HEAVY_CALLBACK_HOLD_MS;/);
    // In that frame every batch takes the budgeted path, and a big one is decided at once, not a frame later.
    // ...unless the page isn't scrolling: then a small group is decided in full, as on a light page (AMZ-10).
    expect(src).toMatch(/if \(els\.length <= FAST_CONTRAST_MAX_ELEMENTS && \(!inHeavyFrame \|\| heavyFrameIdle\)\) \{/);
    expect(src).toMatch(/if \(inHeavyFrame\) decideAddedBatch\(\);\s*else if \(!addedBigFrame\) addedBigFrame = requestAnimationFrame/);
    expect(src).toMatch(/heavyFrameIdle = !isUserScrolling\(\);\s*try \{\s*if \(heavyFrameIdle\) for \(let i = 0; i < groups\.length; i\+\+\) runFastPaths\(groups\[i\]\);\s*else runFastPaths\(\[\]\.concat\.apply\(\[\], groups\)\);/);
    // Collect-only paths stay in the callback; their decisions are already in a frame.
    expect(src).toMatch(/runFastPaths\(mutationsList\);\s*\}\s*safePass\(\(\) => settleRevealedFixedLayers\(mutationsList\)\);\s*safePass\(\(\) => settleFieldTypingPopups\(mutationsList\)\);\s*safePass\(\(\) => settleMeaningChanges\(mutationsList\)\);/);
  });
  test('AMZ-9: Amazon red lifted to 4.5:1 on a navy theme, hue kept', () => {
    const bg = { r: 11, g: 26, b: 42, a: 1 };
    const red = { r: 204, g: 12, b: 57, a: 1 };
    const lum = c => H.relativeLuminance(c.r, c.g, c.b);
    expect(H.contrastRatio(lum(red), lum(bg))).toBeGreaterThan(3);
    const out = H.statusTextColor(red, bg);
    expect(H.contrastRatio(lum(out), lum(bg))).toBeGreaterThanOrEqual(4.5);
    expect(out.r).toBeGreaterThan(out.g + 80);
  });
  test('A/B: buttons read the site text, colored labels kept, meaning boxes left to the meaning step', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/const ours = buttonPaints\.has\(b\) \? buttonFillKept\.has\(b\) : contrastModified\.has\(b\);/);
    expect(src).toMatch(/const keepText = hued && !H\.hasPoorContrast\(H\.parseHexColor\(hued\), distinctFill, 4\.5\)/);
    expect(src).toMatch(/const under = \(own && own\.a >= 0\.5 \? own : fillOf\(inner\[k\]\.parentElement\)\) \|\| fill;/);
    expect(src).toMatch(/if \(under === MEANING_BOX\) continue;/);
    expect(src).toMatch(/if \(held && !buttonPaints\.has\(b\)\) continue;/);
  });
  test('WD-4 / WD-5: clear stacked layers painted by a child are evaluated', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/\(isCoveringAbsoluteSheet\(style, rect\) \|\| hangsOutOfAnchor\(el, rect\)\)\) hangingPopovers\.add\(el\)/);
    expect(src).toMatch(/const host = stackedLayerHost\(starts\[i\], seen\);/);
  });
});

describe('Session 17 audit', () => {
  test('A-1: the content scripts never touch the page viewport meta', () => {
    const fs = require('fs');
    const dir = path.join(__dirname, '../ios/TintExtension Extension/Resources');
    for (const f of ['injected.js', 'content.js']) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      expect(src).not.toMatch(/setAttribute\(\s*'content',[^)]*viewport-fit/);
      expect(src).not.toMatch(/meta\[name="viewport"\]/);
    }
  });
});

describe('iconColorFix (Session 17, C9)', () => {
  const dark = { r: 28, g: 28, b: 30, a: 1 };
  test('a gray or black icon on a dark theme takes the theme text', () => {
    expect(H.iconColorFix({ r: 0, g: 0, b: 0, a: 1 }, dark, '#FFFFFF')).toEqual({ r: 255, g: 255, b: 255 });
  });
  test('a navy icon keeps its hue, lightened until it reads', () => {
    const c = H.iconColorFix({ r: 6, g: 61, b: 90, a: 1 }, dark, '#FFFFFF');
    expect(c.b).toBeGreaterThan(c.r);
    expect(H.contrastRatio(H.relativeLuminance(c.r, c.g, c.b), H.relativeLuminance(28, 28, 30))).toBeGreaterThanOrEqual(3);
  });
  test('an icon that reads is left alone', () => {
    expect(H.iconColorFix({ r: 240, g: 240, b: 240, a: 1 }, dark, '#FFFFFF')).toBe(null);
  });
});

describe('isProtectedFrame (Session 17 audit, A-4)', () => {
  test('captcha and payment frames are left alone; top pages never', () => {
    expect(H.isProtectedFrame('js.stripe.com', '/v3/elements-inner-card', false)).toBe(true);
    expect(H.isProtectedFrame('newassets.hcaptcha.com', '/captcha/v1', false)).toBe(true);
    expect(H.isProtectedFrame('www.google.com', '/recaptcha/api2/anchor', false)).toBe(true);
    expect(H.isProtectedFrame('www.google.com', '/search', false)).toBe(false);
    expect(H.isProtectedFrame('www.paypal.com', '/us/home', true)).toBe(false);
    expect(H.isProtectedFrame('example.com', '/', false)).toBe(false);
  });
});

describe('Session 17 corpus', () => {
  test('readableLinkColor: a light theme\'s link reaches 4.5:1, hue kept; a readable link is unchanged', () => {
    const ratio = (a, b) => { const A = H.parseHexColor(a), B = H.parseHexColor(b); return H.contrastRatio(H.relativeLuminance(A.r, A.g, A.b), H.relativeLuminance(B.r, B.g, B.b)); };
    const fixed = H.readableLinkColor('#007AFF', '#F2F2F7');
    expect(ratio('#007AFF', '#F2F2F7')).toBeLessThan(4.5);
    expect(ratio(fixed, '#F2F2F7')).toBeGreaterThanOrEqual(4.5);
    const f = H.parseHexColor(fixed);
    expect(f.r).toBe(0);
    expect(f.b).toBeGreaterThan(f.g);
    expect(H.readableLinkColor('#8ab4f8', '#121212')).toBe('#8ab4f8');
    expect(ratio(H.readableLinkColor('#FF9500', '#FFFFFF'), '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(H.readableLinkColor('not-a-color', '#FFFFFF')).toBe('not-a-color');
  });
  test('backstop sweep spread over frames ends (it re-armed every frame: +1.2 s Aura time per load in the A/B)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/backstopLeft = Math\.max\(0, backstopLeft - Math\.max\(k, 1\)\);/);
    expect(src).not.toMatch(/if \(k < total\) \{ backstopLastAt = -Infinity; scheduleBackstop\(\); \}/);
  });
  test('theme tokens go inline on the root when CSP blocks the core sheet (Mastodon search popout see-through)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/appendChild\(styleEl\);\s*syncRootTokens\(styleEl, css\);/);
    expect(src).toMatch(/applied = !!\(styleEl\.sheet && styleEl\.sheet\.cssRules\.length\)/);
    expect(src).toMatch(/if \(styleEl\) styleEl\.remove\(\);\s*clearRootTokens\(\);/);
    const css = ':root {\n --aura-bg: #1C1C1E;\n --aura-overlay: var(--aura-bg);\n --color-base: #fff !important;\n}';
    const block = /:root\s*\{([^}]*)\}/.exec(css);
    const names = [];
    const re = /(--aura-[\w-]+)\s*:\s*([^;]+);/g;
    for (let m; (m = re.exec(block[1]));) names.push(m[1] + '=' + m[2].trim());
    expect(names).toEqual(['--aura-bg=#1C1C1E', '--aura-overlay=var(--aura-bg)']);
  });
  test('meaning candidates past the pass cap are decided as a scroll brings them near (Amazon badges further down)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/if \(!taken\.has\(el\) && meaningLeft\.size < MEANING_COLLECT_MAX\) meaningLeft\.add\(el\);/);
    expect(src).toMatch(/recheckLayerRoots\(Array\.from\(layerRoots\.keys\(\)\)\)\);\s*safePass\(settleMeaningOnScroll\);/);
    expect(src).toMatch(/meaningLeft\.clear\(\);/);
  });
  test('backstop decides a layer once and backs off on pages where it finds nothing (Airbnb / Amazon: +0.4 s per load)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/if \(layerRoots\.has\(layer\) \|\| backstopDecided\.has\(layer\)\) return;\s*backstopDecided\.add\(layer\);/);
    expect(src).toMatch(/backstopGap = backstopFound \? BACKSTOP_GAP_MS : Math\.min\(backstopGap \* 2, BACKSTOP_GAP_MAX_MS\)/);
    expect(src).toMatch(/addEventListener\('pointerdown', resetBackstopGap/);
    expect(src).toMatch(/addEventListener\('scroll', resetBackstopGap/);
  });
  test('a box another step paints is not a meaning fill (Walmart popup card: white text on the light theme)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/if \(!isMeaningOwnedElsewhere\(el\)\) return true;\s*if \(meaningPaints\.has\(el\)\) releaseMeaningPaint\(el\);/);
    expect(src).toMatch(/function writeLayerPaint[\s\S]{0,400}if \(meaningPaints\.has\(el\)\) releaseMeaningPaint\(el\);/);
    expect(src).toMatch(/rec\.prevText = \['color', '-webkit-text-fill-color'\]/);
  });
  test('no scrollbar-color in the sheet (it switched off sites\' own scrollbar sizing: lichess reflowed)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).not.toMatch(/scrollbar-color\s*:/);
  });
  test('no ::-webkit-scrollbar rules in the sheet (they gave every scroller a classic scrollbar: GitHub\'s tab bar lost its icons)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).not.toMatch(/::-webkit-scrollbar[\w-]*\s*\{/);
  });

  // Session 23 (BL-1): Toast's fields paint white with an inset spread shadow.
  test('parseInsetFills: a wide inset shadow is a fill, rings and drop shadows are kept', () => {
    expect(H.parseInsetFills('rgb(255, 255, 255) 0px 0px 0px 30px inset')).toEqual({ fills: [{ r: 255, g: 255, b: 255, a: 1 }], rest: '' });
    const mixed = H.parseInsetFills('rgba(0, 0, 0, 0.2) 0px 1px 2px 0px, rgb(255, 255, 255) 0px 0px 0px 1000px inset, rgb(43, 79, 185) 0px 0px 0px 1px inset');
    expect(mixed.fills).toHaveLength(1);
    expect(mixed.rest).toBe('rgba(0, 0, 0, 0.2) 0px 1px 2px 0px, rgb(43, 79, 185) 0px 0px 0px 1px inset');
    expect(H.parseInsetFills('none')).toEqual({ fills: [], rest: '' });
    expect(H.parseInsetFills('rgba(255, 255, 255, 0.1) 0px 0px 0px 40px inset').fills).toHaveLength(0);
  });
  test('isUnreadableStateFill: neutral fills the theme text can\'t read on; colored state fills keep their meaning', () => {
    const white = { r: 255, g: 255, b: 255, a: 1 }, black = { r: 0, g: 0, b: 0, a: 1 };
    expect(H.isUnreadableStateFill(white, white)).toBe(true);
    expect(H.isUnreadableStateFill({ r: 242, g: 242, b: 242, a: 1 }, white)).toBe(true);
    expect(H.isUnreadableStateFill({ r: 28, g: 28, b: 30, a: 1 }, white)).toBe(false);
    expect(H.isUnreadableStateFill({ r: 10, g: 132, b: 255, a: 1 }, white)).toBe(false);
    expect(H.isUnreadableStateFill({ r: 30, g: 30, b: 30, a: 1 }, black)).toBe(true);
    expect(H.isUnreadableStateFill({ r: 255, g: 255, b: 255, a: 0.2 }, white)).toBe(false);
  });
  test('state fills are decided at focus, toggles and in passes, and mirrored ahead of time (BL-1)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/const focusTarget = event\.composedPath \? event\.composedPath\(\)\[0\] : event\.target;\s*safePass\(\(\) => decideFocusChain\(focusTarget\)\);/);
    // a field's ink must read on what's under it (Wells Fargo, MetaFilter, Mastodon under CSP)
    expect(src).toMatch(/if \(under && H\.fillContrast\(ink, under\) < FIELD_INK_MIN\)/);
    expect(src).toMatch(/const STATE_FILL_PROPS = \[[^\]]*'color'\]/);
    // mirrored state rules carry a readable ink: the theme's text on Aura's shade, never the theme's background
    expect(src).toMatch(/const ink = fieldy \? \[\] : stateInkDecls\(subjects, under, shaded, c, color, textFill, text\);/);
    expect(src).toMatch(/' :is\(' \+ STATE_INNER_TEXT \+ '\)'/);
    // Aura's text colors are rules the mirror (three IDs) outranks in the state, not inline (gate, 2nd pass)
    expect(src).toMatch(/const INK_BOOST = ':not\(#aura-tk-a\):not\(#aura-tk-b\)';/);
    // two fixed rules reading an inline custom property: a rule appended per color restyled the page while scrolling (NFL)
    expect(src).toMatch(/\{ color: var\(--aura-ink-c\) !important; \}/);
    expect(src).not.toMatch(/function inkToken\(/);
    // CSP: the ink sheet is tested once; inline writes where it doesn't apply
    expect(src).toMatch(/inkSheetApplies = !!\(inkStyleEl\.sheet && inkStyleEl\.sheet\.cssRules\.length\)/);
    expect(src).toMatch(/:not\(#aura-sf-a\):not\(#aura-sf-b\):not\(#aura-sf-c\)/);
    expect(src).toMatch(/setInk\(el, INK_ATTR, 'color', picked\);/);
    expect(src).toMatch(/setInk\(el, INK_ATTR, 'color', css\);/);
    expect(src).toMatch(/summary, \[data-aura-inkf\]';/);
    // the site's own state pairing shows when it reads
    expect(src).toMatch(/if \(!under \|\| !\(ruleInk && ruleInk\.a >= 0\.5\)\) return \[\];/);
    // variables the component sets are read on a rendered target, retried a few times when it isn't (Target's accordion)
    expect(src).toMatch(/if \(!v && stateFillVarSel\) \{/);
    expect(src).toMatch(/if \(stateFillVarMissed && tries \+ 1 < STATE_FILLS_RETRIES\)/);
    expect(src).toMatch(/if \(stateFillsRetry\) scheduleStateFills\(\);/);
    // variable values cached per theme (Target's mirror: 10-12 s -> ~6 s; next-frame slices cost Amazon +0.5 s and were dropped)
    expect(src).toMatch(/const stateFillVarCache = new Map\(\);/);
    // the meaning lift is snapped (Lichess's Register button read mid-fade)
    expect(src).toMatch(/snapNextWrite\(els\[i\]\); releaseMeaningPaint\(els\[i\]\);/);
    expect(src).toMatch(/if \(shaded\) return INK_TEXT;/);
    expect(src).not.toMatch(/'color: ' \+ best/);
    // a fade Aura repainted into the theme doesn't hide a button's label from the contrast step (AP News)
    expect(src).toMatch(/H\.isGradientBackgroundImage\(style\.backgroundImage\)\s*&& \(el\.style\.getPropertyValue\('background-image'\) \|\| ''\)\.indexOf\('var\(--aura-'\) < 0/);
    // frameworks set focus classes after the event (Costco's MUI label)
    expect(src).toMatch(/requestAnimationFrame\(\(\) => \{ if \(currentTheme\) safePass\(\(\) => decideFocusChain\(focusTarget\)\); \}\);/);
    expect(src).toMatch(/\(\) => settleFieldFills\(root\.querySelectorAll/);
    expect(src).toMatch(/safePass\(\(\) => settleStateFlips\(records\)\)/);
    expect(src).toMatch(/stateFillsStyleEl\.id = 'aura-state-fills'/);
    // read under the zero-duration mark (Toast's `transition: all .2s`)
    expect(src).toMatch(/if \(!hadMark\) el\.setAttribute\('data-aura-notrans', ''\);\s*try \{\s*releaseStateFill\(el\);/);
  });
  test('site colors: page-colored masks and community tints take the theme (RD-2, R-6)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/visitSiteColorElement\(el, siteColorCandidates\);/);
    expect(src).toMatch(/\(\) => settleSiteColors\(shadowSiteColors\)/);
    expect(src).toMatch(/if \(kind === 'chromatic' && isSitePageFamily\(fill, siteColorPageFill\(\)\)\) \{\n\s+if \(!control\) continue;/);
    expect(H.lightnessStar({ r: 32, g: 10, b: 11 })).toBeLessThan(6);
    // gate: undecided dark neutrals take the neutral state shade on dark themes; on the light preset only pale tints (whites and pale grays stay)
    expect(src).toMatch(/if \(chroma < SITE_TINT_MIN_CHROMA \|\| L < SITE_TINT_MIN_L\) return null;\s*\} else if \(L > SITE_NEUTRAL_DARK_MAX_L\) return null;/);
    // borders off the theme's line take its border, both themes; colored lines stay
    expect(H.themedBorderKind({ r: 0, g: 0, b: 0, a: 1 }, false)).toBe('dark');
    expect(H.themedBorderKind({ r: 208, g: 220, b: 225, a: 1 }, false)).toBe('light');
    expect(H.themedBorderKind({ r: 90, g: 90, b: 90, a: 1 }, false)).toBe(null);
    expect(H.themedBorderKind({ r: 208, g: 220, b: 225, a: 1 }, true)).toBe('light');
    expect(H.themedBorderKind({ r: 220, g: 40, b: 40, a: 1 }, true)).toBe(null);
    expect(H.themedBorderKind({ r: 255, g: 255, b: 255, a: 1 }, true)).toBe(null);
    // hsl() in rule text (Lichess's metal hover gradient)
    expect(H.parseCssRgb('hsl(37, 7%, 22%)')).toEqual({ r: 60, g: 57, b: 52, a: 1 });
    expect(H.parseCssRgb('hsl(from red h s l)')).toBe(null);
    expect(src).toMatch(/const neutral = siteNeutralShade\(el, c, page, theme, themeDark, box\);/);
    // a dark neutral bar or panel takes the page color, not the shade (AP News' header went mid-gray)
    expect(src).toMatch(/if \(r && isLargeSiteSurface\(r, passViewport\(\)\.vw\)\) return 'var\(--aura-bg\)';/);
    // a dark site's page color on any theme; a light site's own whites stay the light-surface steps' (hydration light: 2-3x longer passes)
    expect(src).toMatch(/if \(pageDark && isSitePageFamily\(c, page\)\) return 'page';/);
    // the new steps run on every host (they had reused the github.com / wtatennis.com top-bar switch)
    expect(src).toMatch(/function settleSiteColors\(cands\) \{\s*if \(!cands\.length \|\| !currentTheme \|\| !H \|\| !H\.isChromaticFill\) return;/);
    // a light site's black ☰ line on the dark theme gets a visible shade
    const shade = H.neutralStateShade({ fill: { r: 4, g: 4, b: 4, a: 1 }, under: { r: 255, g: 255, b: 255, a: 1 }, themedUnder: { r: 28, g: 28, b: 30, a: 1 }, themeText: { r: 255, g: 255, b: 255, a: 1 } });
    expect(H.lightnessStar(shade) - H.lightnessStar({ r: 28, g: 28, b: 30 })).toBeGreaterThan(10);
  });

  test('brand controls keep their fill and their shape (Session 24, BL-3)', () => {
    const src = require('fs').readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    const rgb = (r, g, b) => ({ r, g, b, a: 1 });
    // a full-width call to action is a control's face, not a bar
    expect(H.isMeaningSizedRect(361, 48, 393)).toBe(false);
    expect(H.isControlFaceRect(361, 48, 393)).toBe(true);
    expect(H.isControlFaceRect(361, 120, 393)).toBe(false);
    expect(H.isControlFaceRect(361, 12, 393)).toBe(false);
    // a neutral fill on a control's face stands apart: a theme shade
    expect(H.meaningFillKind({ fill: rgb(242, 242, 242), sized: true, peerDistinct: false, control: true })).toBe('control');
    expect(H.meaningFillKind({ fill: rgb(242, 242, 242), sized: true, peerDistinct: false })).toBe(null);
    const d = H.meaningFillPaint({ fill: rgb(242, 242, 242), kind: 'control', themeBg: '#1C1C1E', themeText: '#FFFFFF', pageFill: rgb(255, 245, 236), under: rgb(255, 255, 255) });
    expect(d.mode).toBe('remap');
    // a control's label reads at 4.5:1 on its kept fill; a tile keeps the site's pairing
    expect(H.meaningTextColor({ text: rgb(255, 255, 255), bg: rgb(246, 138, 51), mode: 'keep', themeText: '#EEEEEE', control: true })).toEqual({ r: 0, g: 0, b: 0 });
    expect(H.meaningTextColor({ text: rgb(255, 255, 255), bg: rgb(246, 138, 51), mode: 'keep', themeText: '#EEEEEE' })).toBe(null);
    // a line that wouldn't show on the theme takes the theme border
    const dark = rgb(28, 28, 30);
    expect(H.themedBorderKind(rgb(37, 37, 37), false, dark)).toBe('faint');
    expect(H.themedBorderKind({ r: 0, g: 0, b: 0, a: 0.12 }, false, dark)).toBe('faint');
    expect(H.themedBorderKind({ r: 0, g: 0, b: 0, a: 0.12 }, true, rgb(255, 255, 255))).toBe(null);
    expect(H.themedBorderKind(rgb(246, 138, 51), false, dark)).toBe(null);
    // the site-color step leaves a control's face and a meaning decision alone
    expect(src).toMatch(/if \(!pseudo && \(meaningPaints\.has\(el\) \|\| isControlFaceElement\(el\)\)\) return null;/);
    // a fill that wraps its link is a face too (Amazon's span.a-button), and a control's label on a brand fill reads at 4.5:1
    expect(src).toMatch(/return meaningControlOf\(el, box\) \|\| \(controlInsideFace\(el, box\) \|\| isFieldFace\(el, box\) \? el : null\);/);
    expect(src).toMatch(/const minRead = controlLabelOnBrand\(el, bgParsed\) \? 4\.5 : 3\.0;/);
    // a sheet's forced text fill is rewritten with the color
    expect(src).toMatch(/picked !== fillColor && inSheetTextScope\(el\)\)\) contrastFillForced\.add\(el\);/);
  });
});

describe('Session 24b (G-12, G-13, UCD-1)', () => {
  const rgb = (r, g, b, a = 1) => ({ r, g, b, a });
  const dark = rgb(31, 31, 31);
  const white = rgb(255, 255, 255);
  const black = rgb(0, 0, 0);

  test('a box-shadow ring is a border: a light one is themed on a dark theme, other layers kept', () => {
    // Google's light result cards
    expect(H.themedRingShadow('rgb(235, 237, 239) 0px 0px 0px 1px', false, dark, 'var(--aura-border)', white))
      .toBe('var(--aura-border) 0px 0px 0px 1px');
    expect(H.themedRingShadow('rgba(0, 0, 0, 0.2) 0px 2px 4px 0px, rgb(235, 237, 239) 0px 0px 0px 1px', false, dark, 'T', white))
      .toBe('rgba(0, 0, 0, 0.2) 0px 2px 4px 0px, T 0px 0px 0px 1px');
    // a drop shadow, an inset fill and a wide halo are not rings
    expect(H.themedRingShadow('rgba(60, 64, 67, 0.25) 0px 2px 8px 0px', false, dark, 'T', white)).toBe(null);
    expect(H.themedRingShadow('rgb(255, 255, 255) 0px 0px 0px 30px inset', false, dark, 'T', white)).toBe(null);
    // an inset ring is an inner border (Session 25, Slack's outline button)
    expect(H.themedRingShadow('rgb(255, 255, 255) 0px 0px 0px 2px inset', true, white, 'T', rgb(115, 3, 148))).toBe('T 0px 0px 0px 2px inset');
    expect(H.themedRingShadow('rgb(235, 237, 239) 0px 0px 0px 8px', false, dark, 'T', white)).toBe(null);
    expect(H.themedRingShadow('none', false, dark, 'T', white)).toBe(null);
  });

  test('a ring faint on the fill it edges is themed on any theme (Google dark rings on Light Mode)', () => {
    expect(H.themedRingShadow('rgb(37, 40, 43) 0px 0px 0px 1px', true, white, 'T', rgb(34, 36, 42))).toBe('T 0px 0px 0px 1px');
    // a brand ring that stands apart keeps its color
    expect(H.themedRingShadow('rgb(11, 87, 208) 0px 0px 0px 2px', true, white, 'T', white)).toBe(null);
    expect(H.hasRingShadow('rgb(11, 87, 208) 0px 0px 0px 2px')).toBe(true);
    expect(H.hasRingShadow('rgba(60, 64, 67, 0.25) 0px 2px 8px 0px')).toBe(false);
  });

  test('secondary ink: neutral mid grays, not body text or colors', () => {
    expect(H.isSecondaryInk(rgb(108, 108, 108))).toBe(true); // Google light snippet
    expect(H.isSecondaryInk(rgb(60, 64, 67))).toBe(true); // URL
    expect(H.isSecondaryInk(rgb(158, 158, 158))).toBe(true); // Google dark snippet
    expect(H.isSecondaryInk(rgb(22, 23, 26))).toBe(false); // site name
    expect(H.isSecondaryInk(rgb(232, 234, 242))).toBe(false);
    expect(H.isSecondaryInk(rgb(21, 88, 214))).toBe(false); // a link blue
  });

  test('a subtle separator that would stand out on the theme', () => {
    const row = rgb(81, 84, 87); // Google dark People also ask rows
    expect(H.isSubtleSeparator(row, rgb(34, 36, 42))).toBe(true);
    expect(H.isStrongLineOnTheme(row, black)).toBe(true);
    expect(H.isStrongLineOnTheme(row, white)).toBe(true);
    expect(H.isStrongLineOnTheme(row, dark)).toBe(false);
    // a strong rule the site meant (black on white) isn't subtle
    expect(H.isSubtleSeparator(black, white)).toBe(false);
    // a colored line is not a neutral separator
    expect(H.isStrongLineOnTheme(rgb(220, 40, 40), black)).toBe(false);
  });

  test('a field shell keeps a shade that stands apart on a dark theme', () => {
    const shade = H.fieldShellShade('#1F1F1F', '#E3E3E3');
    expect(shade).toBeTruthy();
    expect(H.relativeLuminance(shade.r, shade.g, shade.b)).toBeGreaterThan(H.relativeLuminance(31, 31, 31));
    expect(H.relativeLuminance(shade.r, shade.g, shade.b)).toBeLessThan(0.3);
  });

  test('a field shell lighter than its page stays lighter on a light theme, with a shadow (G-16)', () => {
    const lift = H.fieldShellLift('#FCEEF0', '#3A1820');
    expect(lift).toBeTruthy();
    expect(H.relativeLuminance(lift.bg.r, lift.bg.g, lift.bg.b)).toBeGreaterThan(H.relativeLuminance(252, 238, 240));
    expect(lift.shadow).toBe('0 2px 8px rgba(58, 24, 32, 0.25)');
    // white theme: white pill, shaped by the shadow (Google's own light pill)
    expect(H.fieldShellLift('#FFFFFF', '#1F1F1F').bg).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    // dark themes keep the neutral shade (already lighter)
    expect(H.fieldShellLift('#1F1F1F', '#E3E3E3')).toBeNull();
  });

  test('a lifted field on a white theme also gets a thin ring, as its outline (Session 25)', () => {
    expect(H.fieldShellLift('#FFFFFF', '#1F1F1F').shadow).toBe('0 0 0 1px rgba(31, 31, 31, 0.18), 0 2px 8px rgba(31, 31, 31, 0.25)');
    // a tinted light theme lifts the fill itself: no ring
    expect(H.fieldShellLift('#FCEEF0', '#3A1820').shadow.indexOf('0 0 0 1px')).toBe(-1);
  });

  test('a neutral shade also reads for the inks a face holds: link and placeholder (Session 25)', () => {
    const rgb = (r, g, b, a) => ({ r, g, b, a: a == null ? 1 : a });
    const bg = rgb(31, 31, 31), text = rgb(227, 227, 227);
    const ratio = (ink, c) => {
      const a = ink.a == null ? 1 : ink.a;
      const s = { r: ink.r * a + c.r * (1 - a), g: ink.g * a + c.g * (1 - a), b: ink.b * a + c.b * (1 - a) };
      const l1 = H.relativeLuminance(s.r, s.g, s.b), l2 = H.relativeLuminance(c.r, c.g, c.b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    // Walmart's white pill on its blue bar, Dark Mode
    const info = { fill: rgb(255, 255, 255), under: rgb(0, 65, 200), themedUnder: bg, themeText: text };
    const plain = H.neutralStateShade(info);
    const inks = [rgb(153, 195, 255), rgb(196, 199, 197, 0.75)];
    const shade = H.neutralStateShade(Object.assign({}, info, { inks }));
    expect(ratio(inks[1], plain)).toBeLessThan(4.5);
    inks.forEach(ink => expect(ratio(ink, shade)).toBeGreaterThanOrEqual(4.5));
    // still a face: apart from the themed bar
    expect(H.fillStandsApart(shade, bg)).toBe(true);
    // meaningFillPaint passes them for a control only
    const ctl = H.meaningFillPaint({ fill: rgb(255, 255, 255), kind: 'control', themeBg: '#1F1F1F', themeText: '#E3E3E3', under: rgb(0, 65, 200), inks });
    expect(ctl.bg).toEqual(shade);
  });

  test('content.js: control faces on themed bars keep their shape (Session 25)', () => {
    const fs = require('fs');
    const path = require('path');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    // a field shaped by its fill alone is its own face, and the probe reads its fill
    expect(src).toMatch(/if \(!MEANING_TAGS\[el\.tagName\] && !inlineFace && !\(FIELD_FACE_TAGS\[el\.tagName\] && fieldFillCleared\(el\) && isFillShapedField\(el\)\)\) return false;/);
    // a field still showing its own fill (CSP-1) is left as it is
    expect(src).toMatch(/return !c \|\| c\.a < 0\.04;/);
    // a white face in a layer keeps the layer's first-frame fill; a chromatic one is the meaning step's
    expect(src).toMatch(/return !!fill && fill\.a >= 0\.5 && !H\.isNeutralFill\(fill\) && isLayerControlFace\(el\);/);
    // faces hold the theme's link and placeholder inks
    expect(src).toMatch(/inks: control \? faceInks\(\) : null/);
    // a control face's decision is keyed on what it sits on, and a 'distinct' one is measured from it too
    expect(src).toMatch(/const under = kind === 'control' \|\| \(kind === 'distinct' && control\) \? underNow : null;/);
    // late stylesheets start a new read epoch
    expect(src).toMatch(/if \(c && c\.epoch === sheetEpoch && c\.key === probeKey\(els\[i\]\)\) out\[i\] = c\.paint;/);
    // faces over media keep their fill; floating icon controls get a ring
    expect(src).toMatch(/if \(decision\.mode === 'page' && control && !underOf\(i\) && faceOverMedia\(el\)\) decision = mediaFaceDecision\(fill, themeBg, themeText\);/);
    expect(src).toMatch(/const ringed = source === 'icon' && wanted\.has\(root\) && wanted\.get\(root\)\[1\];/);
    // field shells in a layer and focused shells stay faces
    expect(src).toMatch(/if \(i > 0 && isLayerFieldFace\(nodes\[i\]\)\) \{ fieldFaces\.push\(nodes\[i\]\); continue; \}/);
    expect(src).toMatch(/const shell = kind === 'field' && !isField \? focusedShellFill\(el\) : null;/);
    // a site's own inline fill survives an Aura write for authored reads and theme off
    expect(src).toMatch(/const site = siteInlineBg\.get\(el\);\n\s+if \(site\) el\.style\.setProperty\('background-color', site\[0\], site\[1\]\);/);
    // a body gradient is the page's fill
    expect(src).toMatch(/const g = H\.firstGradientStop && H\.firstGradientStop\(cs\.backgroundImage\);/);
    // a button's ::before face is decided; one on the page's own color is cleared
    expect(src).toMatch(/if \(keepPseudoControlFace\(el, matched\) \|\| isButton\) return;/);
    expect(src).toMatch(/const css = clear \? 'transparent' :/);
    // content rendered into a shadow root is settled before the first full pass
    expect(src).toMatch(/safePass\(\(\) => settleRevealedFixedLayers\(records, true\)\);/);
    expect(src).toMatch(/themedUnder: themeBg, themeText, inks: faceInks\(\) \}\)/);
    // a span that is one link's face is shaded by the inline step, not cleared by the bright step
    expect(src).toMatch(/if \(el\.tagName === 'SPAN' && H\.isNeutralFill\(parsed\) && isLinkFaceSpan\(el\)\) \{\s*queueLinkFaceSpan\(el\);\s*return;/);
    // Slack: a root class flip makes reads stale; a header control painted
    // under an older epoch is read again, a brand fill goes to the meaning
    // step, a neutral face takes a face's shade, gradients count as fills.
    expect(src).toMatch(/rec\.attributeName === 'class' && \(rec\.target === document\.body \|\| rec\.target === document\.documentElement\)\) \{ sheetEpoch\+\+; break; \}/);
    expect(src).toMatch(/if \(chromeAuthoredEpoch\.get\(el\) !== sheetEpoch\) recheck\.push\(el\);/);
    expect(src).toMatch(/if \(isChromaticControlPaint\(el, paints\[i\]\)\) \{ faces\.push\(el\); continue; \}/);
    expect(src).toMatch(/const shade = fill && fill\.a >= 0\.5 \? neutralFaceShade\(el, fill\) : null;/);
    expect(src).toMatch(/if \(inlineFace\) return \(H\.isMeaningSizedRect\(box\[0\], box\[1\], vw\) \|\| \(!!H\.isControlFaceRect && H\.isControlFaceRect\(box\[0\], box\[1\], vw\)\)\) && !!meaningFaceControl\(el, box\);/);
    // NPS: Aura's mirrored state rules aren't read as the site's paint, and
    // the site's inline fill under the top-chrome and stacked-bar writes is
    // kept for the probe
    expect(src).toMatch(/:not\(#aura-sf-c\):where\(:not\(\[data-aura-probe\]\)\)' \+ \(m \? '::' \+ m\[3\] : ''\);/);
    expect(src).toMatch(/noteSiteInlineBg\(inner\);\s*inner\.style\.setProperty\('background-color', 'transparent', 'important'\);/);
    expect(src).toMatch(/noteSiteInlineBg\(fills\[j\]\);\s*st\.setProperty\('background-color', 'var\(--aura-bg\)', 'important'\);/);
    expect(src).toMatch(/\|\| stackedBarPaints\.has\(el\) \|\|/);
    // Amazon's search field is decided as a fill-shaped field, no site rule
    expect(src).not.toMatch(/#nav-search-keywords, input\.nav-input/);
    // own records after the link-face batch are dropped; a late sheet
    // starts a pass only after parsing and between passes
    expect(src).toMatch(/q\.forEach\(e => safeVisit\(visitInlineHighlightElement, e\)\);[\s\S]{0,600}discardOwnMutationRecords\(\);/);
    expect(src).toMatch(/if \(fullPassCollected && document\.readyState !== 'loading' && !parseEndListening\) \{\s*if \(ignoreMutations\) sheetPassDue = true;\s*else scheduleSafetyPasses\(\);/);
    expect(src).toMatch(/if \(sheetPassDue\) \{ sheetPassDue = false; scheduleSafetyPasses\(\); return; \}/);
    // a control's brand face in a layer goes to the meaning step
    expect(src).toMatch(/if \(!isControlEl\(el\) && !isClickableFace\(el, paints\[i\]\)\) continue;\s*wanted\.delete\(el\);\s*layerFaces\.push\(el\);/);
    // controls first in the meaning step's change queue
    expect(src).toMatch(/if \(isActionableMarkup\(el\)\) \{ if \(meaningStartsFirst\.length < MEANING_FAST_MAX\) meaningStartsFirst\.push\(el\); \}/);
    expect(src).toMatch(/const starts = meaningStartsFirst\.concat\(meaningStarts\);/);
    // a face released by the meaning step goes back to the bright pass
    expect(src).toMatch(/if \(brightModified\.delete\(el\)\) rec\.bright = true;/);
    expect(src).toMatch(/if \(rec\.bright\) brightModified\.add\(el\);/);
    expect(src).toMatch(/const sr = el\.shadowRoot;\s*if \(sr\) for \(let k = 0; k < sr\.children\.length; k\+\+\) next\.push\(sr\.children\[k\]\);/);
    expect(src).toMatch(/function paintedFill\(paint\) \{[\s\S]{0,200}H\.firstGradientStop\(paint\.img\)/);
    expect(src).toMatch(/const c = paintedFill\(paints\[index\.get\(chain\[j\]\)\]\);/);
    expect(src).toMatch(/\[role="tooltip"\]\$\{probeNot\} \{\s*box-shadow: 0 0 0 1px color-mix\(in srgb, var\(--aura-text\) 35%, transparent\) !important;/);
    expect(src).toMatch(/if \(chains\.size\) readAuthoredPaint\(Array\.from\(chains\)\);\s*q\.forEach\(e => safeVisit\(visitInlineHighlightElement, e\)\);/);
    expect(src).toMatch(/if \(!face && !H\.isLikelyInlineHighlightSpanInfo\(info\)\) \{/);
    expect(src).toMatch(/const shade = face \? linkFaceSpanShade\(el, backgroundColor\) : null;/);
    // control faces inside a shadow root are decided too
    expect(src).toMatch(/\(\) => \{ if \(shadowFaces\.length\) settleMeaningFills\(shadowFaces\); \},/);
    expect(src).toMatch(/textarea\$\{probeNot\},/);
    // what a face sat on is found deep in a header's markup
    expect(src).toMatch(/const MEANING_UNDER_DEPTH = 24;/);
    // a translucent face is the color it showed
    expect(src).toMatch(/if \(fill && fill\.a < 0\.5 && fill\.a >= FACE_MIN_ALPHA && controls\[i\]\)/);
    // faces are decided with the first screen and the screens below, and the walk skips them
    expect(src).toMatch(/steps\.push\(\(\) => faceSteps\(onScreen\.concat\(onScreenEmpty\)\)\);/);
    expect(src).toMatch(/steps\.push\(\(\) => faceSteps\(near\)\);/);
    expect(src).toMatch(/const open = meaningCandidates\.filter\(el => faceDecidedGen\.get\(el\) !== gen\);/);
    // buttons on a painted face are decided again, and a surface of a face goes clear
    expect(src).toMatch(/if \(onFace\.length\) \{/);
    expect(src).toMatch(/if \(host && meaningPaints\.has\(host\) && themedParsed\) \{/);
  });

  test('content.js: added batches are split once per scroll position; the parse-end pass owns the last chunk (G-15)', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/const fresh = b\.near && Math\.abs\(y - b\.at\) < vh \* ADDED_SPLIT_MOVE_VH;/);
    expect(src).toMatch(/if \(parseEndTask \|\| \(parseEndListening && document\.readyState === 'interactive'\)\) \{\n\s+safePass\(\(\) => contrastAddedNodes\(records\)\);/);
    expect(src).toMatch(/document\.addEventListener\('readystatechange', onState\);/);
    // text on a control the button step painted is decided with it (the AI Overview's chips)
    expect(src).toMatch(/&& !onSettledButton\(el\)\)\) continue;/);
    // scoped passes don't move the engine sheet (a whole-document restyle)
    expect(src).toMatch(/if \(root === document\.documentElement\) safePass\(\(\) => promoteEngineStylesheet\(\)\);/);
    expect(src).toMatch(/if \(lift\) decision = \{ mode: 'remap', bg: lift\.bg, shadow: shadowed \? null : lift\.shadow \};/);
  });

  test('content.js: what the parser adds near the screen is decided in the frame, not at parse end (FL-1)', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    // the observer collects the parser's records while loading
    expect(src).toMatch(/if \(fullPassCollected && currentTheme && document\.readyState === 'loading'\) queueParseRecords\(mutationsList\);/);
    // the fast paths are held while parsing, except in the parse frame
    expect(src).toMatch(/function parseHeld\(\) \{ return document\.readyState === 'loading' && !parseFrameDeciding; \}/);
    expect((src.match(/\|\| parseHeld\(\) \|\|/g) || []).length).toBe(5);
    // on or near the screen only; an unread backlog carries over
    expect(src).toMatch(/if \(r\.bottom >= 0 && r\.top <= maxY && \(\(r\.width >= vp\.vw \* 0\.5 && r\.height >= 16\) \|\| r\.width \* r\.height >= minArea\)\) near\.push\(/);
    expect(src).toMatch(/parseRecords = recs\.slice\(i\)\.concat\(parseRecords\);/);
    // slow loads only, a bounded budget per document, a bounded frame
    expect(src).toMatch(/if \(parseFrameSpent >= PARSE_FRAME_BUDGET_MS \|\| performance\.now\(\) - fullPassCollectedAt < PARSE_FRAME_AFTER_MS\) return;/);
    expect(src).toMatch(/const PARSE_FRAME_BUDGET_MS = 300;/);
    expect(src).toMatch(/if \(near\.length >= PARSE_FRAME_MAX_NEAR\) \{ i\+\+; break; \}/);
    // in the parse frame, text only inside a surface the frame turned dark
    expect(src).toMatch(/if \(lit2\.length\) fastContrast\(els\.filter\(e => lit2\.some\(c => c === e \|\| c\.contains\(e\)\)\)\);/);
    // the screen's buttons are decided (not abandoned past 24), a see-through screen-covering one keeps the scrim rule
    expect(src).toMatch(/const PARSE_BUTTON_MAX = 80;/);
    expect(src).toMatch(/if \(parseFloat\(cs\.opacity\) < 0\.95 \|\| \(fill && fill\.a != null && fill\.a < 0\.95\)\) buttons\.splice\(i, 1\);/);
  });

  test('content.js: a theme landing on a painted page and a probe read land at once, not through the site\'s transitions (FL-2)', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/if \(document\.body && document\.body\.firstElementChild\) snapDocumentTransitions\(\);\n\s+\(document\.head \|\| document\.documentElement\)\.appendChild\(styleEl\);/);
    // zero duration, never `transition: none` (AM-6), and the rule is deleted through CSSOM
    expect(src).toMatch(/const SNAP_RULE = '\*, \*::before, \*::after \{ transition-duration: 0s !important; transition-delay: 0s !important; \}';/);
    expect(src).toMatch(/while \(s && s\.sheet && s\.sheet\.cssRules\.length\) s\.sheet\.deleteRule\(0\);/);
    // after a probe, one read with the mark still on
    expect(src).toMatch(/try \{ void getComputedStyle\(els\[todo\[t\]\]\)\.backgroundColor; \} catch \(e\) \{\}\n\s+\}\n\s+if \(!notransRaf\) notransRaf = requestAnimationFrame\(clearNotrans\);\n\s+return out;/);
  });

  test('content.js: a site\'s transparent caret (its own drawn caret) is kept (G-18)', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/if \(cc && HIDDEN_INK_RE\.test\(cc\.trim\(\)\)\) \{/);
    expect(src).toMatch(/':is\(' \+ caret\.join\(','\) \+ '\):not\(#aura-ink-a\):not\(#aura-ink-b\) \{ caret-color: transparent !important; \}'/);
  });

  test('a thin progress line is meaning-sized; a bar with content is not', () => {
    expect(H.isMeaningSizedRect(393, 10, 393)).toBe(true);
    expect(H.isMeaningSizedRect(393, 43, 393)).toBe(false);
  });

  test('content.js: the layer rule gives thin lines a meaning fill; link ink and rings are wired', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    expect(src).toMatch(/const line = verdict === 'opaque' && !img \? layerLineFill\(nodes\[i\], paints\[i\]\) : null;/);
    expect(src).toMatch(/a\$\{probeNot\} \{/);
    expect(src).toMatch(/a \[data-aura-linkink\] \{ color: var\(--aura-link\) !important; \}/);
    expect(src).toMatch(/out\.push\(\[el, null, RING\]\)/);
  });

  test('content.js: the Show more rule is probe-exempt; a clear popover painted by its child is kept; the screens below are decided early', () => {
    const fs = require('fs');
    const src = fs.readFileSync(path.join(__dirname, '../ios/TintExtension Extension/Resources/content.js'), 'utf8');
    // G-14: Aura's own paint on Google's Show more button isn't read as Google's
    expect(src).toMatch(/#rso \[aria-label\*="Show more AI" i\]\):where\(:not\(\[data-aura-probe\]\)\) \{/);
    // W-6: Wikipedia's OOUI popup (clear wrapper, opaque card child)
    expect(src).toMatch(/if \(v === 'clear' && !hangingPopovers\.has\(el\) && !paintedByCoveringChild\(el\)\) releaseLayerRoot\(el, 'popover'\);/);
    // G-12 speed: borders and rings of the whole page, text within NEAR_SCREENS_VH, right after the first screen
    expect(src).toMatch(/const NEAR_SCREENS_VH = 4;/);
    expect(src).toMatch(/steps\.push\(\{ items: part, visit\(el\) \{ visitBorderElement\(el, list\); \} \}/);
    // the shell pre-pass queues its writes
    expect(src).toMatch(/shellBatchStep\(capped, vh, vw\),/);
  });
});
