/// <reference types="jest" />
/** The app keeps the Android home screen widget's data current. */
import { act, renderRouter, screen } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { useStore } from '../store/useStore';
import { applyWidgetCompletions, resetWidgetBridge, WIDGET_DEBOUNCE_MS } from '../widget/WidgetBridge';

jest.setTimeout(30000);

const mockSetToday = jest.fn(async (_json: string) => {});
let mockTicked: string[] = [];
jest.mock('../../modules/focusflow-widget', () => ({
  FocusFlowWidget: {
    setToday: (json: string) => mockSetToday(json),
    takeCompleted: async () => {
      const ids = mockTicked;
      mockTicked = [];
      return ids;
    },
  },
}));

const sent = () => mockSetToday.mock.calls.map(([json]) => JSON.parse(json));

test('sends Today and the Inbox to the widget at startup and after changes, only when they changed', async () => {
  resetWidgetBridge();
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  expect(sent().length).toBe(1);
  const before = sent()[0];
  expect(before).toMatchObject({ v: 2, scheme: 'focusflow' });

  await act(async () => {
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Pay rent', flagged: true })[0]);
  });
  expect(sent().length).toBe(1); // debounced
  await act(async () => {
    jest.advanceTimersByTime(WIDGET_DEBOUNCE_MS + 10);
  });
  expect(sent().length).toBe(2);
  const after = sent()[1];
  expect(after.today.count).toBe(before.today.count + 1);
  expect(after.inbox.count).toBe(before.inbox.count + 1);
  expect(after.today.items.length).toBeLessThanOrEqual(5);

  // A change that affects neither list (an undated action in a project) isn't sent again.
  const projectId = Object.values(useStore.getState().db.projects).find((p) => p.status === 'active')!.id;
  await act(async () => {
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Someday thing', projectId })[0]);
  });
  await act(async () => {
    jest.advanceTimersByTime(WIDGET_DEBOUNCE_MS + 10);
  });
  expect(sent().length).toBe(2);
});

test('actions ticked in the widget are completed when the app comes back, as one undo step', async () => {
  resetWidgetBridge();
  mockSetToday.mockClear();
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  const task = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Call the dentist')!;
  mockTicked = [task.id, 'no-such-action'];
  const past = useStore.getState().past.length;
  await act(async () => {
    await applyWidgetCompletions();
  });
  expect(useStore.getState().db.tasks[task.id].completedAt).toBeTruthy();
  expect(useStore.getState().past.length).toBe(past + 1);
  expect(await screen.findByText('Completed “Call the dentist” (from the widget)')).toBeOnTheScreen();
  // Nothing left to apply.
  await act(async () => {
    expect(await applyWidgetCompletions()).toBe(0);
  });
});
