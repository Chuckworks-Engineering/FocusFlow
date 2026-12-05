import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { type Database, emptyDatabase } from '../types';

const NOW = new Date(2026, 11, 5, 9);

/** A project with a group ("Move") holding two actions, a done action in the group, and a loose action. */
function setup() {
  let db: Database = emptyDatabase();
  let eng: string, home: string, proj: string, group: string, a: string, b: string, done: string, loose: string;
  [db, eng] = ops.createTag(db, 'Engineering', null, NOW);
  [db, home] = ops.createTag(db, 'Home', null, NOW);
  [db, proj] = ops.createProject(db, { title: 'Meridian' }, NOW);
  [db, group] = ops.createTask(db, { title: 'Move', projectId: proj }, NOW);
  [db, a] = ops.createTask(db, { title: 'License', parentId: group }, NOW);
  [db, b] = ops.createTask(db, { title: 'Scan', parentId: group, tagIds: [home] }, NOW);
  [db, done] = ops.createTask(db, { title: 'Done', parentId: group }, NOW);
  db = ops.completeTask(db, done, NOW);
  [db, loose] = ops.createTask(db, { title: 'Loose', projectId: proj }, NOW);
  return { db, eng, home, proj, group, a, b, done, loose };
}

describe('tags cascade to child actions', () => {
  it('adding a tag to an action group adds it to its open actions, keeping their own tags', () => {
    const { db: start, eng, home, group, a, b, done, loose } = setup();
    const db = ops.setTaskTags(start, group, [eng], NOW);
    expect(db.tasks[group].tagIds).toEqual([eng]);
    expect(db.tasks[a].tagIds).toEqual([eng]);
    expect(db.tasks[b].tagIds).toEqual([home, eng]);
    expect(db.tasks[done].tagIds).toEqual([]);
    expect(db.tasks[loose].tagIds).toEqual([]);
  });

  it('removing it from the group removes it from the actions; a child can drop it on its own', () => {
    const { db: start, eng, home, group, a, b } = setup();
    let db = ops.setTaskTags(start, group, [eng], NOW);
    db = ops.setTaskTags(db, a, [], NOW);
    expect(db.tasks[a].tagIds).toEqual([]);
    expect(db.tasks[group].tagIds).toEqual([eng]);
    db = ops.setTaskTags(db, group, [], NOW);
    expect(db.tasks[b].tagIds).toEqual([home]);
  });

  it('cascades through nested groups', () => {
    const { db: start, eng, a } = setup();
    let [db, deep] = ops.createTask(start, { title: 'Deep', parentId: a }, NOW);
    db = ops.setTaskTags(db, start.tasks[a].parentId!, [eng], NOW);
    expect(db.tasks[deep].tagIds).toEqual([eng]);
  });

  it('adding a tag to a project adds it to every open action in it, at any depth', () => {
    const { db: start, eng, home, proj, group, a, b, done, loose } = setup();
    let db = ops.setProjectTags(start, proj, [eng], NOW);
    expect(db.projects[proj].tagIds).toEqual([eng]);
    for (const id of [group, a, loose]) expect(db.tasks[id].tagIds).toEqual([eng]);
    expect(db.tasks[b].tagIds).toEqual([home, eng]);
    expect(db.tasks[done].tagIds).toEqual([]);
    db = ops.setProjectTags(db, proj, [], NOW);
    for (const id of [group, a, loose]) expect(db.tasks[id].tagIds).toEqual([]);
    expect(db.tasks[b].tagIds).toEqual([home]);
  });

  it('only changes what was added or removed on the parent', () => {
    const { db: start, eng, home, proj, a } = setup();
    let db = ops.setProjectTags(start, proj, [eng], NOW);
    db = ops.setTaskTags(db, a, [], NOW); // the child opted out of Engineering
    db = ops.setProjectTags(db, proj, [eng, home], NOW);
    expect(db.tasks[a].tagIds).toEqual([home]);
  });

  it('batch add/remove cascade, and adding a tag the group already has fills in its actions', () => {
    const { db: start, eng, group, a, b, home } = setup();
    let db = ops.updateTask(start, group, { tagIds: [eng] }, NOW); // tagged before cascading existed
    expect(db.tasks[a].tagIds).toEqual([]);
    db = ops.addTagMany(db, [group, a], eng, NOW);
    expect(db.tasks[a].tagIds).toEqual([eng]);
    expect(db.tasks[b].tagIds).toEqual([home, eng]);
    db = ops.removeTagMany(db, [group], eng, NOW);
    expect(db.tasks[a].tagIds).toEqual([]);
    expect(db.tasks[b].tagIds).toEqual([home]);
  });

  it('new actions start with the tags of the group or project they are created in', () => {
    const { db: start, eng, home, proj, group } = setup();
    let db = ops.setProjectTags(start, proj, [eng], NOW);
    let inProject: string, inGroup: string;
    [db, inProject] = ops.createTask(db, { title: 'New', projectId: proj, tagIds: [home] }, NOW);
    expect(db.tasks[inProject].tagIds).toEqual([home, eng]);
    db = ops.setTaskTags(db, group, [home], NOW); // the group dropped Engineering
    [db, inGroup] = ops.createTask(db, { title: 'Sub', parentId: group }, NOW);
    expect(db.tasks[inGroup].tagIds).toEqual([home]);
  });
});
