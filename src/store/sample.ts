/**
 * First-run sample data, so a new user sees how the pieces fit together.
 */
import { addDays, startOfDay, toISO, withTime } from '../domain/dates';
import * as ops from '../domain/ops';
import { type Database, emptyDatabase } from '../domain/types';

export function sampleDatabase(now = new Date()): Database {
  let db = emptyDatabase();
  const today = startOfDay(now);
  const due = (days: number) => toISO(withTime(addDays(today, days), db.settings.defaultDueTime));

  let home: string, work: string;
  [db, home] = ops.createFolder(db, 'Personal');
  [db, work] = ops.createFolder(db, 'Work');

  let errands: string, calls: string, computer: string, waiting: string;
  [db, errands] = ops.createTag(db, 'Errands');
  [db, calls] = ops.createTag(db, 'Calls');
  [db, computer] = ops.createTag(db, 'Computer');
  [db, waiting] = ops.createTag(db, 'Waiting For');
  db = ops.updateTag(db, waiting, { status: 'onHold' });

  let welcome: string;
  [db, welcome] = ops.createProject(db, {
    title: 'Get to know FocusFlow',
    type: 'sequential',
    folderId: null,
    note: 'A sequential project: only the first remaining action is available. Complete one to reveal the next.',
  });
  const steps = [
    ['Capture something into the Inbox', 'Press Q (web) or the + button to open Quick Entry. Try: Buy coffee #errands @due(tomorrow)'],
    ['Give an Inbox item a project and tags', 'Select it, then use the inspector on the right (or tap it on a phone).'],
    ['Defer something until later', 'Deferred items stay hidden from “Available” views until their defer date.'],
    ['Look at Forecast', 'Overdue, today and the coming week, at a glance.'],
    ['Do a Review', 'Projects come up for review on a schedule so nothing goes stale.'],
  ];
  for (const [title, note] of steps) [db] = ops.createTask(db, { title, note, projectId: welcome });

  let house: string;
  [db, house] = ops.createProject(db, { title: 'Spring cleaning', folderId: home, type: 'parallel', dueDate: due(10) });
  [db] = ops.createTask(db, { title: 'Donate old clothes', projectId: house, tagIds: [errands] });
  let garage: string;
  [db, garage] = ops.createTask(db, { title: 'Clear out the garage', projectId: house, childOrdering: 'sequential' });
  [db] = ops.createTask(db, { title: 'Sort boxes into keep / toss', parentId: garage });
  [db] = ops.createTask(db, { title: 'Book a junk pickup', parentId: garage, tagIds: [calls] });

  let groceries: string;
  [db, groceries] = ops.createProject(db, { title: 'Household', folderId: home, type: 'singleActions' });
  [db] = ops.createTask(db, {
    title: 'Water the plants',
    projectId: groceries,
    dueDate: due(0),
    repeat: { method: 'dueAgain', unit: 'day', interval: 3 },
  });
  [db] = ops.createTask(db, { title: 'Renew library card', projectId: groceries, tagIds: [errands], dueDate: due(-1) });

  let launch: string;
  [db, launch] = ops.createProject(db, { title: 'Quarterly report', folderId: work, type: 'parallel', flagged: true, dueDate: due(5) });
  [db] = ops.createTask(db, { title: 'Pull numbers from finance', projectId: launch, tagIds: [computer], dueDate: due(1) });
  [db] = ops.createTask(db, { title: 'Draft summary', projectId: launch, tagIds: [computer] });
  [db] = ops.createTask(db, { title: 'Feedback from Sam', projectId: launch, tagIds: [waiting] });
  [db] = ops.createTask(db, {
    title: 'Plan next quarter',
    projectId: launch,
    deferDate: toISO(addDays(today, 3)),
  });

  [db] = ops.createTask(db, { title: 'Look into standing desks', flagged: true });
  [db] = ops.createTask(db, { title: 'Call the dentist', tagIds: [calls], estimatedMinutes: 5 });

  // Custom perspectives
  [db] = ops.createPerspective(db, {
    title: 'Overdue',
    icon: 'flame',
    color: '#DB3E4B',
    availability: 'remaining',
    filter: { kind: 'group', match: 'all', rules: [{ kind: 'status', status: 'overdue' }] },
    groupBy: 'project',
    sortBy: 'due',
  });
  [db] = ops.createPerspective(db, {
    title: 'Due This Week',
    icon: 'time',
    color: '#DB3E4B',
    availability: 'remaining',
    filter: { kind: 'group', match: 'all', rules: [{ kind: 'date', field: 'due', range: 'next', days: 7 }] },
    groupBy: 'due',
    sortBy: 'due',
  });
  [db] = ops.createPerspective(db, {
    title: 'Errands & Calls',
    icon: 'cart',
    color: '#D98A1F',
    availability: 'available',
    filter: { kind: 'group', match: 'all', rules: [{ kind: 'tags', tagIds: [errands, calls], match: 'any' }] },
    groupBy: 'tag',
    sortBy: 'due',
  });
  [db] = ops.createPerspective(db, {
    title: 'Quick Wins',
    icon: 'flash',
    color: '#3E9E4F',
    availability: 'available',
    filter: { kind: 'group', match: 'all', rules: [{ kind: 'estimate', op: 'atMost', minutes: 15 }] },
    groupBy: 'none',
    sortBy: 'estimate',
  });
  [db] = ops.createPerspective(db, {
    title: 'Waiting For',
    icon: 'hourglass',
    color: '#6B7A8F',
    availability: 'remaining',
    filter: { kind: 'group', match: 'all', rules: [{ kind: 'tags', tagIds: [waiting], match: 'any' }] },
    groupBy: 'project',
    sortBy: 'added',
  });
  return db;
}
