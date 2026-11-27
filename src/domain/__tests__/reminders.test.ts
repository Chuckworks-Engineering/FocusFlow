import { describe, expect, it } from 'vitest';
import { createProject, createTag, createTask, indentTask, updateProject, updateTag } from '../ops';
import { diffReminders, planReminders, REMINDER_PREFIX } from '../reminders';
import { buildIndex } from '../status';
import { type Database, DEFAULT_SETTINGS, emptyDatabase } from '../types';

const NOW = new Date(2026, 10, 27, 10, 0, 0);
const at = (day: number, h: number, m = 0) => new Date(2026, 10, day, h, m).toISOString();
const ON = { ...DEFAULT_SETTINGS, remindersEnabled: true };

function setup() {
  let db: Database = emptyDatabase();
  let pid: string, a: string, b: string;
  [db, pid] = createProject(db, { title: 'Trip', type: 'sequential' }, NOW);
  [db, a] = createTask(db, { title: 'Book flight', projectId: pid, dueDate: at(27, 17) }, NOW);
  [db, b] = createTask(db, { title: 'Pack', projectId: pid, dueDate: at(28, 9), deferDate: at(28, 0) }, NOW);
  return { db, pid, a, b };
}

describe('planReminders', () => {
  it('is empty when reminders are disabled', () => {
    const { db } = setup();
    expect(planReminders(buildIndex(db, NOW), DEFAULT_SETTINGS)).toEqual([]);
  });

  it('reminds at due time, including sequentially blocked actions, sorted by time', () => {
    const { db, a, b } = setup();
    const plan = planReminders(buildIndex(db, NOW), ON);
    expect(plan.map((r) => [r.kind, r.itemId])).toEqual([
      ['due', a],
      ['due', b],
    ]);
    expect(plan[0].title).toBe('Book flight');
    expect(plan[0].body).toContain('Trip');
    expect(plan.every((r) => r.key.startsWith(REMINDER_PREFIX))).toBe(true);
  });

  it('adds "before" and "available" reminders when enabled', () => {
    const { db, b } = setup();
    const plan = planReminders(buildIndex(db, NOW), { ...ON, remindMinutesBefore: 60, remindWhenAvailable: true });
    const kinds = plan.filter((r) => r.itemId === b).map((r) => r.kind).sort();
    expect(kinds).toEqual(['available', 'before', 'due']);
    const before = plan.find((r) => r.kind === 'before' && r.itemId === b)!;
    expect(before.fireAt.getTime()).toBe(new Date(at(28, 8)).getTime());
    expect(before.body).toContain('Due in 1 hour');
  });

  it('skips past times, completed items and on-hold projects/tags', () => {
    let { db, pid, a } = setup();
    db = { ...db, tasks: { ...db.tasks, [a]: { ...db.tasks[a], dueDate: at(27, 9) } } }; // already past
    expect(planReminders(buildIndex(db, NOW), ON).some((r) => r.itemId === a)).toBe(false);

    expect(planReminders(buildIndex(updateProject(db, pid, { status: 'onHold' }, NOW), NOW), ON)).toEqual([]);

    let tag: string;
    [db, tag] = createTag(db, 'Someday', null, NOW);
    db = updateTag(db, tag, { status: 'onHold' }, NOW);
    let c: string;
    [db, c] = createTask(db, { title: 'Tagged', dueDate: at(29, 9), tagIds: [tag] }, NOW);
    let d: string;
    [db, d] = createTask(db, { title: 'Child of tagged', dueDate: at(29, 10) }, NOW);
    db = indentTask(db, d, NOW);
    expect(db.tasks[d].parentId).toBe(c);
    const ids = planReminders(buildIndex(db, NOW), ON).map((r) => r.itemId);
    expect(ids).not.toContain(c);
    expect(ids).not.toContain(d);
  });

  it('gives projects one reminder of their own and does not fan out inherited due dates', () => {
    let db: Database = emptyDatabase();
    let pid: string;
    [db, pid] = createProject(db, { title: 'Report', dueDate: at(30, 17) }, NOW);
    [db] = createTask(db, { title: 'Draft', projectId: pid }, NOW);
    [db] = createTask(db, { title: 'Edit', projectId: pid }, NOW);
    const plan = planReminders(buildIndex(db, NOW), ON);
    expect(plan.map((r) => r.kind)).toEqual(['project']);
    expect(plan[0].body).toContain('2 remaining');
  });

  it('respects the limit and horizon', () => {
    let db: Database = emptyDatabase();
    for (let i = 1; i <= 40; i++) [db] = createTask(db, { title: `T${i}`, dueDate: new Date(NOW.getTime() + i * 86400000).toISOString() }, NOW);
    const plan = planReminders(buildIndex(db, NOW), ON, NOW, { limit: 10, horizonDays: 30 });
    expect(plan).toHaveLength(10);
    expect(plan[0].title).toBe('T1');
    expect(planReminders(buildIndex(db, NOW), ON, NOW, { limit: 100, horizonDays: 30 })).toHaveLength(30);
  });

  it('changes the key when the title changes', () => {
    const { db, a } = setup();
    const k1 = planReminders(buildIndex(db, NOW), ON)[0].key;
    const renamed = { ...db, tasks: { ...db.tasks, [a]: { ...db.tasks[a], title: 'Book flights' } } };
    expect(planReminders(buildIndex(renamed, NOW), ON)[0].key).not.toBe(k1);
  });
});

describe('diffReminders', () => {
  it('cancels stale managed ids, schedules new ones, ignores unmanaged ids', () => {
    const { db } = setup();
    const plan = planReminders(buildIndex(db, NOW), ON);
    const diff = diffReminders(plan, [plan[0].key, `${REMINDER_PREFIX}due:gone:1:x`, 'snooze:abc']);
    expect(diff.toCancel).toEqual([`${REMINDER_PREFIX}due:gone:1:x`]);
    expect(diff.toSchedule.map((r) => r.key)).toEqual([plan[1].key]);
  });
});
