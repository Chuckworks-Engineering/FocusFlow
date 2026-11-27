import { useCallback, useState } from 'react';

/**
 * Local state that resets to `value` whenever `resetKey` changes, without an
 * effect: React's documented "adjust state while rendering" pattern
 * (https://react.dev/learn/you-might-not-need-an-effect).
 */
export function useResettable<T>(value: T, resetKey: unknown = value): [T, (next: T) => void] {
  const [state, setState] = useState({ key: resetKey, value });
  const set = useCallback((next: T) => setState((s) => ({ ...s, value: next })), []);
  if (!Object.is(state.key, resetKey)) {
    setState({ key: resetKey, value });
    return [value, set];
  }
  return [state.value, set];
}
