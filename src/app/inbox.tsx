import { useMemo } from 'react';
import { inboxSections } from '../domain/perspectives';
import { useFilter, useIndex, useStore } from '../store/useStore';
import { Outline } from '../ui/components/Outline';
import { Screen } from '../ui/components/Screen';
import { IconButton } from '../ui/primitives';
import { useTheme } from '../ui/theme';

export default function Inbox() {
  const t = useTheme();
  const index = useIndex();
  const filter = useFilter('inbox');
  const collapsed = useStore((s) => s.collapsed);
  const sections = useMemo(() => inboxSections(index, filter, new Set(Object.keys(collapsed))), [index, filter, collapsed]);
  return (
    <Screen
      title="Inbox"
      icon="file-tray"
      color={t.perspective.inbox}
      filter={filter}
      onFilter={(f) => useStore.getState().setFilter('inbox', f)}
      actions={<IconButton name="add" label="New action" onPress={() => useStore.getState().addTask({ projectId: null })} color={t.accent} />}
    >
      <Outline
        index={index}
        sections={sections}
        empty={{ icon: 'file-tray-outline', title: 'Inbox Zero', message: 'Capture anything on your mind with Quick Entry. Sort it into projects later.' }}
      />
    </Screen>
  );
}
