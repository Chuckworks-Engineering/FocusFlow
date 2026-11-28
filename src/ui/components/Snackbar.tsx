import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../../store/useStore';
import { useIsWide } from '../primitives';
import { font, radius, space, useTheme } from '../theme';

const DURATION_MS = 4500;
/** Space for the phone tab bar (about 56 dp) plus the gap the floating + button uses. */
const TAB_BAR_CLEARANCE = 56 + 24;

/** Bottom message with an Undo action, shown after completing or deleting. */
export function Snackbar() {
  const t = useTheme();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const toast = useStore((s) => s.toast);

  useEffect(() => {
    if (!toast) return;
    const h = setTimeout(() => {
      if (useStore.getState().toast?.id === toast.id) useStore.getState().setUI({ toast: null });
    }, DURATION_MS);
    return () => clearTimeout(h);
  }, [toast]);

  if (!toast) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        // On phones, sit above the tab bar, to the left of the floating "+" button.
        wide ? { left: 0, right: 0, alignItems: 'center', bottom: space.xl } : { left: space.lg, right: 92, bottom: insets.bottom + TAB_BAR_CLEARANCE },
      ]}
    >
      <View accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: t.dark ? '#ECEDEF' : '#26282C' }]}>
        <Text numberOfLines={2} style={[styles.text, { color: t.dark ? '#1B1D20' : '#F2F3F5' }]}>
          {toast.message}
        </Text>
        <Pressable
          onPress={() => {
            useStore.getState().undo();
            useStore.getState().setUI({ toast: null });
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Undo"
        >
          <Text style={[styles.action, { color: t.dark ? t.accent : '#7FD0DE' }]}>UNDO</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    borderRadius: radius.sm,
    maxWidth: 560,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  text: { flex: 1, fontSize: font.small + 1 },
  action: { fontSize: font.small, fontWeight: '700', letterSpacing: 0.6 },
});
