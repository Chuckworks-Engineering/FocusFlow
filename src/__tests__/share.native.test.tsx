/// <reference types="jest" />
/** Sharing text or a link into FocusFlow from another app (Android share sheet). */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

jest.setTimeout(30000);

let mockPayloads: { value: string; shareType: string; mimeType?: string }[] = [];
const mockClear = jest.fn(() => {
  mockPayloads = [];
});
jest.mock('expo-sharing', () => ({
  ...jest.requireActual('expo-sharing'),
  useIncomingShare: () => ({
    sharedPayloads: mockPayloads,
    resolvedSharedPayloads: [],
    clearSharedPayloads: mockClear,
    isResolving: false,
    error: null,
    refreshSharePayloads: () => {},
  }),
}));

async function boot() {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  // Android opens focusflow://expo-sharing for a share.
  const r = await renderRouter('./src/app', { initialUrl: '/expo-sharing' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

beforeEach(() => mockClear.mockClear());

test('a shared link with text is prefilled; Save adds it to the Inbox and clears the share', async () => {
  mockPayloads = [{ value: 'Weekly review checklist https://example.com/review', shareType: 'text', mimeType: 'text/plain' }];
  const r = await boot();
  expect(await screen.findByDisplayValue('Weekly review checklist')).toBeOnTheScreen();
  expect(screen.getByDisplayValue('https://example.com/review')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText('Title'), 'Read the weekly review checklist');
  await fireEvent.press(screen.getByText('Save to Inbox'));
  const task = Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Read the weekly review checklist')!;
  expect(task).toBeDefined();
  expect(task.projectId).toBeNull();
  expect(task.note).toBe('https://example.com/review');
  expect(mockClear).toHaveBeenCalled();
  expect(r.getPathname()).toBe('/inbox');
});

test('shared text keeps hashtags as written, and Cancel saves nothing', async () => {
  mockPayloads = [{ value: 'Try this #recipe', shareType: 'text' }];
  const r = await boot();
  expect(await screen.findByDisplayValue('Try this #recipe')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Save to Inbox'));
  const t = Object.values(useStore.getState().db.tasks).find((x) => x.title === 'Try this #recipe')!;
  expect(t.tagIds).toEqual([]);

  mockPayloads = [{ value: 'Not wanted', shareType: 'text' }];
  await act(async () => {
    const { router } = require('expo-router');
    router.push('/expo-sharing');
  });
  expect(await screen.findByDisplayValue('Not wanted')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Cancel'));
  expect(Object.values(useStore.getState().db.tasks).some((x) => x.title === 'Not wanted')).toBe(false);
  expect(r.getPathname()).toBe('/inbox');
});

test('opening the share screen with nothing shared offers the Inbox', async () => {
  mockPayloads = [];
  await boot();
  expect(await screen.findByText(/Nothing was shared/)).toBeOnTheScreen();
});
