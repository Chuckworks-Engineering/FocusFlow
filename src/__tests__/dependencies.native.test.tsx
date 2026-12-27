/// <reference types="jest" />
/** Action dependencies: "Waits for" and "Needed for" in an action's details, and the waiting row. */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { useStore } from '../store/useStore';

async function start() {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  const byTitle = (title: string) => Object.values(useStore.getState().db.tasks).find((t) => t.title === title)!;
  return { dentist: byTitle('Call the dentist'), desks: byTitle('Look into standing desks') };
}

test('making one action a prerequisite of another blocks it and shows the link on both', async () => {
  const { dentist, desks } = await start();
  await act(async () => {
    router.push({ pathname: '/task/[id]', params: { id: desks.id } });
  });

  // "Look into standing desks" waits for "Call the dentist".
  await fireEvent.press(await screen.findByText('Add prerequisite'));
  await fireEvent.changeText(screen.getByPlaceholderText('Search'), 'dentist');
  await fireEvent.press(screen.getByText('Call the dentist'));
  expect(useStore.getState().db.tasks[desks.id].waitsFor).toEqual([dentist.id]);
  expect(screen.getByText(/WAITING FOR “CALL THE DENTIST”/)).toBeOnTheScreen();

  // The dentist action shows it under "Needed for".
  await fireEvent.press(screen.getByLabelText(/^Open “Call the dentist”/));
  expect(await screen.findByLabelText(/^Open “Look into standing desks”, not available yet/)).toBeOnTheScreen();

  // Completing the prerequisite makes it available.
  await act(async () => {
    useStore.getState().commit((db) => ops.completeTask(db, dentist.id));
  });
  expect(screen.getByLabelText(/^Open “Look into standing desks”, available/)).toBeOnTheScreen();

  // Removing it from "Needed for" removes the prerequisite on the other action.
  await fireEvent.press(screen.getByLabelText('Stop “Look into standing desks” waiting for this'));
  expect(useStore.getState().db.tasks[desks.id]).not.toHaveProperty('waitsFor');
});

test('a waiting action’s row says what it waits for', async () => {
  const { dentist, desks } = await start();
  await act(async () => {
    useStore.getState().commit((db) => ops.addPrerequisite(db, desks.id, dentist.id));
    router.push('/anytime');
  });
  // Blocked actions aren't in Anytime (available only); All Actions lists everything remaining.
  expect(screen.queryByText('Look into standing desks')).toBeNull();
  await act(async () => {
    router.push('/all');
  });
  expect(await screen.findByText('Waiting for Call the dentist')).toBeOnTheScreen();
});
