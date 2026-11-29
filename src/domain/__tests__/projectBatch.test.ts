import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { emptyDatabase, type ID } from '../types';

const NOW = new Date(2026, 10, 29, 9);

function setup() {
  let db = emptyDatabase();
  let work: ID, clients: ID, home: ID, a: ID, b: ID, c: ID;
  [db, work] = ops.createFolder(db, 'Work', null, NOW);
  [db, clients] = ops.createFolder(db, 'Clients', work, NOW);
  [db, home] = ops.createFolder(db, 'Home', null, NOW);
  [db, a] = ops.createProject(db, { title: 'A', folderId: work }, NOW);
  [db, b] = ops.createProject(db, { title: 'B', folderId: clients }, NOW);
  [db, c] = ops.createProject(db, { title: 'C', folderId: home }, NOW);
  return { db, work, clients, home, a, b, c };
}

describe('projects in batches', () => {
  it('finds the projects under a folder, sub-folders included, even with a folder cycle', () => {
    const { db, work, clients, a, b } = setup();
    expect(ops.projectsUnderFolder(db, work).sort()).toEqual([a, b].sort());
    expect(ops.projectsUnderFolder(db, clients)).toEqual([b]);
    // A merged cycle (Work under Clients under Work) doesn't loop.
    const cyclic = { ...db, folders: { ...db.folders, [work]: { ...db.folders[work], parentId: clients } } };
    expect(ops.projectsUnderFolder(cyclic, work).sort()).toEqual([a, b].sort());
  });

  it('sets the status of several projects, leaving ones already there untouched', () => {
    const { db: start, a, b, c } = setup();
    let db = ops.updateProject(start, c, { status: 'onHold' }, NOW);
    const held = ops.setProjectsStatus(db, [a, b, c], 'onHold', NOW);
    expect([a, b, c].map((id) => held.projects[id].status)).toEqual(['onHold', 'onHold', 'onHold']);
    expect(held.projects[c]).toBe(db.projects[c]);
    db = ops.setProjectsStatus(held, [a, b], 'completed', NOW);
    expect(db.projects[a].completedAt).toBeTruthy();
    expect(ops.setProjectsStatus(db, ['gone'], 'active', NOW)).toBe(db);
  });

  it('marks several reviewed and moves several into a folder', () => {
    const { db: start, home, a, b, c } = setup();
    let db = ops.markReviewedMany(start, [a, b], NOW);
    expect(db.projects[a].lastReviewedAt).toBeTruthy();
    expect(db.projects[c].lastReviewedAt).toBeFalsy();
    db = ops.moveProjectsToFolder(db, [a, b, c], home, NOW);
    expect([a, b, c].map((id) => db.projects[id].folderId)).toEqual([home, home, home]);
    db = ops.moveProjectsToFolder(db, [a], null, NOW);
    expect(db.projects[a].folderId).toBeNull();
  });
});
