import { useLocalSearchParams } from 'expo-router';
import { PerspectiveEditor } from '../../ui/components/PerspectiveEditor';
import { Screen } from '../../ui/components/Screen';

/** Edit a custom perspective; the id "new" creates one. */
export default function EditPerspective() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  return (
    <Screen title={isNew ? 'New Perspective' : 'Edit Perspective'} icon="options-outline" fab={false}>
      {/* key: remount with a fresh draft when switching between perspectives */}
      <PerspectiveEditor key={id} perspectiveId={isNew ? null : id} />
    </Screen>
  );
}
