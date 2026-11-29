/**
 * Multi-select: batch actions, the bottom selection bar (phones, or when the
 * inspector is hidden), its "More" sheet, and the batch inspector.
 */
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDays, startOfDay, toISO, withTime } from '../../domain/dates';
import * as ops from '../../domain/ops';
import { folderChoices, folderPath, tagPath } from '../../domain/perspectives';
import type { ID } from '../../domain/types';
import { useFullIndex, useStore } from '../../store/useStore';
import { openTask } from '../nav';
import { HoverPressable, Icon, IconButton, type IconName, useIsWide } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { PickerModal, type PickerItem } from './Fields';
import { selectionTargets } from './Shortcuts';

/** Ids the selection UI acts on (only ones that still exist). */
export function useSelectionTargets(): ID[] {
  const selectedIds = useStore((s) => s.selectedIds);
  const selectedTaskId = useStore((s) => s.selectedTaskId);
  const tasks = useStore((s) => s.db.tasks);
  return useMemo(() => selectionTargets({ selectedIds, selectedTaskId }).filter((id) => tasks[id]), [selectedIds, selectedTaskId, tasks]);
}

function label(n: number, firstTitle: string) {
  return n === 1 ? `“${firstTitle || 'Untitled'}”` : `${n} actions`;
}

type Picker = null | 'move' | 'addTag' | 'removeTag';

/**
 * The full list of batch actions. `after` runs once an action has been
 * applied (phones leave selection mode; desktop keeps the selection).
 */
export function BatchActions({ ids, after }: { ids: ID[]; after: (opts: { cleared?: boolean }) => void }) {
  const t = useTheme();
  const wide = useIsWide();
  const index = useFullIndex();
  const [picker, setPicker] = useState<Picker>(null);
  const s = useStore.getState();
  const tasks = ids.map((id) => index.db.tasks[id]).filter(Boolean);
  const n = tasks.length;
  const what = label(n, tasks[0]?.title ?? '');
  const allDone = n > 0 && tasks.every((x) => x.completedAt);
  const allFlagged = n > 0 && tasks.every((x) => x.flagged);
  const allDropped = n > 0 && tasks.every((x) => x.droppedAt);
  const day = (d: number, kind: 'due' | 'defer') =>
    toISO(withTime(addDays(startOfDay(new Date()), d), kind === 'due' ? s.db.settings.defaultDueTime : s.db.settings.defaultDeferTime));

  const projectItems = useMemo<PickerItem[]>(
    () => [
      { id: null, label: 'Inbox', icon: 'file-tray-outline' },
      ...Object.values(index.db.projects)
        .filter((p) => p.status === 'active' || p.status === 'onHold')
        .map((p) => ({ id: p.id, label: p.title || 'Untitled Project', sublabel: folderPath(index, p.folderId), icon: 'folder-outline' as const }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ],
    [index],
  );
  const tagItems = (onlyPresent: boolean): PickerItem[] =>
    Object.values(index.db.tags)
      .filter((tag) => (onlyPresent ? tasks.some((x) => x.tagIds.includes(tag.id)) : tag.status !== 'dropped'))
      .map((tag) => ({ id: tag.id, label: tagPath(index, tag.id), icon: 'pricetag-outline' as const }))
      .sort((a, b) => a.label.localeCompare(b.label));

  const run = (fn: (db: ReturnType<typeof useStore.getState>['db']) => ReturnType<typeof useStore.getState>['db'], message?: string, cleared = false) => {
    s.commit(fn);
    if (message) s.notify(message);
    after({ cleared });
  };

  const items: { icon: IconName; text: string; color?: string; onPress: () => void; hidden?: boolean }[] = [
    {
      icon: allDone ? 'ellipse-outline' : 'checkmark-circle-outline',
      text: allDone ? 'Mark incomplete' : 'Complete',
      onPress: () => run((db) => ops.toggleCompleteMany(db, ids), allDone ? undefined : `Completed ${what}`),
    },
    { icon: allFlagged ? 'flag' : 'flag-outline', text: allFlagged ? 'Unflag' : 'Flag', color: t.flag, onPress: () => run((db) => ops.toggleFlagMany(db, ids)) },
    { icon: 'calendar-outline', text: 'Due today', onPress: () => run((db) => ops.updateMany(db, ids, { dueDate: day(0, 'due') })) },
    { icon: 'calendar-outline', text: 'Due tomorrow', onPress: () => run((db) => ops.updateMany(db, ids, { dueDate: day(1, 'due') })) },
    { icon: 'calendar-clear-outline', text: 'Clear due date', onPress: () => run((db) => ops.updateMany(db, ids, { dueDate: null })) },
    { icon: 'time-outline', text: 'Defer until tomorrow', onPress: () => run((db) => ops.updateMany(db, ids, { deferDate: day(1, 'defer') })) },
    { icon: 'time-outline', text: 'Defer one week', onPress: () => run((db) => ops.updateMany(db, ids, { deferDate: day(7, 'defer') })) },
    { icon: 'play-outline', text: 'Clear defer date', onPress: () => run((db) => ops.updateMany(db, ids, { deferDate: null })) },
    { icon: 'folder-open-outline', text: 'Move to project…', onPress: () => setPicker('move') },
    { icon: 'pricetag-outline', text: 'Add tag…', onPress: () => setPicker('addTag') },
    { icon: 'pricetags-outline', text: 'Remove tag…', onPress: () => setPicker('removeTag'), hidden: !tasks.some((x) => x.tagIds.length) },
    {
      icon: 'close-circle-outline',
      text: allDropped ? 'Undrop' : 'Drop',
      onPress: () => run((db) => ops.setDroppedMany(db, ids, !allDropped), allDropped ? undefined : `Dropped ${what}`),
    },
    {
      icon: 'open-outline',
      text: 'Open details',
      hidden: n !== 1,
      onPress: () => {
        s.clearSelection();
        openTask(ids[0], wide);
      },
    },
    {
      icon: 'trash-outline',
      text: 'Delete',
      color: t.overdue,
      onPress: () => {
        s.commit((db) => ops.deleteMany(db, ids));
        s.notify(`Deleted ${what}`);
        s.clearSelection();
        s.select(null);
        after({ cleared: true });
      },
    },
  ];

  return (
    <View>
      {items
        .filter((x) => !x.hidden)
        .map((it) => (
          <HoverPressable key={it.text} onPress={it.onPress} style={styles.item} hoverStyle={{ backgroundColor: t.hover }} accessibilityRole="button" accessibilityLabel={it.text}>
            <Icon name={it.icon} size={20} color={it.color ?? t.textSecondary} />
            <Text style={{ color: it.color === t.overdue ? t.overdue : t.text, fontSize: font.body }}>{it.text}</Text>
          </HoverPressable>
        ))}
      <PickerModal
        visible={picker === 'move'}
        title={`Move ${what} to`}
        items={projectItems}
        onPick={(pid) => {
          const name = pid ? index.db.projects[pid]?.title || 'Untitled Project' : 'Inbox';
          run((db) => ops.moveMany(db, ids, pid), `Moved ${what} to ${name}`);
        }}
        createNoun="project"
        createIn={folderChoices(index)}
        onCreate={(title, folderId) =>
          run((db) => {
            const [next, pid] = ops.createProject(db, { title, folderId });
            return ops.moveMany(next, ids, pid);
          }, `Moved ${what} to new project ${title}`)
        }
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === 'addTag'}
        title={`Add a tag to ${what}`}
        items={tagItems(false)}
        onPick={(tid) => tid && run((db) => ops.addTagMany(db, ids, tid))}
        createNoun="tag"
        onCreate={(title) =>
          run((db) => {
            const [next, tid] = ops.ensureTag(db, title);
            return ops.addTagMany(next, ids, tid);
          })
        }
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === 'removeTag'}
        title={`Remove a tag from ${what}`}
        items={tagItems(true)}
        onPick={(tid) => tid && run((db) => ops.removeTagMany(db, ids, tid))}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

/** Right-hand pane content when several actions are selected (desktop). */
export function BatchInspector({ ids }: { ids: ID[] }) {
  const t = useTheme();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80 }}>
      <View style={styles.batchHeader}>
        <Text style={[styles.kicker, { color: t.textTertiary }]}>SELECTION</Text>
        <IconButton name="close" label="Clear selection" onPress={() => useStore.getState().clearSelection()} />
      </View>
      <Text style={[styles.batchTitle, { color: t.text }]}>{ids.length} actions selected</Text>
      <Text style={{ color: t.textTertiary, fontSize: font.small, marginBottom: space.md }}>
        Ctrl/⌘-click to add or remove, Shift-click for a range, Esc to clear.
      </Text>
      <BatchActions ids={ids} after={() => {}} />
    </ScrollView>
  );
}

/**
 * Bottom bar while selecting on a phone (or with several actions selected
 * and the inspector hidden): count, quick actions and a "More" sheet.
 */
export function SelectionBar() {
  const t = useTheme();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const selecting = useStore((s) => s.selecting);
  const selectedIds = useStore((s) => s.selectedIds);
  const inspectorOpen = useStore((s) => s.inspectorOpen);
  const tasks = useStore((s) => s.db.tasks);
  const ids = useMemo(() => selectedIds.filter((id) => tasks[id]), [selectedIds, tasks]);
  const [more, setMore] = useState(false);
  const visible = selecting || (selectedIds.length > 1 && (!wide || !inspectorOpen));
  const s = useStore.getState();

  // Android back leaves selection mode instead of navigating away.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      useStore.getState().clearSelection();
      return true;
    });
    return () => sub.remove();
  }, [visible]);

  if (!visible) return null;
  const n = ids.length;
  const after = ({ cleared }: { cleared?: boolean }) => {
    setMore(false);
    if (!cleared && selecting) s.clearSelection();
  };
  const quick = (icon: IconName, text: string, onPress: () => void, color?: string, label = text) => (
    <Pressable key={text} onPress={onPress} disabled={n === 0} style={[styles.quick, n === 0 && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={label} android_ripple={{ color: 'rgba(127,127,127,0.25)', borderless: true }}>
      <Icon name={icon} size={22} color={color ?? t.text} />
      <Text style={{ color: t.textSecondary, fontSize: font.tiny }}>{text}</Text>
    </Pressable>
  );
  const allDone = n > 0 && ids.every((id) => tasks[id].completedAt);
  const allFlagged = n > 0 && ids.every((id) => tasks[id].flagged);
  const what = label(n, tasks[ids[0]]?.title ?? '');

  return (
    <>
      <View style={[styles.bar, { backgroundColor: t.surface, borderTopColor: t.border, paddingBottom: insets.bottom + 6 }]}>
        <View style={styles.barTop}>
          <IconButton name="close" label="Clear selection" onPress={() => s.clearSelection()} />
          <Text style={[styles.count, { color: t.text }]} accessibilityLiveRegion="polite">
            {n === 0 ? 'Tap actions to select' : `${n} selected`}
          </Text>
          <Pressable onPress={() => s.selectAllVisible()} accessibilityRole="button" hitSlop={8}>
            <Text style={{ color: t.accent, fontWeight: '600', fontSize: font.small }}>Select all</Text>
          </Pressable>
        </View>
        <View style={styles.quickRow}>
          {quick(allDone ? 'ellipse-outline' : 'checkmark-circle-outline', allDone ? 'Undo done' : 'Complete', () => {
            s.commit((db) => ops.toggleCompleteMany(db, ids));
            if (!allDone) s.notify(`Completed ${what}`);
            after({});
          })}
          {quick(allFlagged ? 'flag' : 'flag-outline', allFlagged ? 'Unflag' : 'Flag', () => {
            s.commit((db) => ops.toggleFlagMany(db, ids));
            after({});
          }, t.flag)}
          {quick('calendar-outline', 'Due today', () => {
            const due = toISO(withTime(startOfDay(new Date()), s.db.settings.defaultDueTime));
            s.commit((db) => ops.updateMany(db, ids, { dueDate: due }));
            after({});
          })}
          {quick('ellipsis-horizontal', 'More', () => setMore(true), undefined, 'More actions')}
        </View>
      </View>
      <Modal visible={more} transparent animationType="slide" onRequestClose={() => setMore(false)} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={styles.backdrop} onPress={() => setMore(false)} accessibilityLabel="Close menu">
          <Pressable style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border, paddingBottom: insets.bottom + space.md }]} onPress={() => {}}>
            <View style={[styles.handle, { backgroundColor: t.border }]} />
            <Text style={[styles.sheetTitle, { color: t.text }]} numberOfLines={2}>
              {n === 1 ? tasks[ids[0]]?.title || 'Untitled' : `${n} actions`}
            </Text>
            <ScrollView>
              <BatchActions ids={ids} after={after} />
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** The "⋯" menu on a row: the same actions as multi-select, for the actions in `menuTaskIds`. */
export function ActionMenu() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const ids = useStore((s) => s.menuTaskIds);
  const tasks = useStore((s) => s.db.tasks);
  // Keep showing the last content while the sheet animates closed (e.g. after Delete).
  const [last, setLast] = useState<ID[] | null>(ids);
  if (ids && ids !== last) setLast(ids);
  const shown = (ids ?? last ?? []).filter((id) => tasks[id] || !ids);
  const close = () => useStore.getState().setUI({ menuTaskIds: null });
  const title = shown.length === 1 ? tasks[shown[0]]?.title || 'Untitled' : `${shown.length} actions`;
  return (
    <Modal visible={!!ids} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close menu">
        <Pressable style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border, paddingBottom: insets.bottom + space.md }]} onPress={() => {}}>
          <View style={[styles.handle, { backgroundColor: t.border }]} />
          <Text style={[styles.sheetTitle, { color: t.text }]} numberOfLines={2}>
            {title}
          </Text>
          <ScrollView>
            <BatchActions ids={shown} after={close} />
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Leave selection when navigating to another screen. */
export function useClearSelectionOnNavigate(pathname: string) {
  useEffect(() => {
    const st = useStore.getState();
    if (st.selectedIds.length || st.selecting) st.clearSelection();
  }, [pathname]);
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: 13, borderRadius: radius.sm },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 4,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -2 },
  },
  barTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingRight: space.lg },
  count: { flex: 1, fontSize: font.body, fontWeight: '700' },
  quickRow: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 2 },
  quick: { alignItems: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: space.md, minWidth: 64 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    paddingTop: space.sm,
    maxHeight: '85%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: space.sm },
  sheetTitle: { fontSize: font.heading, fontWeight: '700', paddingHorizontal: space.lg, paddingBottom: space.sm },
  batchHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  kicker: { fontSize: font.tiny, fontWeight: '700', letterSpacing: 0.6 },
  batchTitle: { fontSize: font.heading + 1, fontWeight: '700', marginBottom: 4 },
});
