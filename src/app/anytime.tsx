import { useMemo } from 'react';
import { actionCount, anytimeSections } from '../domain/perspectives';
import { useIndex } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { useTheme } from '../ui/theme';

/** Anytime: available actions without a due date, by project. */
export default function Anytime() {
  const t = useTheme();
  const index = useIndex();
  const sections = useMemo(() => anytimeSections(index), [index]);
  return (
    <Screen title="Anytime" icon="infinite" color={t.perspective.anytime} count={actionCount(index, sections)} help="anytime">
      <Outline
        index={index}
        sections={sections}
        add={{}}
        empty={{
          icon: 'infinite-outline',
          title: 'Nothing for anytime',
          message: 'Actions you can do now that have no due date show up here, grouped by project.',
        }}
      />
    </Screen>
  );
}
