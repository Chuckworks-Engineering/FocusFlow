/**
 * Hybrid logical clocks (HLC).
 *
 * A stamp combines wall-clock milliseconds, a counter and the device id.
 * Stamps from one device always increase, a device that has seen a stamp
 * always issues later ones, and any two stamps compare the same way on every
 * device, even when device clocks disagree.
 *
 * Encoded as a fixed-width string so that plain string comparison is the
 * total order:  "<wall:15 digits>-<counter:5 digits>-<deviceId>"
 */

export type HLC = string;

const WALL_WIDTH = 15;
const COUNTER_WIDTH = 5;
const COUNTER_MAX = 10 ** COUNTER_WIDTH - 1;

export interface ParsedHLC {
  wall: number;
  counter: number;
  device: string;
}

export function formatHLC(wall: number, counter: number, device: string): HLC {
  return `${String(Math.max(0, Math.floor(wall))).padStart(WALL_WIDTH, '0')}-${String(counter).padStart(COUNTER_WIDTH, '0')}-${device}`;
}

export function parseHLC(h: HLC): ParsedHLC {
  const wall = Number(h.slice(0, WALL_WIDTH));
  const counter = Number(h.slice(WALL_WIDTH + 1, WALL_WIDTH + 1 + COUNTER_WIDTH));
  const device = h.slice(WALL_WIDTH + COUNTER_WIDTH + 2);
  return { wall, counter, device };
}

export function compareHLC(a: HLC, b: HLC): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function hlcDevice(h: HLC): string {
  return h.slice(WALL_WIDTH + COUNTER_WIDTH + 2);
}

/** The zero clock for a device. */
export function zeroHLC(device: string): HLC {
  return formatHLC(0, 0, device);
}

function bump(wall: number, counter: number): [number, number] {
  // Counter overflow (99 999 events in one millisecond) borrows from the wall clock.
  return counter >= COUNTER_MAX ? [wall + 1, 0] : [wall, counter + 1];
}

/** A new stamp for a local event, later than `last`. */
export function tick(last: HLC, nowMs: number, device: string): HLC {
  const l = parseHLC(last);
  if (nowMs > l.wall) return formatHLC(nowMs, 0, device);
  const [w, c] = bump(l.wall, l.counter);
  return formatHLC(w, c, device);
}

/** Advances the local clock after seeing a remote stamp, so later local stamps sort after it. */
export function receive(last: HLC, remote: HLC, nowMs: number, device: string): HLC {
  const l = parseHLC(last);
  const r = parseHLC(remote);
  const wall = Math.max(l.wall, r.wall, nowMs);
  let counter: number;
  if (wall === l.wall && wall === r.wall) counter = Math.max(l.counter, r.counter);
  else if (wall === l.wall) counter = l.counter;
  else if (wall === r.wall) counter = r.counter;
  else return formatHLC(wall, 0, device);
  const [w, c] = bump(wall, counter);
  return formatHLC(w, c, device);
}
