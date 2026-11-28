/// <reference types="jest" />
/** The app keeps the Android home screen widget's data current. */
import { act, renderRouter } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { useStore } from '../store/useStore';
import { resetWidgetBridge, WIDGET_DEBOUNCE_MS } from '../widget/WidgetBridge';

jest.setTimeout(30000);

const mockSetToday = jest.fn(async (_json: string) => {});
jest.mock('../../modules/focusflow-widget', () => ({ FocusFlowWidget: { setToday: (json: string) => mockSetToday(json) } }));

const sent = () => mockSetToday.mock.calls.map(([json]) => JSON.parse(json));

test('sends Today to the widget at startup and after changes, only when it changed', async () => {
  resetWidgetBridge();
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  expect(sent().length).toBe(1);
  const before = sent()[0];
  expect(before).toMatchObject({ v: 1, scheme: 'focusflow' });

  await act(async () => {
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Pay rent', flagged: true })[0]);
  });
  expect(sent().length).toBe(1); // debounced
  await act(async () => {
    jest.advanceTimersByTime(WIDGET_DEBOUNCE_MS + 10);
  });
  expect(sent().length).toBe(2);
  const after = sent()[1];
  expect(after.count).toBe(before.count + 1);
  expect(after.items.length).toBeLessThanOrEqual(5);

  // A change that doesn't affect Today isn't sent again.
  await act(async () => {
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Someday thing' })[0]);
  });
  await act(async () => {
    jest.advanceTimersByTime(WIDGET_DEBOUNCE_MS + 10);
  });
  expect(sent().length).toBe(2);
});
