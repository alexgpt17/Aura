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
};

export async function getSafariExtensionState(): Promise<SafariExtensionState> {
  if (Platform.OS !== 'ios' || !ContentBlockerManager?.getSafariExtensionState) {
    return { isEnabled: false, lastSeen: 0 };
  }
  try {
    const state = await ContentBlockerManager.getSafariExtensionState();
    return {
      isEnabled: !!state?.isEnabled,
      lastSeen: Number(state?.lastSeen) || 0,
    };
  } catch {
    return { isEnabled: false, lastSeen: 0 };
  }
}

/**
 * How to turn on the extension in current iOS (Apple's iPhone User Guide,
 * "Get extensions to customize Safari"). One source for onboarding, the
 * Themes home banner, Settings, and the review notes.
 */
export const SAFARI_SETUP_STEPS = [
  'Open Settings, then tap Apps, then Safari (on iOS 17: just Safari)',
  'Tap Extensions, then Aura',
  'Turn on Allow Extension',
  'Under permissions, set All Websites to Allow',
];

/** The shorter route from inside Safari. */
export const SAFARI_SETUP_ALTERNATIVE =
  'Or in Safari: tap the page menu at the left of the address bar, then Manage Extensions, and turn on Aura.';

export function getSafariExtensionEnableInstructions(): string {
  return (
    'To apply themes in Safari:\n\n' +
    SAFARI_SETUP_STEPS.map((s, i) => `${i + 1}. ${s}`).join('\n') +
    '\n\n' +
    SAFARI_SETUP_ALTERNATIVE +
    '\n\nThen pick a theme here and open any site in Safari.'
  );
}
