import { type ComponentRef, type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { toISO, withTime } from '../../domain/dates';
import { appendDictation } from '../../domain/dictation';
import { blockSize, type DragRow as DropRow, dropDepth, dropTarget } from '../../domain/dragDrop';
import * as ops from '../../domain/ops';
import type { Row, Section } from '../../domain/perspectives';
import type { Index } from '../../domain/status';
import type { ID } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { DragArea, DragRow, useDragReorder } from '../dnd/DragReorder';
import { dropActionsOn } from '../dnd/dropActions';
import { Icon, noOutline } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { DictationButton, DictationStatus } from '../voice/DictationButton';
import { useDictation } from '../voice/useDictation';
import { FolderRow, ProjectRow, TagRow } from './Rows';
import { setVisibleOrder } from '../../store/visibleOrder';
import { SwipeableProjectRow } from './SwipeableProjectRow';
import { SwipeableTaskRow } from './SwipeableTaskRow';
import { TaskRow } from './TaskRow';
import { TreeGroupRow, TreeGuides } from './TreeRows';

export function RowView({ index, row }: { index: Index; row: Row }) {
  switch (row.kind) {
    case 'task': {
      const task = index.db.tasks[row.taskId];
      if (!task) return null;
      return (
        <SwipeableTaskRow taskId={row.taskId} title={task.title} flagged={task.flagged} completed={!!task.completedAt}>
          <TaskRow index={index} taskId={row.taskId} depth={row.depth} showProject={row.showProject} />
        </SwipeableTaskRow>
      );
    }
    case 'project': {
      const p = index.db.projects[row.projectId];
      if (!p) return null;
      return (
        <SwipeableProjectRow projectId={p.id} onHold={p.status === 'onHold'} completed={p.status === 'completed'}>
          <ProjectRow index={index} projectId={row.projectId} depth={row.depth} />
        </SwipeableProjectRow>
      );
    }
    case 'folder':
      return <FolderRow index={index} folderId={row.folderId} depth={row.depth} />;
    case 'tag':
      return <TagRow index={index} tagId={row.tagId} depth={row.depth} />;
    case 'group':
      return <TreeGroupRow index={index} row={row} />;
  }
}

/** Adds a blank action to a section and starts editing it. */
export function addToSection(section: Section) {
  const target = section.addTarget;
  if (!target) return;
  const s = useStore.getState();
  s.addTask({
    projectId: target.projectId,
    parentId: target.parentId,
    tagIds: target.tagIds,
    dueDate: target.dueDate ? toISO(withTime(target.dueDate, s.db.settings.defaultDueTime)) : null,
  });
}

/** Where the inline "Add action…" row puts new actions. */
export interface AddContext {
  projectId?: ID | null;
  tagIds?: ID[];
  flagged?: boolean;
}

/**
 * The "Add action…" row at the end of a list. Accepts Quick Entry shorthand
 * (#tag, ::project, !, @due(…)…) and stays ready for the next one after Enter.
 */
export function AddRow({ context }: { context: AddContext }) {
  const t = useTheme();
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const dictationBase = useRef('');
  const dictation = useDictation((spoken) => setText(appendDictation(dictationBase.current, spoken)));
  const submit = () => {
    if (!text.trim()) return;
    useStore.getState().quickAdd(text, context);
    setText('');
    input.current?.focus();
  };
  return (
    <>
    <Pressable
      onPress={() => input.current?.focus()}
      style={[styles.addRow, { backgroundColor: t.surface, borderColor: dictation.listening ? t.overdue : t.border }]}
      accessible={false}
    >
      <Icon name="add" size={20} color={t.accent} />
      <TextInput
        ref={input}
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        blurOnSubmit={false}
        returnKeyType="done"
        placeholder={dictation.listening ? 'Listening…' : 'Add action…'}
        placeholderTextColor={t.textTertiary}
        accessibilityLabel="Add action"
        style={[styles.addInput, { color: t.text }, noOutline]}
      />
      {!text.trim() || dictation.listening ? <DictationButton dictation={dictation} label="Dictate an action to add" onBeforeStart={() => (dictationBase.current = text)} /> : null}
      {!!text.trim() && (
        <Pressable onPress={submit} hitSlop={8} accessibilityRole="button" accessibilityLabel="Add">
          <Icon name="arrow-up-circle" size={24} color={t.accent} />
        </Pressable>
      )}
    </Pressable>
    <View style={styles.addStatus}>
      <DictationStatus dictation={dictation} />
    </View>
    </>
  );
}

export function Outline({
  index,
  sections,
  header,
  empty,
  onPressSectionTitle,
  add,
  reorder,
  sectionExtra,
  guides,
}: {
  index: Index;
  sections: Section[];
  header?: ReactElement;
  empty?: { icon: Parameters<typeof Icon>[0]['name']; title: string; message: string };
  onPressSectionTitle?: (s: Section) => void;
  /** Show an "Add action…" row at the end, adding into this context. */
  add?: AddContext;
  /** Rows can be dragged to reorder (and indent) them within this project (null: the Inbox). */
  reorder?: { projectId: ID | null };
  /** Extra content under a section's title (Forecast: calendar events). */
  sectionExtra?: (s: Section) => ReactElement | null;
  /** Draw indent guide lines (the All Actions tree). */
  guides?: boolean;
}) {
  const t = useTheme();
  const selecting = useStore((s) => s.selecting);
  const listRef = useRef<SectionList<Row, Section & { data: Row[] }>>(null);
  const flat = useMemo(() => sections.flatMap((s) => s.rows), [sections]);
  const dropRows = useMemo<DropRow[]>(
    () => flat.map((r) => ({ id: r.kind === 'task' ? r.taskId : r.key, kind: 'task', depth: r.depth })),
    [flat],
  );
  const items = useMemo(
    () => flat.map((r) => ({ key: r.key, depth: r.depth, label: r.kind === 'task' ? index.db.tasks[r.taskId]?.title || 'Untitled' : '' })),
    [flat, index],
  );
  const dnd = useDragReorder({
    items,
    indent: 22,
    inset: space.md + 30,
    enabled: !!reorder && !selecting && flat.every((r) => r.kind === 'task'),
    listRef,
    blockSize: (i) => blockSize(dropRows, i),
    depthAt: (i, gap, want) => dropDepth(dropRows, i, gap, want),
    onDrop: (i, gap, depth) => {
      const target = dropTarget(dropRows, i, gap, depth);
      const id = dropRows[i]?.id;
      if (!target || !id || !reorder) return;
      const s = useStore.getState();
      s.commit((db) => ops.moveTaskTo(db, id, { projectId: reorder.projectId, parentId: target.parentId, afterId: target.afterId, beforeId: target.beforeId }));
      s.notify(`Moved “${items[i].label}”`);
    },
    dragLabel: (i) => {
      const s = useStore.getState();
      const id = dropRows[i]?.id;
      return id && s.selectedIds.length > 1 && s.selectedIds.includes(id) ? `${s.selectedIds.length} actions` : items[i].label;
    },
    onDropOnTarget: (i, target) => {
      const id = dropRows[i]?.id;
      if (id && reorder) dropActionsOn(id, target);
    },
  });
  const total = sections.reduce((n, s) => n + s.rows.length, 0);
  // A list of untitled sections with no rows is "empty" (titled sections, like Forecast days, still show).
  const showEmpty = !!empty && total === 0 && sections.every((sec) => !sec.title);
  const data = showEmpty ? [] : sections.map((s) => ({ ...s, data: s.rows }));
  useEffect(() => {
    setVisibleOrder(sections.flatMap((s) => s.rows.flatMap((r) => (r.kind === 'task' ? [r.taskId] : []))));
  }, [sections]);
  return (
    <DragArea dnd={dnd}>
    <SectionList
      ref={listRef}
      onScroll={dnd.onScroll}
      scrollEventThrottle={16}
      sections={data}
      keyExtractor={(r) => r.key}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      renderSectionHeader={({ section }) =>
        section.title ? (
          <View>
            <View style={[styles.sectionHeader, { borderBottomColor: t.border }]}>
              <Pressable style={{ flex: 1 }} disabled={!onPressSectionTitle} onPress={() => onPressSectionTitle?.(section)}>
                <Text
                  style={[
                    styles.sectionTitle,
                    { color: section.tone === 'overdue' ? t.overdue : section.tone === 'today' ? t.accent : t.text },
                  ]}
                >
                  {section.title}
                </Text>
                {!!section.subtitle && <Text style={[styles.sectionSubtitle, { color: t.textTertiary }]}>{section.subtitle}</Text>}
              </Pressable>
              {section.addTarget && (
                <Pressable onPress={() => addToSection(section)} hitSlop={8} accessibilityLabel={`Add action to ${section.title}`}>
                  <Icon name="add" size={18} color={t.textTertiary} />
                </Pressable>
              )}
            </View>
            {sectionExtra?.(section)}
          </View>
        ) : null
      }
      renderSectionFooter={({ section }) =>
        section.addTarget && section.rows.length === 0 && section.title ? (
          <Pressable onPress={() => addToSection(section)} style={styles.emptySection}>
            <Text style={{ color: t.textTertiary, fontSize: font.small }}>No actions</Text>
          </Pressable>
        ) : null
      }
      renderItem={({ item, index: i, section }) => {
        const first = i === 0;
        const last = i === section.data.length - 1;
        // Each section's rows sit together in one rounded card.
        return (
          <View
            style={[
              styles.card,
              { backgroundColor: t.surface, borderColor: t.border },
              first && styles.cardFirst,
              last && styles.cardLast,
              !first && { borderTopWidth: 0 },
              !last && { borderBottomWidth: 0 },
            ]}
          >
            <DragRow itemKey={item.key}>
              {guides ? (
                <TreeGuides depth={item.depth}>
                  <RowView index={index} row={item} />
                </TreeGuides>
              ) : (
                <RowView index={index} row={item} />
              )}
            </DragRow>
          </View>
        );
      }}
      ListEmptyComponent={
        showEmpty && empty ? (
          <View style={[styles.empty, { backgroundColor: t.surface, borderColor: t.border }]}>
            <Icon name={empty.icon} size={40} color={t.textTertiary} />
            <Text style={[styles.emptyTitle, { color: t.text }]}>{empty.title}</Text>
            <Text style={[styles.emptyMessage, { color: t.textSecondary }]}>{add ? `${empty.message} Add one below.` : empty.message}</Text>
          </View>
        ) : undefined
      }
      ListFooterComponent={
        <>
          {add && <AddRow context={add} />}
          <View style={{ height: 120 }} />
        </>
      }
    />
    </DragArea>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.md, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, marginTop: space.sm },
  cardLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: { fontSize: font.heading, fontWeight: '700' },
  sectionSubtitle: { fontSize: font.small, marginTop: 1 },
  emptySection: { paddingHorizontal: space.lg + 30, paddingVertical: 10 },
  empty: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: space.xl,
    gap: 8,
    marginHorizontal: space.md,
    marginTop: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.md,
    marginTop: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 4,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  addStatus: { marginHorizontal: space.md + space.md },
  addInput: { flex: 1, fontSize: font.body, paddingVertical: 10 },
  emptyTitle: { fontSize: font.heading, fontWeight: '600' },
  emptyMessage: { fontSize: font.small, textAlign: 'center', maxWidth: 340 },
});
