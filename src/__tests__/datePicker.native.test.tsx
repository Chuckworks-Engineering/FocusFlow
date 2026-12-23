/// <reference types="jest" />
/** Picking an action's Due date from the calendar in its details. */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { fromISO, toISO } from '../domain/dates';
import * as ops from '../domain/ops';
import { localDateKey } from '../domain/widget';
import { useStore } from '../store/useStore';

test('the calendar button sets the due date, keeping the time on a second pick', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  const task = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Call the dentist')!;
  await act(async () => {
    useStore.getState().commit((db) => ops.updateTask(db, task.id, { dueDate: null }));
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  });

  // A day in this month's grid: the 15th.
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), 15);
  await fireEvent.press(await screen.findByLabelText('Choose the due date from a calendar'));
  await fireEvent.press(screen.getByTestId(`date-picker-${localDateKey(day)}`));

  const [h, m] = useStore.getState().db.settings.defaultDueTime.split(':').map(Number);
  let due = fromISO(useStore.getState().db.tasks[task.id].dueDate)!;
  expect(localDateKey(due)).toBe(localDateKey(day));
  expect([due.getHours(), due.getMinutes()]).toEqual([h, m]);
  expect(screen.queryByTestId(`date-picker-${localDateKey(day)}`)).toBeNull();

  // Another day keeps the time the date already has.
  await act(async () => {
    useStore.getState().commit((db) => ops.updateTask(db, task.id, { dueDate: toISO(new Date(day.getFullYear(), day.getMonth(), 15, 8, 20)) }));
  });
  const other = new Date(now.getFullYear(), now.getMonth(), 3);
  await fireEvent.press(screen.getByLabelText('Choose the due date from a calendar'));
  await fireEvent.press(screen.getByTestId(`date-picker-${localDateKey(other)}`));
  due = fromISO(useStore.getState().db.tasks[task.id].dueDate)!;
  expect(localDateKey(due)).toBe(localDateKey(other));
  expect([due.getHours(), due.getMinutes()]).toEqual([8, 20]);
});
