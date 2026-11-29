/// <reference types="jest" />
/** Multi-select on Android: long-press, selection bar, batch actions, one undo step. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

async function boot(url: string) {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, selectedTaskId: null, selectedIds: [], selecting: false });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

const task = (title: string) => Object.values(useStore.getState().db.tasks).find((t) => t.title === title)!;

async function selectTwoInboxActions() {
  await fireEvent(await screen.findByLabelText('Look into standing desks'), 'longPress');
  // In selection mode a plain tap toggles.
  await fireEvent.press(screen.getByLabelText('Call the dentist'));
  expect(useStore.getState().selectedIds).toHaveLength(2);
  expect(screen.getByText('2 selected')).toBeOnTheScreen();
}

test('the selection bar replaces the floating button and Complete applies to all, as one undo step', async () => {
  await boot('/inbox');
  expect(screen.getByLabelText('Quick entry')).toBeOnTheScreen();
  await selectTwoInboxActions();
  expect(screen.queryByLabelText('Quick entry')).toBeNull();
  const undoDepth = useStore.getState().past.length;
  await fireEvent.press(screen.getByLabelText('Complete'));
  expect(task('Look into standing desks').completedAt).not.toBeNull();
  expect(task('Call the dentist').completedAt).not.toBeNull();
  expect(useStore.getState().selecting).toBe(false);
  expect(useStore.getState().past.length).toBe(undoDepth + 1);
  expect(await screen.findByText('Completed 2 actions')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Undo'));
  expect(task('Look into standing desks').completedAt).toBeNull();
  expect(task('Call the dentist').completedAt).toBeNull();
});

test('More > Move to project moves every selected action', async () => {
  await boot('/inbox');
  await selectTwoInboxActions();
  await fireEvent.press(screen.getByLabelText('More actions'));
  await fireEvent.press(await screen.findByLabelText('Move to project…'));
  await fireEvent.press(await screen.findByText('Household'));
  const household = Object.values(useStore.getState().db.projects).find((p) => p.title === 'Household')!.id;
  expect(task('Look into standing desks').projectId).toBe(household);
  expect(task('Call the dentist').projectId).toBe(household);
  expect(await screen.findByText('Moved 2 actions to Household')).toBeOnTheScreen();
});

test('Move to project can create the project, and one Undo reverses both', async () => {
  await boot('/inbox');
  await selectTwoInboxActions();
  await fireEvent.press(screen.getByLabelText('More actions'));
  await fireEvent.press(await screen.findByLabelText('Move to project…'));
  const search = await screen.findByPlaceholderText('Search or create a project');
  await fireEvent.changeText(search, 'Home office');
  // An existing name isn't offered as new.
  expect(screen.queryByLabelText('New project Household')).toBeNull();
  await fireEvent.press(await screen.findByLabelText('New project Home office'));
  const created = Object.values(useStore.getState().db.projects).find((p) => p.title === 'Home office')!;
  expect(created).toBeDefined();
  expect(task('Look into standing desks').projectId).toBe(created.id);
  expect(task('Call the dentist').projectId).toBe(created.id);
  expect(await screen.findByText('Moved 2 actions to new project Home office')).toBeOnTheScreen();
  await act(async () => {
    useStore.getState().undo();
  });
  expect(Object.values(useStore.getState().db.projects).some((p) => p.title === 'Home office')).toBe(false);
  expect(task('Call the dentist').projectId).toBeNull();
});

test('Move to project can create the project inside a folder', async () => {
  await boot('/inbox');
  await selectTwoInboxActions();
  await fireEvent.press(screen.getByLabelText('More actions'));
  await fireEvent.press(await screen.findByLabelText('Move to project…'));
  await fireEvent.changeText(await screen.findByPlaceholderText('Search or create a project'), 'Desk setup');
  await fireEvent.press(await screen.findByLabelText('New project Desk setup in Work'));
  const work = Object.values(useStore.getState().db.folders).find((f) => f.title === 'Work')!;
  const created = Object.values(useStore.getState().db.projects).find((p) => p.title === 'Desk setup')!;
  expect(created.folderId).toBe(work.id);
  expect(task('Call the dentist').projectId).toBe(created.id);
});

test('Add tag can create the tag', async () => {
  await boot('/inbox');
  await selectTwoInboxActions();
  await fireEvent.press(screen.getByLabelText('More actions'));
  await fireEvent.press(await screen.findByLabelText('Add tag…'));
  await fireEvent.changeText(await screen.findByPlaceholderText('Search or create a tag'), 'Phone');
  await fireEvent.press(await screen.findByLabelText('New tag Phone'));
  const tag = Object.values(useStore.getState().db.tags).find((x) => x.title === 'Phone')!;
  expect(task('Look into standing desks').tagIds).toContain(tag.id);
  expect(task('Call the dentist').tagIds).toContain(tag.id);
});

test('More > Add tag adds the tag to each selected action', async () => {
  await boot('/inbox');
  await selectTwoInboxActions();
  await fireEvent.press(screen.getByLabelText('More actions'));
  await fireEvent.press(await screen.findByLabelText('Add tag…'));
  await fireEvent.press(await screen.findByText('Errands'));
  const errands = Object.values(useStore.getState().db.tags).find((t) => t.title === 'Errands')!.id;
  expect(task('Look into standing desks').tagIds).toContain(errands);
  expect(task('Call the dentist').tagIds).toContain(errands);
});

test('deselecting the last action leaves selection mode; Select all selects everything visible', async () => {
  await boot('/inbox');
  await fireEvent(await screen.findByLabelText('Look into standing desks'), 'longPress');
  await fireEvent.press(screen.getByLabelText('Look into standing desks'));
  expect(useStore.getState().selecting).toBe(false);
  await fireEvent(screen.getByLabelText('Call the dentist'), 'longPress');
  await fireEvent.press(screen.getByText('Select all'));
  expect(useStore.getState().selectedIds).toHaveLength(2);
  await fireEvent.press(screen.getByLabelText('Clear selection'));
  expect(useStore.getState().selecting).toBe(false);
  expect(useStore.getState().selectedIds).toEqual([]);
});

test('navigating away clears the selection', async () => {
  await boot('/inbox');
  await fireEvent(await screen.findByLabelText('Call the dentist'), 'longPress');
  const { router } = require('expo-router');
  await act(async () => router.push('/flagged'));
  expect(useStore.getState().selecting).toBe(false);
});
