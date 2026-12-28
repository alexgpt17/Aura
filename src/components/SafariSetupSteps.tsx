import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, AppState, Linking } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useAppTheme } from '../contexts/AppThemeContext';
import HapticService from '../services/HapticService';
import { PRIVACY_POLICY_URL } from '../constants/AppConfig';
import { getSafariExtensionState } from '../services/SafariExtensionService';
import { getThemes, saveThemes } from '../storage';

// How to turn on the extension from Safari's own page menu (the quickest
// route on current iOS), drawn as steps with the icons Safari shows. Used by
// the welcome's page 2 and the Safari setup screen.

/** Safari's page menu button: a page above two lines. */
const PageMenuGlyph: React.FC<{ color: string; size?: number }> = ({ color, size = 18 }) => (
  <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
    <View style={{ width: size * 0.78, height: size * 0.46, borderRadius: size * 0.12, borderWidth: 1.6, borderColor: color }} />
    <View style={{ width: size * 0.78, height: 1.6, backgroundColor: color, marginTop: size * 0.1, borderRadius: 1 }} />
    <View style={{ width: size * 0.5, height: 1.6, backgroundColor: color, marginTop: size * 0.08, borderRadius: 1, alignSelf: 'flex-start', marginLeft: size * 0.11 }} />
  </View>
);

const SafariSetupSteps: React.FC = () => {
  const { appThemeColor, textColor, mutedTextColor, sectionBgColor, borderColor } = useAppTheme();
  const [extensionSeen, setExtensionSeen] = useState(false);

  // The extension writes a heartbeat into the App Group each time Safari
  // runs it: check on return to the app and every few seconds until seen.
  const check = useCallback(async () => {
    const state = await getSafariExtensionState();
    if (state.lastSeen > 0 || state.isEnabled) {
      setExtensionSeen(seen => {
        if (!seen) HapticService.success();
        return true;
      });
      const data = await getThemes();
      if (!data?.hasCompletedSafariSetup) await saveThemes({ ...data, hasCompletedSafariSetup: true });
    }
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', s => s === 'active' && check());
    const id = extensionSeen ? null : setInterval(check, 3000);
    return () => {
      sub.remove();
      if (id) clearInterval(id);
    };
  }, [extensionSeen, check]);

  const accent = (t: string) => <Text style={{ color: appThemeColor, fontWeight: '700' }}>{t}</Text>;
  const bubble = (n: number | null) => (
    <View style={[styles.bubble, { borderColor: appThemeColor }]}>
      {n === null ? (
        <Ionicons name="checkmark" size={16} color={appThemeColor} />
      ) : (
        <Text style={[styles.bubbleText, { color: appThemeColor }]}>{n}</Text>
      )}
    </View>
  );
  const row = (n: number | null, body: React.ReactNode, extra?: React.ReactNode, label?: string) => (
    <View style={styles.row} accessible={!extra} accessibilityLabel={label}>
      {bubble(n)}
      <View style={styles.rowBody}>
        {typeof body === 'string' ? <Text style={[styles.text, { color: textColor }]}>{body}</Text> : body}
        {extra}
      </View>
    </View>
  );

  return (
    <View style={styles.wrap}>
      {row(
        1,
        <TouchableOpacity
          style={[styles.openButton, { backgroundColor: sectionBgColor, borderColor: appThemeColor }]}
          onPress={() => {
            HapticService.light();
            Linking.openURL(PRIVACY_POLICY_URL).catch(() => {});
          }}
          accessibilityRole="button"
          accessibilityLabel="Open Safari"
          accessibilityHint="Opens a page in Safari, where you turn on Aura"
        >
          <Text style={[styles.openButtonText, { color: appThemeColor }]}>Open Safari</Text>
          <Ionicons name="arrow-up-outline" size={18} color={appThemeColor} style={styles.openArrow} />
        </TouchableOpacity>,
      )}

      {row(
        2,
        <Text style={[styles.text, { color: textColor }]}>
          Tap the page menu <PageMenuGlyph color={appThemeColor} /> at the left of the address bar
        </Text>,
        <View style={[styles.bar, { backgroundColor: sectionBgColor, borderColor }]} accessible={false}>
          <View style={[styles.barCircle, { borderColor }]}>
            <Ionicons name="chevron-back" size={16} color={mutedTextColor} />
          </View>
          <View style={[styles.barField, { borderColor }]}>
            <View style={[styles.barFocus, { borderColor: appThemeColor }]}>
              <PageMenuGlyph color={textColor} size={16} />
            </View>
            <Text style={[styles.barUrl, { color: mutedTextColor }]} numberOfLines={1}>
              example.com
            </Text>
            <Ionicons name="refresh" size={14} color={mutedTextColor} />
          </View>
          <View style={[styles.barCircle, { borderColor }]}>
            <Ionicons name="ellipsis-horizontal" size={16} color={mutedTextColor} />
          </View>
        </View>,
        'Step 2: tap the page menu button at the left of the address bar',
      )}

      {row(
        3,
        <Text style={[styles.text, { color: textColor }]}>
          Tap <Ionicons name="extension-puzzle-outline" size={18} color={appThemeColor} /> {accent('Manage Extensions')}
        </Text>,
      )}

      {row(
        4,
        <Text style={[styles.text, { color: textColor }]}>
          Turn on {accent('Aura')}, then tap <Ionicons name="checkmark" size={18} color={appThemeColor} /> to close the list
        </Text>,
      )}

      {row(
        5,
        <View style={styles.inline}>
          <Text style={[styles.text, { color: textColor }]}>Open the page menu again and tap </Text>
          <Image source={require('../../assets/aura-icon.png')} style={styles.inlineIcon} accessibilityIgnoresInvertColors />
          <Text style={[styles.text, { color: textColor }]}> {accent('Aura')}</Text>
        </View>,
        undefined,
        'Step 5: open the page menu again and tap Aura',
      )}

      {row(
        6,
        <Text style={[styles.text, { color: textColor }]}>
          Tap {accent('Always Allow…')}, then {accent('Always Allow on Every Website')}
        </Text>,
        <View style={[styles.note, { backgroundColor: sectionBgColor, borderColor }]}>
          <Ionicons name="lock-closed-outline" size={18} color={mutedTextColor} />
          <Text style={[styles.noteText, { color: mutedTextColor }]}>
            Aura only changes colors on your iPhone. It never collects or sends what you browse.
          </Text>
        </View>,
      )}

      <View
        style={[styles.status, { borderColor: extensionSeen ? appThemeColor : borderColor, backgroundColor: extensionSeen ? sectionBgColor : 'transparent' }]}
        accessibilityLiveRegion="polite"
      >
        {bubble(null)}
        <Text style={[styles.statusText, { color: extensionSeen ? textColor : mutedTextColor }]}>
          {extensionSeen ? 'Aura is on in Safari. You’re all set.' : 'Once Aura has run on a page, this turns on here.'}
        </Text>
      </View>

      <Text style={[styles.alt, { color: mutedTextColor }]}>
        Or in Settings: Apps → Safari → Extensions → Aura. Turn on Allow Extension and allow it on all websites.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', gap: 18 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  rowBody: { flex: 1, gap: 12, paddingTop: 3 },
  bubble: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  bubbleText: { fontSize: 15, fontWeight: '800' },
  text: { fontSize: 17, lineHeight: 24 },
  inline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  inlineIcon: { width: 20, height: 20, borderRadius: 5 },
  openButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    borderWidth: 1,
    marginTop: -3,
  },
  openButtonText: { fontSize: 17, fontWeight: '700' },
  openArrow: { transform: [{ rotate: '45deg' }] },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  barCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    paddingRight: 10,
  },
  barFocus: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barUrl: { flex: 1, fontSize: 13, textAlign: 'center' },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  noteText: { flex: 1, fontSize: 14, lineHeight: 19 },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  statusText: { flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  alt: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});

export default SafariSetupSteps;
