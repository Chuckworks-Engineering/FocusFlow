/** Which actions the swipe gestures on action rows do (Android), per device. */

export type SwipeActionId = 'complete' | 'flag' | 'tomorrow' | 'dueToday' | 'more' | 'delete';

export const SWIPE_ACTIONS: SwipeActionId[] = ['complete', 'flag', 'tomorrow', 'dueToday', 'more', 'delete'];

export const SWIPE_LABELS: Record<SwipeActionId, string> = {
  complete: 'Complete',
  flag: 'Flag',
  tomorrow: 'Tomorrow',
  dueToday: 'Due today',
  more: 'More…',
  delete: 'Delete',
};

/** Left-swipe buttons shown at most (they need to fit a phone's width). */
export const MAX_LEFT_BUTTONS = 3;

export interface SwipeSettings {
  /** What a full swipe to the right does. */
  right: SwipeActionId;
  /** The buttons a swipe to the left reveals, in order. */
  left: SwipeActionId[];
}

export const DEFAULT_SWIPE: SwipeSettings = { right: 'complete', left: ['flag', 'tomorrow', 'delete'] };

const isAction = (x: unknown): x is SwipeActionId => typeof x === 'string' && (SWIPE_ACTIONS as string[]).includes(x);

/** Valid settings from whatever was stored (unknown values fall back to the defaults). */
export function normalizeSwipe(raw: unknown): SwipeSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { right?: unknown; left?: unknown };
  const right = isAction(r.right) ? r.right : DEFAULT_SWIPE.right;
  const left = Array.isArray(r.left) ? [...new Set(r.left.filter(isAction))].slice(0, MAX_LEFT_BUTTONS) : DEFAULT_SWIPE.left;
  return { right, left };
}

/** Turns a left-swipe button on or off (keeping at most MAX_LEFT_BUTTONS, in the canonical order). */
export function toggleLeftButton(s: SwipeSettings, id: SwipeActionId): SwipeSettings {
  if (s.left.includes(id)) return { ...s, left: s.left.filter((x) => x !== id) };
  if (s.left.length >= MAX_LEFT_BUTTONS) return s;
  return { ...s, left: SWIPE_ACTIONS.filter((x) => x === id || s.left.includes(x)) };
}
