/// <reference types="jest" />
/**
 * Drag handles appear only where order is manual and can be changed. The drop logic itself is
 * tested in src/domain/__tests__/dragDrop.test.ts and moveTo.test.ts; the feel needs a phone.
 */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

async function boot(url: string) {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, selecting: false, selectedIds: [], collapsed: {}, focus: null, sorts: {} });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

test('Inbox rows have drag handles in manual order, not when sorted or while selecting', async () => {
  const r = await boot('/inbox');
  expect(await screen.findByLabelText('Reorder Call the dentist')).toBeOnTheScreen();
  // Tapping the handle doesn't open the action.
  await fireEvent.press(screen.getByLabelText('Reorder Call the dentist'));
  expect(r.getPathname()).toBe('/inbox');

  await act(async () => {
    useStore.getState().setSort('inbox', 'title');
  });
  expect(screen.queryByLabelText('Reorder Call the dentist')).toBeNull();
  await act(async () => {
    useStore.getState().setSort('inbox', 'manual');
  });
  expect(screen.getByLabelText('Reorder Call the dentist')).toBeOnTheScreen();

  const id = Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Call the dentist')!.id;
  await act(async () => {
    useStore.getState().startSelecting(id);
  });
  expect(screen.queryByLabelText('Reorder Call the dentist')).toBeNull();
});

test('the Projects library has handles on folders and projects', async () => {
  await boot('/projects');
  const db = useStore.getState().db;
  const folder = Object.values(db.folders)[0];
  const project = Object.values(db.projects).find((p) => p.status === 'active')!;
  expect(await screen.findByLabelText(`Reorder ${folder.title}`)).toBeOnTheScreen();
  expect(screen.getByLabelText(`Reorder ${project.title}`)).toBeOnTheScreen();
});

test('flat views (Flagged) have no handles', async () => {
  const r = await boot('/flagged');
  expect(r.getPathname()).toBe('/flagged');
  expect((await screen.findAllByText('Flagged')).length).toBeGreaterThan(0);
  expect(screen.queryAllByLabelText(/^Reorder /)).toHaveLength(0);
});
