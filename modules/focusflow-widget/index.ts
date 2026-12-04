/**
 * The Android home screen widgets: the list widget (Today, Inbox, Someday) and the
 * Forecast calendar widget. The app hands them JSON from widgetData() (src/domain/widget.ts)
 * and calendarWidgetData() (src/domain/calendarWidget.ts); the widgets only draw it.
 * Null where the native module isn't in the build (web, Expo Go, tests).
 */
import { requireOptionalNativeModule } from 'expo';

interface FocusFlowWidgetModule {
  setToday(json: string): Promise<void>;
  /** Missing in builds from before the calendar widget. */
  setCalendar?(json: string): Promise<void>;
  /** Ids of actions ticked in the widget since the last call (cleared by the call). */
  takeCompleted(): Promise<string[]>;
}

export const FocusFlowWidget = requireOptionalNativeModule<FocusFlowWidgetModule>('FocusFlowWidget');
