import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  Alert,
} from 'react-native';
import { saveThemes, getThemes } from '../storage';
import { useAppTheme } from '../contexts/AppThemeContext';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SUPPORT_EMAIL } from '../constants/AppConfig';
import { getAppVersionLabel, getDiagnostics } from '../services/AppInfo';
import { composeSupportEmail } from '../services/ReportService';
import { getSafariExtensionState, describeExtensionStatus } from '../services/SafariExtensionService';

interface SettingsScreenProps {
  navigation: any;
}

// A row of a settings card: icon, label, optional detail, and a chevron or a control.
const Row = ({
  icon,
  label,
  detail,
  onPress,
  right,
  last,
  a11y,
  colors,
}: {
  icon: string;
  label: string;
  detail?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  last?: boolean;
  a11y?: string;
  colors: { accent: string; text: string; muted: string; border: string };
}) => {
  const content = (
    <>
      <Ionicons name={icon} size={22} color={colors.accent} style={styles.rowIcon} />
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: colors.text }]}>{label}</Text>
        {!!detail && <Text style={[styles.rowDetail, { color: colors.muted }]}>{detail}</Text>}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null)}
    </>
  );
  const rowStyle = [styles.row, !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }];
  return onPress ? (
    <TouchableOpacity style={rowStyle} onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y || label}>
      {content}
    </TouchableOpacity>
  ) : (
    <View style={rowStyle} accessibilityLabel={a11y}>
      {content}
    </View>
  );
};

const SettingsScreen: React.FC<SettingsScreenProps> = ({ navigation }) => {
  const {
    appThemeColor,
    appThemeMode,
    backgroundColor,
    textColor,
    sectionBgColor,
    borderColor,
    mutedTextColor,
  } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [globalEnabled, setGlobalEnabled] = useState(true);
  const [safariExtensionEnabled, setSafariExtensionEnabled] = useState<boolean | null>(null);
  const [safariStatus, setSafariStatus] = useState<string>('');

  useEffect(() => {
    loadSettings();
  }, []);

  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      loadSettings();
    });
    return unsubscribe;
  }, [navigation]);

  const loadSettings = async () => {
    try {
      const themeData = await getThemes();
      if (themeData) {
        setGlobalEnabled(themeData.globalTheme?.enabled ?? true);
      }
      const ext = await getSafariExtensionState();
      setSafariExtensionEnabled(ext.isEnabled);
      setSafariStatus(describeExtensionStatus(ext.status, themeData?._lastSaved));
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const handleToggleGlobal = async (value: boolean) => {
    try {
      const currentData = await getThemes();
      const newThemeData = {
        ...currentData,
        globalTheme: {
          ...currentData?.globalTheme,
          enabled: value,
        },
      };
      await saveThemes(newThemeData);
      setGlobalEnabled(value);
    } catch (error) {
      console.error('Error toggling global theme:', error);
      Alert.alert('Error', 'Failed to update setting. Please try again.');
    }
  };

  const version = getAppVersionLabel();

  const colors = { accent: appThemeColor, text: textColor, muted: mutedTextColor, border: borderColor };

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 12 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.title, { color: textColor }]}>Settings</Text>

        <Text style={[styles.sectionTitle, { color: mutedTextColor }]}>SAFARI</Text>
        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          <Row
            colors={colors}
            icon="color-palette-outline"
            label="Themes on"
            detail="Turn off to show every site in its own colors. Per-site settings still apply when on."
            right={
              <Switch
                value={globalEnabled}
                onValueChange={handleToggleGlobal}
                trackColor={{ false: appThemeMode === 'dark' ? '#3e3e3e' : '#CCC', true: appThemeColor }}
                thumbColor="#FFFFFF"
                accessibilityLabel="Themes on"
              />
            }
          />
          <Row
            colors={colors}
            icon={safariExtensionEnabled ? 'checkmark-circle-outline' : 'extension-puzzle-outline'}
            label={safariExtensionEnabled ? 'Aura is on in Safari' : 'Turn on Aura in Safari'}
            detail={safariStatus || 'Steps to turn on the extension'}
            onPress={() => navigation.navigate('SafariSetup')}
            last
          />
        </View>

        <Text style={[styles.sectionTitle, { color: mutedTextColor }]}>AUTOMATIC</Text>
        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          <Row
            colors={colors}
            icon="moon-outline"
            label="Automatic Themes"
            detail="Switch themes by time of day, or at sunset."
            onPress={() => navigation.navigate('FocusMode')}
            last
          />
        </View>

        <Text style={[styles.sectionTitle, { color: mutedTextColor }]}>HELP</Text>
        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          <Row
            colors={colors}
            icon="construct-outline"
            label="A website doesn’t look right"
            detail="What to try, and how to report it"
            onPress={() => navigation.navigate('WebsiteHelp')}
          />
          <Row
            colors={colors}
            icon="book-outline"
            label="Getting started"
            detail="A short tour of Aura"
            onPress={() => navigation.navigate('Onboarding')}
          />
          <Row
            colors={colors}
            icon="mail-outline"
            label="Contact support"
            detail={SUPPORT_EMAIL}
            onPress={() => {
              const d = getDiagnostics();
              composeSupportEmail('Aura support', `\n\n—\nAura ${d.app} · iOS ${d.ios} · ${d.device}\n${safariStatus}`);
            }}
            a11y={`Email support at ${SUPPORT_EMAIL}`}
            last
          />
        </View>

        <Text style={[styles.sectionTitle, { color: mutedTextColor }]}>ABOUT</Text>
        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          <Row colors={colors} icon="shield-checkmark-outline" label="Privacy Policy" onPress={() => navigation.navigate('PrivacyPolicy')} />
          <Row
            colors={colors}
            icon="information-circle-outline"
            label="Version"
            right={<Text style={[styles.rowValue, { color: mutedTextColor }]}>{version || '—'}</Text>}
            a11y={`Version ${version}`}
            last
          />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 32 },
  title: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5, marginBottom: 20 },
  sectionTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 8, marginLeft: 4 },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 24,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 52,
  },
  rowIcon: { width: 24 },
  rowText: { flex: 1 },
  rowLabel: { fontSize: 16, fontWeight: '600' },
  rowDetail: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  rowValue: { fontSize: 15, fontWeight: '600' },
});

export default SettingsScreen;
