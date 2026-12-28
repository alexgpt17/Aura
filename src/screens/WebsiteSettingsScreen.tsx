import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Alert, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { saveThemes, getThemes } from '../storage';
import { useAppTheme } from '../contexts/AppThemeContext';
import { ThemeColorDots } from '../components/ThemeSwatch';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import { siteThemeName, cleanHostname } from '../services/SiteThemes';

interface WebsiteSettingsScreenProps {
  navigation: any;
  route: { params?: { hostname?: string } };
}

// One website's setting: a theme of its own, or its own colors (Aura off
// there). A new site starts with neither; a theme is saved by the picker,
// its own colors here.
const WebsiteSettingsScreen: React.FC<WebsiteSettingsScreenProps> = ({ navigation, route }) => {
  const { appThemeColor, backgroundColor, textColor, sectionBgColor, borderColor, mutedTextColor, onAccentColor } =
    useAppTheme();
  const insets = useSafeAreaInsets();
  const initialHostname = route.params?.hostname || '';
  const isNew = !initialHostname;
  const [hostname, setHostname] = useState(initialHostname);
  const [site, setSite] = useState<any | null>(null);
  const domain = cleanHostname(hostname);

  const load = useCallback(async () => {
    if (!domain) {
      setSite(null);
      return;
    }
    try {
      const data = await getThemes();
      setSite(data?.siteThemes?.[domain] || null);
    } catch (error) {
      console.error('Error loading website settings:', error);
    }
  }, [domain]);

  // Reload on return from the theme picker, which saves the site's theme.
  useEffect(() => {
    load();
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  const ownColors = !!site && site.enabled === false;
  const hasTheme = !!site && site.enabled !== false;

  const chooseTheme = () => {
    if (!domain) {
      Alert.alert('Enter a website first', 'Type the website’s address above, for example wikipedia.org.');
      return;
    }
    navigation.navigate('ThemeSelection', { forWebsite: domain });
  };

  const setOwnColors = async (value: boolean) => {
    if (!domain) {
      Alert.alert('Enter a website first', 'Type the website’s address above, for example wikipedia.org.');
      return;
    }
    try {
      const data = await getThemes();
      const existing = data?.siteThemes?.[domain];
      if (!value && (!existing || !existing.background)) {
        // Back to "use a theme" with none chosen yet: nothing to keep.
        const siteThemes = { ...(data?.siteThemes || {}) };
        delete siteThemes[domain];
        await saveThemes({ ...data, siteThemes });
        setSite(null);
        return;
      }
      const record = { ...(existing || {}), enabled: !value };
      await saveThemes({ ...data, siteThemes: { ...(data?.siteThemes || {}), [domain]: record } });
      setSite(record);
    } catch (error) {
      console.error('Error saving website setting:', error);
      Alert.alert('Error', 'Failed to save the setting. Please try again.');
    }
  };

  const handleRemove = () => {
    Alert.alert('Remove this website?', `${domain} will use your main theme again.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            const data = await getThemes();
            const siteThemes = { ...(data?.siteThemes || {}) };
            delete siteThemes[domain];
            await saveThemes({ ...data, siteThemes });
            navigation.goBack();
          } catch (error) {
            console.error('Error removing website settings:', error);
            Alert.alert('Error', 'Failed to remove the website. Please try again.');
          }
        },
      },
    ]);
  };

  const handleDone = () => {
    if (isNew && !site) {
      Alert.alert('Nothing saved yet', 'Choose a theme for this website, or keep its own colors.');
      return;
    }
    navigation.goBack();
  };

  const option = (selected: boolean, title: string, detail: string, onPress: () => void, last = false) => (
    <TouchableOpacity
      style={[styles.option, !last && { borderBottomColor: borderColor, borderBottomWidth: StyleSheet.hairlineWidth }]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={22}
        color={selected ? appThemeColor : mutedTextColor}
      />
      <View style={styles.optionText}>
        <Text style={[styles.optionTitle, { color: textColor }]}>{title}</Text>
        <Text style={[styles.optionDetail, { color: mutedTextColor }]}>{detail}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8, borderBottomColor: borderColor }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={appThemeColor} />
          <Text style={[styles.backText, { color: appThemeColor }]}>Sites</Text>
        </TouchableOpacity>
        {isNew && (
          <TouchableOpacity onPress={handleDone} style={styles.done} accessibilityRole="button">
            <Text style={[styles.doneText, { color: appThemeColor }]}>Done</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: textColor }]} numberOfLines={1}>
          {isNew ? 'Add a website' : domain}
        </Text>

        {isNew && (
          <>
            <Text style={[styles.section, { color: mutedTextColor }]}>WEBSITE</Text>
            <KeyboardDoneBar />
            <TextInput
              inputAccessoryViewID={KEYBOARD_DONE_ID}
              style={[styles.input, { backgroundColor: sectionBgColor, borderColor, color: textColor }]}
              placeholder="wikipedia.org"
              placeholderTextColor={mutedTextColor}
              value={hostname}
              onChangeText={setHostname}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              textContentType="URL"
              returnKeyType="done"
              accessibilityLabel="Website address"
            />
          </>
        )}

        <Text style={[styles.section, { color: mutedTextColor }]}>ON THIS WEBSITE</Text>
        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          {option(!ownColors, 'Use a theme', 'This website gets a theme of its own.', () => (ownColors ? setOwnColors(false) : chooseTheme()))}
          {!ownColors && (
            <TouchableOpacity
              style={[styles.themeRow, { borderBottomColor: borderColor, opacity: domain ? 1 : 0.5 }]}
              onPress={chooseTheme}
              accessibilityRole="button"
              accessibilityLabel={hasTheme ? `Theme: ${siteThemeName(site)}. Change` : 'Choose a theme'}
            >
              {hasTheme ? (
                <ThemeColorDots theme={{ ...site, name: siteThemeName(site) }} />
              ) : (
                <Ionicons name="color-palette-outline" size={20} color={appThemeColor} />
              )}
              <Text style={[styles.themeName, { color: hasTheme ? textColor : appThemeColor }]} numberOfLines={1}>
                {hasTheme ? siteThemeName(site) : 'Choose a theme'}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={mutedTextColor} />
            </TouchableOpacity>
          )}
          {option(ownColors, 'Keep its own colors', 'Aura leaves this website as it is.', () => setOwnColors(true), true)}
        </View>

        <Text style={[styles.section, { color: mutedTextColor }]}>MORE</Text>
        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          <TouchableOpacity
            style={[styles.action, { borderBottomColor: borderColor, borderBottomWidth: StyleSheet.hairlineWidth }]}
            onPress={() => domain && Linking.openURL(`https://${domain}`).catch(() => {})}
            disabled={!domain}
            accessibilityRole="button"
          >
            <Ionicons name="compass-outline" size={20} color={appThemeColor} />
            <Text style={[styles.actionText, { color: textColor }]}>Open in Safari</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.action}
            onPress={() => navigation.navigate('WebsiteHelp', { site: domain })}
            accessibilityRole="button"
          >
            <Ionicons name="construct-outline" size={20} color={appThemeColor} />
            <Text style={[styles.actionText, { color: textColor }]}>Report a problem with this site</Text>
          </TouchableOpacity>
        </View>

        {!isNew && (
          <TouchableOpacity style={[styles.remove, { backgroundColor: sectionBgColor, borderColor }]} onPress={handleRemove} accessibilityRole="button">
            <Text style={styles.removeText}>Remove this website</Text>
          </TouchableOpacity>
        )}
        {isNew && (
          <TouchableOpacity style={[styles.save, { backgroundColor: appThemeColor }]} onPress={handleDone} accessibilityRole="button">
            <Text style={[styles.saveText, { color: onAccentColor }]}>Done</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingRight: 12 },
  backText: { fontSize: 17 },
  done: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  doneText: { fontSize: 17, fontWeight: '600' },
  content: { paddingHorizontal: 20, paddingTop: 16 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginBottom: 20 },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 8, marginLeft: 4 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, paddingHorizontal: 14, minHeight: 48, fontSize: 16, marginBottom: 24 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginBottom: 24, overflow: 'hidden' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 56 },
  optionText: { flex: 1 },
  optionTitle: { fontSize: 16, fontWeight: '600' },
  optionDetail: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingLeft: 50,
    paddingRight: 16,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  themeName: { flex: 1, fontSize: 15, fontWeight: '600' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 50 },
  actionText: { fontSize: 16 },
  remove: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: '#FF6B6B', fontSize: 16, fontWeight: '600' },
  save: { borderRadius: 14, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  saveText: { fontSize: 16, fontWeight: '700' },
});

export default WebsiteSettingsScreen;
