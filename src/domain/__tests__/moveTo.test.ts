import { describe, expect, it } from 'vitest';
import { compareByOrder } from '../order';
import * as ops from '../ops';
import { type Database, emptyDatabase, type ID } from '../types';

const NOW = new Date(2026, 10, 28, 9);
const titles = (db: Database, pick: (t: Database['tasks'][string]) => boolean) =>
  Object.values(db.tasks).filter(pick).sort(compareByOrder).map((t) => t.title);

describe('moving by drag and drop', () => {
  it('a task goes after a sibling, past hidden ones, changing only itself', () => {
    let db = emptyDatabase();
    let p: ID;
    [db, p] = ops.createProject(db, { title: 'P' }, NOW);
    const ids: Record<string, ID> = {};
    for (const title of ['a', 'b', 'hidden', 'c']) {
      let id: ID;
      [db, id] = ops.createTask(db, { title, projectId: p }, NOW);
      ids[title] = id;
    }
    db = ops.completeTask(db, ids.hidden, NOW);
    const before = db;
    // Drag c to between a and b (the list shows a, b, c).
    db = ops.moveTaskTo(db, ids.c, { projectId: p, parentId: null, afterId: ids.a }, NOW);
    expect(titles(db, (t) => t.projectId === p)).toEqual(['a', 'c', 'b', 'hidden']);
    const changed = Object.keys(db.tasks).filter((k) => db.tasks[k] !== before.tasks[k]);
    expect(changed).toEqual([ids.c]);

    // Indent b under a (as its first child); b's subtree would come along.
    db = ops.moveTaskTo(db, ids.b, { projectId: p, parentId: ids.a, beforeId: null }, NOW);
    expect(db.tasks[ids.b].parentId).toBe(ids.a);
    // Into the Inbox, before a's position doesn't matter: end of the Inbox.
    db = ops.moveTaskTo(db, ids.a, { projectId: null, parentId: null }, NOW);
    expect(db.tasks[ids.a].projectId).toBeNull();
    expect(db.tasks[ids.b].projectId).toBeNull();
  });

  it('projects move between folders; folders move with their contents and never into themselves', () => {
    let db = emptyDatabase();
    let work: ID, clients: ID, p1: ID, p2: ID;
    [db, work] = ops.createFolder(db, 'Work', null, NOW);
    [db, clients] = ops.createFolder(db, 'Clients', work, NOW);
    [db, p1] = ops.createProject(db, { title: 'P1', folderId: clients }, NOW);
    [db, p2] = ops.createProject(db, { title: 'P2', folderId: work }, NOW);

    db = ops.moveProjectTo(db, p2, { folderId: clients, beforeId: p1 }, NOW);
    const inClients = Object.values(db.projects).filter((x) => x.folderId === clients).sort(compareByOrder).map((x) => x.title);
    expect(inClients).toEqual(['P2', 'P1']);
    db = ops.moveProjectTo(db, p1, { folderId: null }, NOW);
    expect(db.projects[p1].folderId).toBeNull();

    db = ops.moveFolderTo(db, clients, { parentId: null, afterId: work }, NOW);
    expect(db.folders[clients].parentId).toBeNull();
    expect(db.projects[p2].folderId).toBe(clients);
    const top = Object.values(db.folders).filter((f) => f.parentId === null).sort(compareByOrder).map((f) => f.title);
    expect(top).toEqual(['Work', 'Clients']);

    db = ops.moveFolderTo(db, work, { parentId: clients }, NOW);
    expect(db.folders[work].parentId).toBe(clients);
    const same = ops.moveFolderTo(db, clients, { parentId: work }, NOW);
    expect(same).toBe(db);
  });
});

describe('completing from the widget', () => {
  it('completes only actions that exist and are still open (ticking twice changes nothing)', () => {
    let db = emptyDatabase();
    let a: ID, b: ID, c: ID;
    [db, a] = ops.createTask(db, { title: 'a' }, NOW);
    [db, b] = ops.createTask(db, { title: 'b' }, NOW);
    [db, c] = ops.createTask(db, { title: 'c' }, NOW);
    db = ops.completeTask(db, b, NOW);
    db = ops.setTaskDropped(db, c, true, NOW);
    const once = ops.completeIds(db, [a, b, c, 'gone'], NOW);
    expect(once.tasks[a].completedAt).toBeTruthy();
    expect(once.tasks[b]).toBe(db.tasks[b]);
    expect(once.tasks[c]).toBe(db.tasks[c]);
    expect(ops.completeIds(once, [a], NOW)).toBe(once);
  });
});
