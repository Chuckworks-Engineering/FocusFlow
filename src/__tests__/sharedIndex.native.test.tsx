/// <reference types="jest" />
/** One index per (data, Focus, minute), shared by every caller. */
import * as ops from '../domain/ops';
import { emptyDatabase } from '../domain/types';
import { sharedIndex } from '../store/useStore';

test('callers in the same minute share an index; new data, focus or minute builds a new one', () => {
  let db = emptyDatabase();
  let projectId = '';
  [db, projectId] = ops.createProject(db, { title: 'Work' });
  const t0 = Date.UTC(2026, 10, 29, 10, 0, 5);
  const a = sharedIndex(db, t0);
  expect(sharedIndex(db, t0 + 30_000)).toBe(a);
  expect(sharedIndex(db, t0 + 60_000)).not.toBe(a);

  const next = ops.createTask(db, { title: 'x', projectId })[0];
  const b = sharedIndex(next, t0 + 60_000);
  expect(b.db).toBe(next);

  const focus = { projectIds: [projectId], folderIds: [], includeInbox: false };
  const f = sharedIndex(next, t0 + 60_000, focus);
  expect(f).not.toBe(b);
  expect(sharedIndex(next, t0 + 61_000, focus)).toBe(f);
  // The unfocused index is still cached alongside.
  expect(sharedIndex(next, t0 + 61_000)).toBe(b);
});
