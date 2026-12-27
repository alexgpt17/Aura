import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Image,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import HapticService from '../services/HapticService';
import ThemeCard from '../components/ThemeCard';
import { PRESET_THEME_DATA } from '../constants/presetThemes';

// The app icon's palette.
const BG = '#101912';
const SURFACE = '#18241B';
const BORDER = '#253629';
const MINT = '#7ACB98';
const INK = '#0C1A11';
const TEXT = '#FFFFFF';
const MUTED = '#9DB3A4';

interface OnboardingScreenProps {
  onComplete: () => void;
}

const SHOWCASE_IDS = ['forest', 'midnight', 'sunset'];
const SHOWCASE = SHOWCASE_IDS.map(id => (PRESET_THEME_DATA as any[]).find(t => t.id === id)).filter(Boolean);

const SAFARI_STEPS = [
  'Open the Settings app',
  'Tap Apps, then Safari (on older iOS: Safari)',
  'Tap Extensions, then Aura',
  'Turn Aura on and allow it on All Websites',
];

const FEATURES: { icon: string; title: string; body: string }[] = [
  { icon: 'globe-outline', title: 'Per-site themes', body: 'Give a website its own look, or leave it in its own colors.' },
  { icon: 'moon-outline', title: 'Focus and schedules', body: 'Switch themes with a Focus, or at sunset and sunrise.' },
  { icon: 'heart-outline', title: 'Favorites and your own', body: 'Keep the looks you love a tap away, or design one.' },
];

const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);
  const pageCount = 5;
  const contentAnims = useRef(Array.from({ length: pageCount }, () => new Animated.Value(0))).current;

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [fade]);

  useEffect(() => {
    const a = contentAnims[page];
    a.setValue(0);
    Animated.timing(a, { toValue: 1, duration: 420, useNativeDriver: true }).start();
  }, [page, contentAnims]);

  const goTo = (index: number) => {
    if (index < 0 || index >= pageCount || index === page) return;
    scrollRef.current?.scrollTo({ x: index * width, animated: true });
    setPage(index);
  };

  const finish = () => {
    HapticService.success();
    Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => onComplete());
  };

  const next = () => {
    if (page < pageCount - 1) {
      HapticService.medium();
      goTo(page + 1);
    } else {
      finish();
    }
  };

  const onScrollEnd = (e: any) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / width);
    if (p !== page && p >= 0 && p < pageCount) {
      HapticService.light();
      setPage(p);
    }
  };

  const enter = (i: number) => ({
    opacity: contentAnims[i],
    transform: [{ translateY: contentAnims[i].interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  });

  const cardWidth = Math.min(108, Math.floor((width - 48 - 24) / 3));

  const pages = [
    // 1. Welcome
    <Animated.View key="welcome" style={[styles.center, enter(0)]}>
      <Image source={require('../../assets/aura-icon.png')} style={styles.icon} accessibilityIgnoresInvertColors />
      <Text style={styles.brand}>Aura</Text>
      <Text style={styles.lead}>Themes for Safari</Text>
      <Text style={styles.body}>
        Give every website a new look: beautiful color themes, per-site settings, schedules and Focus.
      </Text>
    </Animated.View>,
    // 2. What a theme does
    <Animated.View key="themes" style={[styles.center, enter(1)]}>
      <Text style={styles.title}>Your web.{'\n'}Your colors.</Text>
      <View style={styles.cards}>
        {SHOWCASE.map((t: any) => (
          <ThemeCard
            key={t.id}
            theme={t}
            width={cardWidth}
            accentColor={MINT}
            onAccentColor={INK}
            labelColor={TEXT}
            mutedLabelColor={MUTED}
            onPress={() => {}}
          />
        ))}
      </View>
      <Text style={styles.body}>
        A theme recolors the whole page, from backgrounds and text to links and buttons. Choose from {PRESET_THEME_DATA.length} or make your own.
      </Text>
    </Animated.View>,
    // 3. Safari setup
    <Animated.View key="safari" style={[styles.center, enter(2)]}>
      <View style={styles.badge}>
        <Ionicons name="extension-puzzle-outline" size={34} color={MINT} />
      </View>
      <Text style={styles.title}>Turn on Aura in Safari</Text>
      <View style={styles.steps}>
        {SAFARI_STEPS.map((s, i) => (
          <View key={s} style={styles.step}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{i + 1}</Text>
            </View>
            <Text style={styles.stepText}>{s}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.note}>Aura changes colors on your device. It never collects or sends what you browse.</Text>
    </Animated.View>,
    // 4. Features
    <Animated.View key="features" style={[styles.center, enter(3)]}>
      <Text style={styles.title}>Make it yours</Text>
      <View style={styles.features}>
        {FEATURES.map(f => (
          <View key={f.title} style={styles.feature}>
            <View style={styles.featureIcon}>
              <Ionicons name={f.icon} size={22} color={MINT} />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>{f.title}</Text>
              <Text style={styles.featureBody}>{f.body}</Text>
            </View>
          </View>
        ))}
      </View>
    </Animated.View>,
    // 5. Ready
    <Animated.View key="ready" style={[styles.center, enter(4)]}>
      <Image source={require('../../assets/aura-icon.png')} style={styles.iconSmall} accessibilityIgnoresInvertColors />
      <Text style={styles.title}>You're all set</Text>
      <Text style={styles.body}>
        Pick a theme on the Themes tab, then open Safari. If a page looks unchanged, check that Aura is on in Safari's extensions.
      </Text>
    </Animated.View>,
  ];

  const last = page === pageCount - 1;

  return (
    <Animated.View style={[styles.container, { opacity: fade }]}>
      {!last && (
        <TouchableOpacity
          style={[styles.skip, { top: insets.top + 8 }]}
          onPress={() => {
            HapticService.light();
            finish();
          }}
          accessibilityRole="button"
        >
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      )}

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        style={styles.pager}
      >
        {pages.map((content, i) => (
          <View key={i} style={[styles.page, { width, paddingTop: insets.top + 48 }]}>
            {content}
          </View>
        ))}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.dots}>
          {pages.map((_, i) => (
            <TouchableOpacity
              key={i}
              onPress={() => {
                HapticService.selection();
                goTo(i);
              }}
              hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Page ${i + 1} of ${pageCount}`}
            >
              <View style={[styles.dot, i === page && styles.dotActive]} />
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.primary} onPress={next} activeOpacity={0.9} accessibilityRole="button">
          <Text style={styles.primaryText}>{last ? 'Get started' : 'Continue'}</Text>
          <Ionicons name={last ? 'arrow-forward' : 'chevron-forward'} size={18} color={INK} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  skip: { position: 'absolute', right: 16, zIndex: 10, paddingVertical: 8, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  skipText: { color: MUTED, fontSize: 16, fontWeight: '600' },
  pager: { flex: 1 },
  page: { flex: 1, paddingHorizontal: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 24 },
  icon: { width: 112, height: 112, borderRadius: 26, marginBottom: 24 },
  iconSmall: { width: 80, height: 80, borderRadius: 19, marginBottom: 20 },
  brand: { color: TEXT, fontSize: 44, fontWeight: '800', letterSpacing: -1 },
  lead: { color: MINT, fontSize: 18, fontWeight: '700', marginTop: 4, marginBottom: 16 },
  title: { color: TEXT, fontSize: 32, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center', marginBottom: 24 },
  body: { color: MUTED, fontSize: 17, lineHeight: 24, textAlign: 'center', paddingHorizontal: 8 },
  cards: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: SURFACE,
    borderColor: BORDER,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  steps: {
    alignSelf: 'stretch',
    backgroundColor: SURFACE,
    borderColor: BORDER,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 16,
    gap: 14,
    marginBottom: 16,
  },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: MINT, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { color: INK, fontWeight: '800', fontSize: 14 },
  stepText: { color: TEXT, fontSize: 16, lineHeight: 21, flex: 1 },
  note: { color: MUTED, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  features: { alignSelf: 'stretch', gap: 14 },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: SURFACE,
    borderColor: BORDER,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 16,
  },
  featureIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: BG, alignItems: 'center', justifyContent: 'center' },
  featureText: { flex: 1 },
  featureTitle: { color: TEXT, fontSize: 16, fontWeight: '700', marginBottom: 2 },
  featureBody: { color: MUTED, fontSize: 14, lineHeight: 19 },
  bottom: { paddingHorizontal: 24, paddingTop: 8 },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 20, gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: BORDER },
  dotActive: { width: 24, backgroundColor: MINT },
  primary: {
    backgroundColor: MINT,
    borderRadius: 16,
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryText: { color: INK, fontSize: 17, fontWeight: '800' },
});

export default OnboardingScreen;
