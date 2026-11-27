import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import * as ops from '../../domain/ops';
import { folderPath, projectSections, reviewProjects } from '../../domain/perspectives';
import { buildIndex } from '../../domain/status';
import { useFilter, useIndex, useStore } from '../../store/useStore';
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
  const index = useIndex();
  const filter = useFilter('projects');
  const collapsed = useStore((s) => s.collapsed);
  const p = index.db.projects[id];
  const sections = useMemo(
    () => (p ? projectSections(index, p.id, filter, new Set(Object.keys(collapsed))) : []),
    [index, p, filter, collapsed],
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
    const next = reviewProjects(buildIndex(useStore.getState().db)).find((x) => x.id !== p.id);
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
      actions={
        <>
          <IconButton name="information-circle-outline" label="Project info" onPress={() => openProjectInfo(p.id, wide)} />
          <IconButton name="add" label="New action" color={t.accent} onPress={() => useStore.getState().addTask({ projectId: p.id })} />
        </>
      }
    >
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
