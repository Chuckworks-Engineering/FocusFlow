/** What dropping a dragged action on the Inbox or a project in the sidebar does (#17). */
import * as ops from '../../domain/ops';
import type { ID } from '../../domain/types';
import { useStore } from '../../store/useStore';
import type { DropTargetInfo } from './dropTargets';

/**
 * Moves the dragged action (with its sub-actions) to the top level of the target, or the whole
 * selection when the dragged action is part of a multi-selection. One undo step, with a message.
 * Actions already at the top level of that project (or in the Inbox) stay where they are.
 */
export function dropActionsOn(draggedId: ID, target: DropTargetInfo) {
  const s = useStore.getState();
  const selection = s.selectedIds.length > 1 && s.selectedIds.includes(draggedId);
  const ids = selection ? s.selectedIds : [draggedId];
  const moving = ids.filter((x) => {
    const task = s.db.tasks[x];
    return task && ((task.projectId ?? null) !== target.projectId || task.parentId);
  });
  if (!moving.length) return;
  s.commit((db) => ops.moveMany(db, moving, target.projectId));
  if (selection) s.clearSelection();
  const what = moving.length === 1 ? `“${s.db.tasks[moving[0]]?.title || 'Untitled'}”` : `${moving.length} actions`;
  s.notify(`Moved ${what} to ${target.label}`);
}
