import { useLocalSearchParams } from 'expo-router';
import { useIndex } from '../../store/useStore';
import { ProjectInspector } from '../../ui/components/Inspector';
import { Screen } from '../../ui/components/Screen';

export default function ProjectInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const index = useIndex();
  const p = index.db.projects[id];
  return (
    <Screen title={p?.title || 'Project'} fab={false}>
      <ProjectInspector projectId={id} />
    </Screen>
  );
}
