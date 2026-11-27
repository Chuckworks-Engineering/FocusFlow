import { describe, expect, it } from 'vitest';
import {
  customPerspectiveSections,
  describeRule,
  emptyGroup,
  matchesRule,
  perspectiveCount,
  perspectiveTasks,
  sortTasks,
} from '../customPerspectives';
import * as ops from '../ops';
import { compareByOrder } from '../order';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type Perspective, type PerspectiveRule } from '../types';

const NOW = new Date(2026, 10, 27, 10, 0, 0); // Fri 27 Nov 2026 10:00
const at = (day: number, h = 17) => new Date(2026, 10, day, h).toISOString();

function fixture() {
  let db: Database = emptyDatabase();
  let work: string, home: string, sub: string;
  [db, work] = ops.createFolder(db, 'Work', null, NOW);
  [db, sub] = ops.createFolder(db, 'Clients', work, NOW);
  [db, home] = ops.createFolder(db, 'Home', null, NOW);
  let places: string, errands: string, calls: string;
  [db, places] = ops.createTag(db, 'Places', null, NOW);
  [db, errands] = ops.createTag(db, 'Errands', places, NOW);
  [db, calls] = ops.createTag(db, 'Calls', null, NOW);
  let acme: string, seq: string, house: string;
  [db, acme] = ops.createProject(db, { title: 'Acme', folderId: sub }, NOW);
  [db, seq] = ops.createProject(db, { title: 'Report', folderId: work, type: 'sequential' }, NOW);
  [db, house] = ops.createProject(db, { title: 'House', folderId: home }, NOW);
  const id: Record<string, string> = {};
  const add = (key: string, input: ops.NewTaskInput) => {
    let tid: string;
    [db, tid] = ops.createTask(db, input, NOW);
    id[key] = tid;
  };
  add('call', { title: 'Call Acme', projectId: acme, tagIds: [calls], dueDate: at(27), estimatedMinutes: 10 });
  add('draft', { title: 'Draft report', projectId: seq, dueDate: at(30), estimatedMinutes: 90 });
  add('edit', { title: 'Edit report', projectId: seq, flagged: true });
  add('hardware', { title: 'Buy screws', projectId: house, tagIds: [errands], note: 'the small ones' });
  add('later', { title: 'Paint fence', projectId: house, deferDate: at(29, 0) });
  add('inbox', { title: 'Look up recipes' });
  add('done', { title: 'Old thing', projectId: house });
  db = ops.completeTask(db, id.done, new Date(2026, 10, 26, 12));
  return { db, id, folders: { work, sub, home }, tags: { places, errands, calls }, projects: { acme, seq, house } };
}

function persp(overrides: Partial<Perspective>): Perspective {
  return {
    id: 'p',
    title: 'Test',
    icon: 'telescope',
    color: '#000',
    order: 0,
    availability: 'remaining',
    filter: emptyGroup(),
    groupBy: 'none',
    sortBy: 'title',
    createdAt: NOW.toISOString(),
    modifiedAt: NOW.toISOString(),
    ...overrides,
  };
}

const titles = (db: Database, p: Perspective) =>
  perspectiveTasks(buildIndex(db, NOW), p)
    .map((t) => t.title)
    .sort();

describe('availability', () => {
  it.each([
    ['available', ['Buy screws', 'Call Acme', 'Draft report', 'Look up recipes']],
    ['firstAvailable', ['Buy screws', 'Call Acme', 'Draft report', 'Look up recipes']],
    ['remaining', ['Buy screws', 'Call Acme', 'Draft report', 'Edit report', 'Look up recipes', 'Paint fence']],
    ['completed', ['Old thing']],
    ['all', ['Buy screws', 'Call Acme', 'Draft report', 'Edit report', 'Look up recipes', 'Old thing', 'Paint fence']],
  ] as const)('%s', (availability, expected) => {
    const { db } = fixture();
    expect(titles(db, persp({ availability }))).toEqual(expected);
  });

  it('firstAvailable keeps only the next action of each parallel project', () => {
    let { db, projects } = fixture();
    [db] = ops.createTask(db, { title: 'Second Acme task', projectId: projects.acme }, NOW);
    expect(titles(db, persp({ availability: 'available' }))).toContain('Second Acme task');
    expect(titles(db, persp({ availability: 'firstAvailable' }))).not.toContain('Second Acme task');
  });
});

describe('rules', () => {
  const check = (rule: PerspectiveRule, availability: Perspective['availability'] = 'remaining') => {
    const { db } = fixture();
    return titles(db, persp({ availability, filter: { kind: 'group', match: 'all', rules: [rule] } }));
  };

  it('tags include sub-tags', () => {
    const { db, tags } = fixture();
    const r: PerspectiveRule = { kind: 'tags', tagIds: [tags.places], match: 'any' };
    expect(titles(db, persp({ filter: { kind: 'group', match: 'all', rules: [r] } }))).toEqual(['Buy screws']);
  });

  it('tags "all" requires every tag', () => {
    let { db, id, tags } = fixture();
    const r: PerspectiveRule = { kind: 'tags', tagIds: [tags.calls, tags.errands], match: 'all' };
    const p = persp({ filter: { kind: 'group', match: 'all', rules: [r] } });
    expect(titles(db, p)).toEqual([]);
    db = ops.updateTask(db, id.call, { tagIds: [tags.calls, tags.errands] }, NOW);
    expect(titles(db, p)).toEqual(['Call Acme']);
  });

  it('folders include sub-folders', () => {
    const { db, folders } = fixture();
    const r: PerspectiveRule = { kind: 'containers', projectIds: [], folderIds: [folders.work] };
    expect(titles(db, persp({ filter: { kind: 'group', match: 'all', rules: [r] } }))).toEqual(['Call Acme', 'Draft report', 'Edit report']);
  });

  it.each([
    [{ kind: 'status', status: 'flagged' }, ['Edit report']],
    [{ kind: 'status', status: 'inInbox' }, ['Look up recipes']],
    [{ kind: 'status', status: 'hasNote' }, ['Buy screws']],
    [{ kind: 'status', status: 'deferred' }, ['Paint fence']],
    [{ kind: 'status', status: 'blocked' }, ['Edit report', 'Paint fence']],
    [{ kind: 'status', status: 'dueSoon' }, ['Call Acme']],
    [{ kind: 'date', field: 'due', range: 'today', days: 0 }, ['Call Acme']],
    [{ kind: 'date', field: 'due', range: 'next', days: 3 }, ['Call Acme', 'Draft report']],
    [{ kind: 'date', field: 'due', range: 'none', days: 0 }, ['Buy screws', 'Edit report', 'Look up recipes', 'Paint fence']],
    [{ kind: 'estimate', op: 'atMost', minutes: 15 }, ['Call Acme']],
    [{ kind: 'estimate', op: 'atLeast', minutes: 60 }, ['Draft report']],
    [{ kind: 'text', text: 'REPORT' }, ['Draft report', 'Edit report']],
    [{ kind: 'text', text: 'small' }, ['Buy screws']],
  ] as [PerspectiveRule, string[]][])('%j', (rule, expected) => {
    expect(check(rule)).toEqual(expected);
  });

  it('completed within the last N days', () => {
    expect(check({ kind: 'date', field: 'completed', range: 'last', days: 7 }, 'all')).toEqual(['Old thing']);
  });

  it('groups combine with any / none', () => {
    const { db } = fixture();
    const any = persp({
      filter: {
        kind: 'group',
        match: 'any',
        rules: [
          { kind: 'status', status: 'flagged' },
          { kind: 'status', status: 'inInbox' },
        ],
      },
    });
    expect(titles(db, any)).toEqual(['Edit report', 'Look up recipes']);
    const none = persp({ filter: { kind: 'group', match: 'none', rules: any.filter.rules } });
    expect(titles(db, none)).toEqual(['Buy screws', 'Call Acme', 'Draft report', 'Paint fence']);
    const nested = persp({
      filter: { kind: 'group', match: 'all', rules: [{ kind: 'text', text: 'report' }, { kind: 'group', match: 'none', rules: [{ kind: 'status', status: 'flagged' }] }] },
    });
    expect(titles(db, nested)).toEqual(['Draft report']);
  });

  it('an empty group matches everything', () => {
    const { db, id } = fixture();
    expect(matchesRule(buildIndex(db, NOW), db.tasks[id.call], emptyGroup('none'))).toBe(true);
  });
});

describe('grouping and sorting', () => {
  it('groups by project in library order with the Inbox first', () => {
    const { db } = fixture();
    const sections = customPerspectiveSections(buildIndex(db, NOW), persp({ groupBy: 'project' }));
    expect(sections.map((s) => s.title)).toEqual(['Inbox', 'Acme', 'Report', 'House']);
    expect(sections[1].subtitle).toBe('Work ▸ Clients');
    expect(sections[1].addTarget?.projectId).toBeTruthy();
  });

  it('groups by tag, listing an action under each of its tags', () => {
    let { db, id, tags } = fixture();
    db = ops.updateTask(db, id.call, { tagIds: [tags.calls, tags.errands] }, NOW);
    const p = persp({ groupBy: 'tag' });
    const sections = customPerspectiveSections(buildIndex(db, NOW), p);
    expect(sections.map((s) => s.title)).toEqual(['Calls', 'Places ▸ Errands', 'Untagged']);
    expect(sections[1].rows).toHaveLength(2);
    // ...but counts each action once.
    expect(perspectiveCount(buildIndex(db, NOW), p)).toBe(6);
  });

  it('groups by due date into buckets', () => {
    const { db } = fixture();
    const sections = customPerspectiveSections(buildIndex(db, NOW), persp({ groupBy: 'due' }));
    expect(sections.map((s) => s.title)).toEqual(['Today', 'Next 7 days', 'No due date']);
    expect(sections[0].tone).toBe('today');
  });

  it('sorts by due date with undated last, and by estimate', () => {
    const { db } = fixture();
    const ix = buildIndex(db, NOW);
    const tasks = perspectiveTasks(ix, persp({}));
    expect(sortTasks(ix, tasks, 'due').slice(0, 2).map((t) => t.title)).toEqual(['Call Acme', 'Draft report']);
    expect(sortTasks(ix, tasks, 'estimate').slice(0, 2).map((t) => t.title)).toEqual(['Call Acme', 'Draft report']);
  });
});

describe('describeRule', () => {
  it('summarises nested rules', () => {
    const { db, tags } = fixture();
    const ix = buildIndex(db, NOW);
    expect(
      describeRule(ix, {
        kind: 'group',
        match: 'all',
        rules: [
          { kind: 'tags', tagIds: [tags.calls, tags.errands], match: 'any' },
          { kind: 'group', match: 'none', rules: [{ kind: 'status', status: 'flagged' }] },
          { kind: 'date', field: 'due', range: 'next', days: 7 },
        ],
      }),
    ).toBe('(Tagged Calls or Places ▸ Errands and Not Flagged and Due within the next 7 days)');
  });
});

describe('perspective ops', () => {
  it('creates, reorders, duplicates and deletes', () => {
    let db = emptyDatabase();
    let a: string, b: string;
    [db, a] = ops.createPerspective(db, { title: 'A' }, NOW);
    [db, b] = ops.createPerspective(db, { title: 'B' }, NOW);
    expect(db.perspectives[b].order).toBe(1);
    db = ops.shiftPerspective(db, b, -1, NOW);
    // Only the moved perspective changes position; it now sorts first.
    expect(Object.values(db.perspectives).sort(compareByOrder).map((p) => p.id)).toEqual([b, a]);
    expect(db.perspectives[a].order).toBe(0);
    let c: string;
    [db, c] = ops.duplicatePerspective(db, a, NOW);
    expect(db.perspectives[c].title).toBe('A copy');
    expect(db.perspectives[c].filter).not.toBe(db.perspectives[a].filter);
    db = ops.deletePerspective(db, a);
    expect(Object.keys(db.perspectives).sort()).toEqual([b, c].sort());
  });

  it('removes references when tags, projects or folders are deleted', () => {
    let { db, tags, projects, folders } = fixture();
    let pid: string;
    [db, pid] = ops.createPerspective(
      db,
      {
        filter: {
          kind: 'group',
          match: 'all',
          rules: [
            { kind: 'tags', tagIds: [tags.errands, tags.calls], match: 'any' },
            { kind: 'group', match: 'any', rules: [{ kind: 'containers', projectIds: [projects.acme, projects.house], folderIds: [folders.work] }] },
          ],
        },
      },
      NOW,
    );
    db = ops.deleteTag(db, tags.places); // also removes child tag Errands
    db = ops.deleteProject(db, projects.acme);
    db = ops.deleteFolder(db, folders.work, NOW);
    const [tagRule, group] = db.perspectives[pid].filter.rules;
    expect(tagRule).toEqual({ kind: 'tags', tagIds: [tags.calls], match: 'any' });
    expect(group.kind === 'group' && group.rules[0]).toEqual({ kind: 'containers', projectIds: [projects.house], folderIds: [] });
  });
});
