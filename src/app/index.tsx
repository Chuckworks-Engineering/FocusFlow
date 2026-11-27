import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActiveFocus, useStore } from '../store/useStore';
import { FocusPill } from '../ui/components/FocusPicker';
import { PerspectiveList } from '../ui/components/Sidebar';
import { Icon, IconButton, useIsWide } from '../ui/primitives';
import { font, space, useTheme } from '../ui/theme';

/** Phone home screen: the perspective list. Wide layouts go straight to the Inbox. */
export default function Home() {
  const t = useTheme();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const focused = !!useActiveFocus();
  if (wide) return <Redirect href="/inbox" />;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={[styles.header, { paddingTop: insets.top + space.md }]}>
        <View style={[styles.logo, { backgroundColor: t.accent }]}>
          <Icon name="checkmark" size={16} color={t.accentText} />
        </View>
        <Text style={[styles.title, { color: t.text }]}>FocusFlow</Text>
        <IconButton
          name={focused ? 'scan' : 'scan-outline'}
          label="Focus"
          color={focused ? t.accent : undefined}
          onPress={() => useStore.getState().setUI({ focusPickerOpen: true })}
        />
        <IconButton name="search" label="Search" onPress={() => router.push('/search')} />
        <IconButton name="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>
      {focused && (
        <View style={{ paddingHorizontal: space.lg, marginTop: -space.sm, marginBottom: space.sm }}>
          <FocusPill />
        </View>
      )}
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <PerspectiveList compact={false} />
      </ScrollView>
      <Pressable
        onPress={() => useStore.getState().setUI({ quickEntryOpen: true })}
        accessibilityLabel="Quick entry"
        style={[styles.fab, { backgroundColor: t.accent, bottom: insets.bottom + 20 }]}
      >
        <Icon name="add" size={30} color={t.accentText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg, paddingBottom: space.md },
  logo: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: font.title, fontWeight: '700', flex: 1 },
  fab: {
    position: 'absolute',
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
});
