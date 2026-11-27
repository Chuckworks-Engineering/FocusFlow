import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { buildIndex } from '../status';
import { type Database, emptyDatabase } from '../types';

const NOW = new Date(2026, 10, 27, 10);

function fixture() {
  let db: Database = emptyDatabase();
  let p1: string, p2: string, tag: string;
  [db, p1] = ops.createProject(db, { title: 'P1' }, NOW);
  [db, p2] = ops.createProject(db, { title: 'P2' }, NOW);
  [db, tag] = ops.createTag(db, 'Calls', null, NOW);
  const id: Record<string, string> = {};
  const add = (k: string, input: ops.NewTaskInput) => {
    let t: string;
    [db, t] = ops.createTask(db, input, NOW);
    id[k] = t;
  };
  add('a', { title: 'A', projectId: p1 });
  add('b', { title: 'B', projectId: p1, flagged: true });
  add('group', { title: 'Group', projectId: p1 });
  add('child1', { title: 'Child 1', parentId: id.group });
  add('child2', { title: 'Child 2', parentId: id.group });
  add('inbox', { title: 'Inbox item', tagIds: [tag] });
  return { db, id, p1, p2, tag };
}

describe('batch operations', () => {
  it('topLevelIds drops children whose parent is also selected', () => {
    const { db, id } = fixture();
    expect(ops.topLevelIds(db, [id.child1, id.group, id.a, 'missing'])).toEqual([id.group, id.a]);
  });

  it('toggleCompleteMany completes all, then uncompletes when all are complete', () => {
    let { db, id } = fixture();
    db = ops.completeTask(db, id.a, NOW);
    db = ops.toggleCompleteMany(db, [id.a, id.b], NOW);
    expect(db.tasks[id.a].completedAt).not.toBeNull();
    expect(db.tasks[id.b].completedAt).not.toBeNull();
    db = ops.toggleCompleteMany(db, [id.a, id.b], NOW);
    expect(db.tasks[id.a].completedAt).toBeNull();
    expect(db.tasks[id.b].completedAt).toBeNull();
  });

  it('completing all children completes their group once (no double completion)', () => {
    let { db, id } = fixture();
    db = ops.toggleCompleteMany(db, [id.group, id.child1, id.child2], NOW);
    expect([id.group, id.child1, id.child2].every((x) => db.tasks[x].completedAt)).toBe(true);
    expect(Object.values(db.tasks).filter((t) => t.title === 'Group')).toHaveLength(1);
  });

  it('repeating tasks in a batch each spawn their next occurrence', () => {
    let { db, id } = fixture();
    const repeat = { method: 'fixed' as const, unit: 'day' as const, interval: 1 };
    db = ops.updateMany(db, [id.a, id.b], { repeat, dueDate: NOW.toISOString() }, NOW);
    db = ops.toggleCompleteMany(db, [id.a, id.b], NOW);
    const open = Object.values(db.tasks).filter((t) => (t.title === 'A' || t.title === 'B') && !t.completedAt);
    expect(open).toHaveLength(2);
  });

  it('toggleFlagMany flags all unless all are flagged', () => {
    let { db, id } = fixture();
    db = ops.toggleFlagMany(db, [id.a, id.b], NOW);
    expect(db.tasks[id.a].flagged && db.tasks[id.b].flagged).toBe(true);
    db = ops.toggleFlagMany(db, [id.a, id.b], NOW);
    expect(db.tasks[id.a].flagged || db.tasks[id.b].flagged).toBe(false);
  });

  it('moveMany keeps order and carries children; deleteMany removes subtrees', () => {
    let { db, id, p2 } = fixture();
    db = ops.moveMany(db, [id.child1, id.group, id.a], p2, NOW);
    const roots = buildIndex(db, NOW).rootsOfProject.get(p2)!.map((t) => t.title);
    expect(roots).toEqual(['Group', 'A']);
    expect(db.tasks[id.child1].projectId).toBe(p2);
    expect(db.tasks[id.child1].parentId).toBe(id.group);
    db = ops.deleteMany(db, [id.group, id.child2, id.inbox]);
    expect(Object.values(db.tasks).map((t) => t.title).sort()).toEqual(['A', 'B']);
  });

  it('tags are added/removed without duplicates; dates and drop apply to all', () => {
    let { db, id, tag } = fixture();
    db = ops.addTagMany(db, [id.a, id.inbox], tag, NOW);
    expect(db.tasks[id.a].tagIds).toEqual([tag]);
    expect(db.tasks[id.inbox].tagIds).toEqual([tag]);
    db = ops.removeTagMany(db, [id.a, id.b, id.inbox], tag, NOW);
    expect(db.tasks[id.a].tagIds.concat(db.tasks[id.inbox].tagIds)).toEqual([]);
    db = ops.updateMany(db, [id.a, id.b], { dueDate: NOW.toISOString() }, NOW);
    expect(db.tasks[id.b].dueDate).toBe(NOW.toISOString());
    db = ops.setDroppedMany(db, [id.a, id.b], true, NOW);
    expect(db.tasks[id.a].droppedAt && db.tasks[id.b].droppedAt).toBeTruthy();
  });
});
