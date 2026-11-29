import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { allActionsSections, anytimeSections, badgeCounts, isSomedayTagTitle, type Row, somedaySections } from '../perspectives';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';

const NOW = new Date(2026, 10, 29, 10);
const iso = (days: number) => new Date(2026, 10, 29 + days, 17).toISOString();
const titles = (db: Database, rows: Row[]) =>
  rows.map((r) => (r.kind === 'task' ? db.tasks[r.taskId].title : r.kind === 'project' ? db.projects[r.projectId].title : r.key));

describe('Anytime', () => {
  it('lists available actions without a due date, grouped by project with the Inbox first', () => {
    let db = emptyDatabase();
    let home: ID, alpha: ID, held: ID, seq: ID, group: ID;
    [db, home] = ops.createProject(db, { title: 'Home' }, NOW);
    [db, alpha] = ops.createProject(db, { title: 'Alpha' }, NOW);
    [db, held] = ops.createProject(db, { title: 'Held' }, NOW);
    db = ops.updateProject(db, held, { status: 'onHold' }, NOW);
    [db, seq] = ops.createProject(db, { title: 'Steps', type: 'sequential' }, NOW);
    [db] = ops.createTask(db, { title: 'Inbox idea' }, NOW);
    [db] = ops.createTask(db, { title: 'Fix shelf', projectId: home }, NOW);
    [db] = ops.createTask(db, { title: 'Due soon', projectId: home, dueDate: iso(2) }, NOW);
    [db] = ops.createTask(db, { title: 'Later', projectId: home, deferDate: iso(3) }, NOW);
    [db] = ops.createTask(db, { title: 'Read paper', projectId: alpha }, NOW);
    [db] = ops.createTask(db, { title: 'On hold work', projectId: held }, NOW);
    [db] = ops.createTask(db, { title: 'Step 1', projectId: seq }, NOW);
    [db] = ops.createTask(db, { title: 'Step 2', projectId: seq }, NOW);
    // A child inherits its parent's due date, so it isn't "anytime" either.
    [db, group] = ops.createTask(db, { title: 'Trip', projectId: alpha, dueDate: iso(5) }, NOW);
    [db] = ops.createTask(db, { title: 'Pack', projectId: alpha, parentId: group }, NOW);
    let done: ID;
    [db, done] = ops.createTask(db, { title: 'Done already', projectId: alpha }, NOW);
    db = ops.completeTask(db, done, NOW);

    const sections = anytimeSections(buildIndex(db, NOW));
    expect(sections.map((s) => s.title)).toEqual(['Inbox', 'Alpha', 'Home', 'Steps']);
    expect(sections.map((s) => titles(db, s.rows))).toEqual([['Inbox idea'], ['Read paper'], ['Fix shelf'], ['Step 1']]);
    expect(sections.every((s) => s.rows.every((r) => r.kind === 'task' && !r.showProject))).toBe(true);
  });

  it('is empty without actions', () => {
    expect(anytimeSections(buildIndex(emptyDatabase(), NOW))).toEqual([]);
  });
});

describe('Someday', () => {
  it('recognises Someday tags', () => {
    for (const t of ['Someday', 'someday/maybe', 'Someday Maybe', 'Some day', 'some-day']) expect(isSomedayTagTitle(t)).toBe(true);
    for (const t of ['Sunday', 'Maybe', 'Awesome day', 'Somedays']) expect(isSomedayTagTitle(t)).toBe(false);
  });

  it('lists on-hold projects and remaining actions with a Someday tag (or a sub-tag)', () => {
    let db = emptyDatabase();
    let held: ID, active: ID, someday: ID, sub: ID, other: ID, done: ID;
    [db, held] = ops.createProject(db, { title: 'Learn piano' }, NOW);
    db = ops.updateProject(db, held, { status: 'onHold' }, NOW);
    [db, active] = ops.createProject(db, { title: 'Taxes' }, NOW);
    [db, someday] = ops.createTag(db, 'Someday/Maybe', null, NOW);
    [db, sub] = ops.createTag(db, 'Travel', someday, NOW);
    [db, other] = ops.createTag(db, 'Calls', null, NOW);
    [db] = ops.createTask(db, { title: 'Visit Japan', tagIds: [sub] }, NOW);
    [db] = ops.createTask(db, { title: 'Write a novel', tagIds: [someday], projectId: active }, NOW);
    [db] = ops.createTask(db, { title: 'Call mum', tagIds: [other] }, NOW);
    [db, done] = ops.createTask(db, { title: 'Old dream', tagIds: [someday] }, NOW);
    db = ops.completeTask(db, done, NOW);

    const sections = somedaySections(buildIndex(db, NOW));
    expect(sections.map((s) => [s.title, titles(db, s.rows)])).toEqual([
      ['Projects on hold', ['Learn piano']],
      ['Tagged Someday/Maybe', ['Visit Japan', 'Write a novel']],
    ]);
    expect(sections[1].addTarget).toEqual({ projectId: null, parentId: null, tagIds: [someday] });
  });

  it('without a Someday tag, only on-hold projects (and nothing when there are none)', () => {
    let db = emptyDatabase();
    expect(somedaySections(buildIndex(db, NOW))).toEqual([]);
    let p: ID;
    [db, p] = ops.createProject(db, { title: 'Garden' }, NOW);
    db = ops.updateProject(db, p, { status: 'onHold' }, NOW);
    expect(somedaySections(buildIndex(db, NOW)).map((s) => s.key)).toEqual(['projects']);
  });
});

describe('Someday tags park actions', () => {
  it('a Someday tag counts as On Hold: its actions leave Anytime and other available lists', () => {
    let db = emptyDatabase();
    let someday: ID, idea: ID;
    [db, someday] = ops.createTag(db, 'Someday', null, NOW); // left Active by the user
    [db, idea] = ops.createTask(db, { title: 'Learn to sail', tagIds: [someday] }, NOW);
    [db] = ops.createTask(db, { title: 'Call mum' }, NOW);
    const index = buildIndex(db, NOW);
    expect(index.status(idea).available).toBe(false);
    expect(index.status(idea).remaining).toBe(true);
    expect(anytimeSections(index).flatMap((s) => titles(db, s.rows))).toEqual(['Call mum']);
    expect(somedaySections(index).flatMap((s) => titles(db, s.rows))).toEqual(['Learn to sail']);
  });

  it('an Inbox action tagged Someday leaves the Inbox (and its count) and shows under Someday in All Actions', () => {
    let db = emptyDatabase();
    let someday: ID, calls: ID;
    [db, someday] = ops.createTag(db, 'Someday/Maybe', null, NOW);
    [db, calls] = ops.createTag(db, 'Calls', null, NOW);
    [db] = ops.createTask(db, { title: 'Learn to sail', tagIds: [someday] }, NOW);
    [db] = ops.createTask(db, { title: 'Ring the bank', tagIds: [calls] }, NOW);
    const index = buildIndex(db, NOW);
    expect(index.inboxRoots.map((t) => t.title)).toEqual(['Ring the bank']);
    expect(index.somedayRoots.map((t) => t.title)).toEqual(['Learn to sail']);
    expect(badgeCounts(index).inbox).toBe(1);
    expect(allActionsSections(index, 'remaining', new Set()).map((s) => [s.title, titles(db, s.rows)])).toEqual([
      ['Inbox', ['Ring the bank']],
      ['Someday (no project)', ['Learn to sail']],
    ]);
  });
});
