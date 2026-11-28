/**
 * Minimal Reanimated for Jest. Nothing in the app animates with Reanimated except swipeable rows,
 * which are mocked (test/mockSwipeable.js); drag handles use plain JS gesture callbacks. The gesture
 * handler still checks values with Reanimated whenever it's installed. Used for both
 * `react-native-reanimated` (jest.setup.js) and `react-native-reanimated/mock` (moduleNameMapper),
 * which expo-router's testing library loads.
 */
const passthrough = (c) => c;
const api = {
  isSharedValue: () => false,
  createAnimatedComponent: passthrough,
  call() {},
};
module.exports = { __esModule: true, ...api, default: api };
