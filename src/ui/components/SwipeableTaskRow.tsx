/**
 * Swipe actions on an action row (Android): swipe right to complete (a full
 * swipe completes; let go early to cancel), swipe left for Flag, Defer
 * (until tomorrow) and Delete. Off while selecting. Everything here is also
 * in the ⋯ menu, so it stays reachable without swiping.
 */
import { type ReactNode, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Swipeable, { type SwipeableMethods, SwipeDirection } from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { ID } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { Icon, type IconName } from '../primitives';
import { font, useTheme } from '../theme';
import { completeAction, deferToTomorrowAction, deleteAction, toggleFlagAction } from '../taskQuickActions';

const ACTION_WIDTH = 74;

function SwipeButton({ icon, label, color, onPress }: { icon: IconName; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.button, { backgroundColor: color }]}>
      <Icon name={icon} size={20} color="#fff" />
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function SwipeableTaskRow({
  taskId,
  flagged,
  completed,
  children,
}: {
  taskId: ID;
  title: string;
  flagged: boolean;
  completed: boolean;
  children: ReactNode;
}) {
  const t = useTheme();
  const selecting = useStore((s) => s.selecting);
  const editing = useStore((s) => s.focusTaskId === taskId);
  const ref = useRef<SwipeableMethods>(null);
  // The buttons stay laid out (the swipe measures them) but are only visible while a swipe is under
  // way, so nothing shows around a resting row's rounded corners.
  const [revealed, setRevealed] = useState(false);
  const run = (fn: (id: ID) => void) => () => {
    ref.current?.close();
    fn(taskId);
  };

  return (
    <Swipeable
      ref={ref}
      testID={`swipe-${taskId}`}
      enabled={!selecting && !editing}
      // The buttons sit underneath the row; the row needs its own background to cover them.
      childrenContainerStyle={{ backgroundColor: t.surface }}
      friction={1.4}
      leftThreshold={90}
      rightThreshold={50}
      overshootLeft={false}
      overshootRight={false}
      // Start a little away from the screen edge so the drawer's edge swipe still works.
      dragOffsetFromLeft={16}
      dragOffsetFromRight={-16}
      onSwipeableOpenStartDrag={() => setRevealed(true)}
      onSwipeableClose={() => setRevealed(false)}
      onSwipeableWillOpen={(direction) => {
        if (direction === SwipeDirection.RIGHT) run(completeAction)();
      }}
      renderLeftActions={() => (
        <View style={[styles.complete, { backgroundColor: t.accent }, !revealed && styles.hidden]}>
          <Icon name={completed ? 'arrow-undo' : 'checkmark'} size={22} color="#fff" />
          <Text style={styles.buttonText}>{completed ? 'Not done' : 'Complete'}</Text>
        </View>
      )}
      renderRightActions={() => (
        <View style={[styles.actions, !revealed && styles.hidden]}>
          <SwipeButton icon={flagged ? 'flag-outline' : 'flag'} label={flagged ? 'Unflag' : 'Flag'} color={t.flag} onPress={run(toggleFlagAction)} />
          <SwipeButton icon="time-outline" label="Tomorrow" color={t.perspective.inbox} onPress={run(deferToTomorrowAction)} />
          <SwipeButton icon="trash-outline" label="Delete" color={t.overdue} onPress={run(deleteAction)} />
        </View>
      )}
    >
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  complete: { width: 110, alignItems: 'center', justifyContent: 'center', gap: 2 },
  actions: { flexDirection: 'row', width: ACTION_WIDTH * 3 },
  button: { width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  buttonText: { color: '#fff', fontSize: font.tiny, fontWeight: '600' },
  hidden: { opacity: 0 },
});
