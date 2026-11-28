import { useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { formatRelative, fromISO } from '../domain/dates';
import * as ops from '../domain/ops';
import { reviewProjects } from '../domain/perspectives';
import { useIndex, useStore } from '../store/useStore';
import { ProjectRow } from '../ui/components/Rows';
import { Screen } from '../ui/components/Screen';
import { Icon, IconButton } from '../ui/primitives';
import { font, space, useTheme } from '../ui/theme';

export default function Review() {
  const t = useTheme();
  const index = useIndex();
  const projects = useMemo(() => reviewProjects(index), [index]);
  return (
    <Screen
      title="Review"
      icon="cafe"
      color={t.perspective.review}
      help="review"
      count={projects.length}
      countNoun={['project', 'projects']}
      subtitle={projects.length ? `${projects.length} project${projects.length === 1 ? '' : 's'} to review. Open one to review it, then mark it reviewed.` : undefined}
    >
      <FlatList
        data={projects}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => {
          const next = fromISO(item.nextReviewAt);
          return (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <ProjectRow index={index} projectId={item.id} depth={0} />
              </View>
              <Text style={[styles.when, { color: t.textTertiary }]}>{next ? formatRelative(next, index.now, false) : 'Never reviewed'}</Text>
              <IconButton
                name="checkmark-circle-outline"
                label="Mark reviewed"
                color={t.perspective.review}
                onPress={() => useStore.getState().commit((db) => ops.markReviewed(db, item.id))}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Icon name="cafe-outline" size={44} color={t.border} />
            <Text style={[styles.emptyTitle, { color: t.textSecondary }]}>All caught up</Text>
            <Text style={{ color: t.textTertiary, fontSize: font.small, textAlign: 'center' }}>
              Projects reappear here when their review interval comes around.
            </Text>
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: space.sm },
  when: { fontSize: font.small - 1, marginHorizontal: space.sm },
  empty: { alignItems: 'center', paddingVertical: 80, gap: 8, paddingHorizontal: space.xl },
  emptyTitle: { fontSize: font.heading, fontWeight: '600' },
});
