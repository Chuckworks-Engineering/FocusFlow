/// <reference types="jest" />
/** Choosing days of the week for a repeating action in its details. */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

test('weekly repeats can be set to chosen days; other units hide and drop them', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  const task = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Call the dentist')!;
  await act(async () => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  });

  await fireEvent.press(await screen.findByText('Every'));
  expect(useStore.getState().db.tasks[task.id].repeat).toEqual({ method: 'fixed', unit: 'week', interval: 1 });
  for (const day of ['Sun', 'Tue', 'Fri']) await fireEvent.press(screen.getByText(day));
  expect(useStore.getState().db.tasks[task.id].repeat).toEqual({ method: 'fixed', unit: 'week', interval: 1, weekdays: [0, 2, 5] });
  expect(screen.getByText(/^Every week on .*(Sun|Tue|Fri)/)).toBeOnTheScreen();

  // Tapping a day again removes it.
  await fireEvent.press(screen.getByText('Tue'));
  expect(useStore.getState().db.tasks[task.id].repeat?.weekdays).toEqual([0, 5]);

  // Days only apply to weeks.
  await fireEvent.press(screen.getByText('Days'));
  expect(useStore.getState().db.tasks[task.id].repeat).toEqual({ method: 'fixed', unit: 'day', interval: 1 });
  expect(screen.queryByText('Sun')).toBeNull();
});
