import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../contexts/AppThemeContext';
import SafariSetupSteps from '../components/SafariSetupSteps';

interface SafariSetupScreenProps {
  navigation: any;
}

// "Turn on Aura in Safari", from the Themes banner and Settings.
const SafariSetupScreen: React.FC<SafariSetupScreenProps> = ({ navigation }) => {
  const { appThemeColor, backgroundColor, textColor, mutedTextColor } = useAppTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { backgroundColor }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.done}
          accessibilityRole="button"
          accessibilityLabel="Done"
        >
          <Text style={[styles.doneText, { color: appThemeColor }]}>Done</Text>
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <Text style={[styles.title, { color: textColor }]}>Turn on Aura in Safari</Text>
        <Text style={[styles.lead, { color: mutedTextColor }]}>
          Aura themes pages through a Safari extension. Turning it on takes a minute.
        </Text>
        <SafariSetupSteps />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 12 },
  done: { minHeight: 44, minWidth: 60, paddingHorizontal: 8, alignItems: 'flex-end', justifyContent: 'center' },
  doneText: { fontSize: 17, fontWeight: '600' },
  content: { paddingHorizontal: 24 },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -0.6, marginTop: 4, marginBottom: 8 },
  lead: { fontSize: 16, lineHeight: 22, marginBottom: 24 },
});

export default SafariSetupScreen;
