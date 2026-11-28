import { describe, expect, it } from 'vitest';
import { compareHLC, formatHLC, hlcDevice, parseHLC, receive, tick, zeroHLC } from '../hlc';

describe('hybrid logical clock', () => {
  it('round-trips and orders by wall, then counter, then device', () => {
    const h = formatHLC(1700000000000, 3, 'devA');
    expect(parseHLC(h)).toEqual({ wall: 1700000000000, counter: 3, device: 'devA' });
    expect(hlcDevice(h)).toBe('devA');
    expect(compareHLC(formatHLC(1, 0, 'z'), formatHLC(2, 0, 'a'))).toBe(-1);
    expect(compareHLC(formatHLC(2, 1, 'a'), formatHLC(2, 0, 'z'))).toBe(1);
    expect(compareHLC(formatHLC(2, 1, 'a'), formatHLC(2, 1, 'b'))).toBe(-1);
  });

  it('tick is strictly increasing even if the wall clock stalls or goes backwards', () => {
    let h = zeroHLC('a');
    const stamps: string[] = [];
    for (const now of [1000, 1000, 999, 500, 1001, 1001]) {
      h = tick(h, now, 'a');
      stamps.push(h);
    }
    for (let i = 1; i < stamps.length; i++) expect(compareHLC(stamps[i], stamps[i - 1])).toBe(1);
  });

  it('after receiving a stamp from a device with a fast clock, local stamps sort after it', () => {
    const remote = formatHLC(5_000_000, 7, 'fast');
    const local = receive(formatHLC(1000, 0, 'slow'), remote, 1200, 'slow');
    expect(compareHLC(local, remote)).toBe(1);
    expect(compareHLC(tick(local, 1300, 'slow'), remote)).toBe(1);
  });

  it('counter overflow borrows from the wall clock', () => {
    const h = tick(formatHLC(10, 99999, 'a'), 5, 'a');
    expect(parseHLC(h)).toMatchObject({ wall: 11, counter: 0 });
  });
});
