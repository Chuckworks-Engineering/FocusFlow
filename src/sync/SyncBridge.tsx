import { useEffect } from 'react';
import { startAutoSync } from './controller';

/** Starts automatic sync once the app's data is loaded (mounted by the root layout). */
export function SyncBridge() {
  useEffect(() => startAutoSync(), []);
  return null;
}
