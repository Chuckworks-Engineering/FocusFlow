import { describe, expect, it } from 'vitest';
import { customPerspectiveSections, emptyGroup } from '../customPerspectives';
import { describeFocus, focusDatabase, projectInFocus, pruneFocus } from '../focus';
import * as ops from '../ops';
import { badgeCounts, forecastSections, inboxSections, libraryRows } from '../perspectives';
import { buildIndex } from '../status';
import { type Database, emptyDatabase } from '../types';

const NOW = new Date(2026, 10, 27, 10);

function fixture() {
  let db: Database = emptyDatabase();
  let work: string, clients: string, home: string;
  [db, work] = ops.createFolder(db, 'Work', null, NOW);
  [db, clients] = ops.createFolder(db, 'Clients', work, NOW);
  [db, home] = ops.createFolder(db, 'Home', null, NOW);
  let acme: string, report: string, house: string, loose: string;
  [db, acme] = ops.createProject(db, { title: 'Acme', folderId: clients }, NOW);
  [db, report] = ops.createProject(db, { title: 'Report', folderId: work }, NOW);
  [db, house] = ops.createProject(db, { title: 'House', folderId: home }, NOW);
  [db, loose] = ops.createProject(db, { title: 'Loose', folderId: null }, NOW);
  const due = new Date(2026, 10, 27, 17).toISOString();
  [db] = ops.createTask(db, { title: 'Call Acme', projectId: acme, dueDate: due, flagged: true }, NOW);
  let parent: string;
  [db, parent] = ops.createTask(db, { title: 'Write report', projectId: report }, NOW);
  [db] = ops.createTask(db, { title: 'Outline', parentId: parent }, NOW);
  [db] = ops.createTask(db, { title: 'Fix sink', projectId: house, dueDate: due, flagged: true }, NOW);
  [db] = ops.createTask(db, { title: 'Misc', projectId: loose }, NOW);
  [db] = ops.createTask(db, { title: 'Inbox thing', flagged: true }, NOW);
  return { db, folders: { work, clients, home }, projects: { acme, report, house, loose } };
}

const titles = (db: Database) => Object.values(db.tasks).map((t) => t.title).sort();

describe('focusDatabase', () => {
  it('returns the same database when there is no focus', () => {
    const { db } = fixture();
    expect(focusDatabase(db, null)).toBe(db);
  });

  it('a folder includes everything inside it, at any depth; Inbox optional', () => {
    const { db, folders } = fixture();
    const f = focusDatabase(db, { projectIds: [], folderIds: [folders.work], includeInbox: true });
    expect(titles(f)).toEqual(['Call Acme', 'Inbox thing', 'Outline', 'Write report']);
    expect(Object.values(f.projects).map((p) => p.title).sort()).toEqual(['Acme', 'Report']);
    expect(Object.values(f.folders).map((x) => x.title).sort()).toEqual(['Clients', 'Work']);
    const noInbox = focusDatabase(db, { projectIds: [], folderIds: [folders.work], includeInbox: false });
    expect(titles(noInbox)).not.toContain('Inbox thing');
  });

  it('a single project keeps its folder ancestors for display', () => {
    const { db, projects } = fixture();
    const f = focusDatabase(db, { projectIds: [projects.acme], folderIds: [], includeInbox: false });
    expect(titles(f)).toEqual(['Call Acme']);
    expect(Object.values(f.folders).map((x) => x.title).sort()).toEqual(['Clients', 'Work']);
    const rows = libraryRows(buildIndex(f, NOW), 'remaining');
    expect(rows.map((r) => r.kind)).toEqual(['folder', 'folder', 'project']);
  });

  it('every perspective, badge and custom perspective respects focus', () => {
    const { db, projects } = fixture();
    const ix = buildIndex(focusDatabase(db, { projectIds: [projects.house], folderIds: [], includeInbox: false }), NOW);
    expect(inboxSections(ix, 'remaining', new Set())[0].rows).toHaveLength(0);
    expect(badgeCounts(ix)).toMatchObject({ inbox: 0, flagged: 1, forecast: 1 });
    const today = forecastSections(ix).find((s) => s.key === 'd0')!;
    expect(today.rows).toHaveLength(1);
    const p = { id: 'x', title: 'All', icon: 'star', color: '#000', order: 0, availability: 'remaining' as const, filter: emptyGroup(), groupBy: 'none' as const, sortBy: 'title' as const, createdAt: '', modifiedAt: '' };
    expect(customPerspectiveSections(ix, p)[0].rows).toHaveLength(1);
  });

  it('ignores deleted references and treats an emptied focus as none', () => {
    let { db, projects } = fixture();
    const focus = { projectIds: [projects.loose, projects.house], folderIds: [], includeInbox: false };
    db = ops.deleteProject(db, projects.loose);
    expect(pruneFocus(db, focus)).toEqual({ ...focus, projectIds: [projects.house] });
    db = ops.deleteProject(db, projects.house);
    expect(pruneFocus(db, focus)).toBeNull();
    expect(focusDatabase(db, focus)).toBe(db);
  });

  it('projectInFocus and describeFocus', () => {
    const { db, folders, projects } = fixture();
    const focus = { projectIds: [projects.loose], folderIds: [folders.work], includeInbox: true };
    expect(projectInFocus(db, projects.acme, focus)).toBe(true);
    expect(projectInFocus(db, projects.house, focus)).toBe(false);
    expect(describeFocus(db, focus)).toBe('Work, Loose');
    expect(describeFocus(db, { ...focus, projectIds: [projects.loose, projects.house] })).toBe('Work, Loose +1');
  });
});
