import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRelative, fromISO } from '../../domain/dates';
import * as ops from '../../domain/ops';
import type { Index } from '../../domain/status';
import type { ID, ProjectType } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { openProject, openTag } from '../nav';
import { HoverPressable, Icon, type IconName } from '../primitives';
import { font, space, useTheme } from '../theme';
import { Checkbox } from './Checkbox';
import { DragHandle } from '../dnd/DragReorder';
import { isSomedayTag } from '../../domain/someday';

export const PROJECT_TYPE_ICON: Record<ProjectType, IconName> = {
  parallel: 'git-network-outline',
  sequential: 'list-outline',
  singleActions: 'albums-outline',
};

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  parallel: 'Parallel',
  sequential: 'Sequential',
  singleActions: 'Single Actions',
};

export const ProjectRow = memo(function ProjectRow({
  index,
  projectId,
  depth,
  onPress,
  picking,
  picked,
  onLongPress,
}: {
  index: Index;
  projectId: ID;
  depth: number;
  onPress?: () => void;
  /** Selecting several projects (Projects screen): a circle replaces the checkbox, and taps toggle. */
  picking?: boolean;
  picked?: boolean;
  onLongPress?: () => void;
}) {
  const t = useTheme();
  const p = index.db.projects[projectId];
  const info = index.projectInfo(projectId);
  const current = useStore((s) => s.selectedProjectId === projectId);
  const selected = picking ? !!picked : current;
  if (!p) return null;
  const due = fromISO(p.dueDate);
  const next = info.nextActionId ? index.db.tasks[info.nextActionId] : undefined;
  const statusLabel =
    p.status === 'onHold' ? 'On Hold' : p.status === 'dropped' ? 'Dropped' : p.status === 'completed' ? 'Completed' : info.deferred ? 'Deferred' : null;
  return (
    <HoverPressable
      onPress={onPress ?? (() => openProject(projectId))}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={[styles.row, { paddingLeft: space.lg + depth * 20, borderBottomColor: t.border }, selected && { backgroundColor: t.selection }]}
      hoverStyle={!selected && { backgroundColor: t.hover }}
      accessibilityLabel={`Project ${p.title}`}
      accessibilityState={picking ? { selected: !!picked } : undefined}
    >
      {picking ? (
        <Icon name={picked ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={picked ? t.accent : t.textTertiary} />
      ) : (
      <Checkbox
        square
        status={{
          completed: p.status === 'completed',
          dropped: p.status === 'dropped',
          blocked: info.blocked,
          overdue: info.overdue,
          dueSoon: info.dueSoon,
          remaining: info.remaining,
        }}
        flagged={p.flagged}
        onToggle={() =>
          useStore.getState().commit((db) => ops.updateProject(db, projectId, { status: p.status === 'completed' ? 'active' : 'completed' }))
        }
      />
      )}
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text numberOfLines={1} style={[styles.title, { color: info.blocked || !info.remaining ? t.textSecondary : t.text }]}>
            {p.title || 'Untitled Project'}
          </Text>
          {statusLabel && <Text style={[styles.pill, { color: t.textSecondary, borderColor: t.border }]}>{statusLabel}</Text>}
        </View>
        <View style={styles.meta}>
          <Icon name={PROJECT_TYPE_ICON[p.type]} size={12} color={t.textTertiary} />
          <Text numberOfLines={1} style={[styles.metaText, { color: t.textTertiary }]}>
            {info.remainingCount} remaining
            {next ? ` · Next: ${next.title || 'Untitled'}` : ''}
          </Text>
          {due && info.remaining && (
            <Text style={[styles.metaText, { color: info.overdue ? t.overdue : info.dueSoon ? t.dueSoon : t.textTertiary }]}>
              · Due {formatRelative(due, index.now)}
            </Text>
          )}
        </View>
      </View>
      {p.flagged && <Icon name="flag" size={14} color={t.flag} />}
      {!picking && <DragHandle itemKey={`p:${projectId}`} label={p.title || 'Untitled Project'} />}
    </HoverPressable>
  );
});

export function FolderRow({
  index,
  folderId,
  depth,
  onPress,
  collapsed,
  onToggle,
  hiddenProjects,
}: {
  index: Index;
  folderId: ID;
  depth: number;
  onPress?: () => void;
  /** With onToggle: a chevron folds the folder's contents away. */
  collapsed?: boolean;
  onToggle?: () => void;
  /** Projects hidden inside the folded folder. */
  hiddenProjects?: number;
}) {
  const t = useTheme();
  const f = index.db.folders[folderId];
  if (!f) return null;
  return (
    <HoverPressable
      disabled={!onPress}
      onPress={onPress}
      style={[styles.folder, { paddingLeft: space.lg + depth * 20 - (onToggle ? 18 : 0) }]}
      hoverStyle={{ opacity: 0.7 }}
      accessibilityLabel={`Folder ${f.title}`}
    >
      {onToggle && (
        <Pressable
          onPress={onToggle}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${collapsed ? 'Expand' : 'Collapse'} folder ${f.title || 'Untitled Folder'}`}
          accessibilityState={{ expanded: !collapsed }}
          style={styles.folderChevron}
        >
          <Icon name={collapsed ? 'chevron-forward' : 'chevron-down'} size={13} color={t.textTertiary} />
        </Pressable>
      )}
      <Icon name={collapsed ? 'folder-outline' : 'folder-open-outline'} size={15} color={t.perspective.projects} />
      <Text style={[styles.folderTitle, { color: f.status === 'dropped' ? t.textTertiary : t.textSecondary }]}>
        {f.title}
        {f.status === 'dropped' ? ' (dropped)' : ''}
      </Text>
      {collapsed && !!hiddenProjects && (
        <Text style={[styles.folderCount, { color: t.textTertiary }]} accessibilityLabel={`${hiddenProjects} projects inside`}>
          {hiddenProjects}
        </Text>
      )}
      {onPress && <Icon name="ellipsis-horizontal" size={14} color={t.textTertiary} />}
      <DragHandle itemKey={`f:${folderId}`} label={f.title || 'Untitled Folder'} />
    </HoverPressable>
  );
}

export function TagRow({ index, tagId, depth, count }: { index: Index; tagId: ID | null; depth: number; count?: number }) {
  const t = useTheme();
  const tag = tagId ? index.db.tags[tagId] : null;
  const someday = !!tag && isSomedayTag(index.db.tags, tag.id);
  return (
    <HoverPressable
      onPress={() => openTag(tagId ?? 'none')}
      style={[styles.row, { paddingLeft: space.lg + depth * 20, borderBottomColor: t.border, alignItems: 'center' }]}
      hoverStyle={{ backgroundColor: t.hover }}
    >
      <Icon
        name={tag?.status === 'onHold' || someday ? 'pause-circle-outline' : 'pricetag-outline'}
        size={17}
        color={tag ? t.perspective.tags : t.textTertiary}
      />
      <Text style={[styles.title, { color: tag?.status === 'active' || !tag ? t.text : t.textSecondary, flex: 1 }]}>
        {tag ? tag.title : 'Untagged'}
      </Text>
      {tag && tag.status === 'dropped' ? (
        <Text style={[styles.pill, { color: t.textSecondary, borderColor: t.border }]}>Dropped</Text>
      ) : tag && (tag.status === 'onHold' || someday) ? (
        // Someday tags always count as On Hold (see src/domain/someday.ts).
        <Text style={[styles.pill, { color: t.textSecondary, borderColor: t.border }]}>{someday && tag.status === 'active' ? 'On Hold (Someday)' : 'On Hold'}</Text>
      ) : null}
      {count !== undefined && <Text style={[styles.count, { color: t.textTertiary }]}>{count}</Text>}
      <Icon name="chevron-forward" size={14} color={t.textTertiary} />
    </HoverPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
    paddingRight: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: font.body, fontWeight: '500', flexShrink: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, flexWrap: 'wrap' },
  metaText: { fontSize: font.small - 1 },
  pill: { fontSize: font.tiny, borderWidth: 1, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  folder: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: space.lg, paddingBottom: 6, paddingRight: space.md },
  folderChevron: { width: 14, alignItems: 'center' },
  folderCount: { fontSize: font.small - 1 },
  folderTitle: { flex: 1, fontSize: font.small, fontWeight: '700', letterSpacing: 0.3 },
  count: { fontSize: font.small },
});
