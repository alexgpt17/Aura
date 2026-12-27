import { NativeModules } from 'react-native';

const { ContentBlockerManager } = NativeModules;

/** "1.0 (1)": the bundle's version and build number, or "" off iOS. */
export function getAppVersionLabel(): string {
  const c = ContentBlockerManager?.getConstants?.() ?? ContentBlockerManager ?? {};
  const version = c.appVersion || '';
  const build = c.buildNumber || '';
  if (!version) return '';
  return build ? `${version} (${build})` : version;
}
