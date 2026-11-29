/// <reference types="jest" />
/** Calendar events in Forecast (Android): turn on in Settings, pick calendars, see events per day. */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

const mockState = { permission: 'undetermined' as 'granted' | 'denied' | 'undetermined', requested: 0 };
jest.mock('../calendar/deviceCalendar', () => {
  const day = (offset: number, h: number, m = 0) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    d.setHours(h, m);
    return d;
  };
  const cals = [
    { id: 'work', title: 'Work', color: '#3366CC', source: 'me@example.com' },
    { id: 'family', title: 'Family', color: '#CC3366', source: 'Local' },
  ];
  return {
    calendarSupported: true,
    calendarPermission: async () => mockState.permission,
    requestCalendarAccess: async () => {
      mockState.requested++;
      mockState.permission = 'granted';
      return true;
    },
    listDeviceCalendars: async () => cals,
    listDeviceEvents: async (chosen: { id: string }[]) => {
      const all = [
        { id: 'e1', calendarId: 'work', title: 'Team standup', start: day(0, 9), end: day(0, 9, 15), allDay: false, location: 'Room 4', color: '#3366CC' },
        { id: 'e2', calendarId: 'family', title: 'Piano lesson', start: day(2, 17), end: day(2, 18), allDay: false, location: null, color: '#CC3366' },
      ];
      return all.filter((e) => chosen.some((c) => c.id === e.calendarId));
    },
  };
});

test('turn on calendar events, see them in Forecast, hide one calendar', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/settings' });
  await act(async () => {
    await useStore.getState().hydrate();
  });

  // Off by default: no events in Forecast.
  await act(async () => {
    router.push('/forecast');
  });
  expect(screen.queryByText('Team standup')).toBeNull();

  await act(async () => {
    router.push('/settings');
  });
  await fireEvent(await screen.findByLabelText('Show calendar events in Forecast'), 'valueChange', true);
  expect(mockState.requested).toBe(1);
  expect(useStore.getState().calendar.enabled).toBe(true);
  expect(await screen.findByText('Work')).toBeOnTheScreen();
  expect(screen.getByText('Family')).toBeOnTheScreen();

  await act(async () => {
    router.push('/forecast');
  });
  expect(await screen.findByText('Team standup')).toBeOnTheScreen();
  expect(screen.getByText('9 AM – 9:15 AM')).toBeOnTheScreen();
  expect(screen.getByText('Room 4')).toBeOnTheScreen();
  // A day ahead with no actions still shows, because it has an event.
  expect(screen.getByText('Piano lesson')).toBeOnTheScreen();

  // Hide the Family calendar.
  await act(async () => {
    router.push('/settings');
  });
  await fireEvent(await screen.findByLabelText('Show Family'), 'valueChange', false);
  expect(useStore.getState().calendar.calendarIds).toEqual(['work']);
  await act(async () => {
    router.push('/forecast');
  });
  expect(await screen.findByText('Team standup')).toBeOnTheScreen();
  expect(screen.queryByText('Piano lesson')).toBeNull();
});
