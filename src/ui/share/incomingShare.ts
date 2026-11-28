/** Android/iOS: text shared into FocusFlow from another app (via expo-sharing). */
import { useIncomingShare } from 'expo-sharing';

export function useSharedText(): { values: string[]; clear: () => void } {
  const { sharedPayloads, clearSharedPayloads } = useIncomingShare();
  const values = sharedPayloads.filter((p) => p.shareType === 'text' || p.shareType === 'url').map((p) => p.value);
  return { values, clear: clearSharedPayloads };
}
