import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, AppState, Linking } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useAppTheme } from '../contexts/AppThemeContext';
import HapticService from '../services/HapticService';
import { PRIVACY_POLICY_URL } from '../constants/AppConfig';
import { getSafariExtensionState } from '../services/SafariExtensionService';
import { getThemes, saveThemes } from '../storage';

// How to turn on the extension from Safari's own page menu (the quickest
// route on current iOS), in two short groups. Used by the welcome's page 2
// and the Safari setup screen.

/** Safari's page menu button: a page above two lines. */
const PageMenuGlyph: React.FC<{ color: string; size?: number }> = ({ color, size = 20 }) => (
  <View style={[glyph.box, { width: size, height: size }]}>
    <View style={[glyph.page, { width: size * 0.78, height: size * 0.46, borderRadius: size * 0.12, borderColor: color }]} />
    <View style={[glyph.line, { width: size * 0.78, marginTop: size * 0.1, backgroundColor: color }]} />
    <View style={[glyph.line, glyph.short, { width: size * 0.5, marginTop: size * 0.08, marginLeft: size * 0.11, backgroundColor: color }]} />
  </View>
);

const glyph = StyleSheet.create({
  box: { justifyContent: 'center', alignItems: 'center' },
  page: { borderWidth: 1.6 },
  line: { height: 1.6, borderRadius: 1 },
  short: { alignSelf: 'flex-start' },
});

type Step = { icon: React.ReactNode; title: string; detail?: string; action?: React.ReactNode };

const SafariSetupSteps: React.FC = () => {
  const { appThemeColor, onAccentColor, textColor, mutedTextColor, sectionBgColor, borderColor } = useAppTheme();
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

  const tile = (child: React.ReactNode) => <View style={[styles.tile, { backgroundColor: appThemeColor }]}>{child}</View>;
  const icon = (name: string) => tile(<Ionicons name={name} size={20} color={onAccentColor} />);

  const turnOn: Step[] = [
    {
      icon: icon('compass-outline'),
      title: 'Open any page in Safari',
      action: (
        <TouchableOpacity
          style={[styles.action, { borderColor: appThemeColor }]}
          onPress={() => {
            HapticService.light();
            Linking.openURL(PRIVACY_POLICY_URL).catch(() => {});
          }}
          accessibilityRole="button"
          accessibilityLabel="Open Safari"
          accessibilityHint="Opens a page in Safari, where you turn on Aura"
        >
          <Text style={[styles.actionText, { color: appThemeColor }]}>Open</Text>
        </TouchableOpacity>
      ),
    },
    { icon: tile(<PageMenuGlyph color={onAccentColor} />), title: 'Tap the page menu', detail: 'The button at the left of the address bar.' },
    { icon: icon('extension-puzzle-outline'), title: 'Choose Manage Extensions', detail: 'Switch on Aura, then close the list.' },
  ];
  const allow: Step[] = [
    {
      icon: tile(<Image source={require('../../assets/aura-icon.png')} style={styles.appIcon} accessibilityIgnoresInvertColors />),
      title: 'Tap Aura in the page menu',
    },
    { icon: icon('shield-checkmark-outline'), title: 'Choose Always Allow…', detail: 'Then Always Allow on Every Website.' },
  ];

  const group = (title: string, steps: Step[]) => (
    <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
      <Text style={[styles.cardTitle, { color: mutedTextColor }]}>{title}</Text>
      {steps.map((s, i) => (
        <View
          key={s.title}
          style={[styles.row, i > 0 && { borderTopColor: borderColor, borderTopWidth: StyleSheet.hairlineWidth }]}
          accessible={!s.action}
          accessibilityLabel={s.detail ? `${s.title}. ${s.detail}` : s.title}
        >
          {s.icon}
          <View style={styles.rowText}>
            <Text style={[styles.title, { color: textColor }]}>{s.title}</Text>
            {!!s.detail && <Text style={[styles.detail, { color: mutedTextColor }]}>{s.detail}</Text>}
          </View>
          {s.action}
        </View>
      ))}
    </View>
  );

  return (
    <View style={styles.wrap}>
      {group('TURN ON AURA', turnOn)}
      {group('LET IT THEME EVERY SITE', allow)}

      <View
        style={[styles.status, { borderColor: extensionSeen ? appThemeColor : borderColor }]}
        accessibilityLiveRegion="polite"
      >
        <Ionicons
          name={extensionSeen ? 'checkmark-circle' : 'ellipse-outline'}
          size={24}
          color={extensionSeen ? appThemeColor : mutedTextColor}
        />
        <Text style={[styles.statusText, { color: extensionSeen ? textColor : mutedTextColor }]}>
          {extensionSeen ? 'Aura is on in Safari. You’re all set.' : 'This turns green once Aura has run on a page.'}
        </Text>
      </View>

      <Text style={[styles.fine, { color: mutedTextColor }]}>
        Aura only changes colors on your iPhone and never sends what you browse anywhere.{'\n'}
        Prefer Settings? Apps → Safari → Extensions → Aura.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', gap: 14 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  cardTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 56 },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  appIcon: { width: 24, height: 24, borderRadius: 6 },
  rowText: { flex: 1 },
  title: { fontSize: 16, fontWeight: '600' },
  detail: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  action: { minHeight: 36, minWidth: 64, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 15, fontWeight: '700' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1 },
  statusText: { flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  fine: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
});

export default SafariSetupSteps;
