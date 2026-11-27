import { router } from 'expo-router';
import { useEffect } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ops from '../../domain/ops';
import { PERSPECTIVES } from '../../domain/perspectives';
import { useStore } from '../../store/useStore';
import { font, radius, space, useTheme } from '../theme';

export const SHORTCUTS: [string, string][] = [
  ['Q', 'Quick Entry'],
  ['N', 'New action after the selected one'],
  ['Shift + N', 'New sub-action of the selected one'],
  ['Enter', 'Edit selected action title'],
  ['Space', 'Complete / uncomplete selected action'],
  ['F', 'Flag / unflag selected action'],
  ['Shift + F', 'Focus on projects / folders (or change focus)'],
  ['↑ / ↓', 'Select previous / next action'],
  ['Tab / Shift + Tab', 'Indent / outdent (also while editing)'],
  ['Alt + ↑ / ↓', 'Move selected action up / down'],
  ['Delete / Backspace', 'Delete selected action'],
  ['I', 'Toggle inspector'],
  ['1 – 7', 'Inbox, Projects, Tags, Forecast, Flagged, Review, Completed'],
  ['/', 'Search'],
  ['Ctrl/⌘ + Z', 'Undo'],
  ['Ctrl/⌘ + Shift + Z', 'Redo'],
  ['?', 'Show this list'],
  ['Esc', 'Close dialog / stop editing / clear selection'],
];

/** Visible task ids in on-screen order, published by the active list. */
let visibleOrder: string[] = [];
export function setVisibleOrder(ids: string[]) {
  visibleOrder = ids;
}

/** Global keyboard shortcuts for the web build. No-op on native. */
export function useKeyboardShortcuts() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const s = useStore.getState();
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (typing || mod) return;
      if (s.quickEntryOpen || s.focusPickerOpen) return;
      if (s.shortcutsOpen) {
        if (e.key === 'Escape' || e.key === '?') s.setUI({ shortcutsOpen: false });
        return;
      }

      const sel = s.selectedTaskId;
      const task = sel ? s.db.tasks[sel] : undefined;
      const key = e.key;
      const handled = () => e.preventDefault();

      if (key === 'q' || key === 'Q') return handled(), s.setUI({ quickEntryOpen: true });
      if (key === '?') return handled(), s.setUI({ shortcutsOpen: true });
      if (key === 'F') return handled(), s.setUI({ focusPickerOpen: true });
      if (key === '/') return handled(), router.push('/search');
      if (key === 'i' || key === 'I') return handled(), s.setUI({ inspectorOpen: !s.inspectorOpen });
      if (/^[1-7]$/.test(key)) return handled(), router.replace(`/${PERSPECTIVES[Number(key) - 1].id}` as never);
      if (key === 'Escape') return s.setUI({ selectedTaskId: null, selectedProjectId: null, focusTaskId: null });

      if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (e.altKey && sel) {
          handled();
          s.commit((db) => ops.shiftTask(db, sel, key === 'ArrowUp' ? -1 : 1));
          return;
        }
        if (!visibleOrder.length) return;
        handled();
        const i = sel ? visibleOrder.indexOf(sel) : -1;
        const j = key === 'ArrowDown' ? Math.min(visibleOrder.length - 1, i + 1) : Math.max(0, i - 1);
        s.select(visibleOrder[j]);
        return;
      }

      if (key === 'n' || key === 'N') {
        handled();
        if (task && e.shiftKey) s.addTask({ parentId: task.id });
        else if (task) s.addTask({ projectId: task.projectId, parentId: task.parentId, afterId: task.id });
        else s.setUI({ quickEntryOpen: true });
        return;
      }
      if (!task || !sel) return;
      if (key === 'Enter') return handled(), s.setUI({ focusTaskId: sel });
      if (key === ' ') return handled(), s.commit((db) => ops.toggleTaskComplete(db, sel));
      if (key === 'f') return handled(), s.commit((db) => ops.updateTask(db, sel, { flagged: !task.flagged }));
      if (key === 'Tab') return handled(), s.commit((db) => (e.shiftKey ? ops.outdentTask(db, sel) : ops.indentTask(db, sel)));
      if (key === 'Delete' || key === 'Backspace') {
        handled();
        const i = visibleOrder.indexOf(sel);
        s.commit((db) => ops.deleteTask(db, sel));
        s.notify(`Deleted “${task.title || 'Untitled'}”`);
        s.select(visibleOrder[i + 1] ?? visibleOrder[i - 1] ?? null);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

export function ShortcutsHelp() {
  const t = useTheme();
  const open = useStore((s) => s.shortcutsOpen);
  const close = () => useStore.getState().setUI({ shortcutsOpen: false });
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close}>
        <View style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.text }]}>Keyboard Shortcuts</Text>
          {SHORTCUTS.map(([k, d]) => (
            <View key={k} style={styles.row}>
              <Text style={[styles.key, { color: t.text, backgroundColor: t.surfaceAlt, borderColor: t.border }]}>{k}</Text>
              <Text style={{ color: t.textSecondary, fontSize: font.small, flex: 1 }}>{d}</Text>
            </View>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  sheet: { width: '100%', maxWidth: 520, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.xl },
  title: { fontSize: font.heading, fontWeight: '700', marginBottom: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4 },
  key: {
    minWidth: 150,
    fontSize: font.small,
    fontWeight: '600',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
});
