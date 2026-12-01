/** Rows of the All Actions tree: foldable headings and indent guide lines. */
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { type Row, treeCollapseId } from '../../domain/perspectives';
import type { Index } from '../../domain/status';
import { useStore } from '../../store/useStore';
import { HoverPressable, Icon, IconButton, type IconName } from '../primitives';
import { font, space, useTheme } from '../theme';
import { PROJECT_TYPE_ICON } from './Rows';

/** Same steps as action rows (TaskRow), so headings and actions line up. */
const INDENT = 22;
const BASE = 30;

type GroupRow = Extract<Row, { kind: 'group' }>;

export function TreeGroupRow({ index, row }: { index: Index; row: GroupRow }) {
  const t = useTheme();
  const icon: IconName =
    row.group === 'inbox'
      ? 'file-tray-outline'
      : row.group === 'someday'
        ? 'telescope-outline'
        : row.group === 'folder'
          ? row.collapsed
            ? 'folder-outline'
            : 'folder-open-outline'
          : PROJECT_TYPE_ICON[index.db.projects[row.id ?? '']?.type ?? 'parallel'];
  const toggle = () => useStore.getState().toggleCollapsed(treeCollapseId(row.key));
  const open = () => {
    if (row.group === 'project' && row.id) router.push({ pathname: '/project/[id]', params: { id: row.id } });
    else if (row.group === 'inbox') router.push('/inbox');
  };
  const dim = !!row.note && row.note !== 'On Hold';
  return (
    <HoverPressable
      onPress={row.hasChildren ? toggle : open}
      style={[styles.row, { paddingLeft: BASE + row.depth * INDENT, borderBottomColor: t.border }]}
      hoverStyle={{ backgroundColor: t.hover }}
      accessibilityRole="button"
      accessibilityLabel={`${row.label}, ${row.count} ${row.count === 1 ? 'action' : 'actions'}`}
      accessibilityState={row.hasChildren ? { expanded: !row.collapsed } : undefined}
    >
      <View style={styles.disclosure}>
        {row.hasChildren && <Icon name={row.collapsed ? 'chevron-forward' : 'chevron-down'} size={14} color={t.textTertiary} />}
      </View>
      <Icon name={icon} size={16} color={row.group === 'folder' ? t.textTertiary : t.textSecondary} />
      <Text
        numberOfLines={1}
        style={[styles.label, { color: dim ? t.textTertiary : t.text }, row.depth === 0 && row.group !== 'project' && { fontWeight: '600' }]}
      >
        {row.label}
      </Text>
      {!!row.note && <Text style={{ color: t.textTertiary, fontSize: font.small }}>{row.note}</Text>}
      {row.count > 0 && <Text style={[styles.count, { color: t.textTertiary }]}>{row.count}</Text>}
      {(row.group === 'project' || row.group === 'inbox') && (
        <IconButton name="arrow-forward-circle-outline" size={18} label={`Open ${row.label}`} onPress={open} style={styles.open} />
      )}
    </HoverPressable>
  );
}

/** Thin vertical lines that show which heading a row is nested under. */
export function TreeGuides({ depth, children }: { depth: number; children: ReactNode }) {
  const t = useTheme();
  if (depth <= 0) return <>{children}</>;
  return (
    <View>
      {children}
      {Array.from({ length: depth }, (_, k) => (
        <View key={k} pointerEvents="none" style={[styles.guide, { left: BASE - 15 + k * INDENT, backgroundColor: t.border }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingRight: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 42,
  },
  disclosure: { width: 14, height: 24, marginLeft: -22, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontSize: font.body },
  count: { fontSize: font.small, fontVariant: ['tabular-nums'], minWidth: 18, textAlign: 'right' },
  open: { marginLeft: -2 },
  guide: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth },
});
