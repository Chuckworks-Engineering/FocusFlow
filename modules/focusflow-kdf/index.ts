/**
 * Native PBKDF2-HMAC-SHA256 (Android). Returns null where the native module
 * isn't in the build (web, Expo Go, tests); callers fall back to JavaScript.
 */
import { requireOptionalNativeModule } from 'expo';

interface FocusFlowKdfModule {
  pbkdf2Sha256(passwordBase64: string, saltBase64: string, iterations: number, length: number): Promise<string>;
}

export const FocusFlowKdf = requireOptionalNativeModule<FocusFlowKdfModule>('FocusFlowKdf');
