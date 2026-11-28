import { useMemo } from 'react';
import { completedSections } from '../domain/perspectives';
import { useIndex } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { useTheme } from '../ui/theme';

export default function Completed() {
  const t = useTheme();
  const index = useIndex();
  const sections = useMemo(() => completedSections(index), [index]);
  return (
    <Screen title="Completed" icon="checkmark-done-circle" color={t.perspective.completed} help="completed">
      <Outline
        index={index}
        sections={sections}
        empty={{ icon: 'checkmark-done-circle-outline', title: 'Nothing completed yet', message: 'Completed actions appear here, newest first.' }}
      />
    </Screen>
  );
}
