import { router, usePathname } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { perspectiveCount } from '../../domain/customPerspectives';
import { compareByOrder } from '../../domain/order';
import { badgeCounts, libraryRows, PERSPECTIVES, type PerspectiveId } from '../../domain/perspectives';
import { useActiveFocus, useIndex, useStore } from '../../store/useStore';
import { useSync } from '../../sync/controller';
import { goToRoot } from '../nav';
import { HoverPressable, Icon, IconButton, type IconName, toIconName } from '../primitives';
import { font, radius, space, useTheme } from '../theme';

export function PerspectiveList({ compact, onNavigate }: { compact: boolean; onNavigate?: () => void }) {
  const t = useTheme();
  const index = useIndex();
  const path = usePathname();
  const badges = useMemo(() => badgeCounts(index), [index]);
  const library = useMemo(() => libraryRows(index, 'remaining'), [index]);
  const custom = useMemo(
    () =>
      Object.values(index.db.perspectives)
        .sort(compareByOrder)
        .map((p) => ({ p, count: perspectiveCount(index, p) })),
    [index],
  );

  const badgeFor = (id: PerspectiveId): { n: number; color?: string } | null => {
    switch (id) {
      case 'inbox':
        return badges.inbox ? { n: badges.inbox } : null;
      case 'flagged':
        return badges.flagged ? { n: badges.flagged, color: t.flag } : null;
      case 'forecast':
        return badges.forecast ? { n: badges.forecast, color: badges.forecastOverdue ? t.overdue : t.dueSoon } : null;
      case 'review':
        return badges.review ? { n: badges.review, color: t.perspective.review } : null;
      default:
        return null;
    }
  };

  const item = (key: string, href: string, label: string, icon: IconName, color: string, badge: { n: number; color?: string } | null, depth = 0) => {
    const active = path === href || (href !== '/' && path.startsWith(`${href}/`));
    return (
      <HoverPressable
        key={key}
        onPress={() => {
          if (compact) goToRoot(href);
          else router.push(href as never);
          onNavigate?.();
        }}
        style={[
          styles.item,
          compact ? styles.itemCompact : styles.itemLarge,
          { paddingLeft: (compact ? space.sm : space.lg) + depth * 16 },
          active && compact && { backgroundColor: t.selection },
        ]}
        hoverStyle={{ backgroundColor: active && compact ? t.selection : t.hover }}
        accessibilityRole="link"
        accessibilityState={{ selected: active }}
      >
        <View style={[styles.iconWrap, !compact && { backgroundColor: `${color}1F` }]}>
          <Icon name={icon} size={compact ? 17 : 20} color={color} />
        </View>
        <Text numberOfLines={1} style={[compact ? styles.labelCompact : styles.labelLarge, { color: t.text }]}>
          {label}
        </Text>
        {badge && (
          <Text style={[styles.badge, { color: badge.color ?? t.textSecondary }]}>{badge.n}</Text>
        )}
        {!compact && <Icon name="chevron-forward" size={16} color={t.textTertiary} />}
      </HoverPressable>
    );
  };

  return (
    <View>
      {PERSPECTIVES.map((p) =>
        item(p.id, `/${p.id}`, p.title, p.icon as IconName, t.perspective[p.id], badgeFor(p.id)),
      )}
      {item('search', '/search', 'Search', 'search', t.perspective.search, null)}
      <Text style={[styles.groupLabel, { color: t.textTertiary }, !compact && { marginLeft: space.lg }]}>PERSPECTIVES</Text>
      {custom.map(({ p, count }) =>
        item(`cp:${p.id}`, `/perspective/${p.id}`, p.title || 'Untitled', toIconName(p.icon), p.color, count ? { n: count } : null),
      )}
      {item('cp:new', '/perspective-edit/new', 'New Perspective…', 'add-circle-outline', t.textTertiary, null)}
      {library.length > 0 && (
        <>
          <Text style={[styles.groupLabel, { color: t.textTertiary }, !compact && { marginLeft: space.lg }]}>LIBRARY</Text>
          {library.map((row) => {
            if (row.kind === 'folder') {
              const f = index.db.folders[row.folderId];
              return (
                <View key={row.key} style={[styles.folder, { paddingLeft: (compact ? space.sm : space.lg) + row.depth * 16 }]}>
                  <Icon name="folder-outline" size={14} color={t.textTertiary} />
                  <Text style={[styles.folderLabel, { color: t.textSecondary }]} numberOfLines={1}>
                    {f.title}
                  </Text>
                </View>
              );
            }
            if (row.kind !== 'project') return null;
            const p = index.db.projects[row.projectId];
            const info = index.projectInfo(p.id);
            return item(
              row.key,
              `/project/${p.id}`,
              p.title || 'Untitled Project',
              p.status === 'onHold' ? 'pause-circle-outline' : p.type === 'singleActions' ? 'albums-outline' : 'ellipse-outline',
              info.overdue ? t.overdue : t.perspective.projects,
              info.availableCount ? { n: info.availableCount } : null,
              row.depth,
            );
          })}
        </>
      )}
    </View>
  );
}

export function Sidebar() {
  const t = useTheme();
  const store = useStore.getState();
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const focused = !!useActiveFocus();
  return (
    <View style={[styles.sidebar, { backgroundColor: t.sidebar, borderRightColor: t.border }]}>
      <View style={styles.brand}>
        <View style={[styles.logo, { backgroundColor: t.accent }]}>
          <Icon name="checkmark" size={14} color={t.accentText} />
        </View>
        <Text style={[styles.brandText, { color: t.text }]}>FocusFlow</Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space.sm, paddingBottom: space.lg }}>
        <PerspectiveList compact />
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: t.border }]}>
        <IconButton name="add-circle-outline" label="Quick entry (Q)" onPress={() => store.setUI({ quickEntryOpen: true })} color={t.accent} />
        <IconButton
          name={focused ? 'scan' : 'scan-outline'}
          label="Focus (Shift+F)"
          color={focused ? t.accent : undefined}
          onPress={() => store.setUI({ focusPickerOpen: true })}
        />
        <IconButton name="arrow-undo" label="Undo" onPress={store.undo} disabled={!canUndo} />
        <IconButton name="arrow-redo" label="Redo" onPress={store.redo} disabled={!canRedo} />
        <View style={{ flex: 1 }} />
        <IconButton name="help-circle-outline" label="Keyboard shortcuts (?)" onPress={() => store.setUI({ shortcutsOpen: true })} />
        <SyncButton />
        <IconButton name="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>
    </View>
  );
}

/** Sync status at a glance; opens the Sync screen. */
function SyncButton() {
  const t = useTheme();
  const phase = useSync((s) => s.phase);
  const error = useSync((s) => s.error);
  const label = phase === 'off' ? 'Sync (off)' : phase === 'syncing' ? 'Syncing…' : phase === 'error' ? `Sync failed: ${error ?? ''}` : 'Sync (on)';
  const name = phase === 'off' ? 'cloud-offline-outline' : phase === 'error' ? 'alert-circle-outline' : phase === 'syncing' ? 'sync' : 'cloud-done-outline';
  return <IconButton name={name} label={label} color={phase === 'error' ? t.overdue : phase === 'off' ? undefined : t.accent} onPress={() => router.push('/sync')} />;
}

const styles = StyleSheet.create({
  sidebar: { width: 250, borderRightWidth: StyleSheet.hairlineWidth },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.md },
  logo: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  brandText: { fontSize: font.heading, fontWeight: '700' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.sm },
  itemCompact: { paddingVertical: 6, paddingRight: space.sm },
  itemLarge: { paddingVertical: 12, paddingRight: space.lg, borderRadius: 0 },
  iconWrap: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginVertical: -4 },
  labelCompact: { flex: 1, fontSize: font.body - 1 },
  labelLarge: { flex: 1, fontSize: font.body + 1, fontWeight: '500' },
  badge: { fontSize: font.small, fontWeight: '600' },
  groupLabel: { fontSize: font.tiny, fontWeight: '700', letterSpacing: 0.8, marginTop: space.lg, marginBottom: 4, marginLeft: space.sm },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 8, paddingBottom: 2 },
  folderLabel: { fontSize: font.small, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
});
