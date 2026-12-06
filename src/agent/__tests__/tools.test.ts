/** The assistant tools on a headless device, syncing with an app device through an encrypted folder. */
import { describe, expect, it } from 'vitest';
import * as ops from '../../domain/ops';
import type { Database } from '../../domain/types';
import { connect } from '../../sync/engine';
import { MemoryTransport } from '../../sync/transport';
import { HeadlessDevice, memoryStore } from '../device';
import { AgentError, checkArgs, runTool, type ToolContext, TOOLS, toolsFor } from '../tools';

const ITER = 1000;

/** A clock that ticks a second per call, from a fixed local time (Sat 5 Dec 2026, 09:00). */
function clock(start = new Date(2026, 11, 5, 9)) {
  let t = start.getTime();
  return () => new Date((t += 1000));
}

async function setup() {
  const folder = new MemoryTransport();
  const { key } = await connect(folder, { create: 'open sesame' }, ITER);
  const now = clock();
  const app = await HeadlessDevice.open({ transport: folder, key, store: memoryStore(), name: 'Phone', platform: 'android', now });
  const store = memoryStore();
  const agent = await HeadlessDevice.open({ transport: folder, key, store, name: 'Claude (MCP)', now });
  const ctx: ToolContext = { refresh: () => agent.refresh(), edit: (fn) => agent.edit(fn), now };
  const run = (name: string, args: unknown = {}) => runTool(ctx, TOOLS, name, args) as Promise<any>;
  return { folder, key, now, app, agent, store, ctx, run };
}

const titles = (db: Database) =>
  Object.values(db.tasks)
    .map((t) => t.title)
    .sort();

describe('HeadlessDevice', () => {
  it('syncs like any other device and records itself in the device list', async () => {
    const { app, agent, store, folder, key, now } = await setup();
    await app.edit((db, n) => ops.createTask(db, { title: 'Renew passport' }, n));
    expect(titles(await agent.refresh())).toEqual(['Renew passport']);
    await agent.edit((db, n) => ops.createTask(db, { title: 'Book dentist' }, n));
    expect(titles(await app.refresh())).toEqual(['Book dentist', 'Renew passport']);
    expect(Object.values(app.db.devices).map((d) => d.name).sort()).toEqual(['Claude (MCP)', 'Phone']);

    // Reopened from its saved state, it keeps its id and data.
    const again = await HeadlessDevice.open({ transport: folder, key, store, name: 'Claude (MCP)', now });
    expect(again.deviceId).toBe(agent.deviceId);
    expect(titles(again.db)).toEqual(['Book dentist', 'Renew passport']);
  });

  it('concurrent changes on the app and the agent merge', async () => {
    const { app, agent } = await setup();
    const { result: id } = await app.edit((db, n) => ops.createTask(db, { title: 'Draft report' }, n));
    await agent.refresh();
    await app.edit((db, n) => ops.updateTask(db, id!, { title: 'Draft Q4 report' }, n)); // not yet synced to the agent's copy…
    await agent.edit((db, n) => ops.updateTask(db, id!, { flagged: true }, n)); // …which pulls first anyway
    const a = await app.refresh();
    const b = await agent.refresh();
    expect(a.tasks[id!]).toMatchObject({ title: 'Draft Q4 report', flagged: true });
    expect(b.tasks[id!]).toEqual(a.tasks[id!]);
  });

  it('two processes sharing one saved replica (with a lock) act as one device', async () => {
    const folder = new MemoryTransport();
    const { key } = await connect(folder, { create: 'pw' }, ITER);
    const shared = memoryStore();
    let lock = Promise.resolve();
    const store = {
      ...shared,
      load: () => shared.load(),
      save: (s: Parameters<typeof shared.save>[0]) => shared.save(s),
      exclusive<T>(fn: () => Promise<T>): Promise<T> {
        const run = lock.then(fn);
        lock = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    };
    const now = clock();
    const one = await HeadlessDevice.open({ transport: folder, key, store, name: 'Claude (MCP)', now });
    const two = await HeadlessDevice.open({ transport: folder, key, store, name: 'Claude (MCP)', now });
    expect(two.deviceId).toBe(one.deviceId);
    await Promise.all([
      one.edit((db, n) => ops.createTask(db, { title: 'From one' }, n)),
      two.edit((db, n) => ops.createTask(db, { title: 'From two' }, n)),
    ]);
    const phone = await HeadlessDevice.open({ transport: folder, key, store: memoryStore(), name: 'Phone', now });
    expect(titles(phone.db)).toEqual(['From one', 'From two']);
    expect(titles(await one.refresh())).toEqual(['From one', 'From two']);
    expect(Object.values(phone.db.devices).map((d) => d.name).sort()).toEqual(['Claude (MCP)', 'Phone']);
  });

  it('an edit that changes nothing writes nothing', async () => {
    const { agent, folder } = await setup();
    const before = (await folder.listBatches()).length;
    await agent.edit((db) => db);
    expect((await folder.listBatches()).length).toBe(before);
  });
});

describe('tools', () => {
  it('add_task understands Quick Entry, and the app sees the result', async () => {
    const { app, run } = await setup();
    await app.edit((db, n) => ops.createProject(db, { title: 'Meridian launch' }, n));
    const r = await run('add_task', { text: 'Email Alex the slides #work ::Meridian ! @due(tomorrow 3pm) @est(20m)', note: 'Use the v2 deck' });
    expect(r.added).toMatchObject({
      title: 'Email Alex the slides',
      project: { title: 'Meridian launch' },
      tags: ['work'],
      flagged: true,
      estimateMinutes: 20,
      note: 'Use the v2 deck',
    });
    expect(r.added.due).toMatch(/^2026-12-06T15:00:00[+-]\d\d:\d\d$/);
    const db = await app.refresh();
    expect(db.tasks[r.added.id].title).toBe('Email Alex the slides');
  });

  it('add_task reports shorthand it could not read', async () => {
    const { run } = await setup();
    const r = await run('add_task', { text: 'Thing @due(someday-ish)' });
    expect(r.notUnderstood).toEqual(['due: “someday-ish”']);
  });

  it('list_view shows the inbox and today, and forecast “past” shows overdue actions', async () => {
    const { app, run } = await setup();
    await app.edit((db, n) => ops.createTask(db, { title: 'Loose idea' }, n));
    await app.edit((db, n) => ops.createTask(db, { title: 'Pay invoice', dueDate: new Date(2026, 11, 1, 17).toISOString() }, n));
    const inbox = await run('list_view', { view: 'inbox' });
    expect(inbox.sections.flatMap((s: any) => s.items.map((i: any) => i.title)).sort()).toEqual(['Loose idea', 'Pay invoice']);
    const today = await run('list_view', { view: 'today' });
    const todayItems = today.sections.flatMap((s: any) => s.items);
    expect(todayItems.map((i: any) => i.title)).toEqual(['Pay invoice']);
    expect(todayItems[0].overdue).toBe(true);
    const past = await run('list_view', { view: 'forecast', date: 'past' });
    expect(past.sections.flatMap((s: any) => s.items.map((i: any) => i.title))).toEqual(['Pay invoice']);
    await expect(run('list_view', { view: 'forecast', date: 'next week' })).rejects.toThrow(AgentError);
  });

  it('limits long lists and says how many were left out', async () => {
    const { app, run } = await setup();
    await app.edit((db, n) => {
      for (let i = 0; i < 5; i++) [db] = ops.createTask(db, { title: `Item ${i}` }, n);
      return db;
    });
    const r = await run('list_view', { view: 'inbox', limit: 2 });
    expect(r.sections.flatMap((s: any) => s.items)).toHaveLength(2);
    expect(r.omitted).toBe(3);
  });

  it('changes actions: update, complete, reopen, drop, move', async () => {
    const { app, run } = await setup();
    const { result: pid } = await app.edit((db, n) => ops.createProject(db, { title: 'Home' }, n));
    const { id } = (await run('add_task', { text: 'Fix the gate' })).added;

    let t = await run('update_task', { id, title: 'Fix the garden gate', due: 'fri 5pm', flagged: true, estimateMinutes: 45 });
    expect(t).toMatchObject({ title: 'Fix the garden gate', flagged: true, estimateMinutes: 45 });
    expect(t.due).toMatch(/^2026-12-11T17:00/);
    t = await run('update_task', { id, due: null });
    expect(t.due).toBeNull();
    await expect(run('update_task', { id, due: 'whenever' })).rejects.toThrow(/Couldn’t read the due date/);

    t = await run('move_task', { id, projectId: pid });
    expect(t.project).toEqual({ id: pid, title: 'Home' });
    const { id: sub } = (await run('add_task', { text: 'Buy hinges', parentId: id })).added;
    expect((await run('get_task', { id })).children.map((c: any) => c.id)).toEqual([sub]);
    await expect(run('move_task', { id, parentId: sub })).rejects.toThrow(/own sub-actions/);

    expect((await run('complete_task', { id: sub })).status).toBe('completed');
    expect((await run('reopen_task', { id: sub })).status).not.toBe('completed');
    expect((await run('drop_task', { id: sub })).status).toBe('dropped');
    expect((await run('drop_task', { id: sub, dropped: false })).status).not.toBe('dropped');

    const db = await app.refresh();
    expect(db.tasks[id]).toMatchObject({ title: 'Fix the garden gate', projectId: pid, dueDate: null });
    await expect(run('complete_task', { id: 'nope' })).rejects.toThrow('No action with id “nope”.');
  });

  it('set_tags creates tags and cascades from a project like the app', async () => {
    const { app, run } = await setup();
    const p = await run('create_project', { title: 'Move house', type: 'sequential' });
    expect(p).toMatchObject({ title: 'Move house', type: 'sequential', status: 'active' });
    const { id } = (await run('add_task', { text: 'Book movers', projectId: p.id })).added;
    expect((await run('set_tags', { id: p.id, add: ['Errands'] })).tags).toEqual(['Errands']);
    expect((await run('get_task', { id })).tags).toEqual(['Errands']);
    expect((await run('set_tags', { id, add: ['Phone'], remove: ['errands'] })).tags).toEqual(['Phone']);
    await run('set_tags', { id: p.id, remove: ['Errands'] });
    const db = await app.refresh();
    expect(db.projects[p.id].tagIds).toEqual([]);
    expect((await run('list_tags')).map((t: any) => t.path).sort()).toEqual(['Errands', 'Phone']);
  });

  it('reads projects, perspectives and search results; marks reviews', async () => {
    const { app, run } = await setup();
    const { result: pid } = await app.edit((db, n) => ops.createProject(db, { title: 'Garden', note: 'Spring planting' }, n));
    await app.edit((db, n) => ops.createTask(db, { title: 'Order seeds', projectId: pid }, n));
    await app.edit((db, n) => ops.createPerspective(db, { title: 'Flagged now', filter: { kind: 'group', match: 'all', rules: [{ kind: 'status', status: 'flagged' }] } }, n));

    expect((await run('list_projects')).map((p: any) => p.title)).toEqual(['Garden']);
    const project = await run('get_project', { id: pid });
    expect(project.project).toMatchObject({ title: 'Garden', note: 'Spring planting', remaining: 1 });
    expect(project.sections.flatMap((s: any) => s.items.map((i: any) => i.title))).toEqual(['Order seeds']);

    const search = await run('search', { query: 'seeds' });
    expect(search.sections.flatMap((s: any) => s.items.map((i: any) => i.title))).toEqual(['Order seeds']);

    const perspectives = await run('list_perspectives');
    expect(perspectives).toEqual([expect.objectContaining({ title: 'Flagged now', count: 0 })]);
    expect((await run('show_perspective', { perspective: 'flagged NOW' })).perspective.title).toBe('Flagged now');
    await expect(run('show_perspective', { perspective: 'Nope' })).rejects.toThrow(AgentError);

    const reviewed = await run('mark_reviewed', { projectId: pid });
    expect(reviewed.reviewDue).toBe(false);
  });
});

describe('argument checks and read-only mode', () => {
  it('rejects unknown, missing and mistyped arguments', () => {
    const schema = TOOLS.find((t) => t.name === 'update_task')!.inputSchema;
    expect(() => checkArgs(schema, { id: 'x', colour: 'red' })).toThrow('Unknown argument “colour”.');
    expect(() => checkArgs(schema, {})).toThrow('Missing argument “id”.');
    expect(() => checkArgs(schema, { id: 'x', flagged: 'yes' })).toThrow('“flagged” must be boolean.');
    expect(() => checkArgs(schema, { id: 'x', due: 5 })).toThrow('“due” must be string or null.');
    expect(checkArgs(schema, { id: 'x', due: null })).toEqual({ id: 'x', due: null });
    const view = TOOLS.find((t) => t.name === 'list_view')!.inputSchema;
    expect(() => checkArgs(view, { view: 'everything' })).toThrow(/must be one of/);
    expect(() => checkArgs(view, [])).toThrow('Arguments must be an object.');
  });

  it('read-only mode offers only tools that change nothing', async () => {
    const readOnly = toolsFor(true);
    expect(readOnly.map((t) => t.name).sort()).toEqual(
      ['get_project', 'get_task', 'list_perspectives', 'list_projects', 'list_tags', 'list_view', 'search', 'show_perspective'].sort(),
    );
    const { ctx, agent } = await setup();
    await expect(runTool(ctx, readOnly, 'add_task', { text: 'x' })).rejects.toThrow('No tool “add_task”.');
    expect(Object.keys(agent.db.tasks)).toHaveLength(0);
  });

  it('every tool has a description and a closed object schema', () => {
    for (const t of TOOLS) {
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
      for (const r of t.inputSchema.required ?? []) expect(t.inputSchema.properties).toHaveProperty(r);
    }
  });
});
