import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';
import { localDateKey, widgetData } from '../widget';

const NOW = new Date(2026, 10, 27, 10, 0, 0);
const at = (days: number, hour = 17, min = 0) => new Date(2026, 10, 27 + days, hour, min).toISOString();

describe('Today widget data', () => {
  it('lists Today’s actions in order with short details, capped, with the full count', () => {
    let db: Database = emptyDatabase();
    let p: ID;
    [db, p] = ops.createProject(db, { title: 'Household' }, NOW);
    [db] = ops.createTask(db, { title: 'Renew card', projectId: p, dueDate: at(-1) }, NOW);
    [db] = ops.createTask(db, { title: 'Water plants', projectId: p, dueDate: at(0, 17, 30) }, NOW);
    [db] = ops.createTask(db, { title: 'Call Sam', deferDate: at(0, 14) }, NOW);
    [db] = ops.createTask(db, { title: 'Big idea', flagged: true }, NOW);
    for (let i = 0; i < 4; i++) [db] = ops.createTask(db, { title: `flag ${i}`, flagged: true }, NOW);
    const data = widgetData(buildIndex(db, NOW));
    expect(data).toMatchObject({ v: 2, scheme: 'focusflow', date: '2026-11-27', today: { count: 8, overdue: true } });
    expect(data.today.items.map((i) => [i.title, i.detail, i.overdue])).toEqual([
      ['Renew card', 'Overdue · Yesterday 5 PM · Household', true],
      ['Water plants', 'Due 5:30 PM · Household', false],
      ['Call Sam', 'Starts 2 PM · Inbox', false],
      ['Big idea', 'Flagged · Inbox', false],
      ['flag 0', 'Flagged · Inbox', false],
    ]);
  });

  it('the Inbox list: remaining top-level Inbox actions with due, flag and tags', () => {
    let db: Database = emptyDatabase();
    let p: ID, done: ID, tag: ID;
    [db, p] = ops.createProject(db, { title: 'Work' }, NOW);
    [db, tag] = ops.createTag(db, 'Calls', null, NOW);
    [db] = ops.createTask(db, { title: 'In a project', projectId: p }, NOW);
    [db] = ops.createTask(db, { title: 'Renew passport', dueDate: at(-2, 9) }, NOW);
    [db] = ops.createTask(db, { title: 'Ring the bank', tagIds: [tag], flagged: true }, NOW);
    [db] = ops.createTask(db, { title: 'Plain idea' }, NOW);
    [db, done] = ops.createTask(db, { title: 'Already done' }, NOW);
    db = ops.completeTask(db, done, NOW);
    const inbox = widgetData(buildIndex(db, NOW)).inbox;
    expect(inbox.count).toBe(3);
    expect(inbox.overdue).toBe(true);
    expect(inbox.items.map((i) => [i.title, i.detail, i.overdue])).toEqual([
      ['Renew passport', 'Overdue · Wed, Nov 25 9 AM', true],
      ['Ring the bank', 'Flagged · Calls', false],
      ['Plain idea', '', false],
    ]);
  });

  it('an empty day gives no items; the date is the local day', () => {
    const data = widgetData(buildIndex(emptyDatabase(), NOW), 'myapp');
    const empty = { count: 0, overdue: false, items: [] };
    expect(data).toEqual({ v: 2, scheme: 'myapp', date: '2026-11-27', today: empty, inbox: empty, someday: empty });
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('the Someday list: remaining actions tagged Someday (any project), with project and due date', () => {
    let db: Database = emptyDatabase();
    let p: ID, someday: ID, maybe: ID, done: ID;
    [db, p] = ops.createProject(db, { title: 'Garden' }, NOW);
    [db, someday] = ops.createTag(db, 'Someday', null, NOW);
    [db, maybe] = ops.createTag(db, 'Maybe', someday, NOW);
    [db] = ops.createTask(db, { title: 'Learn the cello', tagIds: [someday] }, NOW);
    [db] = ops.createTask(db, { title: 'Build a pond', projectId: p, tagIds: [maybe], dueDate: at(3, 9) }, NOW);
    [db] = ops.createTask(db, { title: 'Not parked', projectId: p }, NOW);
    [db, done] = ops.createTask(db, { title: 'Done already', tagIds: [someday] }, NOW);
    db = ops.completeTask(db, done, NOW);
    const data = widgetData(buildIndex(db, NOW));
    expect(data.someday.count).toBe(2);
    expect(data.someday.items.map((i) => [i.title, i.detail]).sort()).toEqual([
      ['Build a pond', 'Garden · Due Monday 9 AM'],
      ['Learn the cello', 'No project'],
    ]);
    // Without any Someday tag, the list is simply empty.
    expect(widgetData(buildIndex(emptyDatabase(), NOW)).someday).toEqual({ count: 0, overdue: false, items: [] });
  });
});
