import { useMemo } from 'react';
import { actionCount, isSomedayTagTitle, somedaySections } from '../domain/perspectives';
import { useIndex } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { useTheme } from '../ui/theme';

/** Someday: projects on hold and actions tagged Someday. */
export default function Someday() {
  const t = useTheme();
  const index = useIndex();
  const sections = useMemo(() => somedaySections(index), [index]);
  const somedayTag = useMemo(() => Object.values(index.db.tags).find((tag) => isSomedayTagTitle(tag.title)), [index]);
  return (
    <Screen title="Someday" icon="telescope" color={t.perspective.someday} count={actionCount(index, sections)} help="someday">
      <Outline
        index={index}
        sections={sections}
        // Adding here tags the action Someday (only once such a tag exists).
        add={somedayTag ? { tagIds: [somedayTag.id] } : undefined}
        empty={{
          icon: 'telescope-outline',
          title: 'Nothing parked for someday',
          message: 'Put a project On Hold, or tag an action “Someday”, to park it here until your next review.',
        }}
      />
    </Screen>
  );
}
