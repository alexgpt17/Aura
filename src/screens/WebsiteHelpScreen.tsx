import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useAppTheme } from '../contexts/AppThemeContext';
import { getThemes } from '../storage';
import { getDiagnostics } from '../services/AppInfo';
import { composeSupportEmail } from '../services/ReportService';
import { getSafariExtensionState, describeExtensionStatus } from '../services/SafariExtensionService';
import HapticService from '../services/HapticService';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';

interface WebsiteHelpScreenProps {
  navigation: any;
  route?: { params?: { site?: string } };
}

/** "example.com" from what the user typed or pasted (a full URL or a hostname). */
function siteFrom(input: string): string {
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/?#]*@)?([^/?#:\s]+)/i.exec(input.trim());
  return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
}

// Settings → "A website doesn't look right": what to try, and a report that
// goes out as an email the user sends.
const WebsiteHelpScreen: React.FC<WebsiteHelpScreenProps> = ({ navigation, route }) => {
  const { appThemeColor, backgroundColor, textColor, mutedTextColor, sectionBgColor, borderColor, onAccentColor } =
    useAppTheme();
  const insets = useSafeAreaInsets();
  const [website, setWebsite] = useState(route?.params?.site || '');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const site = siteFrom(website);

  const send = async () => {
    if (!site || sending) return;
    setSending(true);
    HapticService.light();
    const data = await getThemes().catch(() => null);
    const theme = data?.globalTheme?.name || (data?.globalTheme ? 'Custom' : 'None');
    const siteSetting = data?.siteThemes?.[site] || data?.siteThemes?.[`www.${site}`];
    const d = getDiagnostics();
    const ext = await getSafariExtensionState().catch(() => null);
    const body = [
      `Website: ${website.trim()}`,
      '',
      'What looks wrong:',
      details.trim() || '(not described)',
      '',
      '—',
      `Theme: ${theme}${siteSetting ? ' (this site has its own setting)' : ''}`,
      `Prefer sites' dark mode: ${data?.nativeDarkModeEnabled ? 'on' : 'off'}`,
      `Aura ${d.app} · iOS ${d.ios} · ${d.device}`,
      describeExtensionStatus(ext ? ext.status : null, data?._lastSaved),
    ].join('\n');
    const outcome = await composeSupportEmail(`Website report: ${site}`, body);
    setSending(false);
    if (outcome === 'sent') {
      HapticService.success();
      Alert.alert('Thanks for the report', 'We’ll look into how Aura handles this site.');
      navigation.goBack();
    } else if (outcome === 'unavailable') {
      Alert.alert('No email app found', 'Set up an email account on this iPhone, or write to us from any email app.');
    }
  };

  const tip = (icon: string, title: string, body: string) => (
    <View style={styles.tip}>
      <Ionicons name={icon} size={22} color={appThemeColor} style={styles.tipIcon} />
      <View style={styles.tipText}>
        <Text style={[styles.tipTitle, { color: textColor }]}>{title}</Text>
        <Text style={[styles.tipBody, { color: mutedTextColor }]}>{body}</Text>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8, borderBottomColor: borderColor }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={appThemeColor} />
          <Text style={[styles.backText, { color: appThemeColor }]}>Back</Text>
        </TouchableOpacity>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.title, { color: textColor }]}>A website doesn’t look right</Text>
          <Text style={[styles.body, { color: mutedTextColor }]}>
            Aura reads each page and recolors it as it loads, and it handles most sites well. Some sites are built in
            unusual ways, so now and then a part may show the wrong color, look hard to read, or lose its outline. When
            you tell us which site, we can usually fix it in an update.
          </Text>

          <Text style={[styles.section, { color: mutedTextColor }]}>TRY FIRST</Text>
          <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
            {tip('refresh-outline', 'Reload the page', 'Some sites change after they first load. A reload lets Aura theme the page from the start.')}
            {tip(
              'moon-outline',
              'Prefer sites’ dark mode',
              'On the Themes tab: sites that have their own dark mode show it instead of your theme.',
            )}
            {tip(
              'globe-outline',
              'Show that site in its own colors',
              'On the Sites tab, add the site and turn Aura off for it. Every other site keeps your theme.',
            )}
          </View>

          <Text style={[styles.section, { color: mutedTextColor }]}>REPORT THE WEBSITE</Text>
          <View style={[styles.card, styles.form, { backgroundColor: sectionBgColor, borderColor }]}>
            <Text style={[styles.label, { color: textColor }]}>Website</Text>
            <KeyboardDoneBar />
            <TextInput
              inputAccessoryViewID={KEYBOARD_DONE_ID}
              value={website}
              onChangeText={setWebsite}
              placeholder="example.com/page"
              placeholderTextColor={mutedTextColor}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              textContentType="URL"
              returnKeyType="next"
              style={[styles.input, { color: textColor, borderColor, backgroundColor }]}
              accessibilityLabel="Website address"
            />
            <Text style={[styles.label, { color: textColor }]}>What looks wrong? (optional)</Text>
            <TextInput
              inputAccessoryViewID={KEYBOARD_DONE_ID}
              value={details}
              onChangeText={setDetails}
              placeholder="For example: the menu is white, or the search button has no outline."
              placeholderTextColor={mutedTextColor}
              multiline
              style={[styles.input, styles.multiline, { color: textColor, borderColor, backgroundColor }]}
              accessibilityLabel="What looks wrong"
            />
            <TouchableOpacity
              style={[styles.send, { backgroundColor: site ? appThemeColor : borderColor }]}
              onPress={send}
              disabled={!site || sending}
              accessibilityRole="button"
              accessibilityState={{ disabled: !site || sending }}
            >
              <Ionicons name="paper-plane-outline" size={18} color={site ? onAccentColor : mutedTextColor} />
              <Text style={[styles.sendText, { color: site ? onAccentColor : mutedTextColor }]}>Send report</Text>
            </TouchableOpacity>
            <Text style={[styles.fine, { color: mutedTextColor }]}>
              This opens an email to us with the website, your note, your theme and your iPhone and iOS versions. You
              see everything before you send it.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: { paddingHorizontal: 8, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, alignSelf: 'flex-start', paddingRight: 12 },
  backText: { fontSize: 17 },
  content: { paddingHorizontal: 20, paddingTop: 16 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginBottom: 12 },
  body: { fontSize: 16, lineHeight: 23, marginBottom: 24 },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 8, marginLeft: 4 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 16, marginBottom: 24 },
  tip: { flexDirection: 'row', gap: 12 },
  tipIcon: { width: 24, marginTop: 1 },
  tipText: { flex: 1 },
  tipTitle: { fontSize: 16, fontWeight: '600', marginBottom: 2 },
  tipBody: { fontSize: 14, lineHeight: 19 },
  form: { gap: 10 },
  label: { fontSize: 15, fontWeight: '600' },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    minHeight: 44,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  send: {
    marginTop: 6,
    minHeight: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  sendText: { fontSize: 16, fontWeight: '700' },
  fine: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
});

export default WebsiteHelpScreen;
