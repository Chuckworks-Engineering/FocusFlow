/// <reference types="jest" />
/** Forecast's calendar view: a month grid, toggled like All Actions' tree; a tapped day opens the list at that day. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { MONTHS } from '../domain/dates';
import * as ops from '../domain/ops';
import { localDateKey } from '../domain/widget';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

jest.mock('../calendar/deviceCalendar', () => ({
  calendarSupported: false,
  calendarPermission: async () => 'denied',
  listDeviceCalendars: async () => [],
  listDeviceEvents: async () => [],
}));

const dayAt = (offset: number, hour = 12) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  d.setHours(hour);
  return d;
};

test('Forecast switches to a month calendar; tapping a past day lists what was due that day', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, forecastCalendar: false });
  await renderRouter('./src/app', { initialUrl: '/forecast' });
  const past = dayAt(-3);
  await act(async () => {
    await useStore.getState().hydrate();
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Renew card', dueDate: past.toISOString() })[0]);
    useStore.getState().commit((db) => ops.createTask(db, { title: 'Book dentist', dueDate: dayAt(10).toISOString() })[0]);
  });

  await fireEvent.press(await screen.findByText('Calendar'));
  expect(useStore.getState().forecastCalendar).toBe(true);
  const now = new Date();
  expect(screen.getByText(`${MONTHS[now.getMonth()]} ${now.getFullYear()}`)).toBeOnTheScreen();
  expect(screen.getByTestId(`forecast-day-${localDateKey(now)}`)).toBeOnTheScreen();

  // Other months: the arrows page, and Today comes back.
  await fireEvent.press(screen.getByLabelText('Next month'));
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  expect(screen.getByText(`${MONTHS[next.getMonth()]} ${next.getFullYear()}`)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Today'));
  expect(screen.getByText(`${MONTHS[now.getMonth()]} ${now.getFullYear()}`)).toBeOnTheScreen();

  // The past day's cell (on the previous month's grid if it isn't on this one) lists the action.
  if (!screen.queryByTestId(`forecast-day-${localDateKey(past)}`)) await fireEvent.press(screen.getByLabelText('Previous month'));
  const cell = screen.getByTestId(`forecast-day-${localDateKey(past)}`);
  expect(cell).toHaveTextContent(/Renew card/);

  await fireEvent.press(cell);
  expect(useStore.getState().forecastCalendar).toBe(false);
  expect(await screen.findByText('Renew card')).toBeOnTheScreen();
  expect(screen.queryByText('Book dentist')).toBeNull();
  // The day is selected in the strip, right after Past, labelled with its month.
  const name = new RegExp(`${MONTHS[past.getMonth()].slice(0, 3)}\\s*${past.getDate()}`);
  expect(screen.getByRole('button', { selected: true, name })).toBeOnTheScreen();
});
