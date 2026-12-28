import { NativeModules, Platform } from 'react-native';

const { ContentBlockerManager } = NativeModules;

export type SafariExtensionState = {
  /**
   * True when the Safari extension has run recently (heartbeat in the App Group).
   *
   * iOS exposes no way to query Safari web extension enablement before iOS 26.2,
   * so this is a liveness signal, not an authoritative setting. Use it only to
   * decide whether to show setup guidance.
   */
  isEnabled: boolean;
  /** Epoch ms of the last extension run, or 0 if never seen. */
  lastSeen: number;
  /** What the extension last reported (background.js reportStatus), or null. */
  status: ExtensionStatus | null;
};

export type ExtensionStatus = {
  at: number;
  /** The last request for the app's settings got them. */
  nativeOk: boolean | null;
  nativeAt: number;
  /** When Safari's copy of the settings was last replaced. */
  wroteAt: number;
  error: string | null;
  stored: {
    globalTheme: { name: string | null; background: string | null; enabled: boolean } | null;
    schedule: boolean;
    sites: number;
    lastSaved: number | null;
  };
};

export async function getSafariExtensionState(): Promise<SafariExtensionState> {
  if (Platform.OS !== 'ios' || !ContentBlockerManager?.getSafariExtensionState) {
    return { isEnabled: false, lastSeen: 0, status: null };
  }
  try {
    const state = await ContentBlockerManager.getSafariExtensionState();
    let status: ExtensionStatus | null = null;
    try {
      status = state?.status ? JSON.parse(state.status) : null;
    } catch {
      status = null;
    }
    return {
      isEnabled: !!state?.isEnabled,
      lastSeen: Number(state?.lastSeen) || 0,
      status,
    };
  } catch {
    return { isEnabled: false, lastSeen: 0, status: null };
  }
}

/**
 * How to turn on the extension in current iOS, from Safari's page menu (the
 * route the app shows in SafariSetupSteps). Text form for the review notes.
 */
export const SAFARI_SETUP_STEPS = [
  'Open Safari on any page',
  'Tap the page menu button at the left of the address bar',
  'Tap Manage Extensions',
  'Turn on Aura, then tap the checkmark to close the list',
  'Open the page menu again and tap Aura',
  'Tap Always Allow…, then Always Allow on Every Website',
];

/** The route through Settings. */
export const SAFARI_SETUP_ALTERNATIVE =
  'Or in Settings: Apps → Safari → Extensions → Aura. Turn on Allow Extension and allow it on all websites.';

export function getSafariExtensionEnableInstructions(): string {
  return (
    'To apply themes in Safari:\n\n' +
    SAFARI_SETUP_STEPS.map((s, i) => `${i + 1}. ${s}`).join('\n') +
    '\n\n' +
    SAFARI_SETUP_ALTERNATIVE
  );
}

/** One line for Settings and support emails: what Safari has and whether it's current. */
export function describeExtensionStatus(status: ExtensionStatus | null, appLastSaved?: number | null): string {
  if (!status) return 'Safari hasn’t reported yet. Open a page in Safari.';
  const t = status.stored?.globalTheme;
  const theme = t ? (t.enabled ? t.name || t.background || 'a theme' : 'theming off') : 'no theme';
  const parts = [`Safari has: ${theme}`];
  if (status.stored?.schedule) parts.push('schedule on');
  if (status.stored?.sites) parts.push(`${status.stored.sites} site setting${status.stored.sites === 1 ? '' : 's'}`);
  const ago = (ms: number) => {
    const m = Math.round((Date.now() - ms) / 60000);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
  };
  parts.push(status.nativeOk ? `updated from the app ${ago(status.nativeAt)}` : `couldn’t reach the app (${status.error || 'no reply'})`);
  if (appLastSaved && status.stored?.lastSaved && status.stored.lastSaved < appLastSaved) parts.push('older than your latest change');
  return parts.join(' · ');
}
