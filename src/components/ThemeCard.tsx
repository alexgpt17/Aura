import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { themeAccessibilityLabel, ThemeSwatchTheme } from './ThemeSwatch';

// A theme shown as what it does: a small page in its own colors (a header,
// a title, body lines, a link and a button), its name under it. Used by the
// Themes home (featured, favorites) and the theme library grid.

type ThemeCardProps = {
  theme: ThemeSwatchTheme & { background: string; text: string; link: string };
  width: number;
  selected?: boolean;
  favorite?: boolean;
  accentColor: string;
  onAccentColor: string;
  labelColor: string;
  mutedLabelColor: string;
  onPress: () => void;
  onLongPress?: (e: any) => void;
  onToggleFavorite?: () => void;
  style?: ViewStyle;
};

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `hex` at `alpha`, for the page's faint lines and surfaces. */
export function withAlpha(hex: string, alpha: number): string {
  const c = hexToRgb(hex);
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})` : hex;
}

function isLight(hex: string): boolean {
  const c = hexToRgb(hex);
  if (!c) return false;
  return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255 > 0.6;
}

const ThemeCard: React.FC<ThemeCardProps> = ({
  theme,
  width,
  selected,
  favorite,
  accentColor,
  onAccentColor,
  labelColor,
  mutedLabelColor,
  onPress,
  onLongPress,
  onToggleFavorite,
  style,
}) => {
  const { background, text, link } = theme;
  const lightPage = isLight(background);
  const surface = lightPage ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)';
  const edge = lightPage ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.10)';
  const pageHeight = Math.round(width * 0.78);

  return (
    <TouchableOpacity
      style={[{ width }, style]}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={themeAccessibilityLabel(theme, selected)}
      accessibilityHint={onLongPress ? 'Long press for more options' : undefined}
    >
      <View
        style={[
          styles.page,
          {
            height: pageHeight,
            backgroundColor: background,
            borderColor: selected ? accentColor : edge,
            borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
          },
        ]}
      >
        <View style={styles.bar}>
          <View style={[styles.dot, { backgroundColor: withAlpha(text, 0.55) }]} />
          <View style={[styles.line, { width: '38%', backgroundColor: withAlpha(text, 0.35) }]} />
        </View>
        <View style={[styles.title, { backgroundColor: text }]} />
        <View style={[styles.line, { width: '86%', backgroundColor: withAlpha(text, 0.3) }]} />
        <View style={[styles.line, { width: '70%', backgroundColor: withAlpha(text, 0.22) }]} />
        <View style={styles.footer}>
          <Text style={[styles.link, { color: link }]} numberOfLines={1}>
            Link
          </Text>
          <View style={[styles.button, { backgroundColor: surface, borderColor: edge }]}>
            <View style={[styles.buttonLabel, { backgroundColor: withAlpha(text, 0.6) }]} />
          </View>
        </View>
        {selected && (
          <View style={[styles.check, { backgroundColor: accentColor }]}>
            <Ionicons name="checkmark" size={13} color={onAccentColor} />
          </View>
        )}
      </View>
      <View style={styles.nameRow}>
        <Text style={[styles.name, { color: labelColor }]} numberOfLines={1}>
          {theme.name}
        </Text>
        {onToggleFavorite && (
          <TouchableOpacity
            onPress={onToggleFavorite}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={favorite ? `Remove ${theme.name} from favorites` : `Add ${theme.name} to favorites`}
          >
            <Ionicons
              name={favorite ? 'heart' : 'heart-outline'}
              size={16}
              color={favorite ? accentColor : mutedLabelColor}
            />
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  page: {
    borderRadius: 16,
    padding: 12,
    overflow: 'hidden',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { height: 9, width: '64%', borderRadius: 4, marginBottom: 8 },
  line: { height: 6, borderRadius: 3, marginBottom: 6 },
  footer: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  link: { fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  button: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  buttonLabel: { width: 22, height: 5, borderRadius: 3 },
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 2,
  },
  name: { fontSize: 14, fontWeight: '600', flexShrink: 1, marginRight: 6 },
});

export default ThemeCard;
