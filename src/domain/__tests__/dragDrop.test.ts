import { describe, expect, it } from 'vitest';
import { blockSize, type DragRow, dropDepth, dropTarget } from '../dragDrop';

const t = (id: string, depth: number): DragRow => ({ id, kind: 'task', depth });
// a
//   a1
//   a2
// b
// c
//   c1
const rows = [t('a', 0), t('a1', 1), t('a2', 1), t('b', 0), t('c', 0), t('c1', 1)];

describe('drag and drop in an outline', () => {
  it('moves a row with its subtree', () => {
    expect(blockSize(rows, 0)).toBe(3);
    expect(blockSize(rows, 1)).toBe(1);
    expect(blockSize(rows, 4)).toBe(2);
  });

  it('dropping where it already is does nothing', () => {
    expect(dropTarget(rows, 3, 3, 0)).toBeNull();
    expect(dropTarget(rows, 1, 1, 1)).toBeNull();
  });

  it('reorders among siblings', () => {
    // b to the top.
    expect(dropTarget(rows, 3, 0, 0)).toEqual({ depth: 0, parentId: null, afterId: null, beforeId: 'a' });
    // a (with a1, a2) after b: remaining is b, c, c1, gap 1.
    expect(dropTarget(rows, 0, 1, 0)).toEqual({ depth: 0, parentId: null, afterId: 'b', beforeId: null });
    // a2 before a1.
    expect(dropTarget(rows, 2, 1, 1)).toEqual({ depth: 1, parentId: 'a', afterId: null, beforeId: 'a1' });
  });

  it('dragging sideways indents into the row above or outdents', () => {
    // b indented under a, after a2 (remaining: a, a1, a2, c, c1; gap 3).
    expect(dropTarget(rows, 3, 3, 1)).toEqual({ depth: 1, parentId: 'a', afterId: 'a2', beforeId: null });
    // Deeper than possible is clamped: b under a2 at most.
    expect(dropDepth(rows, 3, 3, 5)).toBe(2);
    expect(dropTarget(rows, 3, 3, 5)).toEqual({ depth: 2, parentId: 'a2', afterId: null, beforeId: null });
    // a2 outdented to the top level, right after a.
    expect(dropTarget(rows, 2, 2, 0)).toEqual({ depth: 0, parentId: null, afterId: 'a', beforeId: null });
  });

  it("can't go shallower than the row below (it would be stranded)", () => {
    // a1 dropped between a and a2: a2 is at depth 1, so a1 can't be at depth 0 there.
    expect(dropDepth(rows, 1, 1, 0)).toBe(1);
    // Between c and c1: must be c's child.
    expect(dropTarget(rows, 3, 3 + 0, 0)).toBeNull(); // b in place
    expect(dropTarget(rows, 0, 2, 0)).toEqual({ depth: 1, parentId: 'c', afterId: null, beforeId: 'c1' });
  });

  it('the top of the list is always depth 0', () => {
    expect(dropDepth(rows, 5, 0, 3)).toBe(0);
  });
});

describe('drag and drop in the library', () => {
  const f = (id: string, depth: number): DragRow => ({ id, kind: 'folder', depth });
  const p = (id: string, depth: number): DragRow => ({ id, kind: 'project', depth });
  // Work/
  //   Clients/
  //     P1
  //   P2
  // P3
  const lib = [f('work', 0), f('clients', 1), p('p1', 2), p('p2', 1), p('p3', 0)];

  it('a project moves into the folder above, after its projects', () => {
    // P3 under Clients after P1 (remaining: work, clients, p1, p2; gap 3).
    expect(dropTarget(lib, 4, 3, 2)).toEqual({ depth: 2, parentId: 'clients', afterId: 'p1', beforeId: null });
    // P3 into Work, after P2.
    expect(dropTarget(lib, 4, 4, 1)).toEqual({ depth: 1, parentId: 'work', afterId: 'p2', beforeId: null });
    // P1 out to the top level, at the end.
    expect(dropTarget(lib, 2, 4, 0)).toEqual({ depth: 0, parentId: null, afterId: 'p3', beforeId: null });
  });

  it('a project can only nest under a folder', () => {
    // Under P2 (a project): depth is capped at P2's depth.
    expect(dropDepth(lib, 4, 4, 3)).toBe(1);
  });

  it('a folder moves with its contents', () => {
    expect(blockSize(lib, 1)).toBe(2);
    // Clients (with P1) out of Work, to the end of the top level.
    expect(dropTarget(lib, 1, 3, 0)).toEqual({ depth: 0, parentId: null, afterId: 'work', beforeId: null });
    // Work to the very top is where it is.
    expect(dropTarget(lib, 0, 0, 0)).toBeNull();
  });
});
