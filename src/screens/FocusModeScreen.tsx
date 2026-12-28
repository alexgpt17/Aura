import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  Alert,
  Modal,
  TextInput,
  FlatList,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { getThemes, saveThemes } from '../storage';
import { useAppTheme } from '../contexts/AppThemeContext';
import { PRESET_THEMES } from './BrowseThemesScreen';
import { ThemeColorDots } from '../components/ThemeSwatch';
import TimeSlider from '../components/TimeSlider';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import {
  City,
  cityForDevice,
  searchCities,
  sunTimesToday,
  formatClock,
  toHHMM,
  fromHHMM,
} from '../services/AutoThemes';

interface FocusModeScreenProps {
  navigation: any;
}

type Rule = {
  enabled: boolean;
  mode: 'manual' | 'sunset';
  dayTheme: string | null;
  nightTheme: string | null;
  dayThemeColors: any | null;
  nightThemeColors: any | null;
  dayStartTime: string;
  nightStartTime: string;
  latitude: number | null;
  longitude: number | null;
  cityName: string | null;
};

// A new schedule follows the sun at the city of the phone's time zone.
function defaultRule(): Rule {
  const city = cityForDevice();
  return {
    enabled: false,
    mode: city ? 'sunset' : 'manual',
    dayTheme: null,
    nightTheme: null,
    dayThemeColors: null,
    nightThemeColors: null,
    dayStartTime: '07:00',
    nightStartTime: '19:00',
    latitude: city ? city.latitude : null,
    longitude: city ? city.longitude : null,
    cityName: city ? city.name : null,
  };
}

// Settings → Automatic Themes: a day theme and a night theme, switched at
// set times or at sunrise and sunset. While on, it replaces the main theme
// in Safari (a site's own setting still wins).
const FocusModeScreen: React.FC<FocusModeScreenProps> = ({ navigation }) => {
  const { appThemeColor, backgroundColor, textColor, sectionBgColor, borderColor, mutedTextColor } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [rule, setRule] = useState<Rule>(defaultRule());
  const [customThemes, setCustomThemes] = useState<any[]>([]);
  const [dragging, setDragging] = useState(false);
  const [cityPicker, setCityPicker] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await getThemes();
      setCustomThemes(data?.customThemes || []);
      const saved = data?.timeBasedRule;
      if (saved) {
        const base = defaultRule();
        const lat = saved.latitude ?? saved.locationLat ?? null;
        const lon = saved.longitude ?? saved.locationLon ?? null;
        setRule({
          ...base,
          ...saved,
          mode: saved.mode === 'manual' || saved.mode === 'sunset' ? saved.mode : base.mode,
          latitude: lat ?? base.latitude,
          longitude: lon ?? base.longitude,
          cityName: saved.cityName ?? (lat != null ? null : base.cityName),
        });
      }
    } catch (error) {
      console.error('Error loading Automatic Themes:', error);
    }
  }, []);

  // Reload on return from the theme picker, which saves the day or night theme.
  useEffect(() => {
    load();
    const unsubscribe = navigation.addListener('focus', load);
    return unsubscribe;
  }, [navigation, load]);

  // Saved over what's stored (the picker writes the day and night themes
  // there), so only the fields changed here move.
  const save = async (updates: Partial<Rule>) => {
    setRule(r => ({ ...r, ...updates }));
    try {
      const data = await getThemes();
      const merged = { ...rule, ...(data?.timeBasedRule || {}), ...updates };
      await saveThemes({ ...data, timeBasedRule: merged });
      setRule(r => ({ ...r, ...merged }));
    } catch (error) {
      console.error('Error saving Automatic Themes:', error);
      Alert.alert('Error', 'Failed to save. Please try again.');
    }
  };

  const clearAll = () => {
    Alert.alert('Turn off and clear?', 'The schedule and its day and night themes are removed. Safari goes back to your main theme.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          const fresh = defaultRule();
          setRule(fresh);
          try {
            const data = await getThemes();
            await saveThemes({ ...data, timeBasedRule: fresh });
          } catch (error) {
            console.error('Error clearing Automatic Themes:', error);
          }
        },
      },
    ]);
  };

  const themeName = (id: string | null, colors: any) => {
    if (!id || !colors) return null;
    const found = [...PRESET_THEMES, ...customThemes].find((t: any) => t.id === id);
    return found ? found.name : 'Custom';
  };

  const pickTheme = (type: 'day' | 'night') =>
    navigation.navigate('FocusModeThemeSelection', { focusMode: `timeBased_${type}` });

  const chooseCity = (city: City) => {
    setCityPicker(false);
    setQuery('');
    save({ mode: 'sunset', latitude: city.latitude, longitude: city.longitude, cityName: city.name });
  };

  const sun = rule.latitude != null && rule.longitude != null ? sunTimesToday(rule.latitude, rule.longitude) : null;
  const dayName = themeName(rule.dayTheme, rule.dayThemeColors);
  const nightName = themeName(rule.nightTheme, rule.nightThemeColors);

  const themeRow = (type: 'day' | 'night', name: string | null, colors: any, last = false) => (
    <TouchableOpacity
      style={[styles.row, !last && { borderBottomColor: borderColor, borderBottomWidth: StyleSheet.hairlineWidth }]}
      onPress={() => pickTheme(type)}
      accessibilityRole="button"
      accessibilityLabel={`${type === 'day' ? 'Day' : 'Night'} theme: ${name || 'none'}`}
    >
      <Ionicons name={type === 'day' ? 'sunny-outline' : 'moon-outline'} size={22} color={appThemeColor} />
      {/* The theme's name under the label, on the row's full width (it was
          squeezed beside the label: "Midni…"). */}
      <View style={styles.flex}>
        <Text style={[styles.rowLabel, { color: textColor }]}>{type === 'day' ? 'Day theme' : 'Night theme'}</Text>
        <Text style={[styles.rowSub, { color: name ? textColor : mutedTextColor }]} numberOfLines={1}>
          {name || 'Main theme'}
        </Text>
      </View>
      {colors && <ThemeColorDots theme={{ ...colors, name: name || '' }} />}
      <Ionicons name="chevron-forward" size={18} color={mutedTextColor} />
    </TouchableOpacity>
  );

  const segment = (mode: 'sunset' | 'manual', label: string, icon: string) => {
    const on = rule.mode === mode;
    return (
      <TouchableOpacity
        style={[styles.segment, on && { backgroundColor: appThemeColor }]}
        onPress={() => {
          if (mode === 'sunset' && rule.latitude == null) {
            const city = cityForDevice();
            if (city) return save({ mode, latitude: city.latitude, longitude: city.longitude, cityName: city.name });
            setCityPicker(true);
            return;
          }
          save({ mode });
        }}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
      >
        <Ionicons name={icon} size={16} color={on ? '#0C1A11' : mutedTextColor} />
        <Text style={[styles.segmentText, { color: on ? '#0C1A11' : textColor }]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8, borderBottomColor: borderColor }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={24} color={appThemeColor} />
          <Text style={[styles.backText, { color: appThemeColor }]}>Settings</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        scrollEnabled={!dragging}
      >
        <Text style={[styles.title, { color: textColor }]}>Automatic Themes</Text>
        <Text style={[styles.lead, { color: mutedTextColor }]}>
          A day theme and a night theme, switched for you. While this is on, it replaces your main theme in Safari.
          Websites with their own setting keep it.
        </Text>

        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          <View style={styles.row}>
            <Ionicons name="time-outline" size={22} color={appThemeColor} />
            <Text style={[styles.rowLabel, styles.flex, { color: textColor }]}>Enable</Text>
            <Switch
              value={rule.enabled}
              onValueChange={v => save({ enabled: v })}
              trackColor={{ false: '#3e3e3e', true: appThemeColor }}
              thumbColor="#FFFFFF"
              accessibilityLabel="Enable Automatic Themes"
            />
          </View>
        </View>

        <Text style={[styles.section, { color: mutedTextColor }]}>THEMES</Text>
        <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
          {themeRow('day', dayName, rule.dayThemeColors)}
          {themeRow('night', nightName, rule.nightThemeColors, true)}
        </View>
        <Text style={[styles.note, { color: mutedTextColor }]}>A part of the day with no theme of its own shows your main theme.</Text>

        <Text style={[styles.section, { color: mutedTextColor }]}>SWITCH</Text>
        <View style={[styles.segments, { backgroundColor: sectionBgColor, borderColor }]}>
          {segment('sunset', 'Sunrise & sunset', 'partly-sunny-outline')}
          {segment('manual', 'Set times', 'time-outline')}
        </View>

        {rule.mode === 'sunset' ? (
          <View style={[styles.card, { backgroundColor: sectionBgColor, borderColor }]}>
            <TouchableOpacity
              style={[styles.row, { borderBottomColor: borderColor, borderBottomWidth: StyleSheet.hairlineWidth }]}
              onPress={() => setCityPicker(true)}
              accessibilityRole="button"
              accessibilityLabel={`City: ${rule.cityName || 'not set'}. Change`}
            >
              <Ionicons name="location-outline" size={22} color={appThemeColor} />
              <Text style={[styles.rowLabel, { color: textColor }]}>City</Text>
              <Text style={[styles.rowValue, { color: textColor }]} numberOfLines={1}>
                {rule.cityName || (rule.latitude != null ? 'Saved place' : 'Choose')}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={mutedTextColor} />
            </TouchableOpacity>
            <View style={styles.row}>
              <Ionicons name="sunny-outline" size={22} color={mutedTextColor} />
              <Text style={[styles.today, { color: mutedTextColor }]}>
                {sun
                  ? `Today: sunrise ${formatClock(sun.sunrise)}, sunset ${formatClock(sun.sunset)}`
                  : 'No sunrise or sunset there today: the set times are used.'}
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.card, styles.sliders, { backgroundColor: sectionBgColor, borderColor }]}>
            <TimeSlider
              label="Day starts"
              value={fromHHMM(rule.dayStartTime)}
              onChange={m => setRule(r => ({ ...r, dayStartTime: toHHMM(m) }))}
              onCommit={m => save({ dayStartTime: toHHMM(m) })}
              onDragging={setDragging}
            />
            <View style={[styles.divider, { backgroundColor: borderColor }]} />
            <TimeSlider
              label="Night starts"
              value={fromHHMM(rule.nightStartTime)}
              onChange={m => setRule(r => ({ ...r, nightStartTime: toHHMM(m) }))}
              onCommit={m => save({ nightStartTime: toHHMM(m) })}
              onDragging={setDragging}
            />
          </View>
        )}

        <TouchableOpacity style={[styles.clear, { backgroundColor: sectionBgColor, borderColor }]} onPress={clearAll} accessibilityRole="button">
          <Text style={styles.clearText}>Turn off and clear</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal visible={cityPicker} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCityPicker(false)}>
        <View style={[styles.sheet, { backgroundColor }]}>
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: textColor }]}>Choose a city</Text>
            <TouchableOpacity onPress={() => setCityPicker(false)} style={styles.sheetClose} accessibilityRole="button">
              <Text style={[styles.sheetCloseText, { color: appThemeColor }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.note, styles.sheetNote, { color: mutedTextColor }]}>
            Pick the closest one; sunrise and sunset come from it. Aura never asks for your location.
          </Text>
          <KeyboardDoneBar />
          <TextInput
            inputAccessoryViewID={KEYBOARD_DONE_ID}
            value={query}
            onChangeText={setQuery}
            placeholder="Search cities"
            placeholderTextColor={mutedTextColor}
            autoCorrect={false}
            style={[styles.search, { color: textColor, backgroundColor: sectionBgColor, borderColor }]}
          />
          <FlatList
            data={searchCities(query)}
            keyExtractor={c => `${c.tz}|${c.name}`}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.cityRow, { borderBottomColor: borderColor }]}
                onPress={() => chooseCity(item)}
                accessibilityRole="button"
              >
                <Text style={[styles.cityName, { color: textColor }]}>{item.name}</Text>
                <Text style={[styles.cityMeta, { color: mutedTextColor }]}>{item.country}</Text>
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingRight: 12 },
  backText: { fontSize: 17 },
  content: { paddingHorizontal: 20, paddingTop: 16 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginBottom: 8 },
  lead: { fontSize: 15, lineHeight: 21, marginBottom: 20 },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 1, marginBottom: 8, marginLeft: 4 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginBottom: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, minHeight: 52 },
  rowLabel: { fontSize: 16, fontWeight: '600' },
  rowValue: { flex: 1, fontSize: 15, textAlign: 'right' },
  rowSub: { fontSize: 14, marginTop: 2 },
  note: { fontSize: 13, lineHeight: 18, marginTop: -12, marginBottom: 20, marginHorizontal: 4 },
  segments: { flexDirection: 'row', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 4, gap: 4, marginBottom: 12 },
  segment: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: 10 },
  segmentText: { fontSize: 14, fontWeight: '700' },
  today: { flex: 1, fontSize: 14, lineHeight: 19 },
  sliders: { paddingHorizontal: 16, paddingVertical: 6 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  clear: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, minHeight: 50, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  clearText: { color: '#FF6B6B', fontSize: 16, fontWeight: '600' },
  sheet: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sheetTitle: { fontSize: 22, fontWeight: '800' },
  sheetClose: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
  sheetCloseText: { fontSize: 17, fontWeight: '600' },
  sheetNote: { marginTop: 0, marginBottom: 12 },
  search: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, fontSize: 16, marginBottom: 8 },
  cityRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  cityName: { fontSize: 16 },
  cityMeta: { fontSize: 13 },
});

export default FocusModeScreen;
