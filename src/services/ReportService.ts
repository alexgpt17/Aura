import { Linking, NativeModules } from 'react-native';
import { SUPPORT_EMAIL } from '../constants/AppConfig';

const { ContentBlockerManager } = NativeModules;

export type MailOutcome = 'sent' | 'saved' | 'cancelled' | 'failed' | 'opened' | 'unavailable';

/**
 * Opens a filled-in email to support: the in-app mail sheet when Mail is set
 * up, otherwise a mailto: link (the user's mail app). Nothing is sent without
 * the user tapping Send.
 */
export async function composeSupportEmail(subject: string, body: string): Promise<MailOutcome> {
  try {
    if (ContentBlockerManager?.composeMail) {
      const outcome: MailOutcome = await ContentBlockerManager.composeMail(SUPPORT_EMAIL, subject, body);
      if (outcome !== 'unavailable') return outcome;
    }
  } catch {
    // fall through to mailto:
  }
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  try {
    await Linking.openURL(url);
    return 'opened';
  } catch {
    return 'unavailable';
  }
}
