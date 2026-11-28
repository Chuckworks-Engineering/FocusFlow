import * as ops from '../domain/ops';
import type { ID } from '../domain/types';
import { useStore } from '../store/useStore';
import { confirm } from './confirm';
import { goToRoot } from './nav';

/**
 * Asks, then deletes a project and its actions (undoable). If the project is
 * open (or shown in the inspector), leaves it. Resolves true if it was deleted.
 */
export async function deleteProjectAsk(id: ID, opts: { openPath?: string } = {}): Promise<boolean> {
  const s = useStore.getState();
  const p = s.db.projects[id];
  if (!p) return false;
  const title = p.title || 'Untitled Project';
  const n = Object.values(s.db.tasks).filter((x) => x.projectId === id).length;
  const what = n ? `“${title}” and its ${n} ${n === 1 ? 'action' : 'actions'}` : `“${title}”`;
  if (!(await confirm('Delete project?', `This deletes ${what}. You can undo it until the app restarts.`, 'Delete', true))) return false;
  const st = useStore.getState();
  st.commit((db) => ops.deleteProject(db, id));
  if (st.selectedProjectId === id) st.selectProject(null);
  st.notify(`Deleted project “${title}”`);
  // Leave screens that showed the deleted project.
  if (opts.openPath === `/project/${id}` || opts.openPath === `/project-info/${id}`) goToRoot('/projects');
  return true;
}
