import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as ops from '../../domain/ops';
import { folderPath, OUTLINE_SORTS, projectSections, reviewProjects } from '../../domain/perspectives';
import { focusDatabase, projectInFocus } from '../../domain/focus';
import { buildIndex } from '../../domain/status';
import { useActiveFocus, useFilter, useFullIndex, useSort, useStore } from '../../store/useStore';
import { Outline } from '../../ui/components/Outline';
import { PROJECT_TYPE_ICON, PROJECT_TYPE_LABEL } from '../../ui/components/Rows';
import { Screen } from '../../ui/components/Screen';
import { Button, IconButton, useIsWide } from '../../ui/primitives';
import { openProjectInfo } from '../../ui/nav';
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
  const p = index.db.projects[id];
  const sections = useMemo(
    () => (p ? projectSections(index, p.id, filter, new Set(Object.keys(collapsed)), sort) : []),
    [index, p, filter, collapsed, sort],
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
    `${info.remainingCount} remaining`,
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
          <IconButton
            name={focusedOnThis ? 'scan' : 'scan-outline'}
            label={focusedOnThis ? 'Leave focus on this project' : 'Focus on this project'}
            color={focusedOnThis ? t.accent : undefined}
            onPress={() =>
              useStore.getState().setFocus(focusedOnThis ? null : { projectIds: [p.id], folderIds: [], includeInbox: focus?.includeInbox ?? true })
            }
          />
          <IconButton name="information-circle-outline" label="Project info" onPress={() => openProjectInfo(p.id, wide)} />
          <IconButton name="add" label="New action" color={t.accent} onPress={() => useStore.getState().addTask({ projectId: p.id })} />
        </>
      }
    >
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
        empty={{ icon: 'list-outline', title: 'No actions', message: 'Add the next physical, visible action that moves this project forward.' }}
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
});
