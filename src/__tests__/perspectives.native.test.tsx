/// <reference types="jest" />
/** Custom perspectives on Android: listing, viewing, creating, deleting. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

async function boot(url: string) {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, selectedTaskId: null, selectedProjectId: null });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

const byTitle = (title: string) => Object.values(useStore.getState().db.perspectives).find((p) => p.title === title);

test('the drawer lists sample perspectives with counts and a New Perspective entry', async () => {
  await boot('/');
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  expect(await screen.findByText('Errands & Calls')).toBeOnTheScreen();
  expect(screen.getByText('Quick Wins')).toBeOnTheScreen();
  expect(screen.getByText('New Perspective…')).toBeOnTheScreen();
});

test('a sample perspective shows its grouped actions', async () => {
  await boot('/');
  const id = byTitle('Errands & Calls')!.id;
  const { router } = require('expo-router');
  await act(async () => router.push(`/perspective/${id}`));
  expect(await screen.findByText('Tagged Errands or Calls', { exact: false })).toBeOnTheScreen();
  expect(screen.getAllByText('Call the dentist').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Renew library card').length).toBeGreaterThan(0);
  // Not tagged Errands/Calls -> not shown.
  expect(screen.queryByText('Look into standing desks')).toBeNull();
});

test('creating a perspective through the editor', async () => {
  const r = await boot('/perspective-edit/new');
  await fireEvent.changeText(await screen.findByPlaceholderText('e.g. Quick Wins'), 'Flagged stuff');
  await fireEvent.press(screen.getByLabelText('Icon star'));
  await fireEvent.press(screen.getByLabelText('Add condition'));
  await fireEvent.press(await screen.findByText('Status'));
  // Default status condition is "Flagged"; live preview updates.
  expect(await screen.findByText(/matching action/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Create perspective'));
  const p = byTitle('Flagged stuff')!;
  expect(p).toBeDefined();
  expect(p.icon).toBe('star');
  expect(p.filter.rules).toEqual([{ kind: 'status', status: 'flagged' }]);
  expect(r.getPathname()).toBe(`/perspective/${p.id}`);
  expect(screen.getAllByText('Look into standing desks').length).toBeGreaterThan(0);
});

test('deleting asks for confirmation and can be undone', async () => {
  const { Alert } = require('react-native');
  const spy = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    (args[2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Delete')?.onPress?.();
  });
  await boot('/');
  const id = byTitle('Quick Wins')!.id;
  const { router } = require('expo-router');
  await act(async () => router.push(`/perspective-edit/${id}`));
  await fireEvent.press(await screen.findByText('Delete'));
  await act(async () => {});
  expect(spy).toHaveBeenCalled();
  expect(byTitle('Quick Wins')).toBeUndefined();
  await fireEvent.press(await screen.findByLabelText('Undo'));
  expect(byTitle('Quick Wins')).toBeDefined();
  spy.mockRestore();
});

test('the sample Overdue perspective and the red counts in the drawer show overdue actions', async () => {
  const r = await boot('/');
  const { router } = require('expo-router');
  await act(async () => router.push(`/perspective/${byTitle('Overdue')!.id}`));
  expect((await screen.findAllByText('Renew library card')).length).toBeGreaterThan(0);
  expect(screen.queryByText('Draft summary')).toBeNull(); // not due

  useStore.setState({ forecastCalendar: true });
  await act(async () => router.replace('/inbox'));
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByTestId('overdue-badge-forecast'));
  expect(r.getPathname()).toBe('/forecast');
  expect(useStore.getState().forecastCalendar).toBe(false);
  expect((await screen.findAllByText('Renew library card')).length).toBeGreaterThan(0);
  expect(screen.queryByText('Pull numbers from finance')).toBeNull(); // due tomorrow, not overdue
});

test('new perspectives start with a plain list icon and can have none', async () => {
  await boot('/perspective-edit/new');
  expect(await screen.findByLabelText('Icon list')).toBeSelected();
  await fireEvent.changeText(screen.getByPlaceholderText('e.g. Quick Wins'), 'Plain');
  await fireEvent.press(screen.getByLabelText('No icon'));
  expect(screen.getByLabelText('No icon')).toBeSelected();
  await fireEvent.press(screen.getByText('Create perspective'));
  expect(byTitle('Plain')!.icon).toBe('');
  expect(await screen.findAllByText('Plain')).not.toHaveLength(0);
});

test('the menu icons switch in Settings is a per-device preference', async () => {
  await boot('/settings');
  expect(useStore.getState().menuIcons).toBe(true);
  await fireEvent(await screen.findByLabelText('Icons in the menu'), 'valueChange', false);
  expect(useStore.getState().menuIcons).toBe(false);
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  expect(await screen.findByText('Errands & Calls')).toBeOnTheScreen();
  // Ionicons draw their glyph as text.
  const { glyphMap } = require('@expo/vector-icons/Ionicons').default as { glyphMap: Record<string, number> };
  const icons = (name: string) => screen.queryAllByText(String.fromCodePoint(glyphMap[name])).length;
  expect(icons('settings-outline')).toBe(1); // the Settings screen's own title icon, not the menu's
  expect(icons('cart')).toBe(0); // Errands & Calls
  await act(async () => useStore.getState().setMenuIcons(true));
  expect(icons('cart')).toBeGreaterThan(0);
  expect(icons('settings-outline')).toBeGreaterThan(1);
});
