import { describe, expect, it } from 'vitest';
import { DEFAULT_SWIPE, normalizeSwipe, toggleLeftButton } from '../swipe';

describe('swipe settings', () => {
  it('fall back to the defaults for anything unknown', () => {
    expect(normalizeSwipe(undefined)).toEqual(DEFAULT_SWIPE);
    expect(normalizeSwipe({ right: 'explode', left: 'nope' })).toEqual(DEFAULT_SWIPE);
    expect(normalizeSwipe({ right: 'flag', left: ['delete', 'delete', 'bogus', 'more', 'complete', 'tomorrow'] })).toEqual({
      right: 'flag',
      left: ['delete', 'more', 'complete'],
    });
    expect(normalizeSwipe({ right: 'more', left: [] })).toEqual({ right: 'more', left: [] });
  });

  it('left buttons toggle, stay in a fixed order and are capped at three', () => {
    let s = { right: 'complete' as const, left: [] as never[] } as ReturnType<typeof normalizeSwipe>;
    s = toggleLeftButton(s, 'delete');
    s = toggleLeftButton(s, 'flag');
    expect(s.left).toEqual(['flag', 'delete']);
    s = toggleLeftButton(s, 'dueToday');
    expect(s.left).toEqual(['flag', 'dueToday', 'delete']);
    expect(toggleLeftButton(s, 'more')).toBe(s);
    expect(toggleLeftButton(s, 'flag').left).toEqual(['dueToday', 'delete']);
  });
});
