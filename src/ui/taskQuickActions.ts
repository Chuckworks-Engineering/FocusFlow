/** One-step actions on a single action (swipe actions, Android). Each is one undo step and says what it did. */
import { addDays, startOfDay, toISO, withTime } from '../domain/dates';
import * as ops from '../domain/ops';
import type { ID } from '../domain/types';
import { useStore } from '../store/useStore';

const name = (title: string) => `“${title || 'Untitled'}”`;

export function completeAction(id: ID) {
  const s = useStore.getState();
  const task = s.db.tasks[id];
  if (!task) return;
  s.commit((db) => ops.toggleTaskComplete(db, id));
  s.notify(task.completedAt ? `Marked ${name(task.title)} not done` : `Completed ${name(task.title)}${task.repeat ? ' (next one scheduled)' : ''}`);
}

export function toggleFlagAction(id: ID) {
  const s = useStore.getState();
  const task = s.db.tasks[id];
  if (!task) return;
  s.commit((db) => ops.updateTask(db, id, { flagged: !task.flagged }));
  s.notify(task.flagged ? `Unflagged ${name(task.title)}` : `Flagged ${name(task.title)}`);
}

export function deferToTomorrowAction(id: ID, now = new Date()) {
  const s = useStore.getState();
  const task = s.db.tasks[id];
  if (!task) return;
  const deferDate = toISO(withTime(addDays(startOfDay(now), 1), s.db.settings.defaultDeferTime));
  s.commit((db) => ops.updateTask(db, id, { deferDate }));
  s.notify(`Deferred ${name(task.title)} until tomorrow`);
}

export function dueTodayAction(id: ID, now = new Date()) {
  const s = useStore.getState();
  const task = s.db.tasks[id];
  if (!task) return;
  const dueDate = toISO(withTime(startOfDay(now), s.db.settings.defaultDueTime));
  s.commit((db) => ops.updateTask(db, id, { dueDate }));
  s.notify(`${name(task.title)} is due today`);
}

/** Opens the action's ⋯ menu (everything else: move, tags, dates…). */
export function moreAction(id: ID) {
  useStore.getState().setUI({ menuTaskIds: [id] });
}

export function deleteAction(id: ID) {
  const s = useStore.getState();
  const task = s.db.tasks[id];
  if (!task) return;
  s.commit((db) => ops.deleteTask(db, id));
  if (s.selectedTaskId === id) s.setUI({ selectedTaskId: null });
  s.notify(`Deleted ${name(task.title)}`);
}
