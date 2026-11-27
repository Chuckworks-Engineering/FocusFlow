import { useMemo } from 'react';
import { flaggedSections } from '../domain/perspectives';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { IconButton } from '../ui/primitives';
import { useTheme } from '../ui/theme';

export default function Flagged() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('flagged');
  const sections = useMemo(() => flaggedSections(index, filter), [index, filter]);
  return (
    <Screen
      title="Flagged"
      icon="flag"
      color={t.perspective.flagged}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('flagged', f)}
      actions={<IconButton name="add" label="New flagged action" onPress={() => useStore.getState().addTask({ flagged: true })} color={t.accent} />}
    >
      <Outline
        index={index}
        sections={sections}
        empty={{ icon: 'flag-outline', title: 'Nothing flagged', message: 'Flag the actions that matter most right now. Flagging a project flags everything inside it.' }}
      />
    </Screen>
  );
}
