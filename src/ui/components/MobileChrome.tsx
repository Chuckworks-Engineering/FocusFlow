/**
 * Phone navigation: a bottom tab bar for the main views and a slide-in
 * drawer (☰ / More) with every perspective, the library and app-level items.
 * Wide layouts use the persistent sidebar instead.
 */
import { router, useCanGoBack, usePathname } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { badgeCounts } from '../../domain/perspectives';
import { useActiveFocus, useIndex, useStore } from '../../store/useStore';
import { goToRoot } from '../nav';
import { HoverPressable, Icon, IconButton, type IconName } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { PerspectiveList } from './Sidebar';

interface Tab {
  href: string;
  label: string;
  icon: IconName;
  activeIcon: IconName;
}

export const TABS: Tab[] = [
  { href: '/inbox', label: 'Inbox', icon: 'file-tray-outline', activeIcon: 'file-tray' },
  { href: '/forecast', label: 'Forecast', icon: 'calendar-outline', activeIcon: 'calendar' },
  { href: '/flagged', label: 'Flagged', icon: 'flag-outline', activeIcon: 'flag' },
  { href: '/projects', label: 'Projects', icon: 'folder-outline', activeIcon: 'folder' },
];

/** Paths that are top-level on phones: the top bar shows ☰ instead of ← there. */
export function isRootPath(path: string): boolean {
  return TABS.some((t) => t.href === path) || ['/tags', '/review', '/completed', '/today', '/anytime', '/someday', '/all', '/search', '/settings', '/sync', '/notes', '/'].includes(path) || path.startsWith('/perspective/');
}

export function TabBar() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const index = useIndex();
  const badges = useMemo(() => badgeCounts(index), [index]);
  const badgeFor = (href: string): { n: number; color: string } | null => {
    if (href === '/inbox' && badges.inbox) return { n: badges.inbox, color: t.perspective.inbox };
    if (href === '/forecast' && badges.forecast) return { n: badges.forecast, color: badges.forecastOverdue ? t.overdue : t.dueSoon };
    if (href === '/flagged' && badges.flagged) return { n: badges.flagged, color: t.flag };
    return null;
  };
  return (
    <View style={[styles.tabBar, { backgroundColor: t.surface, borderTopColor: t.border, paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {TABS.map((tab) => {
        const active = path === tab.href || path.startsWith(`${tab.href}/`) || (tab.href === '/projects' && path.startsWith('/project/'));
        const color = active ? t.accent : t.textSecondary;
        const badge = badgeFor(tab.href);
        return (
          <Pressable
            key={tab.href}
            onPress={() => goToRoot(tab.href)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={badge ? `${tab.label}, ${badge.n}` : tab.label}
            android_ripple={{ color: 'rgba(127,127,127,0.2)', borderless: true }}
            style={styles.tab}
          >
            <View>
              <Icon name={active ? tab.activeIcon : tab.icon} size={23} color={color} />
              {badge && (
                <View style={[styles.badge, { backgroundColor: badge.color, borderColor: t.surface }]}>
                  <Text style={styles.badgeText}>{badge.n > 99 ? '99+' : badge.n}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.tabLabel, { color, fontWeight: active ? '600' : '400' }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
      <Pressable
        onPress={() => useStore.getState().setUI({ drawerOpen: true })}
        accessibilityRole="button"
        accessibilityLabel="More"
        android_ripple={{ color: 'rgba(127,127,127,0.2)', borderless: true }}
        style={styles.tab}
      >
        <Icon name="menu" size={23} color={t.textSecondary} />
        <Text style={[styles.tabLabel, { color: t.textSecondary }]}>More</Text>
      </Pressable>
    </View>
  );
}

const DRAWER_WIDTH = 300;

export function Drawer() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const open = useStore((s) => s.drawerOpen);
  const focused = !!useActiveFocus();
  // An Animated.Value created once (state, not a ref, so it can be read during render).
  const [slide] = useState(() => new Animated.Value(0));
  const close = () => useStore.getState().setUI({ drawerOpen: false });

  useEffect(() => {
    if (open) {
      slide.setValue(0);
      Animated.timing(slide, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start();
    }
  }, [open, slide]);

  const menuIcons = useStore((s) => s.menuIcons);
  const footerItem = (icon: IconName, label: string, onPress: () => void, color?: string) => (
    <HoverPressable
      key={label}
      onPress={() => {
        close();
        onPress();
      }}
      style={styles.footerItem}
      hoverStyle={{ backgroundColor: t.hover }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {menuIcons && <Icon name={icon} size={20} color={color ?? t.textSecondary} />}
      <Text style={{ color: t.text, fontSize: font.body }}>{label}</Text>
    </HoverPressable>
  );

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.drawerRoot}>
        <Animated.View
          style={[
            styles.drawer,
            {
              backgroundColor: t.sidebar,
              paddingTop: insets.top + space.sm,
              paddingBottom: insets.bottom + space.sm,
              transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [-DRAWER_WIDTH, 0] }) }],
            },
          ]}
          accessibilityViewIsModal
        >
          <View style={[styles.drawerHeader, { borderBottomColor: t.border }]}>
            <View style={[styles.logo, { backgroundColor: t.accent }]}>
              <Icon name="checkmark" size={16} color={t.accentText} />
            </View>
            <Text style={[styles.brand, { color: t.text }]}>FocusFlow</Text>
            <IconButton name="close" label="Close menu" onPress={close} />
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: space.sm, paddingVertical: space.sm }}>
            <PerspectiveList compact onNavigate={close} />
          </ScrollView>
          <View style={[styles.footer, { borderTopColor: t.border }]}>
            {footerItem(focused ? 'scan' : 'scan-outline', focused ? 'Change focus' : 'Focus', () => useStore.getState().setUI({ focusPickerOpen: true }), focused ? t.accent : undefined)}
            {footerItem('sync-outline', 'Sync', () => goToRoot('/sync'))}
            {footerItem('settings-outline', 'Settings', () => goToRoot('/settings'))}
            {Platform.OS === 'web' && footerItem('help-circle-outline', 'Keyboard shortcuts', () => useStore.getState().setUI({ shortcutsOpen: true }))}
          </View>
        </Animated.View>
        <Pressable style={styles.scrim} onPress={close} accessibilityLabel="Close menu" />
      </View>
    </Modal>
  );
}

/** Top bar on phones: ☰ (top-level screens) or ← (detail screens), and a centred title. */
export function TopBar({ title }: { title: string }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const canGoBack = useCanGoBack();
  const root = isRootPath(path) || !canGoBack;
  return (
    <View style={[styles.topBar, { paddingTop: insets.top, borderBottomColor: t.border, backgroundColor: t.bg }]}>
      <View style={styles.topSide}>
        {root ? (
          <IconButton name="menu" label="Open menu" size={24} color={t.text} onPress={() => useStore.getState().setUI({ drawerOpen: true })} />
        ) : (
          <IconButton name="arrow-back" label="Back" size={24} color={t.text} onPress={() => router.back()} />
        )}
      </View>
      <Text numberOfLines={1} style={[styles.topTitle, { color: t.text }]}>
        {title}
      </Text>
      <View style={styles.topSide} />
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 8, paddingBottom: 6, gap: 2 },
  tabLabel: { fontSize: font.tiny + 1 },
  badge: {
    position: 'absolute',
    top: -5,
    right: -12,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  drawerRoot: { flex: 1, flexDirection: 'row' },
  drawer: { width: DRAWER_WIDTH, maxWidth: '85%', height: '100%', elevation: 16, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: space.lg, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  logo: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  brand: { flex: 1, fontSize: font.heading + 1, fontWeight: '700' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, paddingHorizontal: space.sm },
  footerItem: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11, paddingHorizontal: space.sm, borderRadius: radius.sm },
  topBar: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.sm },
  topSide: { width: 48, alignItems: 'flex-start' },
  topTitle: { flex: 1, textAlign: 'center', fontSize: font.heading, fontWeight: '500', paddingVertical: 12 },
});
