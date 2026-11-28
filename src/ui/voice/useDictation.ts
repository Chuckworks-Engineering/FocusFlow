/**
 * Dictation into a text field (voice input), using the device's speech recognition
 * (expo-speech-recognition: Android's SpeechRecognizer, the Web Speech API in browsers).
 * Prefers on-device recognition when the phone has the language installed; otherwise the
 * platform's speech service may send audio to its provider, which the UI says while listening.
 *
 * Several fields can use this at once (Quick Entry over a list's Add action row); recognition
 * events go only to the one that started listening.
 */
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useEffect, useRef, useState } from 'react';
import { hasInstalledLocale, speechLanguage } from '../../domain/dictation';

let activeOwner: object | null = null;

export type DictationState = 'idle' | 'starting' | 'listening';

const ERROR_MESSAGES: Partial<Record<string, string>> = {
  'not-allowed': 'Dictation needs permission to use the microphone.',
  'no-speech': "Didn't catch that. Try again.",
  'speech-timeout': "Didn't catch that. Try again.",
  network: "Speech recognition couldn't reach its service. Check your connection.",
  'language-not-supported': "Speech recognition doesn't support this language here.",
  'service-not-allowed': "Speech recognition isn't available on this device.",
  'audio-capture': "The microphone couldn't be used.",
  busy: 'Speech recognition is busy. Try again in a moment.',
};

function recognitionAvailable(): boolean {
  try {
    return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

function deviceLanguage(): string {
  try {
    return speechLanguage(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return 'en-US';
  }
}

/**
 * `onText` gets the transcript so far (interim results while speaking, then the final one);
 * callers add it to what the field held when dictation started.
 */
export function useDictation(onText: (transcript: string, isFinal: boolean) => void) {
  const [owner] = useState(() => ({}));
  const [available] = useState(recognitionAvailable);
  const [state, setState] = useState<DictationState>('idle');
  const [onDevice, setOnDevice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handler = useRef(onText);
  useEffect(() => {
    handler.current = onText;
  });
  const mine = () => activeOwner === owner;

  useSpeechRecognitionEvent('start', () => {
    if (mine()) setState('listening');
  });
  useSpeechRecognitionEvent('end', () => {
    if (!mine()) return;
    activeOwner = null;
    setState('idle');
  });
  useSpeechRecognitionEvent('result', (e) => {
    if (mine()) handler.current(e.results[0]?.transcript ?? '', e.isFinal);
  });
  useSpeechRecognitionEvent('error', (e) => {
    if (!mine()) return;
    if (e.error !== 'aborted') setError(ERROR_MESSAGES[e.error] ?? "Dictation stopped because of an error.");
  });

  // Leaving the screen (or closing Quick Entry) while listening stops recognition.
  useEffect(
    () => () => {
      if (activeOwner === owner) {
        activeOwner = null;
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // Nothing to stop.
        }
      }
    },
    [owner],
  );

  const start = async () => {
    if (!available || state !== 'idle') return;
    setError(null);
    setState('starting');
    try {
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setError(ERROR_MESSAGES['not-allowed']!);
        setState('idle');
        return;
      }
      const lang = deviceLanguage();
      let local = false;
      if (ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
        const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({});
        local = hasInstalledLocale(installedLocales, lang);
      }
      setOnDevice(local);
      // Another field may have started meanwhile; take over from it.
      activeOwner = owner;
      ExpoSpeechRecognitionModule.start({
        lang,
        interimResults: true,
        continuous: false,
        requiresOnDeviceRecognition: local,
        addsPunctuation: local,
      });
    } catch {
      if (activeOwner === owner) activeOwner = null;
      setError("Speech recognition couldn't start.");
      setState('idle');
    }
  };

  const stop = () => {
    if (mine()) ExpoSpeechRecognitionModule.stop();
  };

  return { available, state, listening: state !== 'idle', onDevice, error, start, stop, toggle: () => (state === 'idle' ? start() : stop()) };
}

export type Dictation = ReturnType<typeof useDictation>;
