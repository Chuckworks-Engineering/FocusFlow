import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';
import { localDateKey, todayWidgetData } from '../widget';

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
    const data = todayWidgetData(buildIndex(db, NOW));
    expect(data).toMatchObject({ v: 1, scheme: 'focusflow', date: '2026-11-27', count: 8, overdue: true });
    expect(data.items.map((i) => [i.title, i.detail, i.overdue])).toEqual([
      ['Renew card', 'Overdue · Yesterday 5 PM · Household', true],
      ['Water plants', 'Due 5:30 PM · Household', false],
      ['Call Sam', 'Starts 2 PM · Inbox', false],
      ['Big idea', 'Flagged · Inbox', false],
      ['flag 0', 'Flagged · Inbox', false],
    ]);
  });

  it('an empty day gives no items; the date is the local day', () => {
    const data = todayWidgetData(buildIndex(emptyDatabase(), NOW), 'myapp');
    expect(data).toEqual({ v: 1, scheme: 'myapp', date: '2026-11-27', count: 0, overdue: false, items: [] });
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});
