import { router, usePathname } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { formatRelative, fromISO } from '../../domain/dates';
import * as ops from '../../domain/ops';
import { folderChoices, folderPath, tagPath } from '../../domain/perspectives';
import { actionPlaces } from '../../domain/places';
import { parseEstimate } from '../../domain/quickEntry';
import type { Index } from '../../domain/status';
import type { ID, ProjectStatus, ProjectType, Task } from '../../domain/types';
import { useFullIndex, useStore } from '../../store/useStore';
import { Button, Chip, Divider, FieldLabel, Icon, IconButton, noOutline, Segmented, useIsWide } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { PlaceField } from './PlaceField';
import { CommitInput, DateField, PickerField, type PickerItem, RepeatField } from './Fields';
import { PROJECT_TYPE_ICON, PROJECT_TYPE_LABEL } from './Rows';
import { BatchInspector, useSelectionTargets } from './Selection';
import { deleteProjectAsk } from '../projectActions';
import { lastChange } from '../../domain/sync/replica';
import { AttachmentsField } from './Attachments';
import { DependenciesField } from './Dependencies';

function useCommit() {
  return useStore.getState().commit;
}

function projectItems(index: Index): PickerItem[] {
  const items: PickerItem[] = [{ id: null, label: 'Inbox', icon: 'file-tray-outline' }];
  for (const p of Object.values(index.db.projects)) {
    if (p.status === 'completed' || p.status === 'dropped') continue;
    items.push({
      id: p.id,
      label: p.title || 'Untitled Project',
      sublabel: folderPath(index, p.folderId),
      icon: PROJECT_TYPE_ICON[p.type],
    });
  }
  return items.sort((a, b) => (a.id === null ? -1 : b.id === null ? 1 : a.label.localeCompare(b.label)));
}

export function TagsField({ tagIds, onChange }: { tagIds: ID[]; onChange: (ids: ID[]) => void }) {
  const t = useTheme();
  const index = useFullIndex();
  const [newTag, setNewTag] = useState('');
  const tags = Object.values(index.db.tags)
    .filter((tag) => tag.status !== 'dropped' || tagIds.includes(tag.id))
    .map((tag) => ({ tag, path: tagPath(index, tag.id) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const toggle = (id: ID) => onChange(tagIds.includes(id) ? tagIds.filter((x) => x !== id) : [...tagIds, id]);
  const add = () => {
    const title = newTag.trim();
    if (!title) return;
    let id = '';
    useStore.getState().commit((db) => {
      const [next, tid] = ops.ensureTag(db, title);
      id = tid;
      return next;
    });
    if (!tagIds.includes(id)) onChange([...tagIds, id]);
    setNewTag('');
  };
  return (
    <View style={styles.field}>
      <FieldLabel>Tags</FieldLabel>
      <View style={styles.chips}>
        {tags.map(({ tag, path }) => (
          <Chip
            key={tag.id}
            label={path}
            active={tagIds.includes(tag.id)}
            color={t.perspective.tags}
            icon={tag.status === 'onHold' ? 'pause' : undefined}
            onPress={() => toggle(tag.id)}
          />
        ))}
        <TextInput
          value={newTag}
          onChangeText={setNewTag}
          onSubmitEditing={add}
          onBlur={add}
          placeholder="+ New tag"
          placeholderTextColor={t.textTertiary}
          style={[styles.newTag, { color: t.text, borderColor: t.border }, noOutline]}
        />
      </View>
    </View>
  );
}

function SwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <View style={[styles.switchRow]}>
      <Text style={{ color: t.text, fontSize: font.body, flex: 1 }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.accent, false: t.border }} />
    </View>
  );
}

function EstimateField({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const t = useTheme();
  const shown = value ? `${value}m` : '';
  return (
    <View style={styles.field}>
      <FieldLabel>Estimated duration</FieldLabel>
      <CommitInput
        value={shown}
        placeholder="e.g. 15m, 1h30m"
        onCommit={(s) => onChange(s.trim() ? parseEstimate(s) : null)}
      />
      {value !== null && value >= 60 && (
        <Text style={{ color: t.textTertiary, fontSize: font.small, marginTop: 4 }}>
          {Math.floor(value / 60)}h {value % 60}m
        </Text>
      )}
    </View>
  );
}

function Timestamps({
  item,
  record,
}: {
  item: { createdAt: string; modifiedAt: string; completedAt: string | null; droppedAt: string | null };
  /** Which record this is, to say which device changed it last (with more than one device). */
  record?: { collection: 'tasks' | 'projects'; id: ID };
}) {
  const t = useTheme();
  const now = new Date();
  const sync = useStore((s) => s.sync);
  const devices = useStore((s) => s.db.devices);
  const line = (label: string, v: string | null) =>
    v ? (
      <Text style={{ color: t.textTertiary, fontSize: font.small - 1 }}>
        {label} {formatRelative(new Date(v), now)}
      </Text>
    ) : null;
  // "Changed on Pixel 8 · Today 9:41 AM": only worth saying once more than one device edits this data.
  const last = record && sync && Object.keys(devices ?? {}).length > 1 ? lastChange(sync, record.collection, record.id) : null;
  const deviceName = last ? devices[last.device]?.name || 'another device' : null;
  const mine = last?.device === sync?.deviceId;
  return (
    <View style={{ gap: 2, marginTop: space.md }}>
      {line('Added', item.createdAt)}
      {last ? (
        <Text style={{ color: t.textTertiary, fontSize: font.small - 1 }}>
          Changed on {deviceName}
          {mine ? ' (this device)' : ''} · {formatRelative(last.at, now)}
        </Text>
      ) : (
        line('Modified', item.modifiedAt)
      )}
      {line('Completed', item.completedAt)}
      {line('Dropped', item.droppedAt)}
    </View>
  );
}

// ------------------------------------------------------------------ task

/** "Waiting for “Get a quote”" (+ how many more). */
function waitingText(index: Index, ids: ID[]): string {
  const first = index.db.tasks[ids[0]];
  const name = `“${first?.title || 'Untitled'}”`;
  return ids.length > 1 ? `Waiting for ${name} and ${ids.length - 1} more` : `Waiting for ${name}`;
}

export function TaskInspector({ taskId, onClose }: { taskId: ID; onClose?: () => void }) {
  const t = useTheme();
  const index = useFullIndex();
  const commit = useCommit();
  const wide = useIsWide();
  const task = index.db.tasks[taskId] as Task | undefined;
  const items = useMemo(() => projectItems(index), [index]);
  if (!task) return <EmptyInspector />;
  const status = index.status(taskId);
  const hasChildren = (index.childrenOfTask.get(taskId)?.length ?? 0) > 0;
  const update = (patch: Partial<Task>) => commit((db) => ops.updateTask(db, taskId, patch));
  const project = task.projectId ? index.db.projects[task.projectId] : undefined;
  const parent = task.parentId ? index.db.tasks[task.parentId] : undefined;

  const inheritedDue = !task.dueDate && status.effectiveDue ? formatRelative(status.effectiveDue) : null;
  const inheritedDefer = !task.deferDate && status.effectiveDefer ? formatRelative(status.effectiveDefer) : null;
  const statusText = status.completed
    ? 'Completed'
    : status.dropped
      ? 'Dropped'
      : !status.remaining
        ? 'Inactive (container done or dropped)'
        : status.blockReason === 'deferred'
          ? 'Deferred'
          : status.blockReason === 'waiting'
            ? waitingText(index, status.waitingFor)
          : status.blockReason === 'sequential'
            ? 'Blocked by an earlier action (sequential)'
            : status.blockReason === 'onHold'
              ? 'On hold'
              : status.blockReason === 'parent'
                ? 'Blocked by its parent'
                : status.isGroup
                  ? 'Action group'
                  : status.overdue
                    ? 'Overdue'
                    : status.dueSoon
                      ? 'Due soon'
                      : 'Available';

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.headerRow}>
        <Text style={[styles.kicker, { color: t.textTertiary }]}>ACTION · {statusText.toUpperCase()}</Text>
        {onClose && <IconButton name="close" label="Close inspector" onPress={onClose} />}
      </View>
      <CommitInput key={`title-${taskId}`} large multiline submitOnEnter value={task.title} placeholder="Untitled action" onCommit={(title) => update({ title: title.replace(/\n/g, ' ') })} />
      <View style={[styles.chips, { marginTop: space.md, marginBottom: space.lg }]}>
        <Chip
          label={task.completedAt ? 'Completed' : 'Complete'}
          icon="checkmark-circle-outline"
          active={!!task.completedAt}
          onPress={() => commit((db) => ops.toggleTaskComplete(db, taskId))}
        />
        <Chip label="Flagged" icon={task.flagged ? 'flag' : 'flag-outline'} color={t.flag} active={task.flagged} onPress={() => update({ flagged: !task.flagged })} />
        <Chip
          label={task.droppedAt ? 'Dropped' : 'Drop'}
          icon="close-circle-outline"
          active={!!task.droppedAt}
          color={t.textSecondary}
          onPress={() => commit((db) => ops.setTaskDropped(db, taskId, !task.droppedAt))}
        />
      </View>

      <PickerField
        label="Project"
        title="Move to project"
        items={items}
        selectedId={task.projectId}
        valueLabel={project ? project.title || 'Untitled Project' : 'Inbox'}
        valueIcon={project ? 'folder-outline' : 'file-tray-outline'}
        onPick={(pid) => commit((db) => ops.moveTask(db, taskId, { projectId: pid, parentId: null }))}
        createNoun="project"
        createIn={folderChoices(index)}
        onCreate={(title, folderId) =>
          commit((db) => {
            const [next, pid] = ops.createProject(db, { title, folderId });
            return ops.moveTask(next, taskId, { projectId: pid, parentId: null });
          })
        }
      />
      {parent && (
        <Text style={[styles.inherit, { color: t.textTertiary }]}>
          Inside “{parent.title || 'Untitled'}”
        </Text>
      )}
      <TagsField tagIds={task.tagIds} onChange={(tagIds) => commit((db) => ops.setTaskTags(db, taskId, tagIds))} />
      <PlaceField
        value={task.place}
        inherited={task.place ? [] : actionPlaces(index.db, task)}
        tagTitle={(id) => index.db.tags[id]?.title ?? ''}
        onChange={(place) => update({ place })}
      />
      <DateField label="Defer until" kind="defer" value={task.deferDate} inheritedHint={inheritedDefer} onChange={(deferDate) => update({ deferDate })} />
      <DateField label="Due" kind="due" value={task.dueDate} inheritedHint={inheritedDue} onChange={(dueDate) => update({ dueDate })} />
      <RepeatField value={task.repeat} onChange={(repeat) => update({ repeat })} />
      <EstimateField value={task.estimatedMinutes} onChange={(estimatedMinutes) => update({ estimatedMinutes })} />
      <DependenciesField taskId={taskId} />

      {hasChildren && (
        <View style={styles.field}>
          <FieldLabel>Action group</FieldLabel>
          <Segmented
            options={[
              { value: 'parallel', label: 'Parallel' },
              { value: 'sequential', label: 'Sequential' },
            ]}
            value={task.childOrdering}
            onChange={(childOrdering) => update({ childOrdering })}
          />
          <SwitchRow label="Complete with last action" value={task.completeWithLastAction} onChange={(v) => update({ completeWithLastAction: v })} />
        </View>
      )}

      <View style={styles.field}>
        <FieldLabel>Note</FieldLabel>
        <CommitInput key={`note-${taskId}`} multiline value={task.note} placeholder="Add a note" onCommit={(note) => update({ note })} />
      </View>

      <View style={styles.field}>
        <AttachmentsField ownerKind="task" ownerId={taskId} />
      </View>

      <View style={styles.field}>
        <FieldLabel>Arrange</FieldLabel>
        <View style={styles.chips}>
          <Chip label="Move up" icon="arrow-up" onPress={() => commit((db) => ops.shiftTask(db, taskId, -1))} />
          <Chip label="Move down" icon="arrow-down" onPress={() => commit((db) => ops.shiftTask(db, taskId, 1))} />
          <Chip label="Indent" icon="arrow-forward" onPress={() => commit((db) => ops.indentTask(db, taskId))} />
          <Chip label="Outdent" icon="arrow-back" onPress={() => commit((db) => ops.outdentTask(db, taskId))} />
          <Chip
            label="Add sub-action"
            icon="add"
            onPress={() => {
              useStore.getState().addTask({ parentId: taskId }, true);
              if (!wide) router.back();
            }}
          />
        </View>
      </View>

      <Divider />
      <Timestamps item={task} record={{ collection: 'tasks', id: taskId }} />
      <View style={{ marginTop: space.lg, alignSelf: 'flex-start' }}>
        <Button
          title="Delete action"
          kind="danger"
          icon="trash-outline"
          onPress={() => {
            commit((db) => ops.deleteTask(db, taskId));
            useStore.getState().select(null);
            useStore.getState().notify(`Deleted “${task.title || 'Untitled'}”`);
            if (!wide && router.canGoBack()) router.back();
          }}
        />
      </View>
    </ScrollView>
  );
}

// ------------------------------------------------------------------ project

const STATUS_OPTIONS: { value: ProjectStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'onHold', label: 'On Hold' },
  { value: 'completed', label: 'Completed' },
  { value: 'dropped', label: 'Dropped' },
];

const TYPE_OPTIONS: { value: ProjectType; label: string }[] = (['parallel', 'sequential', 'singleActions'] as ProjectType[]).map((v) => ({
  value: v,
  label: PROJECT_TYPE_LABEL[v],
}));

export function ProjectInspector({ projectId, onClose }: { projectId: ID; onClose?: () => void }) {
  const t = useTheme();
  const path = usePathname();
  const index = useFullIndex();
  const commit = useCommit();
  const p = index.db.projects[projectId];
  const folderItems = useMemo<PickerItem[]>(
    () => [
      { id: null, label: 'No folder (top level)', icon: 'albums-outline' },
      ...Object.values(index.db.folders)
        .filter((f) => f.status === 'active')
        .map((f) => ({ id: f.id, label: folderPath(index, f.id) ?? f.title, icon: 'folder-outline' as const })),
    ],
    [index],
  );
  const [interval, setInterval_] = useState<string | null>(null);
  if (!p) return <EmptyInspector />;
  const info = index.projectInfo(projectId);
  const update = (patch: Parameters<typeof ops.updateProject>[2]) => commit((db) => ops.updateProject(db, projectId, patch));
  const nextReview = fromISO(p.nextReviewAt);
  const lastReview = fromISO(p.lastReviewedAt);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.headerRow}>
        <Text style={[styles.kicker, { color: t.textTertiary }]}>
          PROJECT · {info.remainingCount} REMAINING · {info.availableCount} AVAILABLE
        </Text>
        {onClose && <IconButton name="close" label="Close inspector" onPress={onClose} />}
      </View>
      <CommitInput key={`ptitle-${projectId}`} large multiline submitOnEnter value={p.title} placeholder="Untitled project" onCommit={(title) => update({ title: title.replace(/\n/g, ' ') })} />
      <View style={[styles.chips, { marginTop: space.md, marginBottom: space.lg }]}>
        <Chip label="Flagged" icon={p.flagged ? 'flag' : 'flag-outline'} color={t.flag} active={p.flagged} onPress={() => update({ flagged: !p.flagged })} />
      </View>
      <View style={styles.field}>
        <FieldLabel>Status</FieldLabel>
        <Segmented options={STATUS_OPTIONS} value={p.status} onChange={(status) => update({ status })} />
      </View>
      <View style={styles.field}>
        <FieldLabel>Type</FieldLabel>
        <Segmented options={TYPE_OPTIONS} value={p.type} onChange={(type) => update({ type })} />
        {p.type !== 'singleActions' && (
          <View style={{ marginTop: space.sm }}>
            <SwitchRow label="Complete with last action" value={p.completeWithLastAction} onChange={(v) => update({ completeWithLastAction: v })} />
          </View>
        )}
      </View>
      <PickerField
        label="Folder"
        title="Move to folder"
        items={folderItems}
        selectedId={p.folderId}
        valueLabel={p.folderId ? folderPath(index, p.folderId) ?? 'Folder' : 'No folder'}
        valueIcon="folder-outline"
        onPick={(folderId) => update({ folderId })}
      />
      <TagsField tagIds={p.tagIds} onChange={(tagIds) => commit((db) => ops.setProjectTags(db, projectId, tagIds))} />
      <DateField label="Defer until" kind="defer" value={p.deferDate} onChange={(deferDate) => update({ deferDate })} />
      <DateField label="Due" kind="due" value={p.dueDate} onChange={(dueDate) => update({ dueDate })} />

      <View style={[styles.field, styles.reviewBox, { borderColor: t.border, backgroundColor: t.surfaceAlt }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: space.sm }}>
          <Icon name="cafe" size={16} color={t.perspective.review} />
          <Text style={{ color: t.text, fontWeight: '600', fontSize: font.body }}>Review</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text style={{ color: t.textSecondary, fontSize: font.small }}>Every</Text>
          <TextInput
            value={interval ?? String(p.reviewIntervalDays)}
            onChangeText={setInterval_}
            keyboardType="number-pad"
            onBlur={() => {
              const n = Math.max(1, Math.min(3650, Math.floor(Number(interval) || p.reviewIntervalDays)));
              setInterval_(null);
              if (n !== p.reviewIntervalDays) update({ reviewIntervalDays: n });
            }}
            style={[styles.smallInput, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
          />
          <Text style={{ color: t.textSecondary, fontSize: font.small }}>days</Text>
        </View>
        <Text style={{ color: t.textTertiary, fontSize: font.small, marginTop: space.sm }}>
          Last reviewed: {lastReview ? formatRelative(lastReview, new Date(), false) : 'never'}
          {'\n'}Next review: {nextReview ? formatRelative(nextReview, new Date(), false) : 'now'}
        </Text>
        <View style={{ marginTop: space.sm, alignSelf: 'flex-start' }}>
          <Button title="Mark Reviewed" kind="primary" icon="checkmark" onPress={() => commit((db) => ops.markReviewed(db, projectId))} />
        </View>
      </View>

      <View style={styles.field}>
        <FieldLabel>Note</FieldLabel>
        <CommitInput key={`pnote-${projectId}`} multiline value={p.note} placeholder="Add a note" onCommit={(note) => update({ note })} />
      </View>
      <View style={styles.field}>
        <AttachmentsField ownerKind="project" ownerId={projectId} />
      </View>
      <Divider />
      <Timestamps item={p} record={{ collection: 'projects', id: projectId }} />
      <View style={{ marginTop: space.lg, alignSelf: 'flex-start' }}>
        <Button
          title="Delete project and its actions"
          kind="danger"
          icon="trash-outline"
          onPress={() => void deleteProjectAsk(projectId, { openPath: path })}
        />
      </View>
    </ScrollView>
  );
}

export function EmptyInspector() {
  const t = useTheme();
  return (
    <View style={styles.emptyWrap}>
      <Icon name="information-circle-outline" size={36} color={t.border} />
      <Text style={{ color: t.textTertiary, fontSize: font.small, textAlign: 'center', marginTop: space.sm }}>
        Select an action or project to see its details.
      </Text>
    </View>
  );
}

/** The right-hand pane on wide screens. */
export function InspectorPane() {
  const t = useTheme();
  const taskId = useStore((s) => s.selectedTaskId);
  const projectId = useStore((s) => s.selectedProjectId);
  const batch = useSelectionTargets();
  const close = () => useStore.getState().setUI({ inspectorOpen: false });
  return (
    <View style={[styles.pane, { backgroundColor: t.sidebar, borderLeftColor: t.border }]}>
      {batch.length > 1 ? (
        <BatchInspector ids={batch} />
      ) : taskId ? (
        <TaskInspector key={taskId} taskId={taskId} onClose={close} />
      ) : projectId ? (
        <ProjectInspector key={projectId} projectId={projectId} onClose={close} />
      ) : (
        <EmptyInspector />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { width: 340, borderLeftWidth: StyleSheet.hairlineWidth },
  content: { padding: space.lg, paddingBottom: 80 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm, minHeight: 32 },
  kicker: { fontSize: font.tiny, fontWeight: '700', letterSpacing: 0.6, flex: 1 },
  field: { marginBottom: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  newTag: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, fontSize: font.small, minWidth: 90 },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.sm },
  inherit: { fontSize: font.small, marginTop: -space.sm, marginBottom: space.lg },
  reviewBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
  smallInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4, width: 56, textAlign: 'center', fontSize: font.body },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
});
