/// <reference types="jest" />
/** Arrival reminders (issue #86, phase 3): watched places, the background task and the place switch. */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { ARRIVAL_TASK, syncArrivals } from '../location/arrivals';
import { handleReminderResponse } from '../notifications/ReminderBridge';
import { saveRaw } from '../store/storage';
import { sharedIndex, useStore } from '../store/useStore';

interface GeoState {
  background: boolean;
  askResult: boolean;
  started: boolean;
  regions: { identifier: string }[];
  tasks: Map<string, (body: { data: unknown; error: unknown }) => Promise<void>>;
}

// The mocks keep their own state: imports are hoisted above anything declared here.
jest.mock('expo-location', () => {
  const geo: GeoState = { background: true, askResult: true, started: false, regions: [], tasks: new Map() };
  return {
    __geo: geo,
    GeofencingEventType: { Enter: 1, Exit: 2 },
    Accuracy: { Balanced: 3 },
    getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
    requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
    getBackgroundPermissionsAsync: jest.fn(async () => ({ granted: geo.background })),
    requestBackgroundPermissionsAsync: jest.fn(async () => {
      geo.background = geo.askResult;
      return { granted: geo.askResult };
    }),
    hasStartedGeofencingAsync: jest.fn(async () => geo.started),
    startGeofencingAsync: jest.fn(async (_name: string, regions: { identifier: string }[]) => {
      geo.started = true;
      geo.regions = regions;
    }),
    stopGeofencingAsync: jest.fn(async () => {
      geo.started = false;
      geo.regions = [];
    }),
  };
});

jest.mock('expo-task-manager', () => {
  const tasks = new Map();
  return {
    __tasks: tasks,
    isTaskDefined: jest.fn((name: string) => tasks.has(name)),
    defineTask: jest.fn((name: string, fn: unknown) => void tasks.set(name, fn)),
  };
});

jest.mock('../location/deviceLocation', () => ({
  locationAllowed: jest.fn(async () => true),
  askLocation: jest.fn(async () => true),
  currentCoords: jest.fn(async () => ({ lat: 51.505, lng: -0.12 })),
  addressAt: jest.fn(async () => '1 High St, London'),
  coordsOf: jest.fn(async () => null),
}));

// The Jest stand-in for expo-notifications (test/mockNotifications.js) and the mocks above.
const notifications = require('expo-notifications') as { __state: { scheduled: Map<string, { content: { title: string; body: string; data: unknown } }> }; scheduleNotificationAsync: jest.Mock };
const Location = require('expo-location') as { __geo: GeoState; startGeofencingAsync: jest.Mock; stopGeofencingAsync: jest.Mock; requestBackgroundPermissionsAsync: jest.Mock };
const tasks = (require('expo-task-manager') as { __tasks: GeoState['tasks'] }).__tasks;
const mockGeo = Location.__geo;

beforeEach(() => {
  mockGeo.background = true;
  mockGeo.askResult = true;
  mockGeo.started = false;
  mockGeo.regions = [];
  notifications.__state.scheduled.clear();
  jest.clearAllMocks();
});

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
      const withPlace = ops.updateTag(next, id, { place: { name: 'Hardware store', address: '', lat: 51.51, lng: -0.12, remind: true } });
      return ops.setTaskTags(withPlace, task.id, [...task.tagIds, id]);
    });
  });
  return { task, tagId };
}

const index = () => sharedIndex(useStore.getState().db, Date.now());

test('watches places whose reminder is on, and registers again only when they change', async () => {
  const { tagId } = await start();
  await syncArrivals(index());
  expect(Location.startGeofencingAsync).toHaveBeenCalledTimes(1);
  expect(mockGeo.regions.map((r) => r.identifier)).toEqual([`tag:${tagId}`]);

  await syncArrivals(index());
  expect(Location.startGeofencingAsync).toHaveBeenCalledTimes(1);

  // Without "Allow all the time", nothing is watched.
  mockGeo.background = false;
  await syncArrivals(index());
  expect(Location.stopGeofencingAsync).toHaveBeenCalledTimes(1);

  mockGeo.background = true;
  await syncArrivals(index());
  expect(Location.startGeofencingAsync).toHaveBeenCalledTimes(2);

  // Switching the reminder off stops watching.
  await act(async () => {
    useStore.getState().commit((db) => ops.updateTag(db, tagId, { place: { name: 'Hardware store', address: '', lat: 51.51, lng: -0.12 } }));
  });
  await syncArrivals(index());
  expect(mockGeo.started).toBe(false);
});

test('arriving shows what can be done there, at most once an hour, and the notification opens Nearby', async () => {
  const { tagId } = await start();
  // The background task reads the saved data, not the running app's.
  await saveRaw(JSON.stringify(useStore.getState().db));
  const task = tasks.get(ARRIVAL_TASK)!;
  expect(task).toBeDefined();

  await task({ data: { eventType: 2, region: { identifier: `tag:${tagId}` } }, error: null });
  expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();

  await task({ data: { eventType: 1, region: { identifier: `tag:${tagId}` } }, error: null });
  const shown = notifications.__state.scheduled.get(`arrival:tag:${tagId}`);
  expect(shown?.content.title).toBe('At Hardware store');
  expect(shown?.content.body).toBe('Call the dentist');

  await task({ data: { eventType: 1, region: { identifier: `tag:${tagId}` } }, error: null });
  expect(notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);

  await act(async () => {
    handleReminderResponse({ key: 'k', action: 'open', itemId: `tag:${tagId}`, kind: 'arrival', title: '', body: '' });
  });
  expect(screen).toHavePathname('/nearby');
});

test('the place editor’s switch turns the reminder on and asks for location all the time', async () => {
  mockGeo.background = false;
  const { task } = await start();
  await act(async () => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  });
  await fireEvent.press(await screen.findByText('Set a place for this action'));
  await fireEvent.changeText(screen.getByPlaceholderText('e.g. Hardware store'), 'Office');
  await fireEvent.press(screen.getByText('Use current location'));
  await fireEvent(screen.getByLabelText('Remind me when I arrive'), 'valueChange', true);

  expect(await screen.findByText(/choose “Allow all the time”/)).toBeOnTheScreen();
  mockGeo.askResult = false;
  await fireEvent.press(screen.getByText('Allow location access'));
  expect(Location.requestBackgroundPermissionsAsync).toHaveBeenCalled();
  expect(await screen.findByText(/won’t remind you/)).toBeOnTheScreen();

  await fireEvent.press(screen.getByText('Save'));
  expect(useStore.getState().db.tasks[task.id].place).toEqual({ name: 'Office', address: '1 High St, London', lat: 51.505, lng: -0.12, remind: true });
  expect(screen.getByText(/reminds you on arrival/)).toBeOnTheScreen();
});
