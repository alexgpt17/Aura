import { getThemes, saveThemes } from '../storage';

export type ApplicableTheme = {
  id: string;
  name: string;
  background: string;
  text: string;
  link: string;
  visited?: string;
  muted?: string;
  backgroundType?: 'color' | 'gradient' | 'split';
  backgroundGradient?: string | null;
};

/** The stored record for a theme, as the theme library writes it. */
export function themeRecord(theme: ApplicableTheme, enabled = true) {
  return {
    enabled,
    id: theme.id,
    name: theme.name,
    background: theme.background,
    text: theme.text,
    link: theme.link,
    ...(theme.visited ? { visited: theme.visited } : {}),
    ...(theme.muted ? { muted: theme.muted } : {}),
    backgroundType: (theme.backgroundType || 'color') as 'color' | 'gradient' | 'split',
    backgroundImage: null,
    backgroundGradient: theme.backgroundGradient || null,
  };
}

/**
 * Makes `theme` the global theme. Returns the data as it was before, so
 * the caller can offer Undo.
 */
export async function applyGlobalTheme(theme: ApplicableTheme): Promise<any> {
  const before = await getThemes();
  await saveThemes({
    ...before,
    globalTheme: themeRecord(theme, before?.globalTheme?.enabled ?? true),
  });
  return before;
}
