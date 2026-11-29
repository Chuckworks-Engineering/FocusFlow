import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { actionCount, allActionsSections } from '../domain/perspectives';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { Icon, noOutline } from '../ui/primitives';
import { font, radius, space, useTheme } from '../ui/theme';

/** All Actions: every action, grouped by the Inbox and each project, to find misfiled ones. */
export default function AllActions() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('all');
  const collapsed = useStore((s) => s.collapsed);
  const [query, setQuery] = useState('');
  const sections = useMemo(() => allActionsSections(index, filter, new Set(Object.keys(collapsed)), query), [index, filter, collapsed, query]);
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
      <Outline
        index={index}
        sections={sections}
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
});
