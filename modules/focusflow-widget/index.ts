/**
 * The Android home screen widget (Today). The app hands it JSON from
 * widgetData() (src/domain/widget.ts); the widget only draws it.
 * Null where the native module isn't in the build (web, Expo Go, tests).
 */
import { requireOptionalNativeModule } from 'expo';

interface FocusFlowWidgetModule {
  setToday(json: string): Promise<void>;
  /** Ids of actions ticked in the widget since the last call (cleared by the call). */
  takeCompleted(): Promise<string[]>;
}

export const FocusFlowWidget = requireOptionalNativeModule<FocusFlowWidgetModule>('FocusFlowWidget');
