/**
 * The bar shown while several projects are selected on the Projects screen: put them on hold,
 * resume, complete, mark reviewed or move them to a folder, each as one undo step.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ops from '../../domain/ops';
import { folderChoices } from '../../domain/perspectives';
import type { ID } from '../../domain/types';
import { useFullIndex, useStore } from '../../store/useStore';
import { Icon, IconButton, type IconName } from '../primitives';
import { font, space, useTheme } from '../theme';
import { PickerModal } from './Fields';

export function ProjectSelectionBar({ ids, onDone, onSelectAll }: { ids: ID[]; onDone: () => void; onSelectAll: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const index = useFullIndex();
  const [moving, setMoving] = useState(false);
  const n = ids.length;
  const what = n === 1 ? `“${index.db.projects[ids[0]]?.title || 'Untitled Project'}”` : `${n} projects`;
  const run = (fn: (db: ReturnType<typeof useStore.getState>['db']) => ReturnType<typeof useStore.getState>['db'], message: string) => {
    if (!n) return;
    const s = useStore.getState();
    s.commit(fn);
    s.notify(message);
    onDone();
  };
  const actions: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'pause-circle-outline', label: 'On Hold', onPress: () => run((db) => ops.setProjectsStatus(db, ids, 'onHold'), `Put ${what} on hold`) },
    { icon: 'play-circle-outline', label: 'Resume', onPress: () => run((db) => ops.setProjectsStatus(db, ids, 'active'), `Resumed ${what}`) },
    { icon: 'checkmark-done-outline', label: 'Complete', onPress: () => run((db) => ops.setProjectsStatus(db, ids, 'completed'), `Completed ${what}`) },
    { icon: 'cafe-outline', label: 'Reviewed', onPress: () => run((db) => ops.markReviewedMany(db, ids), `Marked ${what} reviewed`) },
    { icon: 'folder-open-outline', label: 'Move…', onPress: () => n && setMoving(true) },
  ];
  return (
    <View style={[styles.bar, { backgroundColor: t.surface, borderTopColor: t.border, paddingBottom: Math.max(insets.bottom, space.sm) }]}>
      <View style={styles.top}>
        <IconButton name="close" label="Done selecting" onPress={onDone} />
        <Text style={[styles.count, { color: t.text }]}>{n === 0 ? 'Select projects' : n === 1 ? '1 project' : `${n} projects`}</Text>
        <Pressable onPress={onSelectAll} hitSlop={8} accessibilityRole="button" accessibilityLabel="Select all projects">
          <Text style={{ color: t.accent, fontSize: font.small, fontWeight: '600' }}>Select all</Text>
        </Pressable>
      </View>
      <View style={styles.actions}>
        {actions.map((a) => (
          <Pressable
            key={a.label}
            onPress={a.onPress}
            disabled={!n}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            style={[styles.action, !n && { opacity: 0.4 }]}
          >
            <Icon name={a.icon} size={22} color={t.textSecondary} />
            <Text style={{ color: t.textSecondary, fontSize: font.tiny }}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      <PickerModal
        visible={moving}
        title={`Move ${what} to`}
        items={[{ id: null, label: 'Top level (no folder)', icon: 'albums-outline' }, ...folderChoices(index).map((f) => ({ id: f.id, label: f.label, icon: 'folder-outline' as const }))]}
        onPick={(folderId) => {
          const name = folderId ? folderChoices(index).find((f) => f.id === folderId)?.label ?? 'folder' : 'the top level';
          run((db) => ops.moveProjectsToFolder(db, ids, folderId), `Moved ${what} to ${name}`);
        }}
        onClose={() => setMoving(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingRight: space.lg },
  count: { flex: 1, fontSize: font.body, fontWeight: '700' },
  actions: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 2 },
  action: { alignItems: 'center', gap: 2, paddingVertical: 6, paddingHorizontal: space.sm, minWidth: 60 },
});
