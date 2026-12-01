import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { allActionsTree, type Row, treeCollapseId } from '../perspectives';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type ID } from '../types';

const NOW = new Date(2026, 11, 1, 10);

function setup() {
  let db = emptyDatabase();
  let blog: ID, drafts: ID, post: ID, other: ID, parent: ID, garden: ID;
  [db, blog] = ops.createFolder(db, 'Blog', null, NOW);
  [db, drafts] = ops.createFolder(db, 'Drafts', blog, NOW);
  [db, post] = ops.createProject(db, { title: 'Beyond Human Perception', folderId: drafts }, NOW);
  [db, other] = ops.createProject(db, { title: 'A Team of One', folderId: drafts }, NOW);
  [db, garden] = ops.createProject(db, { title: 'Garden' }, NOW);
  db = ops.updateProject(db, garden, { status: 'onHold' }, NOW);
  [db, parent] = ops.createTask(db, { title: 'Write draft', projectId: post }, NOW);
  [db] = ops.createTask(db, { title: 'Outline sections', projectId: post, parentId: parent }, NOW);
  [db] = ops.createTask(db, { title: 'Find images', projectId: post }, NOW);
  [db] = ops.createTask(db, { title: 'Pick a title', projectId: other }, NOW);
  [db] = ops.createTask(db, { title: 'Plant bulbs', projectId: garden }, NOW);
  [db] = ops.createTask(db, { title: 'Call the bank' }, NOW);
  return { db, blog, drafts, post, other, garden, parent };
}

/** "  label (count)" per heading and "  title" per action, indented by depth. */
function render(db: Database, rows: Row[]) {
  return rows.map((r) =>
    r.kind === 'group'
      ? `${'  '.repeat(r.depth)}${r.collapsed ? '▸' : r.hasChildren ? '▾' : '·'} ${r.label} (${r.count})${r.note ? ` [${r.note}]` : ''}`
      : r.kind === 'task'
        ? `${'  '.repeat(r.depth)}${db.tasks[r.taskId].title}`
        : r.key,
  );
}

describe('All Actions as a tree', () => {
  // Counts are actions; an action with sub-actions is a group and isn't counted itself.
  it('nests folders, sub-folders, projects, actions and sub-actions, with counts', () => {
    const { db } = setup();
    const [section] = allActionsTree(buildIndex(db, NOW), 'all', new Set());
    expect(render(db, section.rows)).toEqual([
      '▾ Inbox (1)',
      '  Call the bank',
      '▾ Blog (3)',
      '  ▾ Drafts (3)',
      '    ▾ Beyond Human Perception (2)',
      '      Write draft',
      '        Outline sections',
      '      Find images',
      '    ▾ A Team of One (1)',
      '      Pick a title',
      '▾ Garden (1) [On Hold]',
      '  Plant bulbs',
    ]);
  });

  it('folding a heading hides everything under it; folded action groups stay folded', () => {
    const { db, drafts, post, parent } = setup();
    const index = buildIndex(db, NOW);
    let rows = allActionsTree(index, 'all', new Set([treeCollapseId(`f:${drafts}`)]))[0].rows;
    expect(render(db, rows).slice(2, 5)).toEqual(['▾ Blog (3)', '  ▸ Drafts (3)', '▾ Garden (1) [On Hold]']);
    rows = allActionsTree(index, 'all', new Set([treeCollapseId(`p:${post}`), parent]))[0].rows;
    expect(render(db, rows)).toContain('    ▸ Beyond Human Perception (2)');
    rows = allActionsTree(index, 'all', new Set([parent]))[0].rows;
    expect(render(db, rows)).toContain('      Write draft');
    expect(render(db, rows)).not.toContain('        Outline sections');
  });

  it('a filter query lists only matching actions under their headings, unfolded', () => {
    const { db, blog } = setup();
    const rows = allActionsTree(buildIndex(db, NOW), 'all', new Set([treeCollapseId(`f:${blog}`)]), 'outline')[0].rows;
    expect(render(db, rows)).toEqual(['▾ Blog (1)', '  ▾ Drafts (1)', '    ▾ Beyond Human Perception (1)', '      Write draft', '        Outline sections']);
    expect(allActionsTree(buildIndex(db, NOW), 'all', new Set(), 'nothing like this')).toEqual([]);
  });

  it('the view filter applies: Available hides on-hold projects; empty projects show without a chevron', () => {
    const { db, other } = setup();
    const done = Object.values(db.tasks).find((t) => t.title === 'Pick a title')!.id;
    const db2 = ops.completeTask(db, done, NOW);
    const rows = render(db2, allActionsTree(buildIndex(db2, NOW), 'available', new Set())[0].rows);
    expect(rows.some((r) => r.includes('Garden'))).toBe(false);
    expect(rows).toContain('    · A Team of One (0)');
    expect(other).toBeTruthy();
  });

  it('Someday-tagged loose actions get their own heading', () => {
    let { db } = setup();
    let tag: ID;
    [db, tag] = ops.createTag(db, 'Someday', null, NOW);
    [db] = ops.createTask(db, { title: 'Learn the cello', tagIds: [tag] }, NOW);
    const rows = render(db, allActionsTree(buildIndex(db, NOW), 'all', new Set())[0].rows);
    expect(rows.slice(2, 4)).toEqual(['▾ Someday (no project) (1)', '  Learn the cello']);
  });
});
