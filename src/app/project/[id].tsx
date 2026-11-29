import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ops from '../../domain/ops';
import { folderPath, OUTLINE_SORTS, projectSections, reviewProjects } from '../../domain/perspectives';
import { focusDatabase, projectInFocus } from '../../domain/focus';
import { buildIndex } from '../../domain/status';
import { useActiveFocus, useFilter, useFullIndex, useSort, useStore } from '../../store/useStore';
import { Outline } from '../../ui/components/Outline';
import { PROJECT_TYPE_ICON, PROJECT_TYPE_LABEL } from '../../ui/components/Rows';
import { MenuButton } from '../../ui/components/MenuButton';
import { Screen } from '../../ui/components/Screen';
import { Button, Icon, IconButton, noOutline, useIsWide } from '../../ui/primitives';
import { openProjectInfo } from '../../ui/nav';
import { deleteProjectAsk } from '../../ui/projectActions';
import { toggleOnHoldAction } from '../../ui/projectQuickActions';
import { font, radius, space, useTheme } from '../../ui/theme';

export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const wide = useIsWide();
  // Full index: a project opened directly (e.g. from a reminder) works even outside the current focus.
  const index = useFullIndex();
  const focus = useActiveFocus();
  const filter = useFilter('projects');
  const collapsed = useStore((s) => s.collapsed);
  const sort = useSort('projects', 'manual');
  const [query, setQuery] = useState('');
  const p = index.db.projects[id];
  const sections = useMemo(
    () => (p ? projectSections(index, p.id, filter, new Set(Object.keys(collapsed)), sort, query) : []),
    [index, p, filter, collapsed, sort, query],
  );
  const projectId = p?.id;
  useEffect(() => {
    // Show the project in the inspector when nothing else is selected.
    const s = useStore.getState();
    if (wide && projectId && !s.selectedTaskId) s.selectProject(projectId);
  }, [wide, projectId]);

  if (!p) {
    return (
      <Screen title="Project not found">
        <Text style={{ color: t.textSecondary, padding: space.lg }}>This project may have been deleted.</Text>
      </Screen>
    );
  }
  const info = index.projectInfo(p.id);
  const focusedOnThis = !!focus && focus.folderIds.length === 0 && focus.projectIds.length === 1 && focus.projectIds[0] === p.id;
  const outsideFocus = !!focus && !projectInFocus(index.db, p.id, focus);
  const subtitle = [
    folderPath(index, p.folderId),
    PROJECT_TYPE_LABEL[p.type],
    p.status === 'onHold' ? 'On Hold' : p.status === 'completed' ? 'Completed' : p.status === 'dropped' ? 'Dropped' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const markReviewedAndNext = () => {
    const s = useStore.getState();
    s.commit((db) => ops.markReviewed(db, p.id));
    const st = useStore.getState();
    const next = reviewProjects(buildIndex(focusDatabase(st.db, st.focus))).find((x) => x.id !== p.id);
    if (next) router.replace({ pathname: '/project/[id]', params: { id: next.id } });
    else router.replace('/review');
  };

  return (
    <Screen
      title={p.title || 'Untitled Project'}
      onRename={(title) => useStore.getState().commit((db) => ops.updateProject(db, p.id, { title }))}
      renameLabel="Project name"
      icon={PROJECT_TYPE_ICON[p.type]}
      color={info.overdue ? t.overdue : t.perspective.projects}
      subtitle={subtitle}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('projects', f)}
      sort={sort}
      sortOptions={OUTLINE_SORTS}
      onSort={(x) => useStore.getState().setSort('projects', x)}
      help="project"
      actions={
        <>
          <IconButton name="add" label="New action" color={t.accent} onPress={() => useStore.getState().addTask({ projectId: p.id })} />
          <MenuButton
            label="Project actions"
            items={[
              {
                label: focusedOnThis ? 'Leave focus on this project' : 'Focus on this project',
                icon: focusedOnThis ? 'scan' : 'scan-outline',
                onPress: () =>
                  useStore.getState().setFocus(focusedOnThis ? null : { projectIds: [p.id], folderIds: [], includeInbox: focus?.includeInbox ?? true }),
              },
              { label: 'Project info', icon: 'information-circle-outline', onPress: () => openProjectInfo(p.id, wide) },
              { label: 'Mark reviewed', icon: 'checkmark-circle-outline', onPress: () => useStore.getState().commit((db) => ops.markReviewed(db, p.id)) },
              ...(p.status === 'active' || p.status === 'onHold'
                ? [
                    {
                      label: p.status === 'onHold' ? 'Resume project' : 'Put on hold',
                      icon: p.status === 'onHold' ? ('play-circle-outline' as const) : ('pause-circle-outline' as const),
                      onPress: () => toggleOnHoldAction(p.id),
                    },
                  ]
                : []),
              { label: 'Delete project…', icon: 'trash-outline', destructive: true, onPress: () => void deleteProjectAsk(p.id, { openPath: `/project/${p.id}` }) },
            ]}
          />
        </>
      }
    >
      <View style={styles.tools}>
        <Pressable
          onPress={() => openProjectInfo(p.id, wide)}
          style={[styles.pill, { borderColor: t.border, backgroundColor: t.surface }]}
          accessibilityRole="button"
          accessibilityLabel={`${info.remainingCount} remaining, ${info.availableCount} available. Project details`}
        >
          <Text style={{ color: t.text, fontSize: font.small, fontWeight: '600' }}>
            {info.remainingCount} remaining · {info.availableCount} available
          </Text>
          <Text style={{ color: t.textTertiary, fontSize: font.small }}>Details</Text>
          <Icon name="chevron-forward" size={14} color={t.textTertiary} />
        </Pressable>
        <View style={[styles.filter, { borderColor: t.border, backgroundColor: t.surface }]}>
          <Icon name="search" size={15} color={t.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filter actions…"
            placeholderTextColor={t.textTertiary}
            accessibilityLabel="Filter actions in this project"
            style={[styles.filterInput, { color: t.text }, noOutline]}
          />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear filter">
              <Icon name="close-circle" size={16} color={t.textTertiary} />
            </Pressable>
          )}
        </View>
      </View>
      {outsideFocus && (
        <View style={[styles.banner, { backgroundColor: t.surfaceAlt, borderColor: t.border }]}>
          <Text style={{ color: t.textSecondary, flex: 1, fontSize: font.small }}>This project is outside your current focus.</Text>
          <Button title="Focus on it" icon="scan-outline" onPress={() => useStore.getState().setFocus({ projectIds: [p.id], folderIds: [], includeInbox: focus?.includeInbox ?? true })} />
        </View>
      )}
      {info.reviewDue && (
        <View style={[styles.banner, { backgroundColor: `${t.perspective.review}18`, borderColor: `${t.perspective.review}55` }]}>
          <Text style={{ color: t.text, flex: 1, fontSize: font.small }}>
            This project is due for review. Is everything here still relevant, and is there a clear next action?
          </Text>
          <Button title="Mark Reviewed" kind="primary" icon="checkmark" onPress={markReviewedAndNext} />
        </View>
      )}
      {!!p.note && <Text style={[styles.note, { color: t.textSecondary }]}>{p.note}</Text>}
      <Outline
        index={index}
        sections={sections}
        add={{ projectId: p.id }}
        reorder={sort === 'manual' && !query.trim() ? { projectId: p.id } : undefined}
        empty={
          query.trim()
            ? { icon: 'search-outline', title: 'No matching actions', message: 'Nothing in this project matches the filter.' }
            : { icon: 'list-outline', title: 'No actions', message: 'Add the next physical, visible action that moves this project forward.' }
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    flexWrap: 'wrap',
  },
  note: { paddingHorizontal: space.lg, paddingBottom: space.sm, fontSize: font.small },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.sm },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  filter: { flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: 10 },
  filterInput: { flex: 1, fontSize: font.small, paddingVertical: 8 },
});
