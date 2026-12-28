import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { badgeCounts, dashboardCounts, todaySections } from '../perspectives';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';

const NOW = new Date(2026, 10, 27, 10, 0, 0);
const at = (days: number, hour = 17) => new Date(2026, 10, 27 + days, hour).toISOString();

function setup() {
  let db: Database = emptyDatabase();
  let p: ID, seq: ID, first: ID;
  [db] = ops.createTask(db, { title: 'late', dueDate: at(-2) }, NOW);
  [db] = ops.createTask(db, { title: 'due today', dueDate: at(0) }, NOW);
  [db] = ops.createTask(db, { title: 'due today, flagged', dueDate: at(0), flagged: true }, NOW);
  [db] = ops.createTask(db, { title: 'starts today', deferDate: at(0, 8) }, NOW);
  [db] = ops.createTask(db, { title: 'starts tonight', deferDate: at(0, 21) }, NOW);
  [db] = ops.createTask(db, { title: 'flagged', flagged: true }, NOW);
  [db] = ops.createTask(db, { title: 'tomorrow', dueDate: at(1) }, NOW);
  [db] = ops.createTask(db, { title: 'plain' }, NOW);
  // Inherited: a project due today, and a flagged project.
  [db, p] = ops.createProject(db, { title: 'Due project', dueDate: at(0) }, NOW);
  [db] = ops.createTask(db, { title: 'in due project', projectId: p }, NOW);
  [db, seq] = ops.createProject(db, { title: 'Flagged seq', flagged: true, type: 'sequential' }, NOW);
  [db, first] = ops.createTask(db, { title: 'seq first', projectId: seq }, NOW);
  [db] = ops.createTask(db, { title: 'seq second', projectId: seq }, NOW);
  // Done things never show.
  let done: ID;
  [db, done] = ops.createTask(db, { title: 'done today', dueDate: at(0) }, NOW);
  db = ops.toggleTaskComplete(db, done, NOW);
  return { db, first };
}

const view = (db: Database, filter: 'available' | 'remaining') =>
  todaySections(buildIndex(db, NOW), filter).map((s) => [s.title, s.rows.map((r) => (r.kind === 'task' ? db.tasks[r.taskId].title : '?'))]);

describe('Today', () => {
  it('lists overdue, due today (incl. inherited), starting today, then flagged — each action once', () => {
    const { db } = setup();
    expect(view(db, 'remaining')).toEqual([
      ['Overdue', ['late']],
      ['Due today', ['due today', 'due today, flagged', 'in due project']],
      ['Starting today', ['starts today', 'starts tonight']],
      ['Flagged', ['flagged', 'seq first', 'seq second']],
    ]);
  });

  it('Available hides what can’t be done yet (later today, or blocked in a sequence)', () => {
    const { db } = setup();
    expect(view(db, 'available')).toEqual([
      ['Overdue', ['late']],
      ['Due today', ['due today', 'due today, flagged', 'in due project']],
      ['Starting today', ['starts today']],
      ['Flagged', ['flagged', 'seq first']],
    ]);
  });

  it('always shows “Due today” (an add target), other sections only when they have something', () => {
    const view0 = todaySections(buildIndex(emptyDatabase(), NOW), 'remaining');
    expect(view0.map((s) => s.key)).toEqual(['due']);
    expect(view0[0].addTarget?.dueDate?.getDate()).toBe(27);
  });

  it('badge: counts Today’s actions and flags when something is overdue', () => {
    const { db } = setup();
    const b = badgeCounts(buildIndex(db, NOW));
    expect(b.today).toBe(9);
    expect(b.todayOverdue).toBe(true);
    const empty = badgeCounts(buildIndex(emptyDatabase(), NOW));
    expect(empty).toMatchObject({ today: 0, todayOverdue: false });
  });

  it('dashboard counts: Today and Flagged as in the sidebar, plus every overdue action', () => {
    const { db } = setup();
    let d = db;
    let late: ID;
    // An overdue action group counts once, by its action, not as a group.
    [d, late] = ops.createTask(d, { title: 'late group', dueDate: at(-3) }, NOW);
    [d] = ops.createTask(d, { title: 'late child', parentId: late }, NOW);
    expect(dashboardCounts(buildIndex(db, NOW))).toEqual({ today: 9, overdue: 1, flagged: 3 });
    expect(dashboardCounts(buildIndex(d, NOW)).overdue).toBe(2);
    expect(dashboardCounts(buildIndex(emptyDatabase(), NOW))).toEqual({ today: 0, overdue: 0, flagged: 0 });
  });
});
