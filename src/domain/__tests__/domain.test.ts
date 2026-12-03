import { describe, expect, it } from 'vitest';
import { addMonths } from '../dates';
import {
  completeTask,
  createProject,
  createTag,
  createTask,
  deleteTag,
  indentTask,
  markReviewed,
  moveTask,
  outdentTask,
  shiftTask,
  uncompleteTask,
  updateProject,
  updateTag,
} from '../ops';
import { parseDate } from '../parseDate';
import { badgeCounts, flaggedSections, forecastSections, inboxSections, reviewProjects } from '../perspectives';
import { matchProject, parseEstimate, parseQuickEntry, parseQuickEntryList } from '../quickEntry';
import { nextOccurrence } from '../repeat';
import { buildIndex } from '../status';
import { type Database, emptyDatabase } from '../types';

// Friday 27 Nov 2026, 10:00 local time
const NOW = new Date(2026, 10, 27, 10, 0, 0);
const d = (y: number, m: number, day: number, h = 0, min = 0) => new Date(y, m - 1, day, h, min);

describe('parseDate', () => {
  it.each([
    ['today', d(2026, 11, 27)],
    ['tom', d(2026, 11, 28)],
    ['tomorrow 5pm', d(2026, 11, 28, 17)],
    ['mon', d(2026, 11, 30)],
    ['fri', d(2026, 12, 4)], // never today
    ['next tues at 9:30am', d(2026, 12, 1, 9, 30)],
    ['3d', d(2026, 11, 30)],
    ['in 2 weeks', d(2026, 12, 11)],
    ['+1m', d(2026, 12, 27)],
    ['2026-12-25', d(2026, 12, 25)],
    ['12/25', d(2026, 12, 25)],
    ['1/5', d(2027, 1, 5)], // past date rolls to next year
    ['dec 25 noon', d(2026, 12, 25, 12)],
    ['25 december 2027', d(2027, 12, 25)],
    ['5pm', d(2026, 11, 27, 17)],
    ['17:00', d(2026, 11, 27, 17)],
  ])('%s', (input, expected) => {
    expect(parseDate(input, NOW)?.getTime()).toBe(expected.getTime());
  });

  it('applies default time', () => {
    expect(parseDate('tomorrow', NOW, '17:00')?.getTime()).toBe(d(2026, 11, 28, 17).getTime());
  });

  it.each(['', 'blah', '2/30', '13/1', '5', 'mo'])('rejects %j', (input) => {
    expect(parseDate(input, NOW)).toBeNull();
  });
});

describe('dates', () => {
  it('clamps month arithmetic', () => {
    expect(addMonths(d(2027, 1, 31), 1).getDate()).toBe(28);
  });
});

describe('nextOccurrence', () => {
  const completed = d(2026, 11, 27, 10);
  it('fixed shifts existing dates', () => {
    const r = nextOccurrence(
      { method: 'fixed', unit: 'week', interval: 1 },
      { deferDate: d(2026, 11, 20).toISOString(), dueDate: d(2026, 11, 21, 17).toISOString() },
      completed,
    );
    expect(new Date(r.deferDate!).getTime()).toBe(d(2026, 11, 27).getTime());
    expect(new Date(r.dueDate!).getTime()).toBe(d(2026, 11, 28, 17).getTime());
  });
  it('dueAgain counts from completion, keeps time and defer offset', () => {
    const r = nextOccurrence(
      { method: 'dueAgain', unit: 'day', interval: 3 },
      { deferDate: d(2026, 11, 1, 9).toISOString(), dueDate: d(2026, 11, 2, 17).toISOString() },
      completed,
    );
    expect(new Date(r.dueDate!).getTime()).toBe(d(2026, 11, 30, 17).getTime());
    expect(new Date(r.deferDate!).getTime()).toBe(d(2026, 11, 29, 9).getTime());
  });
  it('deferAgain with no dates defers from completion', () => {
    const r = nextOccurrence({ method: 'deferAgain', unit: 'month', interval: 1 }, { deferDate: null, dueDate: null }, completed);
    expect(new Date(r.deferDate!).getTime()).toBe(d(2026, 12, 27).getTime());
    expect(r.dueDate).toBeNull();
  });
});

function fixture() {
  let db: Database = emptyDatabase();
  let pid: string;
  [db, pid] = createProject(db, { title: 'Plan trip', type: 'sequential' }, NOW);
  let a: string, b: string, c: string;
  [db, a] = createTask(db, { title: 'Pick dates', projectId: pid }, NOW);
  [db, b] = createTask(db, { title: 'Book flights', projectId: pid }, NOW);
  [db, c] = createTask(db, { title: 'Book hotel', projectId: pid }, NOW);
  return { db, pid, a, b, c };
}

describe('availability', () => {
  it('sequential projects only make the first remaining task available', () => {
    const { db, a, b, c } = fixture();
    const ix = buildIndex(db, NOW);
    expect(ix.status(a).available).toBe(true);
    expect(ix.status(b).blockReason).toBe('sequential');
    expect(ix.projectInfo(ix.db.tasks[a].projectId!).nextActionId).toBe(a);
    const after = buildIndex(completeTask(db, a, NOW), NOW);
    expect(after.status(b).available).toBe(true);
    expect(after.status(c).available).toBe(false);
  });

  it('parallel projects make every task available', () => {
    const { db, pid, b } = fixture();
    const ix = buildIndex(updateProject(db, pid, { type: 'parallel' }, NOW), NOW);
    expect(ix.status(b).available).toBe(true);
  });

  it('future defer dates block, and are inherited from the project', () => {
    let { db, pid, a } = fixture();
    db = updateProject(db, pid, { deferDate: d(2026, 12, 1).toISOString() }, NOW);
    const s = buildIndex(db, NOW).status(a);
    expect(s.blockReason).toBe('deferred');
    expect(s.effectiveDefer?.getTime()).toBe(d(2026, 12, 1).getTime());
  });

  it('on-hold projects and tags block tasks', () => {
    let { db, pid, a } = fixture();
    expect(buildIndex(updateProject(db, pid, { status: 'onHold' }, NOW), NOW).status(a).blockReason).toBe('onHold');
    let tag: string;
    [db, tag] = createTag(db, 'Waiting', null, NOW);
    db = { ...db, tasks: { ...db.tasks, [a]: { ...db.tasks[a], tagIds: [tag] } } };
    db = updateTag(db, tag, { status: 'onHold' }, NOW);
    expect(buildIndex(db, NOW).status(a).blockReason).toBe('onHold');
  });

  it('due date inherits the earliest container date and computes overdue/due soon', () => {
    let { db, pid, a } = fixture();
    db = updateProject(db, pid, { dueDate: d(2026, 11, 28, 17).toISOString() }, NOW);
    const s = buildIndex(db, NOW).status(a);
    expect(s.dueSoon).toBe(true);
    expect(s.overdue).toBe(false);
    db = updateProject(db, pid, { dueDate: d(2026, 11, 26).toISOString() }, NOW);
    expect(buildIndex(db, NOW).status(a).overdue).toBe(true);
  });

  it('dropped projects remove their tasks from remaining', () => {
    const { db, pid, a } = fixture();
    expect(buildIndex(updateProject(db, pid, { status: 'dropped' }, NOW), NOW).status(a).remaining).toBe(false);
  });
});

describe('outline operations', () => {
  it('indents, outdents and reorders', () => {
    let { db, a, b, c } = fixture();
    db = indentTask(db, b, NOW);
    expect(db.tasks[b].parentId).toBe(a);
    db = indentTask(db, c, NOW);
    expect(db.tasks[c].parentId).toBe(a);
    db = shiftTask(db, c, -1, NOW);
    let ix = buildIndex(db, NOW);
    expect(ix.childrenOfTask.get(a)!.map((t) => t.id)).toEqual([c, b]);
    db = outdentTask(db, c, NOW);
    ix = buildIndex(db, NOW);
    expect(db.tasks[c].parentId).toBeNull();
    expect(ix.rootsOfProject.get(db.tasks[a].projectId!)!.map((t) => t.id)).toEqual([a, c]);
  });

  it('moving a group into the inbox carries its children', () => {
    let { db, a, b } = fixture();
    db = indentTask(db, b, NOW);
    db = moveTask(db, a, { projectId: null, parentId: null }, NOW);
    expect(db.tasks[a].projectId).toBeNull();
    expect(db.tasks[b].projectId).toBeNull();
    expect(inboxSections(buildIndex(db, NOW), 'remaining', new Set())[0].rows).toHaveLength(2);
  });

  it('refuses to move a task inside its own subtree', () => {
    let { db, a, b } = fixture();
    db = indentTask(db, b, NOW);
    expect(moveTask(db, a, { projectId: null, parentId: b }, NOW)).toBe(db);
  });
});

describe('completion', () => {
  it('completing the last child completes the group and the project when opted in', () => {
    let { db, pid, a, b, c } = fixture();
    db = updateProject(db, pid, { completeWithLastAction: true }, NOW);
    db = indentTask(db, b, NOW);
    db = indentTask(db, c, NOW);
    db = completeTask(db, b, NOW);
    expect(db.tasks[a].completedAt).toBeNull();
    db = completeTask(db, c, NOW);
    expect(db.tasks[a].completedAt).not.toBeNull();
    expect(db.projects[pid].status).toBe('completed');
    db = uncompleteTask(db, c, NOW);
    expect(db.tasks[a].completedAt).toBeNull();
    expect(db.projects[pid].status).toBe('active');
  });

  it('repeating tasks spawn the next occurrence', () => {
    let { db, a } = fixture();
    db = {
      ...db,
      tasks: {
        ...db.tasks,
        [a]: { ...db.tasks[a], dueDate: d(2026, 11, 27, 17).toISOString(), repeat: { method: 'fixed', unit: 'week', interval: 1 } },
      },
    };
    db = completeTask(db, a, NOW);
    const clones = Object.values(db.tasks).filter((t) => t.title === 'Pick dates');
    expect(clones).toHaveLength(2);
    const next = clones.find((t) => !t.completedAt)!;
    expect(new Date(next.dueDate!).getTime()).toBe(d(2026, 12, 4, 17).getTime());
    // The new occurrence takes the original's place in the sequence.
    expect(buildIndex(db, NOW).status(next.id).available).toBe(true);
  });
});

describe('tags', () => {
  it('deleting a tag removes it and its children from tasks', () => {
    let { db, a } = fixture();
    let parent: string, child: string;
    [db, parent] = createTag(db, 'Places', null, NOW);
    [db, child] = createTag(db, 'Home', parent, NOW);
    db = { ...db, tasks: { ...db.tasks, [a]: { ...db.tasks[a], tagIds: [child] } } };
    db = deleteTag(db, parent);
    expect(Object.keys(db.tags)).toHaveLength(0);
    expect(db.tasks[a].tagIds).toEqual([]);
  });
});

describe('quick entry', () => {
  it('parses tokens', () => {
    const r = parseQuickEntry('Call Alex #calls #waiting_for ::Plan tr ! @due(fri 3pm) @est(1h30m)', NOW);
    expect(r.title).toBe('Call Alex');
    expect(r.tagNames).toEqual(['calls', 'waiting for']);
    expect(r.projectQuery).toBe('Plan tr');
    expect(r.flagged).toBe(true);
    expect(r.due?.getTime()).toBe(d(2026, 12, 4, 15).getTime());
    expect(r.estimatedMinutes).toBe(90);
    expect(r.errors).toEqual([]);
  });
  it('keeps punctuation in titles and reports bad dates', () => {
    const r = parseQuickEntry('Buy milk! @due(someday)', NOW);
    expect(r.title).toBe('Buy milk!');
    expect(r.flagged).toBe(false);
    expect(r.errors).toHaveLength(1);
  });
  it('reads a pasted list as one action per line, each with its own shorthand', () => {
    const list = parseQuickEntryList('Call Alex #calls\n\nPay the invoice ::Q1 Planning !\nBuy milk @due(fri 3pm)', NOW);
    expect(list.map((r) => r.title)).toEqual(['Call Alex', 'Pay the invoice', 'Buy milk']);
    expect(list[0].tagNames).toEqual(['calls']);
    expect(list[1].projectQuery).toBe('Q1 Planning');
    expect(list[1].flagged).toBe(true);
    expect(list[2].due?.getTime()).toBe(d(2026, 12, 4, 15).getTime());
  });

  it('drops the list markers people paste, and lines with no title', () => {
    const list = parseQuickEntryList('- Call Alex\n* Pay rent\n1. Water plants\n2) Book flights\n- [ ] Tidy desk\n- [x] Post the letter\n#just_a_tag\n   \n', NOW);
    expect(list.map((r) => r.title)).toEqual(['Call Alex', 'Pay rent', 'Water plants', 'Book flights', 'Tidy desk', 'Post the letter']);
  });

  it('reads Windows line endings and a single line the same way as before', () => {
    const list = parseQuickEntryList('Call Alex #calls\r\nBuy milk', NOW);
    expect(list.map((r) => r.title)).toEqual(['Call Alex', 'Buy milk']);
    expect(parseQuickEntryList('', NOW)).toEqual([]);
    expect(parseQuickEntryList('   ', NOW)).toEqual([]);
  });

  it('matches projects', () => {
    const { db, pid } = fixture();
    expect(matchProject(db, 'plan')).toBe(pid);
    expect(matchProject(db, 'trip')).toBe(pid);
    expect(matchProject(db, 'zzz')).toBeNull();
  });
  it.each([
    ['15m', 15],
    ['1h', 60],
    ['2h 15m', 135],
    ['45', 45],
    ['x', null],
  ])('estimate %s', (s, n) => expect(parseEstimate(s)).toBe(n));
});

describe('perspectives', () => {
  it('forecast buckets overdue and today, and badges count them', () => {
    let { db, pid, a, b } = fixture();
    db = updateProject(db, pid, { type: 'parallel' }, NOW);
    db = { ...db, tasks: { ...db.tasks } };
    db.tasks[a] = { ...db.tasks[a], dueDate: d(2026, 11, 25).toISOString(), flagged: true };
    db.tasks[b] = { ...db.tasks[b], dueDate: d(2026, 11, 27, 17).toISOString() };
    const ix = buildIndex(db, NOW);
    const sections = forecastSections(ix);
    expect(sections.find((s) => s.key === 'past')!.rows).toHaveLength(1);
    expect(sections.find((s) => s.key === 'd0')!.rows).toHaveLength(1);
    const badges = badgeCounts(ix);
    expect(badges.forecast).toBe(2);
    expect(badges.forecastOverdue).toBe(true);
    expect(badges.flagged).toBe(1);
    expect(flaggedSections(ix, 'available')[0].rows).toHaveLength(1);
  });

  it('review lists projects whose review date has arrived', () => {
    let { db, pid } = fixture();
    expect(reviewProjects(buildIndex(db, NOW))).toHaveLength(0);
    const later = new Date(NOW.getTime() + 8 * 86400000);
    expect(reviewProjects(buildIndex(db, later))).toHaveLength(1);
    db = markReviewed(db, pid, later);
    expect(reviewProjects(buildIndex(db, later))).toHaveLength(0);
  });
});
