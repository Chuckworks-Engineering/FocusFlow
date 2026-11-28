/// <reference types="jest" />
/** Naming projects without detours: tap the title to rename; new projects in a folder ask for a name. */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

async function boot(url: string) {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, selecting: false, selectedIds: [], collapsed: {}, focus: null });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

const project = (title: string) => Object.values(useStore.getState().db.projects).find((p) => p.title === title);

test('tapping a project’s title renames it in place, as one undo step', async () => {
  await boot('/inbox');
  const p = project('Spring cleaning')!;
  await act(async () => {
    router.push({ pathname: '/project/[id]', params: { id: p.id } });
  });
  await fireEvent.press(await screen.findByLabelText('Project name: Spring cleaning'));
  const input = await screen.findByDisplayValue('Spring cleaning');
  await fireEvent.changeText(input, '  Garage cleanup ');
  const pastBefore = useStore.getState().past.length;
  await fireEvent(input, 'submitEditing');
  await fireEvent(input, 'blur');
  expect(useStore.getState().db.projects[p.id].title).toBe('Garage cleanup');
  expect(useStore.getState().past.length).toBe(pastBefore + 1);
  expect(await screen.findByLabelText('Project name: Garage cleanup')).toBeOnTheScreen();

  // Escape (web) or an empty name leaves it as it was.
  await fireEvent.press(screen.getByLabelText('Project name: Garage cleanup'));
  const again = await screen.findByDisplayValue('Garage cleanup');
  await fireEvent.changeText(again, '   ');
  await fireEvent(again, 'blur');
  expect(useStore.getState().db.projects[p.id].title).toBe('Garage cleanup');
});

test('“New project in folder” asks for the name and opens the new project', async () => {
  const r = await boot('/projects');
  const folder = Object.values(useStore.getState().db.folders)[0];
  await fireEvent.press(await screen.findByLabelText(`Folder ${folder.title}`));
  await fireEvent.press(await screen.findByText('New project in folder'));
  await fireEvent.changeText(await screen.findByPlaceholderText('Name'), 'Plan the garden');
  await fireEvent.press(screen.getByText('Create'));
  const p = project('Plan the garden')!;
  expect(p).toBeDefined();
  expect(p.folderId).toBe(folder.id);
  expect(project('New Project')).toBeUndefined();
  expect(r.getPathname()).toBe(`/project/${p.id}`);
});

test('Project info: the name saves on Enter, and when leaving the screen without tapping elsewhere', async () => {
  await boot('/inbox');
  const p = project('Household')!;
  await act(async () => {
    router.push({ pathname: '/project-info/[id]', params: { id: p.id } });
  });
  const input = await screen.findByDisplayValue('Household');
  await fireEvent.changeText(input, 'Home');
  await fireEvent(input, 'submitEditing');
  expect(useStore.getState().db.projects[p.id].title).toBe('Home');

  await fireEvent.changeText(await screen.findByDisplayValue('Home'), 'Home and garden');
  await act(async () => {
    router.back();
  });
  expect(useStore.getState().db.projects[p.id].title).toBe('Home and garden');
});
