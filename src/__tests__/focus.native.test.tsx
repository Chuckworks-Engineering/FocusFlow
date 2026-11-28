/// <reference types="jest" />
/** Focus mode on Android: picker, effect on views, pill, project toggle, persistence. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

async function boot(url: string) {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, selectedTaskId: null, selectedProjectId: null, focusPickerOpen: false });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

const projectId = (title: string) => Object.values(useStore.getState().db.projects).find((p) => p.title === title)!.id;

afterEach(async () => {
  await act(async () => useStore.getState().setFocus(null));
});

test('focusing on a folder from the picker limits every view', async () => {
  await boot('/');
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByLabelText('Focus'));
  await fireEvent.press(await screen.findByLabelText('Folder Work'));
  await fireEvent(screen.getByLabelText('Keep showing the Inbox'), 'valueChange', false);
  // The dialog title is also "Focus"; the button is the last match.
  const focusButtons = screen.getAllByText('Focus');
  await fireEvent.press(focusButtons[focusButtons.length - 1]);
  const focus = useStore.getState().focus!;
  expect(focus.folderIds).toHaveLength(1);
  expect(focus.includeInbox).toBe(false);

  // The drawer's library shows only the Work folder's project.
  expect(screen.getByLabelText(/Focused on Work/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Open menu'));
  expect(await screen.findByText('Quarterly report')).toBeOnTheScreen();
  expect(screen.queryByText('Spring cleaning')).toBeNull();
  await fireEvent.press(screen.getAllByLabelText('Close menu')[0]);

  // Flagged: only Work actions (the Inbox's flagged action is hidden).
  const { router } = require('expo-router');
  await act(async () => router.push('/flagged'));
  expect((await screen.findAllByText('Pull numbers from finance')).length).toBeGreaterThan(0);
  expect(screen.queryByText('Look into standing desks')).toBeNull();
});

test('the Inbox stays visible by default, and leaving focus from the pill restores everything', async () => {
  await boot('/inbox');
  await act(async () => useStore.getState().setFocus({ projectIds: [projectId('Household')], folderIds: [], includeInbox: true }));
  expect(await screen.findByText('Look into standing desks')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Leave focus'));
  expect(useStore.getState().focus).toBeNull();
});

test('project screen toggles focus on that project', async () => {
  await boot('/');
  const id = projectId('Spring cleaning');
  const { router } = require('expo-router');
  await act(async () => router.push(`/project/${id}`));
  await fireEvent.press(await screen.findByLabelText('Project actions'));
  await fireEvent.press(await screen.findByLabelText('Focus on this project'));
  expect(useStore.getState().focus).toEqual({ projectIds: [id], folderIds: [], includeInbox: true });
  await fireEvent.press(await screen.findByLabelText('Project actions'));
  await fireEvent.press(await screen.findByLabelText('Leave focus on this project'));
  expect(useStore.getState().focus).toBeNull();
});

test('a project outside the focus can still be opened, with a note', async () => {
  await boot('/');
  await act(async () => useStore.getState().setFocus({ projectIds: [projectId('Household')], folderIds: [], includeInbox: true }));
  const { router } = require('expo-router');
  await act(async () => router.push(`/project/${projectId('Quarterly report')}`));
  expect(await screen.findByText('This project is outside your current focus.')).toBeOnTheScreen();
  expect(screen.getAllByText('Pull numbers from finance').length).toBeGreaterThan(0);
});

test('focus is remembered across restarts but is not part of undo', async () => {
  await boot('/');
  const id = projectId('Household');
  const pastBefore = useStore.getState().past.length;
  await act(async () => useStore.getState().setFocus({ projectIds: [id], folderIds: [], includeInbox: false }));
  expect(useStore.getState().past.length).toBe(pastBefore);
  // Let the (mocked, promise-based) prefs write finish.
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
  // Simulate a restart: forget in-memory focus, hydrate again from storage.
  useStore.setState({ focus: null, hydrated: false });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  expect(useStore.getState().focus).toEqual({ projectIds: [id], folderIds: [], includeInbox: false });
});
