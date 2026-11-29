/// <reference types="jest" />
/** Selecting several projects on the Projects screen, and holding a whole folder. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

async function boot(url = '/projects') {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, focus: null, collapsed: {}, drawerOpen: false });
  await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
}

const project = (title: string) => Object.values(useStore.getState().db.projects).find((p) => p.title === title)!;

test('long-press selects projects; the bar puts them on hold, resumes and moves them, one undo step each', async () => {
  await boot();
  await fireEvent(await screen.findByLabelText('Project Household'), 'longPress');
  await fireEvent.press(screen.getByLabelText('Project Spring cleaning'));
  expect(screen.getByText('2 projects')).toBeOnTheScreen();
  const past = useStore.getState().past.length;
  await fireEvent.press(screen.getByLabelText('On Hold'));
  expect(project('Household').status).toBe('onHold');
  expect(project('Spring cleaning').status).toBe('onHold');
  expect(useStore.getState().past.length).toBe(past + 1);
  expect(await screen.findByText('Put 2 projects on hold')).toBeOnTheScreen();
  expect(screen.queryByText('2 projects')).toBeNull(); // selection ended

  // Select via the header button, then move to Work.
  await fireEvent.press(screen.getByLabelText('Select projects'));
  await fireEvent.press(screen.getByLabelText('Project Household'));
  await fireEvent.press(screen.getByLabelText('Resume'));
  expect(project('Household').status).toBe('active');
  await fireEvent.press(screen.getByLabelText('Select projects'));
  await fireEvent.press(screen.getByLabelText('Project Household'));
  await fireEvent.press(screen.getByLabelText('Move…'));
  const matches = await screen.findAllByText('Work');
  await fireEvent.press(matches[matches.length - 1]); // the picker's row (the list also shows the folder)
  const work = Object.values(useStore.getState().db.folders).find((f) => f.title === 'Work')!;
  expect(project('Household').folderId).toBe(work.id);
});

test('a folder’s ⋯ menu puts all its projects on hold and resumes them', async () => {
  await boot('/inbox');
  await act(async () => {
    useStore.setState({ drawerOpen: true });
  });
  await fireEvent.press(await screen.findByLabelText('Actions for Personal'));
  await fireEvent.press(await screen.findByLabelText('Put all projects on hold'));
  expect(project('Household').status).toBe('onHold');
  expect(project('Spring cleaning').status).toBe('onHold');
  expect(project('Quarterly report').status).toBe('active'); // other folder
  await fireEvent.press(await screen.findByLabelText('Actions for Personal'));
  await fireEvent.press(await screen.findByLabelText('Resume all projects'));
  expect(project('Household').status).toBe('active');
});
