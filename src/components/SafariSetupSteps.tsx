import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, AppState, Linking } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useAppTheme } from '../contexts/AppThemeContext';
import HapticService from '../services/HapticService';
import { PRIVACY_POLICY_URL } from '../constants/AppConfig';
import { getSafariExtensionState } from '../services/SafariExtensionService';
import { getThemes, saveThemes } from '../storage';

// How to turn on the extension from Safari's own page menu (the quickest
// route on current iOS): numbered steps on a line, each with a small mock of
// the Safari control to tap. Used by the welcome and the Safari setup screen.

const AURA_ICON = require('../../assets/aura-icon.png');

/** Safari's page menu button: a rounded page above two lines. */
export const PageMenuGlyph: React.FC<{ color: string; size?: number }> = ({ color, size = 20 }) => (
  <View style={[glyph.box, { width: size, height: size }]}>
    <View style={[glyph.page, { width: size * 0.8, height: size * 0.5, borderRadius: size * 0.14, borderColor: color }]} />
    <View style={[glyph.line, { width: size * 0.8, marginTop: size * 0.1, backgroundColor: color }]} />
    <View style={[glyph.line, { width: size * 0.8, marginTop: size * 0.08, backgroundColor: color }]} />
  </View>
);

const glyph = StyleSheet.create({
  box: { justifyContent: 'center', alignItems: 'center' },
  page: { borderWidth: 1.8 },
  line: { height: 1.8, borderRadius: 1 },
});

const SafariSetupSteps: React.FC = () => {
  const { appThemeColor, onAccentColor, textColor, mutedTextColor, sectionBgColor, borderColor, backgroundColor } =
    useAppTheme();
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

  const em = (t: string) => <Text style={[styles.em, { color: textColor }]}>{t}</Text>;
  const mock = (child: React.ReactNode) => (
    <View style={[styles.mock, { backgroundColor: sectionBgColor, borderColor }]} accessible={false}>
      {child}
    </View>
  );
  const menuRow = (icon: React.ReactNode, label: string, right?: React.ReactNode, hot = true) => (
    <View style={[styles.menuRow, { backgroundColor: backgroundColor, borderColor: hot ? appThemeColor : borderColor }]}>
      {icon}
      <Text style={[styles.menuLabel, { color: textColor }]}>{label}</Text>
      {right}
    </View>
  );

  const steps: { label: string; body: React.ReactNode; extra?: React.ReactNode }[] = [
    {
      label: 'Open Safari',
      body: (
        <TouchableOpacity
          style={[styles.open, { backgroundColor: appThemeColor }]}
          onPress={() => {
            HapticService.light();
            Linking.openURL(PRIVACY_POLICY_URL).catch(() => {});
          }}
          accessibilityRole="button"
          accessibilityLabel="Open Safari"
          accessibilityHint="Opens a page in Safari, where you turn on Aura"
        >
          <Ionicons name="compass" size={18} color={onAccentColor} />
          <Text style={[styles.openText, { color: onAccentColor }]}>Open Safari</Text>
        </TouchableOpacity>
      ),
    },
    {
      label: 'Tap the page menu button in the address bar',
      body: (
        <Text style={[styles.text, { color: mutedTextColor }]}>
          Tap the {em('page menu')} <PageMenuGlyph color={appThemeColor} size={18} /> button in the address bar
        </Text>
      ),
      extra: mock(
        <View style={styles.barWrap}>
          <View style={[styles.bar, { backgroundColor, borderColor }]}>
            <View style={[styles.barHot, { backgroundColor: appThemeColor }]}>
              <PageMenuGlyph color={onAccentColor} size={18} />
            </View>
            <Text style={[styles.barUrl, { color: mutedTextColor }]} numberOfLines={1}>
              example.com
            </Text>
            <Ionicons name="refresh" size={15} color={mutedTextColor} style={styles.barEnd} />
          </View>
          <View style={styles.tapRow}>
            <Ionicons name="arrow-up" size={13} color={appThemeColor} />
            <Text style={[styles.tapText, { color: appThemeColor }]}>Tap</Text>
          </View>
        </View>,
      ),
    },
    {
      label: 'Tap Manage Extensions',
      body: (
        <Text style={[styles.text, { color: mutedTextColor }]}>
          Tap <Ionicons name="extension-puzzle-outline" size={16} color={appThemeColor} /> {em('Manage Extensions')}
        </Text>
      ),
      extra: mock(menuRow(<Ionicons name="extension-puzzle-outline" size={18} color={textColor} />, 'Manage Extensions')),
    },
    {
      label: 'Switch on Aura, then tap the checkmark',
      body: (
        <Text style={[styles.text, { color: mutedTextColor }]}>
          Switch on {em('Aura')}, then tap <Ionicons name="checkmark" size={16} color={appThemeColor} /> to close the list
        </Text>
      ),
      extra: mock(
        menuRow(
          <Image source={AURA_ICON} style={styles.menuIcon} accessibilityIgnoresInvertColors />,
          'Aura',
          <View style={[styles.toggle, { backgroundColor: appThemeColor }]}>
            <View style={styles.knob} />
          </View>,
          false,
        ),
      ),
    },
    {
      label: 'Open the page menu again and tap Aura',
      body: (
        <Text style={[styles.text, { color: mutedTextColor }]}>
          Open the <PageMenuGlyph color={appThemeColor} size={18} /> menu again and tap {em('Aura')}
        </Text>
      ),
      extra: mock(menuRow(<Image source={AURA_ICON} style={styles.menuIcon} accessibilityIgnoresInvertColors />, 'Aura')),
    },
    {
      label: 'Tap Always Allow, then Always Allow on Every Website',
      body: (
        <Text style={[styles.text, { color: mutedTextColor }]}>
          Tap {em('Always Allow…')}, then {em('Always Allow on Every Website')}
        </Text>
      ),
      extra: mock(
        <View style={styles.buttons}>
          <View style={[styles.sheetButton, { backgroundColor, borderColor }]}>
            <Text style={[styles.sheetText, { color: textColor }]}>Always Allow on This Website</Text>
          </View>
          <View style={[styles.sheetButton, { backgroundColor: appThemeColor, borderColor: appThemeColor }]}>
            <Text style={[styles.sheetText, styles.sheetHot, { color: onAccentColor }]}>Always Allow on Every Website</Text>
          </View>
        </View>,
      ),
    },
  ];

  return (
    <View style={styles.wrap}>
      {steps.map((s, i) => (
        <View key={s.label} style={styles.step}>
          <View style={styles.rail}>
            <View style={[styles.badge, { backgroundColor: appThemeColor }]}>
              <Text style={[styles.badgeText, { color: onAccentColor }]}>{i + 1}</Text>
            </View>
            <View style={[styles.line, { backgroundColor: borderColor }]} />
          </View>
          <View style={styles.stepBody} accessible={i > 0} accessibilityLabel={i > 0 ? `Step ${i + 1}: ${s.label}` : undefined}>
            {s.body}
            {s.extra}
          </View>
        </View>
      ))}

      <View style={styles.step}>
        <View style={styles.rail}>
          <View style={[styles.badge, { backgroundColor: extensionSeen ? appThemeColor : borderColor }]}>
            <Ionicons name="checkmark" size={16} color={extensionSeen ? onAccentColor : mutedTextColor} />
          </View>
        </View>
        <View style={styles.stepBody} accessibilityLiveRegion="polite">
          <Text style={[styles.text, styles.done, { color: extensionSeen ? textColor : mutedTextColor }]}>
            {extensionSeen ? 'Aura is on in Safari. You’re all set.' : 'Done. This turns green once Aura has run on a page.'}
          </Text>
        </View>
      </View>

      <Text style={[styles.fine, { color: mutedTextColor }]}>
        Aura only changes colors on your iPhone and never sends what you browse anywhere.{'\n'}
        Prefer Settings? Apps → Safari → Extensions → Aura.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch' },
  step: { flexDirection: 'row', gap: 14 },
  rail: { width: 28, alignItems: 'center' },
  badge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 14, fontWeight: '800' },
  line: { flex: 1, width: 2, marginVertical: 4, borderRadius: 1 },
  stepBody: { flex: 1, paddingTop: 3, paddingBottom: 20, gap: 10 },
  text: { fontSize: 16, lineHeight: 23 },
  em: { fontWeight: '700' },
  done: { fontWeight: '600' },
  open: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 14,
    marginTop: -6,
  },
  openText: { fontSize: 16, fontWeight: '800' },
  mock: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 10 },
  barWrap: { gap: 4 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 3,
    paddingRight: 12,
  },
  barHot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  barUrl: { flex: 1, fontSize: 14, textAlign: 'center' },
  barEnd: { marginLeft: 6 },
  tapRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 12 },
  tapText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  menuIcon: { width: 22, height: 22, borderRadius: 5 },
  menuLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  toggle: { width: 40, height: 24, borderRadius: 12, padding: 2, alignItems: 'flex-end', justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
  buttons: { gap: 8 },
  sheetButton: { minHeight: 38, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  sheetText: { fontSize: 14, fontWeight: '600' },
  sheetHot: { fontWeight: '800' },
  fine: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 4 },
});

export default SafariSetupSteps;
