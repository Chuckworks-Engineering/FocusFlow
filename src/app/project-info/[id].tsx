import { useLocalSearchParams } from 'expo-router';
import { useFullIndex } from '../../store/useStore';
import { ProjectInspector } from '../../ui/components/Inspector';
import { Screen } from '../../ui/components/Screen';

export default function ProjectInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const index = useFullIndex();
  const p = index.db.projects[id];
  return (
    <Screen title={p?.title || 'Project'} fab={false}>
      <ProjectInspector projectId={id} />
    </Screen>
  );
}
