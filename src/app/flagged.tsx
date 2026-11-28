import { useMemo } from 'react';
import { actionCount, FLAT_SORTS, flaggedSections } from '../domain/perspectives';
import { useFilter, useIndex, useSort, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { IconButton } from '../ui/primitives';
import { useTheme } from '../ui/theme';

export default function Flagged() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('flagged');
  const sort = useSort('flagged', 'due');
  const sections = useMemo(() => flaggedSections(index, filter, sort), [index, filter, sort]);
  return (
    <Screen
      title="Flagged"
      icon="flag"
      color={t.perspective.flagged}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('flagged', f)}
      sort={sort}
      sortOptions={FLAT_SORTS}
      onSort={(x) => useStore.getState().setSort('flagged', x)}
      count={actionCount(index, sections)}
      help="flagged"
      actions={<IconButton name="add" label="New flagged action" onPress={() => useStore.getState().addTask({ flagged: true })} color={t.accent} />}
    >
      <Outline
        add={{ flagged: true }}
        index={index}
        sections={sections}
        empty={{ icon: 'flag-outline', title: 'Nothing flagged', message: 'Flag the actions that matter most right now. Flagging a project flags everything inside it.' }}
      />
    </Screen>
  );
}
