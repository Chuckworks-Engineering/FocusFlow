import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ReminderBridge } from '../notifications/ReminderBridge';
import { useStore } from '../store/useStore';
import { SyncBridge } from '../sync/SyncBridge';
import { FocusPicker } from '../ui/components/FocusPicker';
import { InspectorPane } from '../ui/components/Inspector';
import { Drawer, TabBar } from '../ui/components/MobileChrome';
import { QuickEntry } from '../ui/components/QuickEntry';
import { ShortcutsHelp, useKeyboardShortcuts } from '../ui/components/Shortcuts';
import { Sidebar } from '../ui/components/Sidebar';
import { Snackbar } from '../ui/components/Snackbar';
import { ActionMenu, SelectionBar, useClearSelectionOnNavigate } from '../ui/components/Selection';
import { useIsWide } from '../ui/primitives';
import { useTheme } from '../ui/theme';
import { WidgetBridge } from '../widget/WidgetBridge';

export default function RootLayout() {
  const t = useTheme();
  const wide = useIsWide();
  const hydrated = useStore((s) => s.hydrated);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  useKeyboardShortcuts();
  useClearSelectionOnNavigate(usePathname());

  useEffect(() => {
    useStore.getState().hydrate();
  }, []);

  if (!hydrated) {
    return (
      <View style={[styles.loading, { backgroundColor: t.bg }]}>
        <ActivityIndicator color={t.accent} />
      </View>
    );
  }

  const stack = (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: wide ? 'none' : 'default',
        contentStyle: { backgroundColor: t.bg },
      }}
    />
  );

  return (
    <GestureHandlerRootView style={styles.gestureRoot}>
      <SafeAreaProvider>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        <View style={[styles.root, { backgroundColor: t.bg }]}>
          {wide ? (
            <>
              <Sidebar />
              <View style={styles.main}>{stack}</View>
              {inspectorOpen && <InspectorPane />}
            </>
          ) : (
            <View style={styles.phone}>
              <View style={styles.main}>{stack}</View>
              <TabBar />
            </View>
          )}
        </View>
        <ReminderBridge />
        <SyncBridge />
        <WidgetBridge />
        <Snackbar />
        <QuickEntry />
        <ShortcutsHelp />
        <SelectionBar />
        <FocusPicker />
        <ActionMenu />
        {!wide && <Drawer />}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  gestureRoot: { flex: 1 },
  root: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  phone: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
