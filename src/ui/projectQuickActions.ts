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

/** Puts every active project in a folder (and its sub-folders) on hold, or resumes every on-hold one. One undo step. */
export function setFolderProjectsHold(folderId: ID, hold: boolean) {
  const s = useStore.getState();
  const ids = ops.projectsUnderFolder(s.db, folderId).filter((id) => s.db.projects[id].status === (hold ? 'active' : 'onHold'));
  if (!ids.length) return;
  s.commit((db) => ops.setProjectsStatus(db, ids, hold ? 'onHold' : 'active'));
  const folder = s.db.folders[folderId]?.title || 'the folder';
  const what = ids.length === 1 ? '1 project' : `${ids.length} projects`;
  s.notify(hold ? `Put ${what} in ${folder} on hold` : `Resumed ${what} in ${folder}`);
}
