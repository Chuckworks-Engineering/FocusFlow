import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDays, startOfDay, toISO, withTime } from '../../domain/dates';
import * as ops from '../../domain/ops';
import { folderPath } from '../../domain/perspectives';
import { useFullIndex, useStore } from '../../store/useStore';
import { openTask } from '../nav';
import { HoverPressable, Icon, type IconName, useIsWide } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { PickerModal, type PickerItem } from './Fields';

/**
 * Long-press menu for an action: the quick operations people reach for on a
 * phone without opening the full inspector.
 */
export function TaskActionSheet() {
  const t = useTheme();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  const index = useFullIndex();
  const taskId = useStore((s) => s.actionSheetTaskId);
  const [moving, setMoving] = useState<string | null>(null);
  const liveTask = taskId ? index.db.tasks[taskId] : undefined;
  // Keep rendering the last task while the sheet animates closed (e.g. after Delete).
  const [lastTask, setLastTask] = useState(liveTask);
  if (liveTask && liveTask !== lastTask) setLastTask(liveTask);
  const task = liveTask ?? lastTask;
  const moveId = moving ?? taskId;
  const projects = useMemo<PickerItem[]>(
    () => [
      { id: null, label: 'Inbox', icon: 'file-tray-outline' },
      ...Object.values(index.db.projects)
        .filter((p) => p.status === 'active' || p.status === 'onHold')
        .map((p) => ({ id: p.id, label: p.title || 'Untitled Project', sublabel: folderPath(index, p.folderId), icon: 'folder-outline' as const }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ],
    [index],
  );

  const s = useStore.getState();
  const close = () => s.setUI({ actionSheetTaskId: null });
  const day = (n: number, kind: 'due' | 'defer') =>
    toISO(withTime(addDays(startOfDay(new Date()), n), kind === 'due' ? s.db.settings.defaultDueTime : s.db.settings.defaultDeferTime));
  const title = task?.title || 'Untitled';

  const items: { icon: IconName; label: string; color?: string; run: () => void }[] = task
    ? [
        {
          icon: task.completedAt ? 'ellipse-outline' : 'checkmark-circle-outline',
          label: task.completedAt ? 'Mark incomplete' : 'Complete',
          run: () => {
            s.commit((db) => ops.toggleTaskComplete(db, task.id));
            if (!task.completedAt) s.notify(`Completed “${title}”`);
          },
        },
        {
          icon: task.flagged ? 'flag' : 'flag-outline',
          label: task.flagged ? 'Unflag' : 'Flag',
          color: t.flag,
          run: () => s.commit((db) => ops.updateTask(db, task.id, { flagged: !task.flagged })),
        },
        { icon: 'calendar-outline', label: 'Due today', run: () => s.commit((db) => ops.updateTask(db, task.id, { dueDate: day(0, 'due') })) },
        { icon: 'calendar-outline', label: 'Due tomorrow', run: () => s.commit((db) => ops.updateTask(db, task.id, { dueDate: day(1, 'due') })) },
        { icon: 'time-outline', label: 'Defer until tomorrow', run: () => s.commit((db) => ops.updateTask(db, task.id, { deferDate: day(1, 'defer') })) },
        { icon: 'time-outline', label: 'Defer one week', run: () => s.commit((db) => ops.updateTask(db, task.id, { deferDate: day(7, 'defer') })) },
        { icon: 'folder-open-outline', label: 'Move to project…', run: () => setMoving(task.id) },
        { icon: 'open-outline', label: 'Open details', run: () => openTask(task.id, wide) },
        {
          icon: 'trash-outline',
          label: 'Delete',
          color: t.overdue,
          run: () => {
            s.commit((db) => ops.deleteTask(db, task.id));
            s.select(null);
            s.notify(`Deleted “${title}”`);
          },
        },
      ]
    : [];

  return (
    <>
      <Modal visible={!!liveTask && !moving} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close menu">
          <Pressable
            style={[styles.sheet, { backgroundColor: t.surface, paddingBottom: insets.bottom + space.md, borderColor: t.border }]}
            onPress={() => {}}
          >
            <View style={[styles.handle, { backgroundColor: t.border }]} />
            <Text numberOfLines={2} style={[styles.title, { color: t.text }]}>
              {title}
            </Text>
            <ScrollView>
              {items.map((it) => (
                <HoverPressable
                  key={it.label}
                  onPress={() => {
                    if (it.label !== 'Move to project…') close();
                    it.run();
                  }}
                  style={styles.item}
                  hoverStyle={{ backgroundColor: t.hover }}
                  accessibilityRole="button"
                >
                  <Icon name={it.icon} size={20} color={it.color ?? t.textSecondary} />
                  <Text style={{ color: it.color === t.overdue ? t.overdue : t.text, fontSize: font.body }}>{it.label}</Text>
                </HoverPressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
      <PickerModal
        visible={!!moving}
        title="Move to project"
        items={projects}
        selectedId={moveId ? index.db.tasks[moveId]?.projectId ?? null : null}
        onPick={(pid) => moveId && s.commit((db) => ops.moveTask(db, moveId, { projectId: pid, parentId: null }))}
        onClose={() => {
          setMoving(null);
          close();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    paddingTop: space.sm,
    maxHeight: '80%',
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: space.sm },
  title: { fontSize: font.heading, fontWeight: '700', paddingHorizontal: space.lg, paddingBottom: space.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingHorizontal: space.lg, paddingVertical: 14 },
});
