import React from 'react';
import { InputAccessoryView, View, Text, TouchableOpacity, Keyboard, StyleSheet, Platform } from 'react-native';
import { useAppTheme } from '../contexts/AppThemeContext';

/** Give a TextInput `inputAccessoryViewID={KEYBOARD_DONE_ID}` to show the bar above its keyboard. */
export const KEYBOARD_DONE_ID = 'aura-keyboard-done';

// A "Done" bar above the keyboard that closes it. Render once in each
// screen (or modal) that has text fields.
const KeyboardDoneBar: React.FC = () => {
  const { appThemeColor, sectionBgColor, borderColor } = useAppTheme();
  if (Platform.OS !== 'ios') return null;
  return (
    <InputAccessoryView nativeID={KEYBOARD_DONE_ID}>
      <View style={[styles.bar, { backgroundColor: sectionBgColor, borderTopColor: borderColor }]}>
        <TouchableOpacity
          onPress={() => Keyboard.dismiss()}
          style={styles.done}
          accessibilityRole="button"
          accessibilityLabel="Done, close the keyboard"
        >
          <Text style={[styles.doneText, { color: appThemeColor }]}>Done</Text>
        </TouchableOpacity>
      </View>
    </InputAccessoryView>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'flex-end', borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  done: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  doneText: { fontSize: 17, fontWeight: '600' },
});

export default KeyboardDoneBar;
