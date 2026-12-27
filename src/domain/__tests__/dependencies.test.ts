import { describe, expect, it } from 'vitest';
import { canWaitFor, dependentCandidates, dependentsOf, prerequisiteCandidates, prerequisitesOf } from '../dependencies';
import * as ops from '../ops';
import { planReminders } from '../reminders';
import { buildIndex } from '../status';
import { type Database, DEFAULT_SETTINGS, emptyDatabase } from '../types';

const NOW = new Date(2026, 11, 27, 10, 0);

function setup() {
  let db: Database = emptyDatabase();
  let project: string, quote: string, order: string, install: string, other: string, group: string, sub: string;
  [db, project] = ops.createProject(db, { title: 'Kitchen' }, NOW);
  [db, quote] = ops.createTask(db, { title: 'Get a quote', projectId: project }, NOW);
  [db, order] = ops.createTask(db, { title: 'Order cabinets', projectId: project }, NOW);
  [db, install] = ops.createTask(db, { title: 'Install cabinets', projectId: project }, NOW);
  [db, other] = ops.createTask(db, { title: 'Call the bank' }, NOW);
  [db, group] = ops.createTask(db, { title: 'Paint', projectId: project }, NOW);
  [db, sub] = ops.createTask(db, { title: 'Buy paint', parentId: group }, NOW);
  return { db, project, quote, order, install, other, group, sub };
}

describe('prerequisites and availability', () => {
  it('blocks an action until its prerequisite is completed', () => {
    let { db, quote, order } = setup();
    db = ops.addPrerequisite(db, order, quote, NOW);
    expect(db.tasks[order].waitsFor).toEqual([quote]);
    let s = buildIndex(db, NOW).status(order);
    expect(s).toMatchObject({ available: false, blocked: true, blockReason: 'waiting', waitingFor: [quote] });

    db = ops.completeTask(db, quote, NOW);
    s = buildIndex(db, NOW).status(order);
    expect(s).toMatchObject({ available: true, blockReason: null, waitingFor: [] });
  });

  it('waits for all prerequisites; dropped or deleted ones count as done', () => {
    let { db, quote, order, install, other } = setup();
    db = ops.addPrerequisite(db, install, order, NOW);
    db = ops.addPrerequisite(db, install, other, NOW);
    expect(buildIndex(db, NOW).status(install).waitingFor).toEqual([order, other]);
    db = ops.setTaskDropped(db, order, true, NOW);
    expect(buildIndex(db, NOW).status(install).waitingFor).toEqual([other]);
    db = ops.deleteTask(db, other);
    expect(buildIndex(db, NOW).status(install).available).toBe(true);
    // Links to a completed project's actions are done too.
    expect(quote).toBeTruthy();
  });

  it('a prerequisite in a completed project is done', () => {
    let { db, project, order, other } = setup();
    db = ops.addPrerequisite(db, other, order, NOW);
    db = ops.updateProject(db, project, { status: 'completed' }, NOW);
    expect(buildIndex(db, NOW).status(other).available).toBe(true);
  });

  it('sub-actions of a waiting action group are blocked by it', () => {
    let { db, group, sub, other } = setup();
    db = ops.addPrerequisite(db, group, other, NOW);
    expect(buildIndex(db, NOW).status(sub)).toMatchObject({ available: false, blockReason: 'parent' });
  });

  it('a deferred action still lists what it waits for', () => {
    let { db, quote, order } = setup();
    db = ops.addPrerequisite(db, order, quote, NOW);
    db = ops.updateTask(db, order, { deferDate: new Date(2027, 0, 5).toISOString() }, NOW);
    expect(buildIndex(db, NOW).status(order)).toMatchObject({ blockReason: 'deferred', waitingFor: [quote] });
  });

  it('tolerates cycles from merged edits: both stay blocked, nothing loops', () => {
    let { db, quote, order } = setup();
    db = ops.addPrerequisite(db, order, quote, NOW);
    // Another device made the reverse link before seeing this one.
    db = ops.updateTask(db, quote, { waitsFor: [order] }, NOW);
    const index = buildIndex(db, NOW);
    expect(index.status(order).blockReason).toBe('waiting');
    expect(index.status(quote).blockReason).toBe('waiting');
  });
});

describe('links both ways', () => {
  it('derives "needed for" from the waiting action', () => {
    let { db, quote, order, install } = setup();
    db = ops.addPrerequisite(db, order, quote, NOW);
    db = ops.addPrerequisite(db, install, quote, NOW);
    expect(dependentsOf(db, quote).map((t) => t.title)).toEqual(['Install cabinets', 'Order cabinets']);
    expect(prerequisitesOf(db, db.tasks[order]).map((t) => t.id)).toEqual([quote]);
    db = ops.removePrerequisite(db, order, quote, NOW);
    expect(dependentsOf(db, quote).map((t) => t.id)).toEqual([install]);
    expect(db.tasks[order]).not.toHaveProperty('waitsFor');
  });

  it('skips deleted prerequisites when listing them', () => {
    let { db, quote, order } = setup();
    db = ops.addPrerequisite(db, order, quote, NOW);
    db = ops.deleteTask(db, quote);
    expect(prerequisitesOf(db, db.tasks[order])).toEqual([]);
  });
});

describe('which links are allowed', () => {
  it('refuses itself, duplicates, cycles and links within one subtree', () => {
    let { db, quote, order, install, group, sub } = setup();
    db = ops.addPrerequisite(db, order, quote, NOW);
    db = ops.addPrerequisite(db, install, order, NOW);
    const index = buildIndex(db, NOW);
    expect(canWaitFor(index, order, order)).toBe(false);
    expect(canWaitFor(index, order, quote)).toBe(false);
    // quote → order → install would close a cycle.
    expect(canWaitFor(index, quote, install)).toBe(false);
    expect(canWaitFor(index, group, sub)).toBe(false);
    expect(canWaitFor(index, sub, group)).toBe(false);
    expect(canWaitFor(index, install, quote)).toBe(true);
    expect(canWaitFor(index, order, 'missing')).toBe(false);
    // The op refuses too.
    expect(ops.addPrerequisite(db, quote, install, NOW)).toBe(db);
  });

  it('offers remaining actions that are allowed', () => {
    let { db, quote, order, install, other } = setup();
    db = ops.addPrerequisite(db, order, quote, NOW);
    db = ops.completeTask(db, other, NOW);
    const index = buildIndex(db, NOW);
    const prereqs = prerequisiteCandidates(index, quote).map((t) => t.title);
    expect(prereqs).not.toContain('Order cabinets');
    expect(prereqs).not.toContain('Call the bank');
    expect(prereqs).toContain('Install cabinets');
    const dependents = dependentCandidates(index, quote).map((t) => t.id);
    expect(dependents).toContain(install);
    expect(dependents).not.toContain(order);
  });
});

describe('reminders', () => {
  it('no "now available" reminder while it waits for a prerequisite', () => {
    let { db, quote, order } = setup();
    db = ops.updateTask(db, order, { deferDate: new Date(2026, 11, 28, 9, 0).toISOString() }, NOW);
    const settings = { ...DEFAULT_SETTINGS, remindersEnabled: true, remindWhenAvailable: true };
    expect(planReminders(buildIndex(db, NOW), settings).some((r) => r.kind === 'available' && r.itemId === order)).toBe(true);
    db = ops.addPrerequisite(db, order, quote, NOW);
    expect(planReminders(buildIndex(db, NOW), settings).some((r) => r.kind === 'available' && r.itemId === order)).toBe(false);
  });
});
