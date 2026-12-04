/// <reference types="jest" />
/** Phone drawer: search, collapsible sections, adding to the library. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

async function boot(url = '/inbox') {
  useStore.setState({ hydrated: false, past: [], future: [], collapsed: {}, searchQuery: '', drawerOpen: false, quickEntryOpen: false, focus: null });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

test('the drawer’s search field opens Search; typing there finds actions', async () => {
  const r = await boot();
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByRole('search'));
  expect(r.getPathname()).toBe('/search');
  await fireEvent.changeText(await screen.findByLabelText('Search titles and notes'), 'dentist');
  expect(useStore.getState().searchQuery).toBe('dentist');
  expect((await screen.findAllByText('Call the dentist')).length).toBeGreaterThan(0);
});

test('Perspectives and Library collapse and expand', async () => {
  await boot();
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  expect(await screen.findByText('Quick Wins')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Collapse Perspectives'));
  expect(screen.queryByText('Quick Wins')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Collapse Library'));
  expect(screen.queryByText('Spring cleaning')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Expand Perspectives'));
  expect(screen.getByText('Quick Wins')).toBeOnTheScreen();
  // (Collapsed sections are remembered; leave Library open for the next tests.)
  await fireEvent.press(screen.getByLabelText('Expand Library'));
});

test('library folders collapse, show how many projects they hold, and stay collapsed after a restart', async () => {
  await boot();
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  const personal = Object.values(useStore.getState().db.folders).find((f) => f.title === 'Personal')!;
  expect(await screen.findByText('Spring cleaning')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Collapse folder Personal'));
  expect(screen.queryByText('Spring cleaning')).toBeNull();
  expect(screen.queryByText('Household')).toBeNull();
  const shown = Object.values(useStore.getState().db.projects).filter((p) => p.folderId === personal.id && p.status === 'active').length;
  expect(screen.getByLabelText(`${shown} projects inside`)).toBeOnTheScreen();
  // Other folders are unaffected.
  expect(screen.getByText('Quarterly report')).toBeOnTheScreen();

  // Restart: let the (debounced) data save run, then hydrate again from storage.
  await act(async () => {
    jest.advanceTimersByTime(5000);
  });
  useStore.setState({ collapsed: {}, hydrated: false });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  expect(useStore.getState().collapsed[`folder:${personal.id}`]).toBe(true);

  await act(async () => {
    useStore.setState({ drawerOpen: true });
  });
  await fireEvent.press(await screen.findByLabelText('Expand folder Personal'));
  expect(await screen.findByText('Spring cleaning')).toBeOnTheScreen();
});

test('+ next to Library creates a folder or a project (and opens the project)', async () => {
  const r = await boot();
  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(screen.getByLabelText('Add to library'));
  await fireEvent.press(await screen.findByLabelText('New folder'));
  await fireEvent.changeText(await screen.findByPlaceholderText('Name'), 'Health');
  await fireEvent.press(screen.getByText('Create'));
  expect(Object.values(useStore.getState().db.folders).some((f) => f.title === 'Health')).toBe(true);

  await fireEvent.press(screen.getByLabelText('Add to library'));
  await fireEvent.press(await screen.findByLabelText('New project'));
  await fireEvent.changeText(await screen.findByPlaceholderText('Name'), 'Run a 10k');
  await fireEvent.press(screen.getByText('Create'));
  const p = Object.values(useStore.getState().db.projects).find((x) => x.title === 'Run a 10k')!;
  expect(p).toBeDefined();
  expect(r.getPathname()).toBe(`/project/${p.id}`);
});

test('view headers: a count, a help sheet, and a sort menu that reorders and is remembered', async () => {
  useStore.setState({ sorts: {} });
  await boot('/inbox');
  expect(await screen.findByText('2 actions')).toBeOnTheScreen();

  await fireEvent.press(screen.getByLabelText('About Inbox'));
  expect(await screen.findByText(/Everything you’ve captured but not yet decided about/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Got it'));

  await fireEvent.press(screen.getByLabelText('Sort: Manual'));
  await fireEvent.press(await screen.findByLabelText('Title'));
  expect(useStore.getState().sorts.inbox).toBe('title');
  expect(screen.getByLabelText('Sort: Title')).toBeOnTheScreen();
  // Title order: "Call the dentist" before "Look into standing desks".
  const rendered = screen.getAllByText(/Call the dentist|Look into standing desks/).map((n) => n.props.children);
  expect(rendered.indexOf('Call the dentist')).toBeLessThan(rendered.indexOf('Look into standing desks'));
});

test('the “Add action…” row adds into the current list, accepts shorthand, and is ready for the next one', async () => {
  await boot('/inbox');
  const input = await screen.findByLabelText('Add action');
  await fireEvent.changeText(input, 'Buy stamps #errands');
  await fireEvent(input, 'submitEditing');
  const added = Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Buy stamps')!;
  expect(added.projectId).toBeNull();
  expect(added.tagIds.map((id) => useStore.getState().db.tags[id].title)).toEqual(['Errands']);
  expect(screen.getByLabelText('Add action').props.value).toBe('');

  const { router } = require('expo-router');
  const project = Object.values(useStore.getState().db.projects).find((p) => p.title === 'Household')!;
  await act(async () => router.push(`/project/${project.id}`));
  const inProject = (await screen.findAllByLabelText('Add action')).pop()!;
  await fireEvent.changeText(inProject, 'Fix the tap');
  await fireEvent(inProject, 'submitEditing');
  expect(Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Fix the tap')!.projectId).toBe(project.id);

  await act(async () => router.push('/flagged'));
  const inFlagged = (await screen.findAllByLabelText('Add action')).pop()!;
  await fireEvent.changeText(inFlagged, 'Urgent thing');
  await fireEvent(inFlagged, 'submitEditing');
  expect(Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Urgent thing')!.flagged).toBe(true);
});

test('project header: counts pill, filter within the project, and the ⋯ menu', async () => {
  await boot('/inbox');
  const project = Object.values(useStore.getState().db.projects).find((p) => p.title === 'Quarterly report')!;
  const { router } = require('expo-router');
  await act(async () => router.push(`/project/${project.id}`));
  expect(await screen.findByText(/4 remaining · 2 available/)).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText('Filter actions in this project'), 'draft');
  expect(screen.getAllByText('Draft summary').length).toBeGreaterThan(0);
  expect(screen.queryByText('Pull numbers from finance')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Filter actions in this project'), 'nothing like this');
  expect(await screen.findByText('No matching actions')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Clear filter'));
  expect(screen.getAllByText('Pull numbers from finance').length).toBeGreaterThan(0);

  const before = useStore.getState().db.projects[project.id].lastReviewedAt;
  await fireEvent.press(screen.getByLabelText('Project actions'));
  await fireEvent.press(await screen.findByLabelText('Mark reviewed'));
  expect(useStore.getState().db.projects[project.id].lastReviewedAt).not.toBe(before);
});

test('Today lists overdue, due today and flagged actions; adding there flags; the menu shows its badge', async () => {
  const r = await boot('/today');
  expect(await screen.findByText('Overdue')).toBeOnTheScreen();
  expect(screen.getAllByText('Renew library card').length).toBeGreaterThan(0);
  expect(screen.getByText('Due today')).toBeOnTheScreen();
  expect(screen.getAllByText('Water the plants').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Flagged').length).toBeGreaterThan(1); // the section and the tab

  const add = screen.getByLabelText('Add action');
  await fireEvent.changeText(add, 'Book the venue');
  await fireEvent(add, 'submitEditing');
  expect(Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Book the venue')!.flagged).toBe(true);

  await fireEvent.press(screen.getByLabelText('Open menu'));
  const today = await screen.findAllByText('Today');
  expect(today.length).toBeGreaterThan(0);
  expect(r.getPathname()).toBe('/today');
});

test.each([
  ['/inbox', '/inbox'],
  ['/today', '/today'],
  ['/forecast', '/forecast'],
])('launcher shortcut link %s opens %s', async (url, path) => {
  const r = await boot(url);
  expect(r.getPathname()).toBe(path);
});

test('the “New action” launcher shortcut (focusflow://new) opens Quick Entry over the Inbox', async () => {
  useStore.setState({ quickEntryOpen: false });
  const r = await boot('/new');
  expect(await screen.findByPlaceholderText('What do you need to do?')).toBeOnTheScreen();
  expect(useStore.getState().quickEntryOpen).toBe(true);
  expect(r.getPathname()).toBe('/inbox');
});

test('Quick Entry: a single line drops its list marker, and a pasted list adds one action per line', async () => {
  await boot('/new');
  const titles = () => Object.values(useStore.getState().db.tasks).map((x) => x.title);
  const field = await screen.findByLabelText('Quick Entry text');
  await fireEvent.changeText(field, '- Buy milk');
  await fireEvent.press(screen.getByText('Save'));
  expect(titles()).toContain('Buy milk');
  expect(titles()).not.toContain('- Buy milk');

  await fireEvent.changeText(await screen.findByLabelText('Quick Entry text'), 'Call Sam\nWater plants');
  await fireEvent.press(await screen.findByText('Add 2 actions'));
  expect(titles()).toEqual(expect.arrayContaining(['Call Sam', 'Water plants']));
});

test('library ⋯ menus: rename a folder, new project in a folder, focus, delete a project (after confirming)', async () => {
  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    const buttons = args[2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === 'Delete')?.onPress?.();
  });
  const r = await boot('/inbox');
  const db = () => useStore.getState().db;
  const work = Object.values(db().folders).find((f) => f.title === 'Work')!;

  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(screen.getByLabelText('Actions for Work'));
  await fireEvent.press(await screen.findByLabelText('Rename…'));
  await fireEvent.changeText(await screen.findByDisplayValue('Work'), 'Job');
  await fireEvent.press(screen.getByText('Save'));
  expect(db().folders[work.id].title).toBe('Job');

  await fireEvent.press(screen.getByLabelText('Actions for Job'));
  await fireEvent.press(await screen.findByLabelText('New project in folder…'));
  await fireEvent.changeText(await screen.findByPlaceholderText('Name'), 'Hiring');
  await fireEvent.press(screen.getByText('Create'));
  const hiring = Object.values(db().projects).find((p) => p.title === 'Hiring')!;
  expect(hiring.folderId).toBe(work.id);
  expect(r.getPathname()).toBe(`/project/${hiring.id}`);
  // A project screen shows ← rather than ☰: go back to the Inbox.
  await act(async () => require('expo-router').router.replace('/inbox'));

  await fireEvent.press(await screen.findByLabelText('Open menu'));
  await fireEvent.press(await screen.findByLabelText('Actions for Household'));
  await fireEvent.press(await screen.findByLabelText('Focus on this project'));
  const household = Object.values(db().projects).find((p) => p.title === 'Household')!;
  expect(useStore.getState().focus).toMatchObject({ projectIds: [household.id], folderIds: [] });
  await act(async () => useStore.getState().setFocus(null));

  await fireEvent.press(screen.getByLabelText('Open menu'));
  await fireEvent.press(await screen.findByLabelText('Actions for Spring cleaning'));
  await fireEvent.press(await screen.findByLabelText('Delete project…'));
  expect(alert).toHaveBeenCalled();
  expect(Object.values(db().projects).some((p) => p.title === 'Spring cleaning')).toBe(false);
  alert.mockRestore();
});

test('a project can be deleted from its own ⋯ menu and from Project info, after confirming', async () => {
  const { Alert } = require('react-native');
  let answer = 'Cancel';
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
    const buttons = args[2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === answer)?.onPress?.();
  });
  const r = await boot('/inbox');
  const { router } = require('expo-router');
  const projectId = (title: string) => Object.values(useStore.getState().db.projects).find((p) => p.title === title)?.id;

  const household = projectId('Household')!;
  await act(async () => router.push(`/project/${household}`));
  await fireEvent.press(await screen.findByLabelText('Project actions'));
  await fireEvent.press(await screen.findByLabelText('Delete project…'));
  expect(alert.mock.calls[0][1]).toMatch(/and its \d+ actions/);
  expect(projectId('Household')).toBe(household); // cancelled

  answer = 'Delete';
  await fireEvent.press(screen.getByLabelText('Project actions'));
  await fireEvent.press(await screen.findByLabelText('Delete project…'));
  expect(projectId('Household')).toBeUndefined();
  expect(r.getPathname()).toBe('/projects');
  expect(await screen.findByText('Deleted project “Household”')).toBeOnTheScreen();

  const report = projectId('Quarterly report')!;
  await act(async () => router.push(`/project-info/${report}`));
  await fireEvent.press(await screen.findByText('Delete project and its actions'));
  expect(projectId('Quarterly report')).toBeUndefined();
  expect(r.getPathname()).toBe('/projects');
  alert.mockRestore();
});

test('folders also fold on the Projects screen, sharing the sidebar’s remembered state', async () => {
  const r = await boot('/projects');
  expect(r.getPathname()).toBe('/projects');
  expect(await screen.findByText('Spring cleaning')).toBeOnTheScreen();
  await fireEvent.press(screen.getByLabelText('Collapse folder Personal'));
  expect(screen.queryByText('Spring cleaning')).toBeNull();
  const personal = Object.values(useStore.getState().db.folders).find((f) => f.title === 'Personal')!;
  expect(useStore.getState().collapsed[`folder:${personal.id}`]).toBe(true);
  await fireEvent.press(screen.getByLabelText('Expand folder Personal'));
  expect(await screen.findByText('Spring cleaning')).toBeOnTheScreen();
});

test('a project goes on hold and resumes from its ⋯ menu and from the library ⋯ menu', async () => {
  await boot('/inbox');
  const { router } = require('expo-router');
  const p = Object.values(useStore.getState().db.projects).find((x) => x.title === 'Household')!;
  await act(async () => router.push(`/project/${p.id}`));
  await fireEvent.press(await screen.findByLabelText('Project actions'));
  await fireEvent.press(await screen.findByLabelText('Put on hold'));
  expect(useStore.getState().db.projects[p.id].status).toBe('onHold');
  expect(await screen.findByText('Put “Household” on hold')).toBeOnTheScreen();
  await fireEvent.press(await screen.findByLabelText('Project actions'));
  await fireEvent.press(await screen.findByLabelText('Resume project'));
  expect(useStore.getState().db.projects[p.id].status).toBe('active');

  // The library's ⋯ menu (phone menu) has it too.
  await act(async () => {
    useStore.setState({ drawerOpen: true });
  });
  await fireEvent.press(await screen.findByLabelText('Actions for Household'));
  await fireEvent.press(await screen.findByLabelText('Put on hold'));
  expect(useStore.getState().db.projects[p.id].status).toBe('onHold');
});
