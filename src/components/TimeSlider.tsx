import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, PanResponder } from 'react-native';
import { useAppTheme } from '../contexts/AppThemeContext';
import HapticService from '../services/HapticService';
import { formatClock } from '../services/AutoThemes';

interface TimeSliderProps {
  label: string;
  /** Minutes since midnight. */
  value: number;
  onChange: (minutes: number) => void;
  /** Called once when the finger lifts, with the final value (to save). */
  onCommit: (minutes: number) => void;
  /** The screen locks its scrolling while true, so a drag moves the thumb. */
  onDragging?: (dragging: boolean) => void;
}

const STEP = 15;
const MAX = 24 * 60 - STEP;

// A time of day on a track, in 15-minute steps, shown as "7:00 AM".
const TimeSlider: React.FC<TimeSliderProps> = ({ label, value, onChange, onCommit, onDragging }) => {
  const { appThemeColor, textColor, mutedTextColor, borderColor } = useAppTheme();
  const [width, setWidth] = useState(1);
  const latest = useRef(value);
  latest.current = value;
  const widthRef = useRef(1);
  widthRef.current = width;
  // The pan handler is made once; it calls the latest callbacks.
  const cb = useRef({ onChange, onCommit, onDragging });
  cb.current = { onChange, onCommit, onDragging };

  const at = (x: number) => {
    const raw = Math.max(0, Math.min(1, x / widthRef.current)) * MAX;
    return Math.round(raw / STEP) * STEP;
  };
  const move = (x: number) => {
    const v = at(x);
    if (v !== latest.current) {
      if (v % 60 === 0) HapticService.selection();
      latest.current = v;
      cb.current.onChange(v);
    }
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: evt => {
        cb.current.onDragging?.(true);
        move(evt.nativeEvent.locationX);
      },
      onPanResponderMove: evt => move(evt.nativeEvent.locationX),
      onPanResponderRelease: () => {
        cb.current.onDragging?.(false);
        cb.current.onCommit(latest.current);
      },
      onPanResponderTerminate: () => {
        cb.current.onDragging?.(false);
        cb.current.onCommit(latest.current);
      },
    }),
  ).current;

  const pct = (value / MAX) * 100;
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Text style={[styles.label, { color: textColor }]}>{label}</Text>
        <Text style={[styles.value, { color: appThemeColor }]}>{formatClock(value)}</Text>
      </View>
      <View
        style={styles.touch}
        onLayout={e => setWidth(Math.max(1, e.nativeEvent.layout.width))}
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: formatClock(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => {
          const v = Math.max(0, Math.min(MAX, value + (e.nativeEvent.actionName === 'increment' ? STEP : -STEP)));
          onChange(v);
          onCommit(v);
        }}
      >
        <View pointerEvents="none" style={[styles.track, { backgroundColor: borderColor }]}>
          <View style={[styles.fill, { width: `${pct}%`, backgroundColor: appThemeColor }]} />
        </View>
        <View pointerEvents="none" style={[styles.thumb, { left: `${pct}%`, borderColor: appThemeColor }]} />
      </View>
      <View style={styles.ends} pointerEvents="none">
        <Text style={[styles.end, { color: mutedTextColor }]}>12 AM</Text>
        <Text style={[styles.end, { color: mutedTextColor }]}>12 PM</Text>
        <Text style={[styles.end, { color: mutedTextColor }]}>11:45 PM</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { paddingVertical: 10 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  label: { fontSize: 16, fontWeight: '600' },
  value: { fontSize: 17, fontWeight: '700' },
  touch: { height: 36, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6 },
  thumb: {
    position: 'absolute',
    width: 26,
    height: 26,
    marginLeft: -13,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
  },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
  end: { fontSize: 11 },
});

export default TimeSlider;
