import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ViewFilter } from '../../domain/perspectives';
import { useStore } from '../../store/useStore';
import { FocusPill } from './FocusPicker';
import { Icon, IconButton, type IconName, Segmented, useIsWide } from '../primitives';
import { font, space, useTheme } from '../theme';

export const FILTER_OPTIONS: { value: ViewFilter; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'remaining', label: 'Remaining' },
  { value: 'all', label: 'All' },
];

export function Screen({
  title,
  icon,
  color,
  subtitle,
  filter,
  onFilter,
  actions,
  children,
  fab = true,
}: {
  title: string;
  icon?: IconName;
  color?: string;
  subtitle?: string;
  filter?: ViewFilter;
  onFilter?: (f: ViewFilter) => void;
  actions?: ReactNode;
  children: ReactNode;
  /** Show the floating quick-entry button on phones. */
  fab?: boolean;
}) {
  const t = useTheme();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const selecting = useStore((s) => s.selecting || s.selectedIds.length > 1);
  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <View style={[styles.header, { paddingTop: (wide ? space.lg : insets.top + space.sm) }]}>
        <View style={styles.titleRow}>
          {!wide && (
            <IconButton
              name="chevron-back"
              label="Back"
              color={t.accent}
              size={24}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={{ marginLeft: -8 }}
            />
          )}
          {icon && <Icon name={icon} size={24} color={color ?? t.accent} />}
          <Text numberOfLines={1} style={[styles.title, { color: t.text }]}>
            {title}
          </Text>
          <View style={styles.actions}>{actions}</View>
        </View>
        {!!subtitle && <Text style={[styles.subtitle, { color: t.textSecondary }]}>{subtitle}</Text>}
        <FocusPill />
        {filter && onFilter && (
          <View style={{ marginTop: space.md, alignSelf: 'flex-start' }}>
            <Segmented options={FILTER_OPTIONS} value={filter} onChange={onFilter} />
          </View>
        )}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      {!wide && fab && !selecting && (
        <Pressable
          onPress={() => useStore.getState().setUI({ quickEntryOpen: true })}
          accessibilityLabel="Quick entry"
          style={[styles.fab, { backgroundColor: t.accent, bottom: insets.bottom + 20 }]}
        >
          <Icon name="add" size={30} color={t.accentText} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  title: { fontSize: font.title, fontWeight: '700', flexShrink: 1 },
  subtitle: { fontSize: font.small, marginTop: 2 },
  actions: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 2 },
  fab: {
    position: 'absolute',
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
});
