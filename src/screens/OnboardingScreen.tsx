import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Animated, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticService from '../services/HapticService';
import SafariSetupSteps from '../components/SafariSetupSteps';

// The app icon's palette.
const BG = '#101912';
const MINT = '#7ACB98';
const INK = '#0C1A11';
const TEXT = '#FFFFFF';
const MUTED = '#9DB3A4';

interface OnboardingScreenProps {
  onComplete: () => void;
}

// The welcome: one screen that turns on the Safari extension. Themes are
// picked on the Themes tab afterwards.
const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [fade]);

  const finish = () => {
    HapticService.success();
    Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => onComplete());
  };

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
        <Text style={styles.skipText}>Later</Text>
      </TouchableOpacity>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 56 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brandRow}>
          <Image source={require('../../assets/aura-icon.png')} style={styles.icon} accessibilityIgnoresInvertColors />
          <View style={styles.brandText}>
            <Text style={styles.brand}>Welcome to Aura</Text>
            <Text style={styles.lead}>Dark mode & themes for Safari</Text>
          </View>
        </View>
        <Text style={styles.body}>
          Aura works through a Safari extension. Turn it on once and every website you visit takes your theme.
        </Text>
        <SafariSetupSteps />
        <Text style={styles.later}>You can do this later: the Themes tab shows these steps until Aura is on.</Text>
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <TouchableOpacity style={styles.primary} onPress={finish} activeOpacity={0.9} accessibilityRole="button">
          <Text style={styles.primaryText}>Continue to Aura</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  skip: { position: 'absolute', right: 16, zIndex: 10, paddingVertical: 8, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  skipText: { color: MUTED, fontSize: 16, fontWeight: '600' },
  content: { paddingHorizontal: 22, paddingBottom: 24 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  icon: { width: 60, height: 60, borderRadius: 14 },
  brandText: { flex: 1 },
  brand: { color: TEXT, fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  lead: { color: MINT, fontSize: 15, fontWeight: '700', marginTop: 2 },
  body: { color: MUTED, fontSize: 16, lineHeight: 23, marginBottom: 22 },
  later: { color: MUTED, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 18 },
  bottom: { paddingHorizontal: 22, paddingTop: 10 },
  primary: { backgroundColor: MINT, borderRadius: 16, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: INK, fontSize: 17, fontWeight: '800' },
});

export default OnboardingScreen;
