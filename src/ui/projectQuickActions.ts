/** One-step actions on a project (swipes on project rows, Android). Each is one undo step and says what it did. */
import * as ops from '../domain/ops';
import type { ID } from '../domain/types';
import { useStore } from '../store/useStore';

const name = (title: string) => `“${title || 'Untitled Project'}”`;

export function markReviewedAction(id: ID) {
  const s = useStore.getState();
  const p = s.db.projects[id];
  if (!p) return;
  s.commit((db) => ops.markReviewed(db, id));
  s.notify(`Marked ${name(p.title)} reviewed`);
}

export function toggleOnHoldAction(id: ID) {
  const s = useStore.getState();
  const p = s.db.projects[id];
  if (!p) return;
  const status = p.status === 'onHold' ? 'active' : 'onHold';
  s.commit((db) => ops.updateProject(db, id, { status }));
  s.notify(status === 'onHold' ? `Put ${name(p.title)} on hold` : `Resumed ${name(p.title)}`);
}

export function completeProjectAction(id: ID) {
  const s = useStore.getState();
  const p = s.db.projects[id];
  if (!p) return;
  const done = p.status === 'completed';
  s.commit((db) => ops.updateProject(db, id, { status: done ? 'active' : 'completed' }));
  s.notify(done ? `Reopened ${name(p.title)}` : `Completed ${name(p.title)}`);
}
