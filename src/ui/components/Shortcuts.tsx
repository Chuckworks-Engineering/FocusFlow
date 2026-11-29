import { router } from 'expo-router';
import { useEffect } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ops from '../../domain/ops';
import type { PerspectiveId } from '../../domain/perspectives';
import { useStore } from '../../store/useStore';
import { getVisibleOrder } from '../../store/visibleOrder';
import { TASK_ROW_ID_PREFIX } from './TaskRow';
import { font, radius, space, useTheme } from '../theme';

/** Number keys 1–9 and 0. Fixed (not the sidebar order), so adding views doesn't renumber existing keys. */
const DIGIT_VIEWS: PerspectiveId[] = ['inbox', 'projects', 'tags', 'forecast', 'flagged', 'review', 'completed', 'today', 'anytime', 'someday'];

export const SHORTCUTS: [string, string][] = [
  ['Q', 'Quick Entry'],
  ['N', 'New action after the selected one'],
  ['Shift + N', 'New sub-action of the selected one'],
  ['Enter', 'Edit selected action title'],
  ['Space', 'Complete / uncomplete selected action(s)'],
  ['F', 'Flag / unflag selected action(s)'],
  ['Shift + F', 'Focus on projects / folders (or change focus)'],
  ['↑ / ↓', 'Select previous / next action'],
  ['Shift + ↑ / ↓', 'Extend the selection'],
  ['Ctrl/⌘ + click, Shift + click', 'Add to selection / select a range'],
  ['Ctrl/⌘ + A', 'Select all visible actions'],
  ['Tab / Shift + Tab', 'Indent / outdent (also while editing)'],
  ['Alt + ↑ / ↓', 'Move selected action up / down'],
  ['Delete / Backspace', 'Delete selected action(s)'],
  ['I', 'Toggle inspector'],
  ['1 – 9, 0', 'Inbox, Projects, Tags, Forecast, Flagged, Review, Completed, Today, Anytime, Someday'],
  ['/', 'Search'],
  ['Ctrl/⌘ + Z', 'Undo'],
  ['Ctrl/⌘ + Shift + Z', 'Redo'],
  ['?', 'Show this list'],
  ['Esc', 'Close dialog / stop editing / clear selection'],
];

/** The actions keyboard commands apply to: the multi-selection, else the single selection. */
export function selectionTargets(s: { selectedIds: string[]; selectedTaskId: string | null }): string[] {
  if (s.selectedIds.length) return s.selectedIds;
  return s.selectedTaskId ? [s.selectedTaskId] : [];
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
      const order = getVisibleOrder();
      // Space/Enter belong to a focused button or link, but not to a focused task row
      // (React Native Web would otherwise treat them as a click on the row).
      const onRowOrPage = !target || target === document.body || target.id?.startsWith(TASK_ROW_ID_PREFIX);
      if ((e.key === ' ' || e.key === 'Enter') && !onRowOrPage) return;

      if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'a' && !typing && order.length) {
        e.preventDefault();
        s.selectAllVisible();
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
      const targets = selectionTargets(s).filter((id) => s.db.tasks[id]);
      const multi = targets.length > 1;
      const key = e.key;
      const handled = () => {
        e.preventDefault();
        e.stopPropagation();
      };

      if (key === 'q' || key === 'Q') return handled(), s.setUI({ quickEntryOpen: true });
      if (key === '?') return handled(), s.setUI({ shortcutsOpen: true });
      if (key === 'F') return handled(), s.setUI({ focusPickerOpen: true });
      if (key === '/') return handled(), router.push('/search');
      if (key === 'i' || key === 'I') return handled(), s.setUI({ inspectorOpen: !s.inspectorOpen });
      if (/^[0-9]$/.test(key)) return handled(), router.replace(`/${DIGIT_VIEWS[key === '0' ? 9 : Number(key) - 1]}` as never);
      if (key === 'Escape') {
        if (s.selectedIds.length || s.selecting) return s.clearSelection();
        return s.setUI({ selectedTaskId: null, selectedProjectId: null, focusTaskId: null });
      }

      if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (e.altKey && sel && !multi) {
          handled();
          s.commit((db) => ops.shiftTask(db, sel, key === 'ArrowUp' ? -1 : 1));
          return;
        }
        if (!order.length) return;
        handled();
        // Moving from the most recently touched action.
        const from = sel ?? targets[targets.length - 1];
        const i = from ? order.indexOf(from) : -1;
        const j = key === 'ArrowDown' ? Math.min(order.length - 1, i + 1) : Math.max(0, i - 1);
        if (e.shiftKey && from) {
          // Extend: keep the anchor (first of the range) and move the active end.
          const anchor = s.selectedIds.length ? (s.selectedIds[0] === from ? s.selectedIds[s.selectedIds.length - 1] : s.selectedIds[0]) : from;
          const a = order.indexOf(anchor);
          const range = order.slice(Math.min(a, j), Math.max(a, j) + 1);
          useStore.setState({ selectedIds: range.length > 1 ? range : [], selectedTaskId: order[j], selectedProjectId: null });
          return;
        }
        s.select(order[j]);
        return;
      }

      if ((key === 'n' || key === 'N') && !multi) {
        handled();
        if (task && e.shiftKey) s.addTask({ parentId: task.id });
        else if (task) s.addTask({ projectId: task.projectId, parentId: task.parentId, afterId: task.id });
        else s.setUI({ quickEntryOpen: true });
        return;
      }
      if (targets.length === 0) return;
      if (key === ' ') {
        handled();
        const completing = targets.some((id) => !s.db.tasks[id].completedAt);
        s.commit((db) => ops.toggleCompleteMany(db, targets));
        if (completing) s.notify(multi ? `Completed ${targets.length} actions` : `Completed “${s.db.tasks[targets[0]].title || 'Untitled'}”`);
        return;
      }
      if (key === 'f') return handled(), s.commit((db) => ops.toggleFlagMany(db, targets));
      if (key === 'Delete' || key === 'Backspace') {
        handled();
        const i = order.indexOf(targets[0]);
        const label = multi ? `${targets.length} actions` : `“${s.db.tasks[targets[0]].title || 'Untitled'}”`;
        s.commit((db) => ops.deleteMany(db, targets));
        s.notify(`Deleted ${label}`);
        const rest = order.filter((id) => !targets.includes(id));
        s.select(rest[Math.min(Math.max(i, 0), rest.length - 1)] ?? null);
        return;
      }
      if (multi || !task || !sel) return;
      if (key === 'Enter') return handled(), s.setUI({ focusTaskId: sel });
      if (key === 'Tab') return handled(), s.commit((db) => (e.shiftKey ? ops.outdentTask(db, sel) : ops.indentTask(db, sel)));
    };
    // Capture phase: runs before React Native Web's own key handling on focused rows.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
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
