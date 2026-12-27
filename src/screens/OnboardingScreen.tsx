import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Image,
  AppState,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import HapticService from '../services/HapticService';
import ThemeCard from '../components/ThemeCard';
import ThemePreview from '../components/ThemePreview';
import { PRESET_THEME_DATA } from '../constants/presetThemes';
import { PRIVACY_POLICY_URL } from '../constants/AppConfig';
import { applyGlobalTheme } from '../services/ThemeApply';
import { getThemes, saveThemes } from '../storage';
import {
  SAFARI_SETUP_STEPS,
  SAFARI_SETUP_ALTERNATIVE,
  getSafariExtensionState,
} from '../services/SafariExtensionService';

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

const presetById = (id: string) => (PRESET_THEME_DATA as any[]).find(t => t.id === id);

// Page 1 cycles one page through these: the site's own colors, then themes.
const ORIGINAL = { id: 'original', name: 'Original', background: '#FFFFFF', text: '#000000', link: '#0066CC' };
const BEFORE_AFTER = [ORIGINAL, ...['forest', 'midnight', 'sunset'].map(presetById).filter(Boolean)];

// Page 3: first-theme choices, distinct at a glance.
const FIRST_PICKS = ['forest', 'midnight', 'sunset', 'lagoon', 'dark', 'light'].map(presetById).filter(Boolean);

const PAGE_COUNT = 3;

const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const [demo, setDemo] = useState(0);
  const [extensionSeen, setExtensionSeen] = useState(false);
  const [picked, setPicked] = useState<any | null>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const demoFade = useRef(new Animated.Value(1)).current;
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [fade]);

  // Page 1: step the preview every 2 s while it is on screen.
  useEffect(() => {
    if (page !== 0) return;
    const id = setInterval(() => {
      Animated.timing(demoFade, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
        setDemo(d => (d + 1) % BEFORE_AFTER.length);
        Animated.timing(demoFade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      });
    }, 2000);
    return () => clearInterval(id);
  }, [page, demoFade]);

  // Page 2: the extension writes a heartbeat into the App Group each time
  // Safari runs it. Check on return to the app and every few seconds.
  const checkExtension = useCallback(async () => {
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
    checkExtension();
    const sub = AppState.addEventListener('change', s => s === 'active' && checkExtension());
    const id = page === 1 && !extensionSeen ? setInterval(checkExtension, 3000) : null;
    return () => {
      sub.remove();
      if (id) clearInterval(id);
    };
  }, [page, extensionSeen, checkExtension]);

  // Page 3: start on the theme already chosen, if any.
  useEffect(() => {
    getThemes()
      .then(data => {
        const current = data?.globalTheme;
        const match = current && FIRST_PICKS.find((t: any) => t.id === current.id);
        if (match) setPicked(match);
      })
      .catch(() => {});
  }, []);

  const goTo = (index: number) => {
    if (index < 0 || index >= PAGE_COUNT || index === page) return;
    scrollRef.current?.scrollTo({ x: index * width, animated: true });
    setPage(index);
  };

  const finish = () => {
    HapticService.success();
    Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => onComplete());
  };

  const pick = async (theme: any) => {
    HapticService.light();
    setPicked(theme);
    try {
      await applyGlobalTheme(theme);
    } catch (e) {
      console.error('Error applying the first theme:', e);
    }
  };

  const next = () => {
    if (page < PAGE_COUNT - 1) {
      HapticService.medium();
      goTo(page + 1);
    } else if (picked) {
      finish();
    }
  };

  const onScrollEnd = (e: any) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / width);
    if (p !== page && p >= 0 && p < PAGE_COUNT) {
      HapticService.light();
      setPage(p);
    }
  };

  const shown = BEFORE_AFTER[demo];
  const cardWidth = Math.floor((width - 48 - 24) / 3);

  const pages = [
    // 1. What Aura does
    <View key="what" style={styles.center}>
      <View style={styles.brandRow}>
        <Image source={require('../../assets/aura-icon.png')} style={styles.iconSmall} accessibilityIgnoresInvertColors />
        <View>
          <Text style={styles.brand}>Aura</Text>
          <Text style={styles.lead}>Themes for Safari</Text>
        </View>
      </View>
      <Animated.View
        style={[styles.demo, { opacity: demoFade }]}
        accessible
        accessibilityLabel="A web page shown in its own colors, then in the Forest, Midnight and Sunset themes"
      >
        <ThemePreview background={shown.background} text={shown.text} link={shown.link} />
      </Animated.View>
      <View style={styles.demoLabel}>
        <Text style={styles.demoLabelText}>{demo === 0 ? 'The site’s own colors' : `With ${shown.name}`}</Text>
      </View>
      <Text style={styles.title}>Your web. Your colors.</Text>
      <Text style={styles.body}>Aura recolors the websites you visit in Safari: backgrounds, text, links and buttons.</Text>
    </View>,
    // 2. Turn it on in Safari
    <View key="safari" style={styles.center}>
      <Text style={styles.title}>Turn on Aura in Safari</Text>
      <View style={styles.steps}>
        {SAFARI_SETUP_STEPS.map((s, i) => (
          <View key={s} style={styles.step}>
            <View style={styles.stepNumber}>
              <Text style={styles.stepNumberText}>{i + 1}</Text>
            </View>
            <Text style={styles.stepText}>{s}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.note}>{SAFARI_SETUP_ALTERNATIVE}</Text>
      {extensionSeen ? (
        <View style={[styles.status, styles.statusOn]} accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={22} color={MINT} />
          <Text style={styles.statusText}>Aura is on in Safari</Text>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.status}
          onPress={() => Linking.openURL(PRIVACY_POLICY_URL).catch(() => {})}
          accessibilityRole="button"
          accessibilityHint="Opens a page in Safari, so Aura can tell it is on"
        >
          <Ionicons name="compass-outline" size={22} color={MINT} />
          <View style={styles.statusTextWrap}>
            <Text style={styles.statusText}>Try it in Safari</Text>
            <Text style={styles.statusSub}>Once a page opens with Aura on, this shows a check.</Text>
          </View>
        </TouchableOpacity>
      )}
      <Text style={styles.later}>You can do this later: the Themes tab shows these steps until Aura is on.</Text>
    </View>,
    // 3. Pick your first theme
    <View key="pick" style={styles.center}>
      <Text style={styles.title}>Pick your first theme</Text>
      <View style={styles.grid}>
        {FIRST_PICKS.map((t: any) => (
          <ThemeCard
            key={t.id}
            theme={t}
            width={cardWidth}
            selected={picked?.id === t.id}
            accentColor={MINT}
            onAccentColor={INK}
            labelColor={TEXT}
            mutedLabelColor={MUTED}
            onPress={() => pick(t)}
          />
        ))}
      </View>
      <Text style={styles.body}>All {PRESET_THEME_DATA.length} themes are in the library, and you can make your own.</Text>
    </View>,
  ];

  const last = page === PAGE_COUNT - 1;
  const primaryLabel = !last ? 'Continue' : picked ? `Use ${picked.name}` : 'Choose a theme';
  const primaryDisabled = last && !picked;

  return (
    <Animated.View style={[styles.container, { opacity: fade }]}>
      <TouchableOpacity
        style={[styles.skip, { top: insets.top + 8 }]}
        onPress={() => {
          HapticService.light();
          finish();
        }}
        accessibilityRole="button"
      >
        <Text style={styles.skipText}>{last ? 'Not now' : 'Skip'}</Text>
      </TouchableOpacity>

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
          <ScrollView
            key={i}
            style={{ width }}
            contentContainerStyle={[styles.page, { paddingTop: insets.top + 52 }]}
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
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
              accessibilityLabel={`Page ${i + 1} of ${PAGE_COUNT}`}
            >
              <View style={[styles.dot, i === page && styles.dotActive]} />
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.primary, primaryDisabled && styles.primaryDisabled]}
          onPress={next}
          disabled={primaryDisabled}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityState={{ disabled: primaryDisabled }}
        >
          <Text style={[styles.primaryText, primaryDisabled && styles.primaryTextDisabled]}>{primaryLabel}</Text>
          {!primaryDisabled && <Ionicons name={last ? 'arrow-forward' : 'chevron-forward'} size={18} color={INK} />}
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
  page: { flexGrow: 1, paddingHorizontal: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 24 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 24 },
  iconSmall: { width: 64, height: 64, borderRadius: 15 },
  brand: { color: TEXT, fontSize: 34, fontWeight: '800', letterSpacing: -0.8 },
  lead: { color: MINT, fontSize: 16, fontWeight: '700' },
  demo: { alignSelf: 'stretch', borderRadius: 16, overflow: 'hidden', borderColor: BORDER, borderWidth: StyleSheet.hairlineWidth },
  demoLabel: { marginTop: 12, marginBottom: 20, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: SURFACE },
  demoLabelText: { color: MUTED, fontSize: 14, fontWeight: '600' },
  title: { color: TEXT, fontSize: 30, fontWeight: '800', letterSpacing: -0.6, textAlign: 'center', marginBottom: 16 },
  body: { color: MUTED, fontSize: 17, lineHeight: 24, textAlign: 'center', paddingHorizontal: 8 },
  steps: {
    alignSelf: 'stretch',
    backgroundColor: SURFACE,
    borderColor: BORDER,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: 16,
    gap: 14,
    marginBottom: 12,
  },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: MINT, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { color: INK, fontWeight: '800', fontSize: 14 },
  stepText: { color: TEXT, fontSize: 16, lineHeight: 21, flex: 1 },
  note: { color: MUTED, fontSize: 14, lineHeight: 20, textAlign: 'center', marginBottom: 16 },
  status: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    marginBottom: 16,
  },
  statusOn: { borderColor: MINT, backgroundColor: SURFACE },
  statusTextWrap: { flex: 1 },
  statusText: { color: TEXT, fontSize: 16, fontWeight: '700' },
  statusSub: { color: MUTED, fontSize: 13, lineHeight: 18, marginTop: 2 },
  later: { color: MUTED, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginBottom: 20 },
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
  primaryDisabled: { backgroundColor: SURFACE, borderColor: BORDER, borderWidth: 1 },
  primaryText: { color: INK, fontSize: 17, fontWeight: '800' },
  primaryTextDisabled: { color: MUTED },
});

export default OnboardingScreen;
