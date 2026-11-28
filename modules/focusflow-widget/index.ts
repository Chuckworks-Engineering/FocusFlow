/**
 * The Android home screen widget (Today). The app hands it JSON from
 * todayWidgetData() (src/domain/widget.ts); the widget only draws it.
 * Null where the native module isn't in the build (web, Expo Go, tests).
 */
import { requireOptionalNativeModule } from 'expo';

interface FocusFlowWidgetModule {
  setToday(json: string): Promise<void>;
}

export const FocusFlowWidget = requireOptionalNativeModule<FocusFlowWidgetModule>('FocusFlowWidget');
