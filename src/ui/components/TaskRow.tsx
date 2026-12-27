import { idsWithAttachments } from '../../domain/attachments';
import { type ComponentRef, memo, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatRelative, fromISO } from '../../domain/dates';
import * as ops from '../../domain/ops';
import type { Index } from '../../domain/status';
import type { ID } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { openTask } from '../nav';
import { HoverPressable, Icon, noOutline, useIsWide } from '../primitives';
import { font, space, useTheme } from '../theme';
import { DragHandle } from '../dnd/DragReorder';
import { Checkbox } from './Checkbox';

const INDENT = 22;

/** DOM id prefix for rows on web, so keyboard shortcuts can tell a focused row from other controls. */
export const TASK_ROW_ID_PREFIX = 'task-row-';

export const TaskRow = memo(function TaskRow({
  index,
  taskId,
  depth,
  showProject,
}: {
  index: Index;
  taskId: ID;
  depth: number;
  showProject: boolean;
}) {
  const t = useTheme();
  const wide = useIsWide();
  const task = index.db.tasks[taskId];
  const status = index.status(taskId);
  // In a multi-selection, membership decides; otherwise the single selection.
  const selected = useStore((s) => (s.selectedIds.length ? s.selectedIds.includes(taskId) : s.selectedTaskId === taskId));
  const selecting = useStore((s) => s.selecting);
  const editing = useStore((s) => s.focusTaskId === taskId);
  const collapsed = useStore((s) => !!s.collapsed[taskId]);
  const hasChildren = (index.childrenOfTask.get(taskId)?.length ?? 0) > 0;
  const hasAttachments = useStore((s) => idsWithAttachments(s.db.attachments).has(taskId));
  const [draft, setDraft] = useState(task?.title ?? '');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (!editing) setDraft(task?.title ?? '');
  }, [task?.title, editing]);

  if (!task) return null;
  const store = useStore.getState();

  const finishEditing = (createNext: boolean) => {
    const title = draft.trim();
    const s = useStore.getState();
    if (!title && !task.note && !hasChildren) {
      s.commit((db) => ops.deleteTask(db, taskId));
      s.setUI({ focusTaskId: null, selectedTaskId: null });
      return;
    }
    if (title !== task.title) s.commit((db) => ops.updateTask(db, taskId, { title }));
    if (createNext && title) {
      s.addTask({ projectId: task.projectId, parentId: task.parentId, afterId: taskId, tagIds: task.tagIds });
    } else {
      s.setUI({ focusTaskId: null });
    }
  };

  const onPressRow = (e?: unknown) => {
    // Web: Ctrl/⌘-click toggles, Shift-click selects a range (the event is the DOM click).
    const mods = (e ?? {}) as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean };
    if (selecting) return store.toggleSelected(taskId);
    if (mods.shiftKey) {
      // Shift-click also starts a browser text selection across rows; clear it.
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.getSelection?.()?.removeAllRanges();
      return store.selectRange(taskId);
    }
    if (mods.metaKey || mods.ctrlKey) return store.toggleSelected(taskId);
    if (wide && selected && !editing && store.selectedIds.length === 0) {
      store.setUI({ focusTaskId: taskId });
      return;
    }
    openTask(taskId, wide);
  };

  const meta: { text: string; color?: string; icon?: Parameters<typeof Icon>[0]['name'] }[] = [];
  if (showProject) {
    const p = task.projectId ? index.db.projects[task.projectId] : undefined;
    meta.push({ text: p ? p.title || 'Untitled Project' : 'Inbox', icon: p ? 'folder-outline' : 'file-tray-outline' });
  }
  if (task.tagIds.length) {
    const names = task.tagIds.map((id) => index.db.tags[id]?.title).filter(Boolean);
    if (names.length) meta.push({ text: names.join(', '), icon: 'pricetag-outline' });
  }
  if (status.waitingFor.length > 0) {
    const first = index.db.tasks[status.waitingFor[0]];
    const more = status.waitingFor.length > 1 ? ` +${status.waitingFor.length - 1}` : '';
    meta.push({ text: `Waiting for ${first?.title || 'Untitled'}${more}`, color: t.textTertiary, icon: 'git-commit-outline' });
  }
  const defer = fromISO(task.deferDate);
  if (defer && defer > index.now && !status.completed) {
    meta.push({ text: `Defer ${formatRelative(defer, index.now)}`, color: t.textTertiary, icon: 'time-outline' });
  }
  if (status.effectiveDue && !status.completed) {
    meta.push({
      text: `Due ${formatRelative(status.effectiveDue, index.now)}`,
      color: status.overdue ? t.overdue : status.dueSoon ? t.dueSoon : undefined,
      icon: 'calendar-outline',
    });
  }
  if (status.completed && task.completedAt) {
    meta.push({ text: `Completed ${formatRelative(new Date(task.completedAt), index.now)}`, icon: 'checkmark-circle-outline' });
  }
  if (task.estimatedMinutes) meta.push({ text: `${task.estimatedMinutes}m`, icon: 'hourglass-outline' });
  if (task.repeat) meta.push({ text: '', icon: 'repeat' });
  if (task.note) meta.push({ text: '', icon: 'document-text-outline' });
  if (hasAttachments) meta.push({ text: '', icon: 'attach' });

  const dim = status.blocked || !status.remaining;
  return (
    <HoverPressable
      onPress={onPressRow}
      onLongPress={() => (selecting ? store.toggleSelected(taskId) : store.startSelecting(taskId))}
      nativeID={`${TASK_ROW_ID_PREFIX}${taskId}`}
      delayLongPress={350}
      style={[
        styles.row,
        { paddingLeft: 30 + depth * INDENT, borderBottomColor: t.border },
        selected && { backgroundColor: t.selection },
      ]}
      hoverStyle={!selected && { backgroundColor: t.hover }}
      accessibilityLabel={task.title || 'Untitled action'}
      accessibilityHint={selecting ? 'Tap to select or deselect' : 'Long press to select'}
      accessibilityState={{ selected }}
    >
      <View style={styles.disclosure}>
        {hasChildren && (
          <Pressable onPress={() => store.toggleCollapsed(taskId)} hitSlop={6} accessibilityLabel={collapsed ? 'Expand' : 'Collapse'}>
            <Icon name={collapsed ? 'chevron-forward' : 'chevron-down'} size={14} color={t.textTertiary} />
          </Pressable>
        )}
      </View>
      {selecting ? (
        <Pressable onPress={() => store.toggleSelected(taskId)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} accessibilityLabel={selected ? 'Deselect' : 'Select'} style={{ padding: 2 }}>
          <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={selected ? t.accent : t.textTertiary} />
        </Pressable>
      ) : (
        <Checkbox
          status={status}
          flagged={status.effectiveFlagged}
          onToggle={() => {
            store.commit((db) => ops.toggleTaskComplete(db, taskId));
            if (!task.completedAt) store.notify(`Completed “${task.title || 'Untitled'}”${task.repeat ? ' (next one scheduled)' : ''}`);
          }}
        />
      )}
      <View style={styles.body}>
        {editing ? (
          <TextInput
            ref={inputRef}
            autoFocus
            value={draft}
            onChangeText={setDraft}
            placeholder="New action"
            placeholderTextColor={t.textTertiary}
            onSubmitEditing={() => finishEditing(true)}
            onBlur={() => useStore.getState().focusTaskId === taskId && finishEditing(false)}
            onKeyPress={(e) => {
              const key = e.nativeEvent.key;
              if (key === 'Escape') inputRef.current?.blur();
              if (Platform.OS === 'web' && key === 'Tab') {
                // Tab / Shift-Tab indent and outdent while typing, like an outliner.
                const ev = e as unknown as { shiftKey?: boolean; nativeEvent: { shiftKey?: boolean }; preventDefault?: () => void };
                ev.preventDefault?.();
                const s = useStore.getState();
                if (draft.trim() !== task.title) s.commit((db) => ops.updateTask(db, taskId, { title: draft.trim() }));
                const shift = ev.shiftKey ?? ev.nativeEvent.shiftKey;
                s.commit((db) => (shift ? ops.outdentTask(db, taskId) : ops.indentTask(db, taskId)));
              }
            }}
            blurOnSubmit={false}
            style={[styles.title, styles.input, { color: t.text }, noOutline]}
          />
        ) : (
          <Text
            numberOfLines={2}
            style={[
              styles.title,
              { color: dim ? t.textSecondary : t.text },
              status.completed && { textDecorationLine: 'line-through', color: t.completed },
              status.dropped && { textDecorationLine: 'line-through', color: t.textTertiary },
              !task.title && { color: t.textTertiary, fontStyle: 'italic' },
              status.isGroup && { fontWeight: '600' },
            ]}
          >
            {task.title || 'Untitled'}
          </Text>
        )}
        {meta.length > 0 && (
          <View style={styles.meta}>
            {meta.map((m, i) => (
              <View key={i} style={styles.metaItem}>
                {m.icon && <Icon name={m.icon} size={12} color={m.color ?? t.textTertiary} />}
                {!!m.text && (
                  <Text numberOfLines={1} style={[styles.metaText, { color: m.color ?? t.textTertiary }]}>
                    {m.text}
                  </Text>
                )}
              </View>
            ))}
          </View>
        )}
      </View>
      {status.effectiveFlagged && (
        <Pressable
          onPress={() => task.flagged && store.commit((db) => ops.updateTask(db, taskId, { flagged: false }))}
          disabled={!task.flagged}
          hitSlop={8}
          accessibilityLabel={task.flagged ? 'Unflag' : 'Flagged by its project or parent'}
          style={styles.flag}
        >
          <Icon name="flag" size={15} color={task.flagged ? t.flag : `${t.flag}88`} />
        </Pressable>
      )}
      {!selecting && (
        <Pressable
          onPress={() => store.setUI({ menuTaskIds: [taskId] })}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`More actions for ${task.title || 'Untitled'}`}
          style={styles.more}
        >
          <Icon name="ellipsis-horizontal" size={17} color={t.textTertiary} />
        </Pressable>
      )}
      {!selecting && !editing && <DragHandle itemKey={`t:${taskId}`} label={task.title || 'Untitled'} />}
    </HoverPressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 9,
    paddingRight: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  disclosure: { width: 14, height: 24, marginLeft: -22, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minHeight: 24, justifyContent: 'center' },
  title: { fontSize: font.body, lineHeight: 21 },
  input: { padding: 0, margin: 0 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: 260 },
  metaText: { fontSize: font.small - 1 },
  flag: { paddingTop: 3, paddingHorizontal: 2 },
  more: { paddingTop: 2, paddingHorizontal: 4 },
});
