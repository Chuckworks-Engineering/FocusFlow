require('react-native-gesture-handler/jestSetup');

// Swipeable rows need Reanimated's native runtime. In tests, render just the row and record the
// props by testID (test/swipeables.js), so a test can trigger a swipe or press a swipe action.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => require('./test/mockSwipeable'));
// See test/mockReanimated.js.
jest.mock('react-native-reanimated', () => require('./test/mockReanimated'));

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-notifications', () => require('./test/mockNotifications'));

jest.mock('expo-speech-recognition', () => require('./test/mockSpeech'));
