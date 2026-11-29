import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { focusDatabase } from '../domain/focus';
import * as ops from '../domain/ops';
import { folderChoices, folderPath } from '../domain/perspectives';
import { hasSomedayTag } from '../domain/someday';
import { buildIndex } from '../domain/status';
import type { ID, Task } from '../domain/types';
import { useFullIndex, useStore } from '../store/useStore';
import { CommitInput, DateField, PickerModal, type PickerItem } from '../ui/components/Fields';
import { TagsField } from '../ui/components/Inspector';
import { Screen } from '../ui/components/Screen';
import { Button, Chip, Icon } from '../ui/primitives';
import { font, space, useTheme } from '../ui/theme';

/** Inbox actions to process, in Inbox order (respecting Focus, like the Inbox itself). */
function inboxQueue(): ID[] {
  const { db, focus } = useStore.getState();
  const index = buildIndex(focusDatabase(db, focus));
  return index.inboxRoots.filter((t) => index.status(t.id).remaining).map((t) => t.id);
}

/**
 * Process the Inbox one item at a time: decide where each action belongs.
 * Moving it to a project, completing or deleting it moves on automatically;
 * tags, dates and the flag can be set first; "Keep in Inbox" skips it.
 */
export default function ProcessInbox() {
  const t = useTheme();
  const index = useFullIndex();
  const [queue] = useState<ID[]>(inboxQueue);
  const [skipped, setSkipped] = useState<ID[]>([]);
  const [moving, setMoving] = useState(false);
  const s = useStore.getState();

  const stillInInbox = (id: ID) => {
    const task = index.db.tasks[id];
    return !!task && !task.projectId && !task.parentId && !hasSomedayTag(index.db.tags, task) && index.status(id).remaining;
  };
  const pending = queue.filter((id) => stillInInbox(id) && !skipped.includes(id));
  const current: Task | undefined = pending.length ? index.db.tasks[pending[0]] : undefined;
  const done = queue.length - pending.length;

  const projects = useMemo<PickerItem[]>(
    () =>
      Object.values(index.db.projects)
        .filter((p) => p.status === 'active' || p.status === 'onHold')
        .map((p) => ({ id: p.id, label: p.title || 'Untitled Project', sublabel: folderPath(index, p.folderId), icon: 'folder-outline' as const }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [index],
  );

  if (!current) {
    return (
      <Screen title="Process Inbox" icon="list" color={t.perspective.inbox} fab={false}>
        <View style={styles.doneWrap}>
          <Icon name="checkmark-done-circle-outline" size={56} color={t.perspective.review} />
          <Text style={[styles.doneTitle, { color: t.text }]}>{queue.length ? 'All sorted' : 'Nothing to process'}</Text>
          <Text style={{ color: t.textSecondary, fontSize: font.body, textAlign: 'center' }}>
            {skipped.length ? `${skipped.length} kept in the Inbox for later.` : 'Your Inbox is clear.'}
          </Text>
          <Button title="Back to Inbox" kind="primary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/inbox'))} />
        </View>
      </Screen>
    );
  }

  const id = current.id;
  const title = current.title || 'Untitled';
  return (
    <Screen title="Process Inbox" icon="list" color={t.perspective.inbox} subtitle={`${done + 1} of ${queue.length}`} fab={false}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.progress, { backgroundColor: t.border }]}>
          <View style={[styles.progressFill, { backgroundColor: t.perspective.inbox, width: `${Math.round((done / Math.max(1, queue.length)) * 100)}%` }]} />
        </View>
        <View>
          <CommitInput key={`title-${id}`} large multiline value={current.title} placeholder="Untitled action" onCommit={(v) => s.commit((db) => ops.updateTask(db, id, { title: v.replace(/\n/g, ' ') }))} />
          {!!current.note && <Text style={[styles.note, { color: t.textSecondary }]}>{current.note}</Text>}
        </View>

        <Text style={[styles.question, { color: t.text }]}>Where does it belong?</Text>
        <View style={styles.row}>
          <Button title="Move to project…" kind="primary" icon="folder-open-outline" onPress={() => setMoving(true)} />
          <Button
            title="It's done"
            icon="checkmark-circle-outline"
            onPress={() => {
              s.commit((db) => ops.completeTask(db, id));
              s.notify(`Completed “${title}”`);
            }}
          />
          <Button
            title="Delete"
            kind="danger"
            icon="trash-outline"
            onPress={() => {
              s.commit((db) => ops.deleteTask(db, id));
              s.notify(`Deleted “${title}”`);
            }}
          />
        </View>

        <Text style={[styles.question, { color: t.text }]}>Add details (optional)</Text>
        <View style={[styles.row, { marginBottom: space.md }]}>
          <Chip label="Flagged" icon={current.flagged ? 'flag' : 'flag-outline'} color={t.flag} active={current.flagged} onPress={() => s.commit((db) => ops.updateTask(db, id, { flagged: !current.flagged }))} />
        </View>
        <TagsField key={`tags-${id}`} tagIds={current.tagIds} onChange={(tagIds) => s.commit((db) => ops.updateTask(db, id, { tagIds }))} />
        <DateField key={`defer-${id}`} label="Defer until" kind="defer" value={current.deferDate} onChange={(deferDate) => s.commit((db) => ops.updateTask(db, id, { deferDate }))} />
        <DateField key={`due-${id}`} label="Due" kind="due" value={current.dueDate} onChange={(dueDate) => s.commit((db) => ops.updateTask(db, id, { dueDate }))} />

        <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.md }]}>
          <Button title="Keep in Inbox" icon="play-skip-forward-outline" onPress={() => setSkipped((xs) => [...xs, id])} />
          <Button title="Stop" onPress={() => (router.canGoBack() ? router.back() : router.replace('/inbox'))} />
        </View>
      </ScrollView>
      <PickerModal
        visible={moving}
        title={`Move “${title}” to`}
        items={projects}
        onPick={(pid) => {
          if (!pid) return;
          s.commit((db) => ops.moveTask(db, id, { projectId: pid, parentId: null }));
          s.notify(`Moved “${title}” to ${index.db.projects[pid]?.title || 'project'}`);
        }}
        createNoun="project"
        createIn={folderChoices(index)}
        onCreate={(name, folderId) => {
          s.commit((db) => {
            const [next, pid] = ops.createProject(db, { title: name, folderId });
            return ops.moveTask(next, id, { projectId: pid, parentId: null });
          });
          s.notify(`Moved “${title}” to new project ${name}`);
        }}
        onClose={() => setMoving(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, paddingBottom: 120, maxWidth: 720, gap: space.sm },
  progress: { height: 4, borderRadius: 2, overflow: 'hidden', marginBottom: space.sm },
  progressFill: { height: 4 },
  note: { fontSize: font.small, marginTop: space.sm, lineHeight: 19 },
  question: { fontSize: font.heading, fontWeight: '700', marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  doneWrap: { alignItems: 'center', gap: space.md, padding: space.xl, marginTop: space.xl },
  doneTitle: { fontSize: font.title, fontWeight: '700' },
});
