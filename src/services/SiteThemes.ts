import { PRESET_THEMES } from '../screens/BrowseThemesScreen';

/** "wikipedia.org" from what was typed: no scheme, path, port or www. */
export function cleanHostname(input: string): string {
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/?#]*@)?([^/?#:\s]+)/i.exec(String(input || '').trim());
  return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
}

/**
 * The name of the theme a site uses: stored with it since Dec 28; older
 * records are matched to a preset by id or colors, else "Custom".
 */
export function siteThemeName(site: any): string {
  if (!site) return '';
  if (site.name) return site.name;
  const dual = (t?: string) => t === 'gradient' || t === 'split';
  const preset = PRESET_THEMES.find(p =>
    (site.id && p.id === site.id) ||
    (dual(site.backgroundType) && dual(p.backgroundType)
      ? p.backgroundGradient === site.backgroundGradient && p.text === site.text && p.link === site.link
      : p.background === site.background && p.text === site.text && p.link === site.link),
  );
  return preset ? preset.name : 'Custom';
}
