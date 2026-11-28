/// <reference types="jest" />
/** Notes on Android: Tools → Notes, writing with the toolbar, preview checklists, pinning, search, cleanup of empty notes. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { createNote } from '../domain/notes';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

async function boot(url = '/inbox') {
  useStore.setState({ hydrated: false, past: [], future: [], collapsed: {} });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  // Start each test without notes.
  await act(async () => useStore.getState().commit((db) => ({ ...db, notes: {} })));
  return r;
}

// renderRouter runs on fake timers: advance them to let the editor's autosave fire.
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const notes = () => Object.values(useStore.getState().db.notes);

test('Tools → Notes opens the list; + creates a note that saves as you type, with toolbar formatting', async () => {
  const r = await boot();
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByText('Notes'));
  expect(r.getPathname()).toBe('/notes');
  expect(await screen.findByText('No notes yet')).toBeOnTheScreen();

  await fireEvent.press(screen.getByLabelText('New note'));
  expect(r.getPathname()).toMatch(/^\/note\//);
  await fireEvent.changeText(await screen.findByLabelText('Note title'), 'Meeting');
  const body = screen.getByLabelText('Note text');
  await fireEvent.changeText(body, 'decide today');
  // Select "decide" and make it bold.
  await fireEvent(body, 'selectionChange', { nativeEvent: { selection: { start: 0, end: 6 } } });
  await fireEvent.press(screen.getByLabelText('Bold'));
  await wait(700);
  expect(notes()).toHaveLength(1);
  expect(notes()[0]).toMatchObject({ title: 'Meeting', body: '**decide** today' });
  expect(screen.getByText(/16 characters/)).toBeOnTheScreen();
});

test('Preview renders Markdown and ticking a checklist item updates the note', async () => {
  await boot();
  let id = '';
  await act(async () =>
    useStore.getState().commit((db) => {
      const [next, nid] = createNote(db, { title: 'Packing', body: '## Bag\n- [ ] passport\n- [x] charger' });
      id = nid;
      return next;
    }),
  );
  const { router } = require('expo-router');
  await act(async () => router.push(`/note/${id}`));
  // A note with text opens in Preview.
  expect(await screen.findByText('Bag')).toBeOnTheScreen();
  const passport = screen.getByRole('checkbox', { name: 'passport' });
  expect(passport.props.accessibilityState).toMatchObject({ checked: false });
  await fireEvent.press(passport);
  await wait(700);
  expect(useStore.getState().db.notes[id].body).toBe('## Bag\n- [x] passport\n- [x] charger');
});

test('the list pins, searches and deletes; a new note left empty is removed', async () => {
  const r = await boot('/notes');
  await act(async () =>
    useStore.getState().commit((db) => {
      let next = db;
      [next] = createNote(next, { title: 'Alpha', body: 'garden plan' });
      [next] = createNote(next, { title: 'Beta', body: 'other' });
      return next;
    }),
  );
  expect(await screen.findByText('2 notes')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Actions for Alpha'));
  await fireEvent.press(await screen.findByLabelText('Pin to top'));
  expect(notes().find((n) => n.title === 'Alpha')!.pinned).toBe(true);

  await fireEvent.changeText(screen.getByLabelText('Search notes'), 'garden');
  expect(screen.getByText('Alpha')).toBeOnTheScreen();
  expect(screen.queryByText('Beta')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Search notes'), '');

  // New note, then back without writing anything: it disappears.
  await fireEvent.press(screen.getByLabelText('New note'));
  expect(notes()).toHaveLength(3);
  const { router } = require('expo-router');
  await act(async () => router.back());
  await wait(50);
  expect(notes()).toHaveLength(2);
  expect(r.getPathname()).toBe('/notes');
});

test('Search finds notes by their text and opens them', async () => {
  const r = await boot('/search');
  let id = '';
  await act(async () =>
    useStore.getState().commit((db) => {
      const [next, nid] = createNote(db, { title: 'Gift ideas', body: 'a telescope for Sam' });
      id = nid;
      return next;
    }),
  );
  await fireEvent.changeText(await screen.findByLabelText('Search titles and notes'), 'telescope');
  await fireEvent.press(await screen.findByLabelText('Note: Gift ideas'));
  expect(r.getPathname()).toBe(`/note/${id}`);
});
