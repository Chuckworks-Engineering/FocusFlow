import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { allActionsSections, type Row } from '../perspectives';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';

const NOW = new Date(2026, 10, 29, 10);
const titles = (db: Database, rows: Row[]) => rows.map((r) => (r.kind === 'task' ? `${'  '.repeat(r.depth)}${db.tasks[r.taskId].title}` : r.key));

function setup() {
  let db = emptyDatabase();
  let work: ID, report: ID, garden: ID, dropped: ID, parent: ID, done: ID;
  [db, work] = ops.createFolder(db, 'Work', null, NOW);
  [db, report] = ops.createProject(db, { title: 'Report', folderId: work }, NOW);
  [db, garden] = ops.createProject(db, { title: 'Garden' }, NOW);
  db = ops.updateProject(db, garden, { status: 'onHold' }, NOW);
  [db, dropped] = ops.createProject(db, { title: 'Old plan' }, NOW);
  [db] = ops.createTask(db, { title: 'Stray idea' }, NOW);
  [db, parent] = ops.createTask(db, { title: 'Draft', projectId: report }, NOW);
  [db] = ops.createTask(db, { title: 'Outline', projectId: report, parentId: parent }, NOW);
  [db] = ops.createTask(db, { title: 'Plant bulbs', projectId: garden }, NOW);
  [db] = ops.createTask(db, { title: 'Lost in a dropped project', projectId: dropped }, NOW);
  db = ops.updateProject(db, dropped, { status: 'dropped' }, NOW);
  [db, done] = ops.createTask(db, { title: 'Finished', projectId: report }, NOW);
  db = ops.completeTask(db, done, NOW);
  [db] = ops.createProject(db, { title: 'Empty project' }, NOW);
  return db;
}

describe('All Actions', () => {
  it('lists every remaining action by place: Inbox, then projects in library order, with sub-actions', () => {
    const db = setup();
    const sections = allActionsSections(buildIndex(db, NOW), 'remaining', new Set());
    expect(sections.map((s) => [s.title, s.subtitle])).toEqual([
      ['Inbox', undefined],
      ['Report', 'Work'],
      ['Garden', 'On Hold'],
    ]);
    expect(titles(db, sections[1].rows)).toEqual(['Draft', '  Outline']);
  });

  it('"All" includes completed actions and dropped projects; a text filter keeps matches and their parents', () => {
    const db = setup();
    const all = allActionsSections(buildIndex(db, NOW), 'all', new Set());
    expect(all.map((s) => s.title)).toEqual(['Inbox', 'Report', 'Garden', 'Old plan']);
    expect(all[3].subtitle).toBe('Dropped');
    expect(titles(db, all[1].rows)).toContain('Finished');

    const found = allActionsSections(buildIndex(db, NOW), 'all', new Set(), 'outline');
    expect(found.map((s) => [s.title, titles(db, s.rows)])).toEqual([['Report', ['Draft', '  Outline']]]);
    expect(allActionsSections(buildIndex(db, NOW), 'all', new Set(), 'nothing like this')).toEqual([]);
  });
});
