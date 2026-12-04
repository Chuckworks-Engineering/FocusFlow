/// <reference types="jest" />
/** The app sends the Android Forecast calendar widget its month data, with calendar events when they're turned on. */
import { act, renderRouter, screen } from 'expo-router/testing-library';
import * as ops from '../domain/ops';
import { localDateKey } from '../domain/widget';
import { useStore } from '../store/useStore';
import { resetWidgetBridge, WIDGET_DEBOUNCE_MS } from '../widget/WidgetBridge';

jest.setTimeout(30000);

const mockSetCalendar = jest.fn(async (_json: string) => {});
jest.mock('../../modules/focusflow-widget', () => ({
  FocusFlowWidget: {
    setToday: async () => {},
    setCalendar: (json: string) => mockSetCalendar(json),
    takeCompleted: async () => [],
  },
}));

jest.mock('../calendar/deviceCalendar', () => {
  const at = (offset: number, h: number) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    d.setHours(h);
    return d;
  };
  return {
    calendarSupported: true,
    calendarPermission: async () => 'granted',
    requestCalendarAccess: async () => true,
    listDeviceCalendars: async () => [
      { id: 'work', title: 'Work', color: '#3366CC', source: 'alex@example.com' },
      { id: 'home', title: 'Home', color: '#CC3366', source: 'Local' },
    ],
    listDeviceEvents: async (chosen: { id: string }[]) =>
      [
        { id: 'e1', calendarId: 'work', title: 'Team standup', start: at(1, 9), end: at(1, 10), allDay: false, location: null, color: '#3366CC' },
        { id: 'e2', calendarId: 'home', title: 'Piano lesson', start: at(1, 17), end: at(1, 18), allDay: false, location: null, color: '#CC3366' },
      ].filter((e) => chosen.some((c) => c.id === e.calendarId)),
  };
});

const sent = () => mockSetCalendar.mock.calls.map(([json]) => JSON.parse(json));
const last = () => sent()[sent().length - 1];
const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return localDateKey(d);
};
const titlesTomorrow = () => (last().days[tomorrow()]?.items ?? []).map((i: { t: string }) => i.t);

test('sends the month data; adds events from the chosen calendars once turned on', async () => {
  resetWidgetBridge();
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  expect(last()).toMatchObject({ v: 1, scheme: 'focusflow', date: localDateKey(new Date()) });
  // Calendars are off by default.
  expect(titlesTomorrow()).not.toContain('Team standup');

  await act(async () => {
    useStore.getState().setCalendar({ enabled: true, calendarIds: null });
  });
  expect(titlesTomorrow()).toEqual(expect.arrayContaining(['Team standup', 'Piano lesson']));

  // Only the chosen calendars.
  await act(async () => {
    useStore.getState().setCalendar({ enabled: true, calendarIds: ['home'] });
  });
  expect(titlesTomorrow()).toContain('Piano lesson');
  expect(titlesTomorrow()).not.toContain('Team standup');

  // An action due tomorrow is added after the (debounced) change.
  const count = sent().length;
  const due = new Date();
  due.setDate(due.getDate() + 1);
  due.setHours(12, 0, 0, 0);
  await act(async () => {
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Pay rent', dueDate: due.toISOString() })[0]);
  });
  await act(async () => {
    jest.advanceTimersByTime(WIDGET_DEBOUNCE_MS + 10);
  });
  expect(sent().length).toBe(count + 1);
  expect(titlesTomorrow()).toEqual(expect.arrayContaining(['Pay rent', 'Piano lesson']));
});

test('a forecast?date= link (a day tapped in the widget) opens Forecast at that day', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  const later = new Date();
  later.setDate(later.getDate() + 40);
  later.setHours(12, 0, 0, 0);
  await renderRouter('./src/app', { initialUrl: `/forecast?date=${localDateKey(later)}` });
  await act(async () => {
    await useStore.getState().hydrate();
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Renew passport', dueDate: later.toISOString() })[0]);
  });
  expect(await screen.findByText('Renew passport')).toBeOnTheScreen();
  // Only that day, selected in the strip (added after Future, labelled with its month).
  expect(screen.getByText(/Tap the selected day again to show everything/)).toBeOnTheScreen();
  // (By name: the List/Calendar switch is a selected button too.)
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][later.getMonth()];
  expect(screen.getByRole('button', { selected: true, name: new RegExp(`${month}\\s*${later.getDate()}`) })).toBeOnTheScreen();
});
