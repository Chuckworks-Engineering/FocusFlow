import { type ReactElement, useEffect } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { toISO, withTime } from '../../domain/dates';
import type { Row, Section } from '../../domain/perspectives';
import type { Index } from '../../domain/status';
import { useStore } from '../../store/useStore';
import { Icon } from '../primitives';
import { font, radius, space, useTheme } from '../theme';
import { FolderRow, ProjectRow, TagRow } from './Rows';
import { setVisibleOrder } from '../../store/visibleOrder';
import { TaskRow } from './TaskRow';

export function RowView({ index, row }: { index: Index; row: Row }) {
  switch (row.kind) {
    case 'task':
      return <TaskRow index={index} taskId={row.taskId} depth={row.depth} showProject={row.showProject} />;
    case 'project':
      return <ProjectRow index={index} projectId={row.projectId} depth={row.depth} />;
    case 'folder':
      return <FolderRow index={index} folderId={row.folderId} depth={row.depth} />;
    case 'tag':
      return <TagRow index={index} tagId={row.tagId} depth={row.depth} />;
  }
}

/** Adds a blank action to a section and starts editing it. */
export function addToSection(section: Section) {
  const target = section.addTarget;
  if (!target) return;
  const s = useStore.getState();
  s.addTask({
    projectId: target.projectId,
    parentId: target.parentId,
    tagIds: target.tagIds,
    dueDate: target.dueDate ? toISO(withTime(target.dueDate, s.db.settings.defaultDueTime)) : null,
  });
}

export function Outline({
  index,
  sections,
  header,
  empty,
  onPressSectionTitle,
}: {
  index: Index;
  sections: Section[];
  header?: ReactElement;
  empty?: { icon: Parameters<typeof Icon>[0]['name']; title: string; message: string };
  onPressSectionTitle?: (s: Section) => void;
}) {
  const t = useTheme();
  const data = sections.map((s) => ({ ...s, data: s.rows }));
  const total = sections.reduce((n, s) => n + s.rows.length, 0);
  useEffect(() => {
    setVisibleOrder(sections.flatMap((s) => s.rows.flatMap((r) => (r.kind === 'task' ? [r.taskId] : []))));
  }, [sections]);
  return (
    <SectionList
      sections={data}
      keyExtractor={(r) => r.key}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      renderSectionHeader={({ section }) =>
        section.title ? (
          <View style={[styles.sectionHeader, { borderBottomColor: t.border }]}>
            <Pressable style={{ flex: 1 }} disabled={!onPressSectionTitle} onPress={() => onPressSectionTitle?.(section)}>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: section.tone === 'overdue' ? t.overdue : section.tone === 'today' ? t.accent : t.text },
                ]}
              >
                {section.title}
              </Text>
              {!!section.subtitle && <Text style={[styles.sectionSubtitle, { color: t.textTertiary }]}>{section.subtitle}</Text>}
            </Pressable>
            {section.addTarget && (
              <Pressable onPress={() => addToSection(section)} hitSlop={8} accessibilityLabel={`Add action to ${section.title}`}>
                <Icon name="add" size={18} color={t.textTertiary} />
              </Pressable>
            )}
          </View>
        ) : null
      }
      renderSectionFooter={({ section }) =>
        section.addTarget && section.rows.length === 0 && section.title ? (
          <Pressable onPress={() => addToSection(section)} style={styles.emptySection}>
            <Text style={{ color: t.textTertiary, fontSize: font.small }}>No actions</Text>
          </Pressable>
        ) : null
      }
      renderItem={({ item, index: i, section }) => {
        const first = i === 0;
        const last = i === section.data.length - 1;
        // Each section's rows sit together in one rounded card.
        return (
          <View
            style={[
              styles.card,
              { backgroundColor: t.surface, borderColor: t.border },
              first && styles.cardFirst,
              last && styles.cardLast,
              !first && { borderTopWidth: 0 },
              !last && { borderBottomWidth: 0 },
            ]}
          >
            <RowView index={index} row={item} />
          </View>
        );
      }}
      ListEmptyComponent={
        empty && total === 0 ? (
          <View style={styles.empty}>
            <Icon name={empty.icon} size={44} color={t.border} />
            <Text style={[styles.emptyTitle, { color: t.textSecondary }]}>{empty.title}</Text>
            <Text style={[styles.emptyMessage, { color: t.textTertiary }]}>{empty.message}</Text>
          </View>
        ) : undefined
      }
      ListFooterComponent={<View style={{ height: 120 }} />}
    />
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.md, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, marginTop: space.sm },
  cardLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: { fontSize: font.heading, fontWeight: '700' },
  sectionSubtitle: { fontSize: font.small, marginTop: 1 },
  emptySection: { paddingHorizontal: space.lg + 30, paddingVertical: 10 },
  empty: { alignItems: 'center', paddingVertical: 80, paddingHorizontal: space.xl, gap: 8 },
  emptyTitle: { fontSize: font.heading, fontWeight: '600' },
  emptyMessage: { fontSize: font.small, textAlign: 'center', maxWidth: 340 },
});
