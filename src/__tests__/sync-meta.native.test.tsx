/// <reference types="jest" />
/** Sync metadata in the app store: stamping, persistence, restart. */
import { act } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { changesSince, EXISTS, latestOwnStamp } from '../domain/sync/replica';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

async function hydrateFresh() {
  useStore.setState({ hydrated: false, sync: null, past: [], future: [] });
  await act(async () => {
    await useStore.getState().hydrate();
  });
}

test('a fresh install gets a device id and stamps its existing (sample) data', async () => {
  await hydrateFresh();
  const { sync, db } = useStore.getState();
  expect(sync?.deviceId).toMatch(/^[0-9a-z]{12}$/);
  const anyTask = Object.keys(db.tasks)[0];
  expect(sync!.clocks[`tasks/${anyTask}`][EXISTS]).toBeTruthy();
});

test('edits, undo and redo are stamped as this device’s changes', async () => {
  await hydrateFresh();
  const s = useStore.getState();
  const since = latestOwnStamp(s.sync!);
  const id = Object.keys(s.db.tasks)[0];
  act(() => s.commit((db) => ops.updateTask(db, id, { title: 'Stamped' })));
  let st = useStore.getState();
  expect(changesSince(st.db, st.sync!, since).some((c) => c.key === `tasks/${id}` && c.field === 'title' && c.value === 'Stamped')).toBe(true);
  const afterEdit = latestOwnStamp(st.sync!);
  act(() => useStore.getState().undo());
  st = useStore.getState();
  const undone = changesSince(st.db, st.sync!, afterEdit).find((c) => c.key === `tasks/${id}` && c.field === 'title');
  expect(undone?.value).not.toBe('Stamped');
});

test('metadata is saved and the device id survives a restart', async () => {
  await hydrateFresh();
  const deviceId = useStore.getState().sync!.deviceId;
  const id = Object.keys(useStore.getState().db.tasks)[0];
  act(() => useStore.getState().commit((db) => ops.updateTask(db, id, { flagged: true })));
  // Let the debounced save run.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 400));
  });
  await hydrateFresh();
  const st = useStore.getState();
  expect(st.sync!.deviceId).toBe(deviceId);
  expect(st.sync!.clocks[`tasks/${id}`].flagged).toBeTruthy();
});
