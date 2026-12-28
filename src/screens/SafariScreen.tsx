import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { saveThemes, getThemes } from '../storage';
import { useAppTheme } from '../contexts/AppThemeContext';
import Ionicons from 'react-native-vector-icons/Ionicons';
import ThemePreview from '../components/ThemePreview';
import ThemeCard from '../components/ThemeCard';
import Snackbar from '../components/Snackbar';
import { PRESET_THEMES } from './BrowseThemesScreen';
import { applyGlobalTheme } from '../services/ThemeApply';
import HapticService from '../services/HapticService';
import { getSafariExtensionState } from '../services/SafariExtensionService';
import { scheduleNow, formatClock } from '../services/AutoThemes';

interface SafariScreenProps {
  navigation: any;
}

interface CurrentTheme {
  id: string;
  name: string;
  background: string;
  text: string;
  link: string;
  backgroundType?: 'color' | 'gradient' | 'split';
  backgroundGradient?: string | null;
}

// Shown when nothing is favorited yet: Dark Mode first, then looks that
// show how far a theme goes beyond it.
const FEATURED_IDS = ['dark', 'forest', 'midnight', 'sunset', 'lagoon', 'cobalt', 'sepia', 'light'];

const SafariScreen: React.FC<SafariScreenProps> = ({ navigation }) => {
  const {
    appThemeColor,
    backgroundColor,
    textColor,
    sectionBgColor,
    borderColor,
    mutedTextColor,
    onAccentColor,
  } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [currentTheme, setCurrentTheme] = useState<CurrentTheme | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  /** Shown until the Safari extension has run at least once (App Group heartbeat). */
  const [showSafariSetupBanner, setShowSafariSetupBanner] = useState(false);
  const [nativeDarkModeEnabled, setNativeDarkModeEnabled] = useState(false);
  const [snackbar, setSnackbar] = useState<{ message: string; undo: any } | null>(null);
  /** Automatic Themes in charge right now: Safari shows this instead of the main theme. */
  const [scheduled, setScheduled] = useState<{ name: string; isDay: boolean; until: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const themeData = await getThemes();
      setNativeDarkModeEnabled(themeData?.nativeDarkModeEnabled ?? false);
      setFavoriteIds(themeData?.favoriteThemes || []);
      const now = scheduleNow(themeData?.timeBasedRule);
      if (now) {
        const found = [...PRESET_THEMES, ...(themeData?.customThemes || [])].find((t: any) => t.id === now.themeId);
        setScheduled({ name: found ? found.name : 'Custom', isDay: now.isDay, until: now.until });
      } else {
        setScheduled(null);
      }
      const current = themeData?.globalTheme;
      if (current) {
        const preset = PRESET_THEMES.find(
          t =>
            t.id === current.id ||
            (t.background === current.background &&
              t.text === current.text &&
              t.link === current.link &&
              (t.backgroundType || 'color') === (current.backgroundType || 'color')),
        );
        setCurrentTheme(
          preset
            ? {
                id: preset.id,
                name: preset.name,
                background: preset.background,
                text: preset.text,
                link: preset.link,
                backgroundType: preset.backgroundType,
                backgroundGradient: preset.backgroundGradient,
              }
            : {
                id: current.id || 'custom',
                name: current.name || 'Custom',
                background: current.background || '#000000',
                text: current.text || '#ffffff',
                link: current.link || '#7ACB98',
                backgroundType: current.backgroundType,
                backgroundGradient: current.backgroundGradient,
              },
        );
      } else {
        setCurrentTheme(null);
      }
      if (themeData?.hasCompletedSafariSetup) {
        setShowSafariSetupBanner(false);
      } else {
        const state = await getSafariExtensionState();
        // Heartbeat is written when Safari invokes the extension — treat any seen
        // run as setup complete so the banner does not keep coming back.
        if (state.lastSeen > 0 || state.isEnabled) {
          await saveThemes({ ...(await getThemes()), hasCompletedSafariSetup: true });
          setShowSafariSetupBanner(false);
        } else {
          setShowSafariSetupBanner(true);
        }
      }
    } catch (error) {
      console.error('Error loading the Themes screen:', error);
    }
  }, []);

  useEffect(() => {
    load();
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  const handleToggleDarkMode = async (value: boolean) => {
    try {
      const currentData = await getThemes();
      await saveThemes({ ...currentData, nativeDarkModeEnabled: value });
      setNativeDarkModeEnabled(value);
    } catch (error) {
      console.error('Error toggling dark mode:', error);
      Alert.alert('Error', 'Failed to update setting. Please try again.');
    }
  };

  const handleClearTheme = () => {
    Alert.alert('Turn off theme', 'Safari will show websites in their own colors.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Turn Off',
        style: 'destructive',
        onPress: async () => {
          try {
            const before = await getThemes();
            await saveThemes({ ...before, globalTheme: null });
            setCurrentTheme(null);
            setSnackbar({ message: 'Theme turned off', undo: before });
          } catch (error) {
            console.error('Error clearing theme:', error);
            Alert.alert('Error', 'Failed to clear theme. Please try again.');
          }
        },
      },
    ]);
  };

  const handleQuickApply = async (theme: (typeof PRESET_THEMES)[number]) => {
    if (currentTheme?.id === theme.id) return;
    try {
      HapticService.light();
      const before = await applyGlobalTheme(theme);
      setSnackbar({ message: `${theme.name} applied`, undo: before });
      load();
    } catch (error) {
      console.error('Error applying theme:', error);
      Alert.alert('Error', 'Failed to apply theme. Please try again.');
    }
  };

  const handleUndo = async () => {
    if (!snackbar?.undo) return;
    try {
      await saveThemes(snackbar.undo);
      setSnackbar(null);
      load();
    } catch (error) {
      console.error('Error undoing theme change:', error);
    }
  };

  const favorites = PRESET_THEMES.filter(t => favoriteIds.includes(t.id));
  const picks = favorites.length
    ? favorites
    : FEATURED_IDS.map(id => PRESET_THEMES.find(t => t.id === id)).filter(Boolean) as typeof PRESET_THEMES;
  const cardWidth = Math.min(150, Math.round((width - 40 - 24) / 2.4));

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 12 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.brand, { color: textColor }]}>Aura</Text>

        {showSafariSetupBanner && (
          <TouchableOpacity
            style={[styles.setupBanner, { backgroundColor: sectionBgColor, borderColor: '#E0A44B' }]}
            onPress={() => navigation.navigate('SafariSetup')}
            accessibilityRole="button"
            accessibilityLabel="The Safari extension is not on yet. Tap to see how to turn it on."
          >
            <Ionicons name="extension-puzzle-outline" size={22} color="#E0A44B" />
            <View style={styles.setupTextWrap}>
              <Text style={[styles.setupTitle, { color: textColor }]}>Finish Safari setup</Text>
              <Text style={[styles.setupBody, { color: mutedTextColor }]}>
                Themes apply once Aura is on in Safari. Tap to see how.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={mutedTextColor} />
          </TouchableOpacity>
        )}

        {scheduled && (
          <TouchableOpacity
            style={[styles.setupBanner, { backgroundColor: sectionBgColor, borderColor: appThemeColor }]}
            onPress={() => navigation.navigate('FocusMode')}
            accessibilityRole="button"
            accessibilityLabel={`Automatic Themes is on: ${scheduled.name} until ${formatClock(scheduled.until)}. Tap to change.`}
          >
            <Ionicons name={scheduled.isDay ? 'sunny-outline' : 'moon-outline'} size={22} color={appThemeColor} />
            <View style={styles.setupTextWrap}>
              <Text style={[styles.setupTitle, { color: textColor }]}>
                Automatic Themes: {scheduled.name} until {formatClock(scheduled.until)}
              </Text>
              <Text style={[styles.setupBody, { color: mutedTextColor }]}>
                Safari shows this instead of the theme below. Tap to change.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={mutedTextColor} />
          </TouchableOpacity>
        )}

        {/* The theme Safari shows now, as a page in its colors. */}
        <View style={[styles.hero, { backgroundColor: sectionBgColor, borderColor }]}>
          <Text style={[styles.eyebrow, { color: mutedTextColor }]}>{scheduled ? 'YOUR MAIN THEME' : 'IN SAFARI NOW'}</Text>
          {currentTheme ? (
            <>
              <ThemePreview
                background={currentTheme.background}
                text={currentTheme.text}
                link={currentTheme.link}
                backgroundType={currentTheme.backgroundType}
                backgroundGradient={currentTheme.backgroundGradient}
              />
              <View style={styles.heroNameRow}>
                <Text style={[styles.heroName, { color: textColor }]} numberOfLines={1}>
                  {currentTheme.name}
                </Text>
                <TouchableOpacity
                  style={[styles.offButton, { borderColor }]}
                  onPress={handleClearTheme}
                  accessibilityRole="button"
                  accessibilityLabel="Turn off the current theme"
                >
                  <Text style={[styles.offButtonText, { color: mutedTextColor }]}>Turn off</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <View style={[styles.emptyHero, { borderColor }]}>
              <Ionicons name="color-palette-outline" size={30} color={appThemeColor} />
              <Text style={[styles.emptyHeroTitle, { color: textColor }]}>No theme yet</Text>
              <Text style={[styles.emptyHeroBody, { color: mutedTextColor }]}>
                Pick a look below or browse the library. Safari shows sites in their own colors until then.
              </Text>
            </View>
          )}
          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: appThemeColor }]}
            onPress={() => navigation.navigate('BrowseThemes')}
            accessibilityRole="button"
          >
            <Ionicons name="albums-outline" size={18} color={onAccentColor} />
            <Text style={[styles.primaryButtonText, { color: onAccentColor }]}>Browse all themes</Text>
          </TouchableOpacity>
        </View>

        {/* Favorites, or featured looks: one tap to apply. */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: textColor }]}>
            {favorites.length ? 'Favorites' : 'Try a look'}
          </Text>
          {!favorites.length && (
            <Text style={[styles.sectionHint, { color: mutedTextColor }]}>Tap to apply</Text>
          )}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cardsRow}
          style={styles.cardsScroller}
        >
          {picks.map(theme => (
            <ThemeCard
              key={theme.id}
              theme={theme}
              width={cardWidth}
              selected={currentTheme?.id === theme.id}
              accentColor={appThemeColor}
              onAccentColor={onAccentColor}
              labelColor={textColor}
              mutedLabelColor={mutedTextColor}
              onPress={() => handleQuickApply(theme)}
            />
          ))}
        </ScrollView>

        <View style={styles.tiles}>
          <TouchableOpacity
            style={[styles.tile, { backgroundColor: sectionBgColor, borderColor }]}
            onPress={() => navigation.navigate('CustomTheme')}
            accessibilityRole="button"
          >
            <Ionicons name="add-circle-outline" size={24} color={appThemeColor} />
            <Text style={[styles.tileTitle, { color: textColor }]}>Create a theme</Text>
            <Text style={[styles.tileBody, { color: mutedTextColor }]}>Your own colors</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tile, { backgroundColor: sectionBgColor, borderColor }]}
            onPress={() => navigation.navigate('CustomThemesList')}
            accessibilityRole="button"
          >
            <Ionicons name="folder-open-outline" size={24} color={appThemeColor} />
            <Text style={[styles.tileTitle, { color: textColor }]}>Your themes</Text>
            <Text style={[styles.tileBody, { color: mutedTextColor }]}>Saved and edited</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.settingRow, { backgroundColor: sectionBgColor, borderColor }]}>
          <View style={styles.settingContent}>
            <Text style={[styles.settingLabel, { color: textColor }]}>Prefer sites' dark mode</Text>
            <Text style={[styles.settingDescription, { color: mutedTextColor }]}>
              Sites with their own dark mode show it instead of your theme.
            </Text>
          </View>
          <Switch
            value={nativeDarkModeEnabled}
            onValueChange={handleToggleDarkMode}
            trackColor={{ false: '#3e3e3e', true: appThemeColor }}
            thumbColor="#FFFFFF"
            accessibilityLabel="Prefer sites' own dark mode"
          />
        </View>
      </ScrollView>

      <Snackbar
        visible={!!snackbar}
        message={snackbar?.message || ''}
        onUndo={handleUndo}
        onDismiss={() => setSnackbar(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 32 },
  brand: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5, marginBottom: 18 },
  setupBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
    minHeight: 44,
  },
  setupTextWrap: { flex: 1 },
  setupTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  setupBody: { fontSize: 13, lineHeight: 18 },
  hero: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    marginBottom: 28,
  },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 10 },
  heroNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    gap: 12,
  },
  heroName: { fontSize: 24, fontWeight: '700', flexShrink: 1 },
  offButton: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 32,
    justifyContent: 'center',
  },
  offButtonText: { fontSize: 13, fontWeight: '600' },
  emptyHero: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyHeroTitle: { fontSize: 18, fontWeight: '700' },
  emptyHeroBody: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  primaryButton: {
    marginTop: 16,
    borderRadius: 14,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonText: { fontSize: 16, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 20, fontWeight: '700' },
  sectionHint: { fontSize: 13 },
  cardsScroller: { marginHorizontal: -20, marginBottom: 24 },
  cardsRow: { paddingHorizontal: 20, gap: 12 },
  tiles: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  tile: {
    flex: 1,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 6,
    minHeight: 104,
  },
  tileTitle: { fontSize: 16, fontWeight: '700' },
  tileBody: { fontSize: 13 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  settingContent: { flex: 1, marginRight: 12 },
  settingLabel: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  settingDescription: { fontSize: 13, lineHeight: 18 },
});

export default SafariScreen;
