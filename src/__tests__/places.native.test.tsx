/// <reference types="jest" />
/** Places on tags and actions, and the Nearby perspective (issue #86). */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Linking } from 'react-native';
import * as ops from '../domain/ops';
import { useStore } from '../store/useStore';

const mockLocation = { allowed: true, coords: { lat: 51.505, lng: -0.12 } as { lat: number; lng: number } | null };
jest.mock('../location/deviceLocation', () => ({
  locationAllowed: jest.fn(async () => mockLocation.allowed),
  askLocation: jest.fn(async () => mockLocation.allowed),
  currentCoords: jest.fn(async () => (mockLocation.allowed ? mockLocation.coords : null)),
  addressAt: jest.fn(async () => '1 High St, London'),
  coordsOf: jest.fn(async () => null),
}));

async function start() {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  const task = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Call the dentist')!;
  let tagId = '';
  await act(async () => {
    useStore.getState().commit((db) => {
      const [next, id] = ops.createTag(db, 'Hardware store');
      tagId = id;
      const withPlace = ops.updateTag(next, id, { place: { name: 'Hardware store', address: '', lat: 51.51, lng: -0.12 } });
      return ops.setTaskTags(withPlace, task.id, [...task.tagIds, id]);
    });
  });
  return { task, tagId };
}

test('Nearby lists actions under their tag’s place with the distance', async () => {
  mockLocation.allowed = true;
  await start();
  await act(async () => {
    router.push('/nearby');
  });
  expect(await screen.findByText('Hardware store')).toBeOnTheScreen();
  // 0.56 km: metric or imperial, depending on the test environment's locale.
  expect(await screen.findByText(/^(560 m|0\.3 mi)$/)).toBeOnTheScreen();
  expect(screen.getByText('Call the dentist')).toBeOnTheScreen();
  expect(screen.queryByText(/Allow FocusFlow to use your location/)).toBeNull();
});

test('without location permission, Nearby offers to use it', async () => {
  mockLocation.allowed = false;
  await start();
  await act(async () => {
    router.push('/nearby');
  });
  expect(await screen.findByText(/Allow FocusFlow to use your location/)).toBeOnTheScreen();
  expect(screen.getByText('Hardware store')).toBeOnTheScreen();
  expect(screen.queryByText(/^(560 m|0\.3 mi)$/)).toBeNull();
});

test('an action shows its tag’s place, opens it in maps, and can have its own', async () => {
  mockLocation.allowed = true;
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const { task } = await start();
  await act(async () => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  });

  expect(await screen.findByText('from tag “Hardware store”')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Open Hardware store in maps'));
  expect(open).toHaveBeenCalledWith('https://www.google.com/maps/search/?api=1&query=51.51%2C-0.12');

  // Its own place: current location fills in the address and coordinates.
  await fireEvent.press(screen.getByText('Set a place for this action'));
  await fireEvent.changeText(screen.getByPlaceholderText('e.g. Hardware store'), 'Office');
  await fireEvent.press(screen.getByText('Use current location'));
  await fireEvent.press(screen.getByText('Save'));
  expect(useStore.getState().db.tasks[task.id].place).toEqual({ name: 'Office', address: '1 High St, London', lat: 51.505, lng: -0.12 });
  expect(screen.getByText('Office')).toBeOnTheScreen();
  expect(screen.queryByText('from tag “Hardware store”')).toBeNull();

  // Removing it goes back to the tag's place.
  await fireEvent.press(screen.getByLabelText('Remove location'));
  expect(useStore.getState().db.tasks[task.id].place).toBeNull();
  expect(screen.getByText('from tag “Hardware store”')).toBeOnTheScreen();
  open.mockRestore();
});
