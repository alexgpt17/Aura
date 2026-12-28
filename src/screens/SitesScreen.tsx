import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { getThemes } from '../storage';
import { useAppTheme } from '../contexts/AppThemeContext';
import { ThemeColorDots } from '../components/ThemeSwatch';
import { siteThemeName } from '../services/SiteThemes';

interface SitesScreenProps {
  navigation: any;
}

interface WebsiteTheme {
  enabled: boolean;
  background: string;
  text: string;
  link: string;
  backgroundType: string;
  backgroundImage: string | null;
  backgroundGradient?: string | null;
}

// Per-website settings: a site's own theme, or theming off for it.
const SitesScreen: React.FC<SitesScreenProps> = ({ navigation }) => {
  const { appThemeColor, backgroundColor, textColor, sectionBgColor, borderColor, mutedTextColor, onAccentColor } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [siteThemes, setSiteThemes] = useState<Record<string, WebsiteTheme>>({});

  const load = useCallback(async () => {
    try {
      const themeData = await getThemes();
      setSiteThemes(themeData?.siteThemes || {});
    } catch (error) {
      console.error('Error loading site themes:', error);
      setSiteThemes({});
    }
  }, []);

  useEffect(() => {
    load();
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  const hosts = Object.keys(siteThemes).sort();

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 12 }]}>
        <Text style={[styles.title, { color: textColor }]}>Sites</Text>
        <Text style={[styles.subtitle, { color: mutedTextColor }]}>
          Give a website its own theme, or leave it in its own colors.
        </Text>

        {hosts.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: sectionBgColor, borderColor }]}>
            <Ionicons name="globe-outline" size={30} color={appThemeColor} />
            <Text style={[styles.emptyTitle, { color: textColor }]}>No website settings yet</Text>
            <Text style={[styles.emptyBody, { color: mutedTextColor }]}>
              Every site uses your main theme. Add one to change that.
            </Text>
          </View>
        ) : (
          <View style={[styles.list, { backgroundColor: sectionBgColor, borderColor }]}>
            {hosts.map((hostname, i) => {
              const site = siteThemes[hostname];
              return (
                <TouchableOpacity
                  key={hostname}
                  style={[styles.row, i > 0 && { borderTopColor: borderColor, borderTopWidth: StyleSheet.hairlineWidth }]}
                  onPress={() => navigation.navigate('WebsiteSettings', { hostname })}
                  accessibilityRole="button"
                  accessibilityLabel={`${hostname}, ${site.enabled !== false ? siteThemeName(site) : 'its own colors'}`}
                >
                  {site.enabled !== false ? (
                    <ThemeColorDots
                      theme={{
                        background: site.background,
                        text: site.text,
                        link: site.link,
                        backgroundType: site.backgroundType,
                        backgroundGradient: site.backgroundGradient,
                        name: siteThemeName(site),
                      }}
                    />
                  ) : (
                    <Ionicons name="contrast-outline" size={20} color={mutedTextColor} />
                  )}
                  <View style={styles.rowText}>
                    <Text style={[styles.host, { color: textColor }]} numberOfLines={1}>{hostname}</Text>
                    <Text style={[styles.status, { color: site.enabled !== false ? appThemeColor : mutedTextColor }]}>
                      {site.enabled !== false ? siteThemeName(site) : 'Its own colors'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={mutedTextColor} />
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <TouchableOpacity
          style={[styles.addButton, { backgroundColor: appThemeColor }]}
          onPress={() => navigation.navigate('WebsiteSettings', { hostname: '' })}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={20} color={onAccentColor} />
          <Text style={[styles.addButtonText, { color: onAccentColor }]}>Add a website</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  title: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 15, lineHeight: 21, marginTop: 4, marginBottom: 20 },
  empty: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyBody: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  list: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginBottom: 16, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14, minHeight: 56 },
  rowText: { flex: 1 },
  host: { fontSize: 16, fontWeight: '600' },
  status: { fontSize: 13, marginTop: 2 },
  addButton: {
    borderRadius: 14,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  addButtonText: { fontSize: 16, fontWeight: '700' },
});

export default SitesScreen;
