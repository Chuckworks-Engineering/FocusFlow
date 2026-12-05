import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  AVAILABILITY_LABEL,
  DATE_FIELD_LABEL,
  DATE_RANGE_LABEL,
  defaultRule,
  describeRule,
  emptyGroup,
  GROUP_BY_LABEL,
  perspectiveTasks,
  SORT_BY_LABEL,
  STATUS_LABEL,
} from '../../domain/customPerspectives';
import * as ops from '../../domain/ops';
import { folderPath, tagPath } from '../../domain/perspectives';
import type {
  ID,
  Perspective,
  PerspectiveAvailability,
  PerspectiveGroupBy,
  PerspectiveRule,
  PerspectiveSortBy,
  RuleDateField,
  RuleDateRange,
  RuleGroup,
  RuleStatus,
} from '../../domain/types';
import { useFullIndex, useIndex, useStore } from '../../store/useStore';
import { confirm } from '../confirm';
import { DEFAULT_PERSPECTIVE_ICON, PERSPECTIVE_COLORS, PERSPECTIVE_ICONS, perspectiveIcon } from '../perspectiveStyle';
import { Button, Chip, FieldLabel, Icon, IconButton, type IconName, noOutline, Segmented} from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { PickerField, type PickerItem, PickerModal } from './Fields';

type Draft = Pick<Perspective, 'title' | 'icon' | 'color' | 'availability' | 'filter' | 'groupBy' | 'sortBy'>;

const NEW_DRAFT: Draft = {
  title: '',
  icon: DEFAULT_PERSPECTIVE_ICON,
  color: PERSPECTIVE_COLORS[0],
  availability: 'available',
  filter: emptyGroup('all'),
  groupBy: 'project',
  sortBy: 'due',
};

const RULE_KINDS: { id: PerspectiveRule['kind']; label: string; sublabel: string; icon: IconName }[] = [
  { id: 'status', label: 'Status', sublabel: 'Flagged, overdue, in the Inbox, blocked…', icon: 'flag-outline' },
  { id: 'tags', label: 'Tags', sublabel: 'Tagged with any or all of some tags', icon: 'pricetag-outline' },
  { id: 'containers', label: 'Projects & folders', sublabel: 'In particular projects or folders', icon: 'folder-outline' },
  { id: 'date', label: 'Date', sublabel: 'Due, defer, completed, added or modified', icon: 'calendar-outline' },
  { id: 'estimate', label: 'Estimated duration', sublabel: 'At most / at least N minutes', icon: 'hourglass-outline' },
  { id: 'text', label: 'Text', sublabel: 'Title or note contains…', icon: 'text-outline' },
  { id: 'group', label: 'Group of conditions', sublabel: 'Nested All / Any / None', icon: 'git-merge-outline' },
];

const MATCH_OPTIONS = [
  { value: 'all' as const, label: 'All' },
  { value: 'any' as const, label: 'Any' },
  { value: 'none' as const, label: 'None' },
];

const toItems = <K extends string>(labels: Record<K, string>): PickerItem[] =>
  (Object.keys(labels) as K[]).map((k) => ({ id: k, label: labels[k] }));

function NumberInput({ value, onChange, width = 64 }: { value: number; onChange: (n: number) => void; width?: number }) {
  const t = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      value={draft ?? String(value)}
      onChangeText={setDraft}
      onBlur={() => {
        const n = Math.max(0, Math.min(9999, Math.floor(Number(draft ?? value) || 0)));
        setDraft(null);
        if (n !== value) onChange(n);
      }}
      keyboardType="number-pad"
      style={[styles.input, { width, textAlign: 'center', color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
    />
  );
}

// ------------------------------------------------------------------ rules

function RuleBody({ rule, onChange, depth }: { rule: PerspectiveRule; onChange: (r: PerspectiveRule) => void; depth: number }) {
  const t = useTheme();
  const index = useFullIndex();
  switch (rule.kind) {
    case 'group':
      return <GroupEditor group={rule} onChange={onChange} depth={depth + 1} />;
    case 'status':
      return (
        <PickerField
          label="Status"
          title="Status"
          items={toItems(STATUS_LABEL)}
          selectedId={rule.status}
          valueLabel={STATUS_LABEL[rule.status]}
          onPick={(v) => v && onChange({ ...rule, status: v as RuleStatus })}
        />
      );
    case 'tags': {
      const tags = Object.values(index.db.tags)
        .map((x) => ({ id: x.id, path: tagPath(index, x.id) }))
        .sort((a, b) => a.path.localeCompare(b.path));
      const toggle = (id: ID) => onChange({ ...rule, tagIds: rule.tagIds.includes(id) ? rule.tagIds.filter((x) => x !== id) : [...rule.tagIds, id] });
      return (
        <View style={{ gap: space.sm }}>
          <View style={styles.row}>
            <Text style={[styles.small, { color: t.textSecondary }]}>Tagged with</Text>
            <Segmented
              options={[
                { value: 'any', label: 'any of' },
                { value: 'all', label: 'all of' },
              ]}
              value={rule.match}
              onChange={(match) => onChange({ ...rule, match })}
            />
          </View>
          <View style={styles.chips}>
            {tags.length === 0 && <Text style={[styles.small, { color: t.textTertiary }]}>No tags yet.</Text>}
            {tags.map((x) => (
              <Chip key={x.id} label={x.path} active={rule.tagIds.includes(x.id)} color={t.perspective.tags} onPress={() => toggle(x.id)} />
            ))}
          </View>
          <Text style={[styles.hint, { color: t.textTertiary }]}>Sub-tags are included.</Text>
        </View>
      );
    }
    case 'containers': {
      const folders = Object.values(index.db.folders)
        .map((f) => ({ id: f.id, label: folderPath(index, f.id) ?? f.title }))
        .sort((a, b) => a.label.localeCompare(b.label));
      const projects = Object.values(index.db.projects)
        .filter((p) => p.status === 'active' || p.status === 'onHold' || rule.projectIds.includes(p.id))
        .sort((a, b) => a.title.localeCompare(b.title));
      const toggle = (key: 'projectIds' | 'folderIds', id: ID) =>
        onChange({ ...rule, [key]: rule[key].includes(id) ? rule[key].filter((x) => x !== id) : [...rule[key], id] });
      return (
        <View style={{ gap: space.sm }}>
          {folders.length > 0 && <FieldLabel>Folders (include everything inside)</FieldLabel>}
          <View style={styles.chips}>
            {folders.map((f) => (
              <Chip key={f.id} icon="folder-outline" label={f.label} active={rule.folderIds.includes(f.id)} color={t.perspective.projects} onPress={() => toggle('folderIds', f.id)} />
            ))}
          </View>
          <FieldLabel>Projects</FieldLabel>
          <View style={styles.chips}>
            {projects.length === 0 && <Text style={[styles.small, { color: t.textTertiary }]}>No projects yet.</Text>}
            {projects.map((p) => (
              <Chip key={p.id} label={p.title || 'Untitled Project'} active={rule.projectIds.includes(p.id)} color={t.perspective.projects} onPress={() => toggle('projectIds', p.id)} />
            ))}
          </View>
        </View>
      );
    }
    case 'date':
      return (
        <View style={{ gap: space.sm }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <PickerField
                label="Date"
                title="Which date"
                items={toItems(DATE_FIELD_LABEL)}
                selectedId={rule.field}
                valueLabel={DATE_FIELD_LABEL[rule.field]}
                onPick={(v) => v && onChange({ ...rule, field: v as RuleDateField })}
              />
            </View>
            <View style={{ flex: 1.4 }}>
              <PickerField
                label="Is"
                title="When"
                items={toItems(DATE_RANGE_LABEL)}
                selectedId={rule.range}
                valueLabel={DATE_RANGE_LABEL[rule.range]}
                onPick={(v) => v && onChange({ ...rule, range: v as RuleDateRange })}
              />
            </View>
          </View>
          {(rule.range === 'next' || rule.range === 'last') && (
            <View style={[styles.row, { marginTop: -space.sm }]}>
              <NumberInput value={rule.days} onChange={(days) => onChange({ ...rule, days })} />
              <Text style={[styles.small, { color: t.textSecondary }]}>days{rule.range === 'next' ? ' (from today)' : ''}</Text>
            </View>
          )}
          {(rule.field === 'due' || rule.field === 'defer') && (
            <Text style={[styles.hint, { color: t.textTertiary }]}>Uses dates inherited from projects and parent actions.</Text>
          )}
        </View>
      );
    case 'estimate':
      return (
        <View style={styles.row}>
          <Text style={[styles.small, { color: t.textSecondary }]}>Estimate</Text>
          <Segmented
            options={[
              { value: 'atMost', label: 'at most' },
              { value: 'atLeast', label: 'at least' },
            ]}
            value={rule.op}
            onChange={(op) => onChange({ ...rule, op })}
          />
          <NumberInput value={rule.minutes} onChange={(minutes) => onChange({ ...rule, minutes })} />
          <Text style={[styles.small, { color: t.textSecondary }]}>min</Text>
        </View>
      );
    case 'text':
      return (
        <TextInput
          value={rule.text}
          onChangeText={(text) => onChange({ ...rule, text })}
          placeholder="Title or note contains…"
          placeholderTextColor={t.textTertiary}
          style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
        />
      );
  }
}

function GroupEditor({ group, onChange, depth }: { group: RuleGroup; onChange: (g: RuleGroup) => void; depth: number }) {
  const t = useTheme();
  const index = useFullIndex();
  const [adding, setAdding] = useState(false);
  const setRule = (i: number, r: PerspectiveRule) => onChange({ ...group, rules: group.rules.map((x, j) => (j === i ? r : x)) });
  const removeRule = (i: number) => onChange({ ...group, rules: group.rules.filter((_, j) => j !== i) });
  const kinds = depth >= 3 ? RULE_KINDS.filter((k) => k.id !== 'group') : RULE_KINDS;
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.row}>
        <Text style={[styles.small, { color: t.textSecondary }]}>Match</Text>
        <Segmented options={MATCH_OPTIONS} value={group.match} onChange={(match) => onChange({ ...group, match })} />
        <Text style={[styles.small, { color: t.textSecondary }]}>of these</Text>
      </View>
      {group.rules.map((r, i) => (
        <View key={i} style={[styles.rule, { borderColor: t.border, backgroundColor: depth % 2 ? t.surfaceAlt : t.surface }]}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Text style={[styles.ruleTitle, { color: t.text }]} numberOfLines={2}>
              {r.kind === 'group' ? 'Group' : describeRule(index, r)}
            </Text>
            <IconButton name="close" label="Remove condition" size={16} onPress={() => removeRule(i)} />
          </View>
          <RuleBody rule={r} onChange={(nr) => setRule(i, nr)} depth={depth} />
        </View>
      ))}
      <Pressable onPress={() => setAdding(true)} style={styles.addRule} accessibilityRole="button" accessibilityLabel="Add condition">
        <Icon name="add-circle-outline" size={18} color={t.accent} />
        <Text style={{ color: t.accent, fontWeight: '600', fontSize: font.small }}>Add condition</Text>
      </Pressable>
      <PickerModal
        visible={adding}
        title="Add condition"
        items={kinds.map((k) => ({ id: k.id, label: k.label, sublabel: k.sublabel, icon: k.icon }))}
        onPick={(kind) => kind && onChange({ ...group, rules: [...group.rules, defaultRule(kind as PerspectiveRule['kind'])] })}
        onClose={() => setAdding(false)}
      />
    </View>
  );
}

// ------------------------------------------------------------------ editor

export function PerspectiveEditor({ perspectiveId }: { perspectiveId: ID | null }) {
  const t = useTheme();
  const index = useIndex();
  const existing = perspectiveId ? index.db.perspectives[perspectiveId] : undefined;
  const [draft, setDraft] = useState<Draft>(() =>
    existing
      ? {
          title: existing.title,
          icon: existing.icon,
          color: existing.color,
          availability: existing.availability,
          filter: existing.filter,
          groupBy: existing.groupBy,
          sortBy: existing.sortBy,
        }
      : NEW_DRAFT,
  );
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const count = useMemo(() => perspectiveTasks(index, draft).length, [index, draft]);
  const s = useStore.getState();

  if (perspectiveId && !existing) {
    return <Text style={{ color: t.textSecondary, padding: space.lg }}>This perspective no longer exists.</Text>;
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/inbox'));
  const save = () => {
    const title = draft.title.trim() || 'Untitled Perspective';
    if (existing) {
      s.commit((db) => ops.updatePerspective(db, existing.id, { ...draft, title }));
      close();
    } else {
      let id = '';
      s.commit((db) => {
        const [next, newId] = ops.createPerspective(db, { ...draft, title });
        id = newId;
        return next;
      });
      router.replace({ pathname: '/perspective/[id]', params: { id } });
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={[styles.preview, { backgroundColor: `${draft.color}14`, borderColor: `${draft.color}55` }]}>
        {perspectiveIcon(draft.icon) && <Icon name={perspectiveIcon(draft.icon)!} size={22} color={draft.color} />}
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontWeight: '700', fontSize: font.body }}>
            {count} matching action{count === 1 ? '' : 's'}
          </Text>
          <Text style={{ color: t.textSecondary, fontSize: font.small }} numberOfLines={3}>
            {AVAILABILITY_LABEL[draft.availability]} · {draft.filter.rules.length ? describeRule(index, draft.filter) : 'No conditions'}
          </Text>
        </View>
      </View>

      <View style={styles.field}>
        <FieldLabel>Name</FieldLabel>
        <TextInput
          value={draft.title}
          onChangeText={(title) => set({ title })}
          placeholder="e.g. Quick Wins"
          placeholderTextColor={t.textTertiary}
          autoFocus={!existing}
          style={[styles.input, styles.title, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, noOutline]}
        />
      </View>

      <View style={styles.field}>
        <FieldLabel>Icon</FieldLabel>
        <View style={styles.chips}>
          <Pressable
            onPress={() => set({ icon: '' })}
            accessibilityRole="button"
            accessibilityLabel="No icon"
            accessibilityState={{ selected: !draft.icon }}
            style={[styles.swatch, styles.noIcon, { borderColor: !draft.icon ? draft.color : t.border, backgroundColor: !draft.icon ? `${draft.color}1F` : t.surface }]}
          >
            <Text style={{ color: !draft.icon ? draft.color : t.textSecondary, fontSize: font.small, fontWeight: '600' }}>None</Text>
          </Pressable>
          {PERSPECTIVE_ICONS.map((name) => (
            <Pressable
              key={name}
              onPress={() => set({ icon: name })}
              accessibilityLabel={`Icon ${name}`}
              accessibilityState={{ selected: draft.icon === name }}
              style={[styles.swatch, { borderColor: draft.icon === name ? draft.color : t.border, backgroundColor: draft.icon === name ? `${draft.color}1F` : t.surface }]}
            >
              <Icon name={name} size={18} color={draft.icon === name ? draft.color : t.textSecondary} />
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <FieldLabel>Colour</FieldLabel>
        <View style={styles.chips}>
          {PERSPECTIVE_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => set({ color: c })}
              accessibilityLabel={`Colour ${c}`}
              accessibilityState={{ selected: draft.color === c }}
              style={[styles.color, { backgroundColor: c, borderColor: draft.color === c ? t.text : 'transparent' }]}
            />
          ))}
        </View>
      </View>

      <PickerField
        label="Show"
        title="Which actions"
        items={(Object.keys(AVAILABILITY_LABEL) as PerspectiveAvailability[]).map((k) => ({ id: k, label: `${AVAILABILITY_LABEL[k]} actions` }))}
        selectedId={draft.availability}
        valueLabel={`${AVAILABILITY_LABEL[draft.availability]} actions`}
        onPick={(v) => v && set({ availability: v as PerspectiveAvailability })}
      />

      <View style={[styles.field, styles.rulesBox, { borderColor: t.border }]}>
        <FieldLabel>Conditions</FieldLabel>
        <GroupEditor group={draft.filter} onChange={(filter) => set({ filter })} depth={0} />
      </View>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <PickerField
            label="Group by"
            title="Group by"
            items={toItems(GROUP_BY_LABEL)}
            selectedId={draft.groupBy}
            valueLabel={GROUP_BY_LABEL[draft.groupBy]}
            onPick={(v) => v && set({ groupBy: v as PerspectiveGroupBy })}
          />
        </View>
        <View style={{ flex: 1 }}>
          <PickerField
            label="Sort by"
            title="Sort by"
            items={toItems(SORT_BY_LABEL)}
            selectedId={draft.sortBy}
            valueLabel={SORT_BY_LABEL[draft.sortBy]}
            onPick={(v) => v && set({ sortBy: v as PerspectiveSortBy })}
          />
        </View>
      </View>

      <View style={[styles.buttons, { marginTop: space.md }]}>
        <Button title={existing ? 'Save' : 'Create perspective'} kind="primary" icon="checkmark" onPress={save} />
        <Button title="Cancel" onPress={close} />
      </View>

      {existing && (
        <View style={[styles.buttons, { marginTop: space.xl }]}>
          <Button title="Move up" icon="arrow-up" onPress={() => s.commit((db) => ops.shiftPerspective(db, existing.id, -1))} />
          <Button title="Move down" icon="arrow-down" onPress={() => s.commit((db) => ops.shiftPerspective(db, existing.id, 1))} />
          <Button
            title="Duplicate"
            icon="copy-outline"
            onPress={() => {
              let id = '';
              s.commit((db) => {
                const [next, newId] = ops.duplicatePerspective(db, existing.id);
                id = newId;
                return next;
              });
              router.replace({ pathname: '/perspective-edit/[id]', params: { id } });
            }}
          />
          <Button
            title="Delete"
            kind="danger"
            icon="trash-outline"
            onPress={async () => {
              if (!(await confirm('Delete perspective?', `“${existing.title}” will be removed. Your actions are not affected.`, 'Delete', true))) return;
              s.commit((db) => ops.deletePerspective(db, existing.id));
              s.notify(`Deleted perspective “${existing.title}”`);
              router.replace('/inbox');
            }}
          />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, paddingBottom: 120, maxWidth: 760, gap: space.sm },
  field: { marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, fontSize: font.body },
  title: { fontSize: font.heading, fontWeight: '600' },
  small: { fontSize: font.small },
  hint: { fontSize: font.small - 1 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, marginBottom: space.md },
  swatch: { width: 38, height: 38, borderRadius: radius.sm, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  noIcon: { width: 'auto', paddingHorizontal: space.sm },
  color: { width: 30, height: 30, borderRadius: 15, borderWidth: 2.5 },
  rulesBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md },
  rule: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: space.sm },
  ruleTitle: { fontSize: font.small, fontWeight: '600', flex: 1 },
  addRule: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, alignSelf: 'flex-start' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
