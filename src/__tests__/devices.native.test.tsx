/// <reference types="jest" />
/** "Changed on <device>" in an action's details, once more than one device edits the data. */
import { router } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { useStore } from '../store/useStore';

test('each device has a record; details say which device changed an action last', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  const st = useStore.getState();
  const me = st.sync!.deviceId;
  expect(st.db.devices[me]).toBeDefined();
  expect(st.past.length).toBe(0); // naming this device isn't an undo step

  const task = Object.values(st.db.tasks).find((t) => t.title === 'Call the dentist')!;
  await act(async () => {
    // Another device appears (as it would through sync), and this device edits the action.
    useStore.getState().commit((db) => ops.setDevice(db, 'other-device', { name: 'Work laptop', platform: 'web' }));
    useStore.getState().commit((db) => ops.updateTask(db, task.id, { flagged: true }));
  });
  await act(async () => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  });
  const myName = useStore.getState().db.devices[me].name;
  expect(await screen.findByText(new RegExp(`Changed on ${myName} \\(this device\\)`))).toBeOnTheScreen();
});
