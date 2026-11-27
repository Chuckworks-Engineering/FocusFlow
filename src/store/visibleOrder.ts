import type { ID } from '../domain/types';

/** Task ids in on-screen order, published by the active list (arrow keys, range selection). */
let order: ID[] = [];

export function setVisibleOrder(ids: ID[]) {
  order = ids;
}

export function getVisibleOrder(): ID[] {
  return order;
}
