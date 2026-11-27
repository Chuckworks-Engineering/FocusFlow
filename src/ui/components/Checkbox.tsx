import { Pressable, StyleSheet, View } from 'react-native';
import type { TaskStatus } from '../../domain/status';
import { Icon } from '../primitives';
import { useTheme } from '../theme';

/**
 * Status-bearing checkbox. The ring encodes the item's state:
 *  overdue (red), due soon (amber), flagged (orange), blocked (dashed, faded),
 *  completed (filled with a check), dropped (faded with a cross).
 */
export function Checkbox({
  status,
  flagged,
  onToggle,
  size = 20,
  square,
}: {
  status: Pick<TaskStatus, 'completed' | 'dropped' | 'blocked' | 'overdue' | 'dueSoon' | 'remaining'>;
  flagged: boolean;
  onToggle: () => void;
  size?: number;
  /** Projects use a rounded square to distinguish them from actions. */
  square?: boolean;
}) {
  const t = useTheme();
  let color = t.textTertiary;
  if (status.overdue) color = t.overdue;
  else if (status.dueSoon) color = t.dueSoon;
  else if (flagged) color = t.flag;
  else if (!status.blocked) color = t.textSecondary;

  const done = status.completed;
  const fill = done ? t.completed : status.overdue || status.dueSoon || flagged ? `${color}1A` : 'transparent';
  return (
    <Pressable
      onPress={onToggle}
      hitSlop={8}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={done ? 'Mark incomplete' : 'Mark complete'}
      style={styles.hit}
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: square ? 5 : size / 2,
          borderWidth: 1.6,
          borderStyle: status.blocked && !done ? 'dashed' : 'solid',
          borderColor: done ? t.completed : color,
          backgroundColor: fill,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: status.dropped ? 0.5 : 1,
        }}
      >
        {done && <Icon name="checkmark" size={size - 6} color={t.surface} />}
        {status.dropped && <Icon name="close" size={size - 6} color={t.textTertiary} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { padding: 2 },
});
