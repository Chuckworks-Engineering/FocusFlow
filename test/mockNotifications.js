/**
 * In-memory stand-in for expo-notifications in Jest (jest-expo has no mock
 * for it). Tests can read and control `__state`.
 */
const __state = { scheduled: new Map(), granted: true, canAskAgain: true, exactAlarms: false };

module.exports = {
  __state,
  AndroidImportance: { HIGH: 6, DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationCategoryAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ granted: __state.granted, canAskAgain: __state.canAskAgain })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: __state.granted, canAskAgain: __state.canAskAgain })),
  getExactAlarmPermissionsAsync: jest.fn(async () => ({ granted: __state.exactAlarms })),
  requestExactAlarmPermissionsAsync: jest.fn(async () => {
    __state.exactAlarms = true;
    return { granted: true };
  }),
  getAllScheduledNotificationsAsync: jest.fn(async () => [...__state.scheduled.values()]),
  cancelScheduledNotificationAsync: jest.fn(async (id) => void __state.scheduled.delete(id)),
  scheduleNotificationAsync: jest.fn(async (req) => {
    __state.scheduled.set(req.identifier, req);
    return req.identifier;
  }),
  getLastNotificationResponse: jest.fn(() => null),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getPresentedNotificationsAsync: jest.fn(async () => []),
  dismissNotificationAsync: jest.fn(async () => undefined),
};
