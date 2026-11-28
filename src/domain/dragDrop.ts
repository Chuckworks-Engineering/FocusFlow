/**
 * Where a dragged row lands. Lists are flattened outlines (rows with a depth);
 * dragging a row takes its visible subtree with it. A drop is described by a
 * gap among the remaining rows (0 = before the first) and a wanted depth (from
 * the horizontal offset), which is clamped to what's possible there. The result
 * names the new parent and neighbours by id, so the move can be applied to the
 * real (possibly partly hidden) siblings with order.ts.
 */
import type { ID } from './types';

export interface DragRow {
  id: ID;
  kind: 'task' | 'project' | 'folder';
  depth: number;
}

export interface DropTarget {
  depth: number;
  /** New parent (task, or folder in the library); null for the top level. */
  parentId: ID | null;
  /** Sibling to place after, if one is visible right above; else `beforeId`; else the end. */
  afterId: ID | null;
  beforeId: ID | null;
}

/** Number of rows that move with the row at `i` (it and its deeper followers). */
export function blockSize(rows: DragRow[], i: number): number {
  let n = 1;
  while (i + n < rows.length && rows[i + n].depth > rows[i].depth) n++;
  return n;
}

/** The rows without the dragged block. */
export function remainingRows(rows: DragRow[], dragIndex: number): DragRow[] {
  return [...rows.slice(0, dragIndex), ...rows.slice(dragIndex + blockSize(rows, dragIndex))];
}

function depthRange(dragged: DragRow, above: DragRow | undefined, below: DragRow | undefined): [number, number] {
  if (dragged.kind === 'task') {
    // A task can become a child of the row above, but not shallower than the row below
    // (that row would end up in the wrong place).
    return [below ? below.depth : 0, above ? above.depth + 1 : 0];
  }
  // Library: only folders hold things.
  const max = above ? (above.kind === 'folder' ? above.depth + 1 : above.depth) : 0;
  const min = below && below.kind === dragged.kind ? Math.min(below.depth, max) : 0;
  return [min, max];
}

/** Depth a drop at `gap` would get (the wanted depth, clamped). */
export function dropDepth(rows: DragRow[], dragIndex: number, gap: number, wantDepth: number): number {
  const rest = remainingRows(rows, dragIndex);
  const g = Math.max(0, Math.min(gap, rest.length));
  const [min, max] = depthRange(rows[dragIndex], rest[g - 1], rest[g]);
  return Math.max(min, Math.min(Math.round(wantDepth), max));
}

/**
 * The drop target for dragging `rows[dragIndex]` to `gap` at about `wantDepth`,
 * or null if it would land where it already is.
 */
export function dropTarget(rows: DragRow[], dragIndex: number, gap: number, wantDepth: number): DropTarget | null {
  const dragged = rows[dragIndex];
  if (!dragged) return null;
  const rest = remainingRows(rows, dragIndex);
  const g = Math.max(0, Math.min(gap, rest.length));
  const depth = dropDepth(rows, dragIndex, g, wantDepth);
  if (g === dragIndex && depth === dragged.depth) return null;

  let parentId: ID | null = null;
  let afterId: ID | null = null;
  for (let i = g - 1; i >= 0; i--) {
    const r = rest[i];
    if (r.depth < depth) {
      // In the library, only a folder can be a parent; anything else means the top level.
      parentId = dragged.kind === 'task' || r.kind === 'folder' ? r.id : null;
      break;
    }
    if (r.depth === depth && r.kind === dragged.kind && afterId === null) afterId = r.id;
  }
  if (depth > 0 && parentId === null && dragged.kind !== 'task') return null;
  const below = rest[g];
  const beforeId = !afterId && below && below.depth === depth && below.kind === dragged.kind ? below.id : null;
  return { depth, parentId, afterId, beforeId };
}
