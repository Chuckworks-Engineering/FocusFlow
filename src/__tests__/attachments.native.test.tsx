/// <reference types="jest" />
/** Attachments on an action (Android): add a file, open it, and see it on the row. */
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

const mockFiles = new Map<string, number>();
const mockOpened: string[] = [];
jest.mock('../attachments/blobStore', () => ({
  blobStore: {
    has: async (id: string) => mockFiles.has(id),
    get: async () => null,
    put: async () => {},
    delete: async (id: string) => void mockFiles.delete(id),
    list: async () => [...mockFiles.keys()],
    putPicked: async (id: string, f: { size: number }) => {
      mockFiles.set(id, f.size);
      return f.size;
    },
  },
  pickFiles: async () => [
    { uri: 'file:///picked/receipt.pdf', name: 'receipt.pdf', mime: 'application/pdf', size: 2048 },
    { uri: 'file:///picked/huge.mov', name: 'huge.mov', mime: 'video/quicktime', size: 50 * 1024 * 1024 },
  ],
  openBlob: async (_id: string, name: string) => void mockOpened.push(name),
  imageUriAsync: async () => null,
}));

test('add a file to an action, open it, remove it', async () => {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null });
  await renderRouter('./src/app', { initialUrl: '/inbox' });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  const task = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Call the dentist')!;
  await act(async () => {
    router.push({ pathname: '/task/[id]', params: { id: task.id } });
  });

  expect(await screen.findByText('Attachments')).toBeOnTheScreen();
  expect(screen.getByText('Take photo')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Add file'));

  // The small file is attached; the one over the limit is skipped with a message.
  expect(await screen.findByText('receipt.pdf')).toBeOnTheScreen();
  expect(screen.getByText('2 KB')).toBeOnTheScreen();
  expect(screen.queryByText('huge.mov')).toBeNull();
  expect(useStore.getState().toast?.message).toMatch(/huge\.mov is larger than 10 MB/);
  const atts = Object.values(useStore.getState().db.attachments);
  expect(atts).toHaveLength(1);
  expect(atts[0]).toMatchObject({ ownerKind: 'task', ownerId: task.id, name: 'receipt.pdf', size: 2048 });
  expect(mockFiles.has(atts[0].id)).toBe(true);

  await fireEvent.press(screen.getByLabelText('Open receipt.pdf'));
  expect(mockOpened).toEqual(['receipt.pdf']);

  // Undo removes the attachment again (one undo step for the whole pick).
  await act(async () => {
    useStore.getState().undo();
  });
  expect(Object.keys(useStore.getState().db.attachments)).toHaveLength(0);
  expect(screen.queryByText('receipt.pdf')).toBeNull();
});
