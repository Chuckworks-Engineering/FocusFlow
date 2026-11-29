/// <reference types="jest" />
/** The Anytime and Someday perspectives. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { anytimeSections } from '../domain/perspectives';
import { buildIndex } from '../domain/status';
import { useStore } from '../store/useStore';

async function boot(url: string) {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, focus: null, drawerOpen: false, quickEntryOpen: false, collapsed: {} });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

test('both are in the menu', async () => {
  const r = await boot('/inbox');
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByText('Anytime'));
  expect(r.getPathname()).toBe('/anytime');
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByText('Someday'));
  expect(r.getPathname()).toBe('/someday');
});

test('Anytime lists undated available actions by project; adding there goes to the Inbox', async () => {
  await boot('/anytime');
  const db = useStore.getState().db;
  const sections = anytimeSections(buildIndex(db));
  expect(sections.length).toBeGreaterThan(0);
  const first = sections[0].rows[0];
  expect(first.kind).toBe('task');
  expect((await screen.findAllByText(db.tasks[(first as { taskId: string }).taskId].title)).length).toBeGreaterThan(0);
  expect(screen.getAllByText(sections[0].title!).length).toBeGreaterThan(0);
  await fireEvent.changeText(screen.getByLabelText('Add action'), 'Tidy the desk');
  await fireEvent(screen.getByLabelText('Add action'), 'submitEditing');
  const added = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Tidy the desk')!;
  expect(added.projectId).toBeNull();
  expect(await screen.findByText('Tidy the desk')).toBeOnTheScreen();
});

test('Someday shows on-hold projects and Someday-tagged actions, and adds with the tag', async () => {
  await boot('/someday');
  expect(await screen.findByText('Nothing parked for someday')).toBeOnTheScreen();
  let tagId = '';
  await act(async () => {
    useStore.getState().commit((db) => {
      const project = Object.values(db.projects).find((p) => p.title === 'Household')!;
      let next = ops.updateProject(db, project.id, { status: 'onHold' });
      [next, tagId] = ops.createTag(next, 'Someday', null);
      return ops.createTask(next, { title: 'Learn to sail', tagIds: [tagId] })[0];
    });
  });
  expect(await screen.findByText('Projects on hold')).toBeOnTheScreen();
  expect(screen.getByText('Household')).toBeOnTheScreen();
  expect(screen.getByText('Tagged Someday')).toBeOnTheScreen();
  expect(screen.getByText('Learn to sail')).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText('Add action'), 'Write a book');
  await fireEvent(screen.getByLabelText('Add action'), 'submitEditing');
  const added = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Write a book')!;
  expect(added.tagIds).toEqual([tagId]);
});

test('tagging an Inbox action Someday moves it out of the Inbox and the Inbox count', async () => {
  await boot('/inbox');
  expect(await screen.findByText('Call the dentist')).toBeOnTheScreen();
  const before = Object.values(useStore.getState().db.tasks).filter((t) => !t.projectId && !t.parentId && !t.completedAt).length;
  await act(async () => {
    useStore.getState().commit((db) => {
      const [next, tag] = ops.createTag(db, 'Someday', null);
      const task = Object.values(next.tasks).find((t) => t.title === 'Call the dentist')!;
      return ops.updateTask(next, task.id, { tagIds: [...task.tagIds, tag] });
    });
  });
  expect(screen.queryByText('Call the dentist')).toBeNull();
  expect(screen.getByText(`${before - 1} ${before - 1 === 1 ? 'action' : 'actions'}`)).toBeOnTheScreen();
});
