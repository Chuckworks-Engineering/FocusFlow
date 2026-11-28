/**
 * Jest stand-in for expo-speech-recognition (see jest.setup.js). Tests drive it:
 * `mockSpeech.emit('result', { isFinal: true, results: [{ transcript: 'call sam' }] })`.
 */
const React = require('react');

const listeners = new Map();
const state = { available: true, granted: true, onDevice: false, installedLocales: [], started: [], stopped: 0, aborted: 0 };

function emit(name, event) {
  for (const l of listeners.get(name) ?? []) l(event);
}

const ExpoSpeechRecognitionModule = {
  isRecognitionAvailable: () => state.available,
  supportsOnDeviceRecognition: () => state.onDevice,
  getSupportedLocales: async () => ({ locales: state.installedLocales, installedLocales: state.installedLocales }),
  requestPermissionsAsync: async () => ({ granted: state.granted, status: state.granted ? 'granted' : 'denied', canAskAgain: true, expires: 'never' }),
  start: (options) => {
    state.started.push(options);
    emit('start', null);
  },
  stop: () => {
    state.stopped++;
    emit('end', null);
  },
  abort: () => {
    state.aborted++;
    emit('error', { error: 'aborted', message: 'aborted', code: -1 });
    emit('end', null);
  },
};

function useSpeechRecognitionEvent(name, listener) {
  // Re-subscribes when the listener changes (every render), which is fine for tests.
  React.useEffect(() => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(listener);
    return () => listeners.get(name).delete(listener);
  }, [name, listener]);
}

function reset() {
  Object.assign(state, { available: true, granted: true, onDevice: false, installedLocales: [], started: [], stopped: 0, aborted: 0 });
}

module.exports = { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent, mockSpeech: { state, emit, reset } };
