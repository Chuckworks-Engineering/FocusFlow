/// <reference types="jest" />
/** Voice input: the mic in Quick Entry and the Add action row (speech recognition is mocked). */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { useStore } from '../store/useStore';

const { mockSpeech } = require('../../test/mockSpeech') as {
  mockSpeech: { state: Record<string, unknown> & { started: Record<string, unknown>[]; stopped: number; aborted: number }; emit: (n: string, e: unknown) => void; reset: () => void };
};

async function boot(url = '/inbox') {
  useStore.setState({ hydrated: false, past: [], future: [], toast: null, quickEntryOpen: false, focus: null });
  const r = await renderRouter('./src/app', { initialUrl: url });
  await act(async () => {
    await useStore.getState().hydrate();
  });
  return r;
}

const say = (transcript: string, isFinal: boolean) =>
  act(async () => {
    mockSpeech.emit('result', { isFinal, results: [{ transcript, confidence: 0.9, segments: [] }] });
  });

beforeEach(() => mockSpeech.reset());

test('Quick Entry: dictate, see the words as they come, then save', async () => {
  await boot();
  await act(async () => {
    useStore.getState().setUI({ quickEntryOpen: true });
  });
  await fireEvent.press(await screen.findByLabelText('Dictate in Quick Entry'));
  expect(mockSpeech.state.started).toHaveLength(1);
  expect(mockSpeech.state.started[0]).toMatchObject({ interimResults: true, requiresOnDeviceRecognition: false });
  expect(await screen.findByText(/may send the audio/)).toBeOnTheScreen();
  expect(screen.getByLabelText('Stop dictation')).toBeOnTheScreen();

  await say('buy', false);
  expect(screen.getByDisplayValue('Buy')).toBeOnTheScreen();
  await say('buy batteries #errands', true);
  await act(async () => {
    mockSpeech.emit('end', null);
  });
  expect(screen.getByDisplayValue('Buy batteries #errands')).toBeOnTheScreen();
  expect(screen.queryByText(/Listening/)).toBeNull();

  await fireEvent.press(screen.getByText('Save'));
  const task = Object.values(useStore.getState().db.tasks).find((t) => t.title === 'Buy batteries');
  expect(task).toBeDefined();
  expect(task!.tagIds.length).toBe(1);
});

test('the Add action row: prefers on-device recognition, and explains a refused permission', async () => {
  mockSpeech.state.onDevice = true;
  mockSpeech.state.installedLocales = ['en-US', 'en'];
  await boot();
  await screen.findByLabelText('Add action');
  await fireEvent.press(screen.getByLabelText('Dictate an action to add'));
  expect(mockSpeech.state.started[0]).toMatchObject({ requiresOnDeviceRecognition: true });
  expect(await screen.findByText(/Recognised on this device/)).toBeOnTheScreen();
  await say('water the plants', true);
  await act(async () => {
    mockSpeech.emit('end', null);
  });
  expect(screen.getByDisplayValue('Water the plants')).toBeOnTheScreen();

  mockSpeech.reset();
  mockSpeech.state.granted = false;
  await fireEvent.changeText(screen.getByLabelText('Add action'), '');
  await fireEvent.press(screen.getByLabelText('Dictate an action to add'));
  expect(mockSpeech.state.started).toHaveLength(0);
  expect(await screen.findByText('Dictation needs permission to use the microphone.')).toBeOnTheScreen();
});

test('results go only to the field that started listening', async () => {
  await boot();
  await fireEvent.press(await screen.findByLabelText('Dictate an action to add'));
  await act(async () => {
    useStore.getState().setUI({ quickEntryOpen: true });
  });
  await say('for the add row', true);
  expect(screen.getByDisplayValue('For the add row')).toBeOnTheScreen();
  expect(screen.getByLabelText('Quick Entry text').props.value).toBe('');
});

test('no mic where speech recognition is unavailable', async () => {
  mockSpeech.state.available = false;
  await boot();
  await screen.findByLabelText('Add action');
  expect(screen.queryByLabelText(/^Dictate/)).toBeNull();
});
