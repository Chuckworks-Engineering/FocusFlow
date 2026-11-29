/// <reference types="jest" />
/** The All Actions view: everything in one place, with a filter. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

test('All Actions lists actions from the Inbox and every project, and filters them', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, focus: null, collapsed: {}, drawerOpen: false });
  const r = await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByText('All Actions'));
  expect(r.getPathname()).toBe('/all');
  expect((await screen.findAllByText('Call the dentist')).length).toBeGreaterThan(0); // Inbox
  expect(screen.getAllByText('Donate old clothes').length).toBeGreaterThan(0); // a project
  await fireEvent.changeText(screen.getByLabelText('Filter all actions'), 'dentist');
  expect(screen.queryByText('Donate old clothes')).toBeNull();
  expect(screen.getAllByText('Call the dentist').length).toBeGreaterThan(0);
});
