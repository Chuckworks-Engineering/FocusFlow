import { useMemo } from 'react';
import { actionCount, FLAT_SORTS, todaySections } from '../domain/perspectives';
import { useFilter, useIndex, useSort, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { useTheme } from '../ui/theme';

export default function Today() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('today');
  const sort = useSort('today', 'due');
  const sections = useMemo(() => todaySections(index, filter, sort), [index, filter, sort]);
  return (
    <Screen
      title="Today"
      icon="sunny"
      color={t.perspective.today}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('today', f)}
      sort={sort}
      sortOptions={FLAT_SORTS}
      onSort={(x) => useStore.getState().setSort('today', x)}
      count={actionCount(index, sections)}
      help="today"
    >
      <Outline
        index={index}
        sections={sections}
        // Quick adds from Today are flagged ("do this soon"); the + on "Due today" sets a due date.
        add={{ flagged: true }}
      />
    </Screen>
  );
}
