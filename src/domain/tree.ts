/**
 * Parent links that are safe to follow even in states produced by merging
 * independent edits (sync): a parent that no longer exists, or a cycle
 * (A under B on one device, B under A on another).
 *
 * Rather than rewriting data, readers treat such items as top-level. A cycle
 * is broken deterministically at its member with the smallest id, so every
 * device shows the same tree.
 */
import type { ID } from './types';

interface Node {
  id: ID;
  parentId: ID | null;
}

/** Ids whose parentId should be ignored (missing parent, or the breaking point of a cycle). */
export function brokenParentLinks<T extends Node>(items: Record<ID, T>): Set<ID> {
  const broken = new Set<ID>();
  const state = new Map<ID, 'visiting' | 'done'>();
  for (const start of Object.keys(items)) {
    // Most items are top-level: nothing to follow.
    if (!items[start].parentId) continue;
    if (state.get(start) === 'done') continue;
    const path: ID[] = [];
    let cur: ID | null = start;
    while (cur) {
      const st = state.get(cur);
      if (st === 'done') break;
      if (st === 'visiting') {
        // Cycle: the members are the path from `cur` onwards.
        const cycle = path.slice(path.indexOf(cur));
        broken.add(cycle.reduce((m, x) => (x < m ? x : m)));
        break;
      }
      state.set(cur, 'visiting');
      path.push(cur);
      const p: ID | null = items[cur].parentId;
      if (p && !items[p]) {
        broken.add(cur);
        break;
      }
      cur = p;
    }
    for (const id of path) state.set(id, 'done');
  }
  return broken;
}

/** The parent id to use for display: null if missing or part of a broken cycle. */
export function effectiveParentId<T extends Node>(items: Record<ID, T>, broken: Set<ID>, id: ID): ID | null {
  const p = items[id]?.parentId ?? null;
  return p && !broken.has(id) && items[p] ? p : null;
}
