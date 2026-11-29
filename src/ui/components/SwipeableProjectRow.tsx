/**
 * Swipe actions on a project row (Android): a full swipe to the right marks the project
 * reviewed; a swipe to the left shows On Hold (or Resume) and Complete (or Reopen).
 * Each can be undone. The same actions are in the project's ⋯ menu.
 */
import { type ReactNode, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Swipeable, { type SwipeableMethods, SwipeDirection } from 'react-native-gesture-handler/ReanimatedSwipeable';
import type { ID } from '../../domain/types';
import { useStore } from '../../store/useStore';
import { Icon, type IconName } from '../primitives';
import { completeProjectAction, markReviewedAction, toggleOnHoldAction } from '../projectQuickActions';
import { font, useTheme } from '../theme';

const ACTION_WIDTH = 80;

function SwipeButton({ icon, label, color, onPress }: { icon: IconName; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.button, { backgroundColor: color }]}>
      <Icon name={icon} size={20} color="#fff" />
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function SwipeableProjectRow({
  projectId,
  onHold,
  completed,
  background,
  disabled,
  children,
}: {
  projectId: ID;
  onHold: boolean;
  completed: boolean;
  /** The row's background (it covers the buttons underneath); the card colour by default. */
  background?: string;
  /** Off while selecting projects. */
  disabled?: boolean;
  children: ReactNode;
}) {
  const t = useTheme();
  const selecting = useStore((s) => s.selecting);
  const ref = useRef<SwipeableMethods>(null);
  const [revealed, setRevealed] = useState(false);
  const run = (fn: (id: ID) => void) => () => {
    ref.current?.close();
    fn(projectId);
  };
  return (
    <Swipeable
      ref={ref}
      testID={`swipe-project-${projectId}`}
      enabled={!selecting && !disabled}
      childrenContainerStyle={{ backgroundColor: background ?? t.surface }}
      friction={1.4}
      leftThreshold={90}
      rightThreshold={50}
      overshootLeft={false}
      overshootRight={false}
      dragOffsetFromLeft={16}
      dragOffsetFromRight={-16}
      onSwipeableOpenStartDrag={() => setRevealed(true)}
      onSwipeableClose={() => setRevealed(false)}
      onSwipeableWillOpen={(direction) => {
        if (direction === SwipeDirection.RIGHT) run(markReviewedAction)();
      }}
      renderLeftActions={() => (
        <View style={[styles.reviewed, { backgroundColor: t.perspective.review }, !revealed && styles.hidden]}>
          <Icon name="cafe" size={22} color="#fff" />
          <Text style={styles.buttonText}>Reviewed</Text>
        </View>
      )}
      renderRightActions={() => (
        <View style={[styles.actions, !revealed && styles.hidden]}>
          <SwipeButton icon={onHold ? 'play' : 'pause'} label={onHold ? 'Resume' : 'On Hold'} color={t.perspective.someday} onPress={run(toggleOnHoldAction)} />
          <SwipeButton icon={completed ? 'arrow-undo' : 'checkmark-done'} label={completed ? 'Reopen' : 'Complete'} color={t.accent} onPress={run(completeProjectAction)} />
        </View>
      )}
    >
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  reviewed: { width: 110, alignItems: 'center', justifyContent: 'center', gap: 2 },
  actions: { flexDirection: 'row', width: ACTION_WIDTH * 2 },
  button: { width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  buttonText: { color: '#fff', fontSize: font.tiny, fontWeight: '600' },
  hidden: { opacity: 0 },
});
