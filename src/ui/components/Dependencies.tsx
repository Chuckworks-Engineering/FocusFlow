import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { dependentCandidates, dependentsOf, prerequisiteCandidates, prerequisitesOf } from '../../domain/dependencies';
import * as ops from '../../domain/ops';
import type { Index } from '../../domain/status';
import type { ID, Task } from '../../domain/types';
import { useFullIndex, useStore } from '../../store/useStore';
import { openTask } from '../nav';
import { Chip, FieldLabel, HoverPressable, Icon, IconButton, useIsWide } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { PickerModal, type PickerItem } from './Fields';

const where = (index: Index, t: Task) => {
  const p = t.projectId ? index.db.projects[t.projectId] : undefined;
  return p ? p.title || 'Untitled Project' : 'Inbox';
};

const toItems = (index: Index, tasks: Task[]): PickerItem[] =>
  tasks
    .map((t) => ({ id: t.id, label: t.title || 'Untitled', sublabel: where(index, t), icon: 'ellipse-outline' as const }))
    .sort((a, b) => a.label.localeCompare(b.label));

/**
 * An action's prerequisites ("Waits for") and the actions waiting for it ("Needed for").
 * Both lists are stored on the waiting action (`Task.waitsFor`), so adding one here shows up on
 * the other action too.
 */
export function DependenciesField({ taskId }: { taskId: ID }) {
  const index = useFullIndex();
  const [picking, setPicking] = useState<'prerequisite' | 'dependent' | null>(null);
  const task = index.db.tasks[taskId];
  if (!task) return null;
  const commit = useStore.getState().commit;
  const prerequisites = prerequisitesOf(index.db, task);
  const dependents = dependentsOf(index.db, taskId);
  const items =
    picking === 'prerequisite'
      ? toItems(index, prerequisiteCandidates(index, taskId))
      : picking === 'dependent'
        ? toItems(index, dependentCandidates(index, taskId))
        : [];

  return (
    <View style={styles.field}>
      <FieldLabel>Waits for</FieldLabel>
      {prerequisites.map((p) => (
        <LinkRow
          key={p.id}
          task={p}
          index={index}
          removeLabel={`Remove “${p.title || 'Untitled'}” from what this waits for`}
          onRemove={() => commit((db) => ops.removePrerequisite(db, taskId, p.id))}
        />
      ))}
      <View style={styles.chips}>
        <Chip label="Add prerequisite" icon="git-commit-outline" onPress={() => setPicking('prerequisite')} />
      </View>

      <View style={{ height: space.md }} />
      <FieldLabel>Needed for</FieldLabel>
      {dependents.map((d) => (
        <LinkRow
          key={d.id}
          task={d}
          index={index}
          removeLabel={`Stop “${d.title || 'Untitled'}” waiting for this`}
          onRemove={() => commit((db) => ops.removePrerequisite(db, d.id, taskId))}
        />
      ))}
      <View style={styles.chips}>
        <Chip label="Add action that needs this" icon="git-commit-outline" onPress={() => setPicking('dependent')} />
      </View>

      <PickerModal
        visible={picking !== null}
        title={picking === 'prerequisite' ? 'Waits for…' : 'Needed for…'}
        items={items}
        onClose={() => setPicking(null)}
        onPick={(id) => {
          if (id) commit((db) => (picking === 'prerequisite' ? ops.addPrerequisite(db, taskId, id) : ops.addPrerequisite(db, id, taskId)));
          setPicking(null);
        }}
      />
    </View>
  );
}

function LinkRow({ task, index, removeLabel, onRemove }: { task: Task; index: Index; removeLabel: string; onRemove: () => void }) {
  const t = useTheme();
  const wide = useIsWide();
  const s = index.status(task.id);
  const done = !s.remaining;
  const state = task.completedAt ? 'completed' : task.droppedAt ? 'dropped' : !s.remaining ? 'done' : s.available ? 'available' : 'not available yet';
  return (
    <View style={[styles.row, { borderColor: t.border, backgroundColor: t.surface }]}>
      <Icon name={task.completedAt ? 'checkmark-circle' : done ? 'close-circle-outline' : 'ellipse-outline'} color={done ? t.textTertiary : t.textSecondary} />
      <HoverPressable
        style={{ flex: 1, minWidth: 0, paddingVertical: 6 }}
        hoverStyle={{ opacity: 0.7 }}
        onPress={() => openTask(task.id, wide)}
        accessibilityRole="button"
        accessibilityLabel={`Open “${task.title || 'Untitled'}”, ${state}`}
      >
        <Text style={{ color: done ? t.textTertiary : t.text, fontSize: font.body, textDecorationLine: task.completedAt ? 'line-through' : 'none' }} numberOfLines={1}>
          {task.title || 'Untitled'}
        </Text>
        <Text style={{ color: t.textTertiary, fontSize: font.small }} numberOfLines={1}>
          {where(index, task)}
        </Text>
      </HoverPressable>
      <IconButton name="close" label={removeLabel} onPress={onRemove} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    paddingLeft: 10,
    marginBottom: 6,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
