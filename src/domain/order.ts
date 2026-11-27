/**
 * Sibling ordering with fractional positions.
 *
 * A new or moved item gets a position between its neighbours, so only that
 * item changes (important for sync: a move is one field edit, not a renumber
 * of every sibling). Ties, e.g. two devices inserting at the same place,
 * are broken by id, so every device shows the same order.
 */
import type { ID } from './types';

export interface Orderable {
  id: ID;
  order: number;
}

/** Sort comparator: position, then id. */
export function compareByOrder(a: Orderable, b: Orderable): number {
  return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Smallest gap before siblings are renumbered (rare: ~40 inserts at one spot). */
const MIN_GAP = 1e-9;

/**
 * Position for an item inserted at `index` among `siblings` (sorted, not
 * containing the item). Returns `renumber` when there's no room left
 * between neighbours: then siblings should be respaced to 0..n-1 first.
 */
export function positionAt(siblings: Orderable[], index: number): { order: number } | { renumber: true } {
  const i = Math.max(0, Math.min(index, siblings.length));
  const before = siblings[i - 1]?.order;
  const after = siblings[i]?.order;
  if (before === undefined && after === undefined) return { order: 0 };
  if (before === undefined) return { order: after! - 1 };
  if (after === undefined) return { order: before + 1 };
  if (after - before < MIN_GAP) return { renumber: true };
  return { order: before + (after - before) / 2 };
}

/** Next position after every item in a collection (for appending). */
export function positionAfterAll(items: Orderable[]): number {
  return items.reduce((m, x) => Math.max(m, x.order + 1), 0);
}

/** Sortable string for an order value (for composite sort keys). */
export function orderSortKey(order: number): string {
  // Shift into positive range and fix decimals so string order == numeric order.
  return (order + 1e9).toFixed(12).padStart(26, '0');
}
