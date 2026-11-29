/// <reference types="jest" />
/** Dropping dragged actions on the Inbox or a project in the sidebar (#17). */
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';
import { dropActionsOn } from '../ui/dnd/dropActions';
import { dropTargets } from '../ui/dnd/dropTargets';

async function boot() {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, focus: null, selectedIds: [], selecting: false });
  const r = await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

const task = (title: string) => Object.values(useStore.getState().db.tasks).find((t) => t.title === title)!;
const project = (title: string) => Object.values(useStore.getState().db.projects).find((p) => p.title === title)!;

test('the phone menu offers no drop targets (only the wide sidebar does)', async () => {
  await boot();
  await screen.findByText('Call the dentist');
  expect(dropTargets.list()).toEqual([]);
});

test('dropping on a project moves the action there, as one undo step, with a message', async () => {
  await boot();
  await screen.findByText('Call the dentist');
  const household = project('Household');
  const before = useStore.getState().past.length;
  await act(async () => dropActionsOn(task('Call the dentist').id, { projectId: household.id, label: 'Household' }));
  expect(task('Call the dentist').projectId).toBe(household.id);
  expect(useStore.getState().past.length).toBe(before + 1);
  expect(await screen.findByText('Moved “Call the dentist” to Household')).toBeOnTheScreen();

  // Dropping it on the project it's already at the top of changes nothing.
  await act(async () => dropActionsOn(task('Call the dentist').id, { projectId: household.id, label: 'Household' }));
  expect(useStore.getState().past.length).toBe(before + 1);

  // Back to the Inbox.
  await act(async () => dropActionsOn(task('Call the dentist').id, { projectId: null, label: 'Inbox' }));
  expect(task('Call the dentist').projectId).toBeNull();
});

test('a dragged action that is part of a multi-selection takes the selection with it', async () => {
  await boot();
  await screen.findByText('Call the dentist');
  const a = task('Call the dentist').id;
  const b = task('Look into standing desks').id;
  const work = project('Quarterly report');
  await act(async () => {
    useStore.setState({ selectedIds: [a, b] });
  });
  await act(async () => dropActionsOn(b, { projectId: work.id, label: 'Quarterly report' }));
  expect(task('Call the dentist').projectId).toBe(work.id);
  expect(task('Look into standing desks').projectId).toBe(work.id);
  expect(useStore.getState().selectedIds).toEqual([]);
  expect(await screen.findByText('Moved 2 actions to Quarterly report')).toBeOnTheScreen();
});
