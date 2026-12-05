import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Text } from 'react-native';
import { AVAILABILITY_LABEL, customPerspectiveSections, describeRule, perspectiveCount } from '../../domain/customPerspectives';
import { useIndex, useStore } from '../../store/useStore';
import { Outline } from '../../ui/components/Outline';
import { Screen } from '../../ui/components/Screen';
import { IconButton } from '../../ui/primitives';
import { DEFAULT_PERSPECTIVE_ICON, perspectiveIcon } from '../../ui/perspectiveStyle';
import { space, useTheme } from '../../ui/theme';

export default function CustomPerspectiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const index = useIndex();
  const p = index.db.perspectives[id];
  const sections = useMemo(() => (p ? customPerspectiveSections(index, p) : []), [index, p]);

  if (!p) {
    return (
      <Screen title="Perspective not found">
        <Text style={{ color: t.textSecondary, padding: space.lg }}>This perspective may have been deleted.</Text>
      </Screen>
    );
  }
  const count = perspectiveCount(index, p);
  const rules = p.filter.rules.length ? describeRule(index, p.filter) : 'No conditions';
  return (
    <Screen
      title={p.title || 'Untitled'}
      icon={perspectiveIcon(p.icon)}
      color={p.color}
      subtitle={`${AVAILABILITY_LABEL[p.availability]} · ${rules}`}
      count={count}
      help="perspective"
      actions={
        <>
          <IconButton
            name="options-outline"
            label="Edit perspective"
            onPress={() => router.push({ pathname: '/perspective-edit/[id]', params: { id: p.id } })}
          />
          <IconButton name="add" label="New action" color={t.accent} onPress={() => useStore.getState().setUI({ quickEntryOpen: true })} />
        </>
      }
    >
      <Outline
        index={index}
        sections={sections}
        empty={{ icon: perspectiveIcon(p.icon) ?? DEFAULT_PERSPECTIVE_ICON, title: 'Nothing matches', message: 'No actions match this perspective right now. Tap the sliders icon to change its rules.' }}
      />
    </Screen>
  );
}
