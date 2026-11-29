/** A default name for this device, until you choose one on the Sync screen. */
import { Platform } from 'react-native';

export function defaultDeviceName(): string {
  if (Platform.OS === 'web') {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
    return browser ? `${browser} (web)` : 'Web browser';
  }
  if (Platform.OS === 'android') {
    const model = (Platform.constants as { Model?: string } | undefined)?.Model;
    return model ? String(model) : 'Android phone';
  }
  return 'This device';
}
