/** The mic button for a text field, and the line shown under it while listening. */
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import { Icon } from '../primitives';
import { font, useTheme } from '../theme';
import type { Dictation } from './useDictation';

export function DictationButton({
  dictation,
  size = 22,
  label = 'Dictate',
  onBeforeStart,
}: {
  dictation: Dictation;
  size?: number;
  /** What the button dictates into, for screen readers. */
  label?: string;
  onBeforeStart?: () => void;
}) {
  const t = useTheme();
  if (!dictation.available) return null;
  return (
    <Pressable
      onPress={() => {
        if (!dictation.listening) onBeforeStart?.();
        void dictation.toggle();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={dictation.listening ? 'Stop dictation' : label}
      accessibilityState={{ busy: dictation.state === 'starting' }}
      style={styles.button}
    >
      <Icon name={dictation.listening ? 'stop-circle' : 'mic-outline'} size={size} color={dictation.listening ? t.overdue : t.textSecondary} />
    </Pressable>
  );
}

/** "Listening…" with where the audio goes, or the last error. Nothing when idle without an error. */
export function DictationStatus({ dictation }: { dictation: Dictation }) {
  const t = useTheme();
  if (dictation.error && !dictation.listening) {
    return (
      <Text style={[styles.status, { color: t.overdue }]} accessibilityLiveRegion="polite">
        {dictation.error}
      </Text>
    );
  }
  if (!dictation.listening) return null;
  const where = dictation.onDevice
    ? 'Recognised on this device.'
    : Platform.OS === 'web'
      ? 'Your browser may send the audio to its speech service.'
      : "Your phone's speech service may send the audio to its provider (such as Google).";
  return (
    <Text style={[styles.status, { color: t.textTertiary }]} accessibilityLiveRegion="polite">
      <Text style={{ color: t.overdue, fontWeight: '600' }}>Listening…</Text> {where}
    </Text>
  );
}

const styles = StyleSheet.create({
  button: { padding: 2 },
  status: { fontSize: font.small - 1, marginTop: 6 },
});
