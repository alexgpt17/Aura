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
