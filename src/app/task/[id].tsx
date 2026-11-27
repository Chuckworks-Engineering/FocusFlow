import { useLocalSearchParams } from 'expo-router';
import { TaskInspector } from '../../ui/components/Inspector';
import { Screen } from '../../ui/components/Screen';

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen title="Action" fab={false}>
      <TaskInspector taskId={id} />
    </Screen>
  );
}
