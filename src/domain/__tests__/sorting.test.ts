import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { actionCount, flaggedSections, inboxSections, projectSections, sortTasks, tagSections } from '../perspectives';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';

const NOW = new Date(2026, 10, 27, 10, 0, 0);
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const day = (d: number) => new Date(2026, 10, 27 + d, 17).toISOString();

/** Inbox: "b" (oldest, due in 3 days), "A" (due tomorrow, with two sub-actions), "c" (newest, no date). */
function setup() {
  let db: Database = emptyDatabase();
  let b: ID, a: ID, c: ID, x: ID, y: ID;
  [db, b] = ops.createTask(db, { title: 'b', dueDate: day(3) }, at(0));
  [db, a] = ops.createTask(db, { title: 'A', dueDate: day(1) }, at(1));
  [db, c] = ops.createTask(db, { title: 'c' }, at(2));
  [db, y] = ops.createTask(db, { title: 'y-sub', parentId: a }, at(3));
  [db, x] = ops.createTask(db, { title: 'x-sub', parentId: a }, at(4));
  return { db, ids: { a, b, c, x, y } };
}

const titles = (db: Database, rows: { kind: string; taskId?: ID }[]) => rows.filter((r) => r.kind === 'task').map((r) => db.tasks[r.taskId!].title);

describe('sorting lists', () => {
  it('sortTasks: manual, due (undated last), newest, oldest, title (case-insensitive, numeric)', () => {
    const { db, ids } = setup();
    const index = buildIndex(db, NOW);
    const roots = [db.tasks[ids.b], db.tasks[ids.a], db.tasks[ids.c]];
    const names = (sort: Parameters<typeof sortTasks>[2]) => sortTasks(index, roots, sort).map((t) => t.title);
    expect(names('manual')).toEqual(['b', 'A', 'c']);
    expect(names('due')).toEqual(['A', 'b', 'c']);
    expect(names('newest')).toEqual(['c', 'A', 'b']);
    expect(names('oldest')).toEqual(['b', 'A', 'c']);
    expect(names('title')).toEqual(['A', 'b', 'c']);
    // Numeric-aware titles.
    let d2 = emptyDatabase();
    for (const t of ['Step 10', 'Step 2', 'step 1']) [d2] = ops.createTask(d2, { title: t }, NOW);
    const i2 = buildIndex(d2, NOW);
    expect(sortTasks(i2, Object.values(d2.tasks), 'title').map((t) => t.title)).toEqual(['step 1', 'Step 2', 'Step 10']);
  });

  it('outlines sort only the top level; sub-actions keep their own order', () => {
    const { db } = setup();
    const index = buildIndex(db, NOW);
    const rows = inboxSections(index, 'remaining', new Set(), 'newest')[0].rows;
    expect(titles(db, rows)).toEqual(['c', 'A', 'y-sub', 'x-sub', 'b']);
    expect(titles(db, inboxSections(index, 'remaining', new Set())[0].rows)).toEqual(['b', 'A', 'y-sub', 'x-sub', 'c']);
  });

  it('projects, Flagged and tags take a sort too', () => {
    let db = emptyDatabase();
    let p: ID, tag: ID;
    [db, p] = ops.createProject(db, { title: 'P' }, NOW);
    [db, tag] = ops.createTag(db, 'T', null, NOW);
    for (const [title, due, i] of [['late', day(5), 0], ['soon', day(1), 1], ['none', null, 2]] as const) {
      [db] = ops.createTask(db, { title, projectId: p, flagged: true, tagIds: [tag], dueDate: due }, at(i));
    }
    const index = buildIndex(db, NOW);
    expect(titles(db, projectSections(index, p, 'remaining', new Set(), 'due')[0].rows)).toEqual(['soon', 'late', 'none']);
    expect(titles(db, projectSections(index, p, 'remaining', new Set())[0].rows)).toEqual(['late', 'soon', 'none']);
    expect(titles(db, flaggedSections(index, 'remaining')[0].rows)).toEqual(['soon', 'late', 'none']);
    expect(titles(db, flaggedSections(index, 'remaining', 'newest')[0].rows)).toEqual(['none', 'soon', 'late']);
    expect(titles(db, tagSections(index, 'remaining', tag, 'title')[0].rows)).toEqual(['late', 'none', 'soon']);
  });

  it('actionCount counts actions, not action groups, once each', () => {
    const { db } = setup();
    const index = buildIndex(db, NOW);
    // b, c, and A's two sub-actions (A itself is a group).
    expect(actionCount(index, inboxSections(index, 'remaining', new Set()))).toBe(4);
    const twice = [...inboxSections(index, 'remaining', new Set()), ...inboxSections(index, 'remaining', new Set())];
    expect(actionCount(index, twice)).toBe(4);
  });
});

describe('filtering within a project', () => {
  it('keeps matches (title or note) and their ancestors, opening collapsed groups', () => {
    let db = emptyDatabase();
    let p: ID, g: ID;
    [db, p] = ops.createProject(db, { title: 'Trip' }, NOW);
    [db, g] = ops.createTask(db, { title: 'Book travel', projectId: p }, NOW);
    [db] = ops.createTask(db, { title: 'Flights', parentId: g, note: 'compare airlines' }, NOW);
    [db] = ops.createTask(db, { title: 'Hotel', parentId: g }, NOW);
    [db] = ops.createTask(db, { title: 'Pack', projectId: p }, NOW);
    const index = buildIndex(db, NOW);
    const collapsed = new Set([g]);
    expect(titles(db, projectSections(index, p, 'remaining', collapsed, 'manual', 'AIRLINE')[0].rows)).toEqual(['Book travel', 'Flights']);
    expect(titles(db, projectSections(index, p, 'remaining', collapsed, 'manual', 'pack')[0].rows)).toEqual(['Pack']);
    expect(titles(db, projectSections(index, p, 'remaining', collapsed, 'manual', 'zzz')[0].rows)).toEqual([]);
    // No query: collapsed group stays collapsed.
    expect(titles(db, projectSections(index, p, 'remaining', collapsed)[0].rows)).toEqual(['Book travel', 'Pack']);
  });
});
