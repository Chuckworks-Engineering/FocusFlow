import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { actionCount, allActionsSections, allActionsTree, treeCollapseId } from '../domain/perspectives';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { Icon, IconButton, noOutline, Segmented } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

/** All Actions: every action, grouped by the Inbox and each project, to find misfiled ones. */
export default function AllActions() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('all');
  const collapsed = useStore((s) => s.collapsed);
  const tree = useStore((s) => s.allTree);
  const [query, setQuery] = useState('');
  const sections = useMemo(() => {
    const folded = new Set(Object.keys(collapsed));
    return tree ? allActionsTree(index, filter, folded, query) : allActionsSections(index, filter, folded, query);
  }, [index, filter, collapsed, query, tree]);
  /** Every tree heading that can fold (computed as if all were open). */
  const headings = useMemo(
    () =>
      tree
        ? (allActionsTree(index, filter, new Set(), '')[0]?.rows ?? []).flatMap((r) => (r.kind === 'group' && r.hasChildren ? [treeCollapseId(r.key)] : []))
        : [],
    [index, filter, tree],
  );
  return (
    <Screen
      title="All Actions"
      icon="list"
      color={t.perspective.all}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('all', f)}
      count={actionCount(index, sections)}
      help="all"
    >
      <View style={[styles.filterBox, { borderColor: t.border, backgroundColor: t.surface }]}>
        <Icon name="search" size={15} color={t.textTertiary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Filter actions…"
          placeholderTextColor={t.textTertiary}
          accessibilityLabel="Filter all actions"
          style={[styles.filterInput, { color: t.text }, noOutline]}
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear filter">
            <Icon name="close-circle" size={16} color={t.textTertiary} />
          </Pressable>
        )}
      </View>
      <View style={styles.layoutRow}>
        <Segmented
          options={[
            { value: 'sections', label: 'Sections' },
            { value: 'tree', label: 'Tree' },
          ]}
          value={tree ? 'tree' : 'sections'}
          onChange={(v) => useStore.getState().setAllTree(v === 'tree')}
        />
        {tree && (
          <View style={styles.foldButtons}>
            <IconButton name="chevron-collapse-outline" label="Fold all" onPress={() => useStore.getState().setCollapsedMany(headings, true)} />
            <IconButton name="chevron-expand-outline" label="Unfold all" onPress={() => useStore.getState().setCollapsedMany(headings, false)} />
          </View>
        )}
      </View>
      <Outline
        index={index}
        sections={sections}
        guides={tree}
        empty={
          query.trim()
            ? { icon: 'search-outline', title: 'No matching actions', message: 'Nothing matches the filter. Switch the view to All to include completed and dropped actions.' }
            : { icon: 'list-outline', title: 'No actions', message: 'Every action you add, anywhere, shows up here.' }
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  filterBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    marginHorizontal: space.md,
    marginBottom: space.sm,
  },
  filterInput: { flex: 1, fontSize: font.small, paddingVertical: 8 },
  layoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: space.md, marginBottom: space.sm, gap: space.sm },
  foldButtons: { flexDirection: 'row', alignItems: 'center' },
});
