/** Web: nothing is shared into the app (share targets are an Android feature here). */
export function useSharedText(): { values: string[]; clear: () => void } {
  return { values: [], clear: () => {} };
}
