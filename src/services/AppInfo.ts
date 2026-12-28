import { NativeModules, Platform } from 'react-native';

const { ContentBlockerManager } = NativeModules;

function constants(): { appVersion?: string; buildNumber?: string; deviceModel?: string } {
  return ContentBlockerManager?.getConstants?.() ?? ContentBlockerManager ?? {};
}

/** "1.0": the bundle's version, or "" off iOS. */
export function getAppVersionLabel(): string {
  return constants().appVersion || '';
}

/** For support reports: app version and build, iOS version, iPhone model. */
export function getDiagnostics(): { app: string; ios: string; device: string } {
  const c = constants();
  return {
    app: c.buildNumber ? `${c.appVersion} (${c.buildNumber})` : c.appVersion || '',
    ios: String(Platform.Version),
    device: c.deviceModel || '',
  };
}
