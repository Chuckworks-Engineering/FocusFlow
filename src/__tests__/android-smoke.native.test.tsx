/// <reference types="jest" />
/**
 * Renders every route with the jest-expo Android preset (Platform.OS ===
 * 'android', native module mocks, phone-sized window) to catch crashes and
 * platform-specific regressions without a device.
 */
import { Platform } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(20000);

async function boot(url: string) {
  const r = await renderRouter('./src/app', { initialUrl: url });
  // Root layout hydrates from (mocked, empty) storage and seeds sample data.
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

beforeEach(() => {
  useStore.setState({ hydrated: false, past: [], future: [], selectedTaskId: null, selectedProjectId: null, focusTaskId: null });
});

test('runs as Android', () => {
  expect(Platform.OS).toBe('android');
});

test('home shows the perspective list on a phone', async () => {
  await boot('/');
  expect(await screen.findByText('FocusFlow')).toBeOnTheScreen();
  for (const name of ['Inbox', 'Projects', 'Tags', 'Forecast', 'Flagged', 'Review', 'Completed']) {
    expect(screen.getAllByText(name).length).toBeGreaterThan(0);
  }
});

test.each([
  ['/inbox', 'Look into standing desks'],
  ['/projects', 'Quarterly report'],
  ['/tags', 'Errands'],
  ['/forecast', 'Renew library card'],
  ['/flagged', 'Look into standing desks'],
  ['/review', 'All caught up'],
  ['/completed', 'Nothing completed yet'],
  ['/search', 'Search'],
  ['/settings', 'Appearance'],
])('%s renders', async (url, text) => {
  await boot(url);
  expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
});

test('project, tag and task detail routes render', async () => {
  await boot('/');
  const db = useStore.getState().db;
  const project = Object.values(db.projects).find((p) => p.title === 'Quarterly report')!;
  const tag = Object.values(db.tags).find((t) => t.title === 'Errands')!;
  const task = Object.values(db.tasks).find((t) => t.title === 'Water the plants')!;

  await act(async () => {
    const { router } = require('expo-router');
    router.push(`/project/${project.id}`);
  });
  expect((await screen.findAllByText('Pull numbers from finance')).length).toBeGreaterThan(0);

  await act(async () => {
    const { router } = require('expo-router');
    router.push(`/tag/${tag.id}`);
  });
  expect((await screen.findAllByText('Renew library card')).length).toBeGreaterThan(0);

  await act(async () => {
    const { router } = require('expo-router');
    router.push(`/task/${task.id}`);
  });
  expect(await screen.findByDisplayValue('Water the plants')).toBeOnTheScreen();
  expect(screen.getByText('Due again 3 days after completion')).toBeOnTheScreen();
});

test('tapping a checkbox completes an action', async () => {
  await boot('/inbox');
  await screen.findByText('Call the dentist');
  const boxes = screen.getAllByRole('checkbox');
  await fireEvent.press(boxes[1]);
  const t = Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Call the dentist')!;
  expect(t.completedAt).not.toBeNull();
});

test('quick entry from the floating button adds to the inbox', async () => {
  await boot('/inbox');
  await fireEvent.press(await screen.findByLabelText('Quick entry'));
  const input = await screen.findByPlaceholderText('What do you need to do?');
  await fireEvent.changeText(input, 'Pick up dry cleaning #errands @due(tomorrow)');
  await fireEvent(screen.getByPlaceholderText('What do you need to do?'), 'submitEditing');
  const added = Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Pick up dry cleaning');
  expect(added).toBeDefined();
  expect(added!.dueDate).not.toBeNull();
});

test('long-press starts selection; More > Delete shows a snackbar whose Undo restores the action', async () => {
  await boot('/inbox');
  const row = await screen.findByLabelText('Call the dentist');
  await fireEvent(row, 'longPress');
  expect(useStore.getState().selecting).toBe(true);
  expect(useStore.getState().selectedIds).toHaveLength(1);
  expect(await screen.findByText('1 selected')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('More'));
  await fireEvent.press(await screen.findByLabelText('Delete'));
  const gone = () => !Object.values(useStore.getState().db.tasks).some((x) => x.title === 'Call the dentist');
  expect(gone()).toBe(true);
  expect(useStore.getState().selecting).toBe(false);
  expect(await screen.findByText('Deleted “Call the dentist”')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Undo'));
  expect(gone()).toBe(false);
});

test('completing from the checkbox offers Undo', async () => {
  await boot('/inbox');
  await screen.findByText('Look into standing desks');
  await fireEvent.press(screen.getAllByRole('checkbox')[0]);
  expect(await screen.findByText('Completed “Look into standing desks”')).toBeOnTheScreen();
});

test('erasing data asks for confirmation with a native alert', async () => {
  const { Alert } = require('react-native');
  const spy = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    const buttons = args[2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === 'Cancel')?.onPress?.();
  });
  await boot('/settings');
  const before = Object.keys(useStore.getState().db.tasks).length;
  await fireEvent.press(await screen.findByText('Erase all data'));
  expect(spy).toHaveBeenCalled();
  expect(Object.keys(useStore.getState().db.tasks).length).toBe(before);
  spy.mockImplementation((...args: unknown[]) => {
    const buttons = args[2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === 'Erase')?.onPress?.();
  });
  await fireEvent.press(screen.getByText('Erase all data'));
  await act(async () => {});
  expect(Object.keys(useStore.getState().db.tasks).length).toBe(0);
  spy.mockRestore();
});
