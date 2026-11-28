import { router } from 'expo-router';
import { createNote, deleteNote } from '../domain/notes';
import type { ID } from '../domain/types';
import { useStore } from '../store/useStore';
import { confirm } from './confirm';

/** Creates an empty note and opens it for writing. */
export function newNote() {
  let id: ID = '';
  useStore.getState().commit((db) => {
    const [next, nid] = createNote(db);
    id = nid;
    return next;
  });
  router.push({ pathname: '/note/[id]', params: { id } });
}

/** Asks, then deletes a note (undoable). Resolves true if it was deleted. */
export async function deleteNoteAsk(id: ID, title: string): Promise<boolean> {
  if (!(await confirm('Delete note?', `“${title}” will be deleted. You can undo it until the app restarts.`, 'Delete', true))) return false;
  useStore.getState().commit((db) => deleteNote(db, id));
  return true;
}
