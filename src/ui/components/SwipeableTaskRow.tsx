/**
 * Swipe actions on an action row (Android). A full swipe to the right does one action (Complete
 * by default; let go early to cancel); a swipe to the left reveals buttons (Flag, Tomorrow and
 * Delete by default). Both are chosen in Settings → Swipe actions (per device). Off while
 * selecting. Everything here is also in the ⋯ menu, so it stays reachable without swiping.
 */
import { type ReactNode, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Swipeable, { type SwipeableMethods, SwipeDirection } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { SWIPE_LABELS, type SwipeActionId } from '../../domain/swipe';
import type { ID } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { Icon, type IconName } from '../primitives';
import { font, useTheme } from '../theme';
import { completeAction, deferToTomorrowAction, deleteAction, dueTodayAction, moreAction, toggleFlagAction } from '../taskQuickActions';
import type { Theme } from '../theme';

const RUN: Record<SwipeActionId, (id: ID) => void> = {
  complete: completeAction,
  flag: toggleFlagAction,
  tomorrow: deferToTomorrowAction,
  dueToday: dueTodayAction,
  more: moreAction,
  delete: deleteAction,
};

/** Icon, label and colour of a swipe action for this row. */
function look(id: SwipeActionId, t: Theme, row: { flagged: boolean; completed: boolean }): { icon: IconName; label: string; color: string } {
  switch (id) {
    case 'complete':
      return { icon: row.completed ? 'arrow-undo' : 'checkmark', label: row.completed ? 'Not done' : 'Complete', color: t.accent };
    case 'flag':
      return { icon: row.flagged ? 'flag-outline' : 'flag', label: row.flagged ? 'Unflag' : 'Flag', color: t.flag };
    case 'tomorrow':
      return { icon: 'time-outline', label: SWIPE_LABELS.tomorrow, color: t.perspective.inbox };
    case 'dueToday':
      return { icon: 'calendar-outline', label: SWIPE_LABELS.dueToday, color: t.perspective.today };
    case 'more':
      return { icon: 'ellipsis-horizontal', label: 'More', color: t.textSecondary };
    case 'delete':
      return { icon: 'trash-outline', label: SWIPE_LABELS.delete, color: t.overdue };
  }
}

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
  const swipe = useStore((s) => s.swipe);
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
        if (direction === SwipeDirection.RIGHT) run(RUN[swipe.right])();
      }}
      renderLeftActions={() => {
        const a = look(swipe.right, t, { flagged, completed });
        return (
          <View style={[styles.complete, { backgroundColor: a.color }, !revealed && styles.hidden]}>
            <Icon name={a.icon} size={22} color="#fff" />
            <Text style={styles.buttonText}>{a.label}</Text>
          </View>
        );
      }}
      renderRightActions={
        swipe.left.length
          ? () => (
              <View style={[styles.actions, { width: ACTION_WIDTH * swipe.left.length }, !revealed && styles.hidden]}>
                {swipe.left.map((id) => {
                  const a = look(id, t, { flagged, completed });
                  return <SwipeButton key={id} icon={a.icon} label={a.label} color={a.color} onPress={run(RUN[id])} />;
                })}
              </View>
            )
          : undefined
      }
    >
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  complete: { width: 110, alignItems: 'center', justifyContent: 'center', gap: 2 },
  actions: { flexDirection: 'row' },
  button: { width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  buttonText: { color: '#fff', fontSize: font.tiny, fontWeight: '600' },
  hidden: { opacity: 0 },
});
