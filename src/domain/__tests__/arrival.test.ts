import { describe, expect, it } from 'vitest';
import { ARRIVAL_COOLDOWN_MS, ARRIVAL_RADIUS_M, arrivalNotice, arrivalRegions, MAX_ARRIVAL_REGIONS, mayRemindAgain, regionsSignature } from '../arrival';
import * as ops from '../ops';
import { normalizePlace } from '../places';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type Place } from '../types';

const NOW = new Date(2026, 11, 22, 10, 0);
const place = (name: string, lat: number | null, lng: number | null, remind = true): Place => ({ name, address: '', lat, lng, ...(remind ? { remind } : {}) });

function setup() {
  let db: Database = emptyDatabase();
  let shop: string, post: string, screws: string, drill: string, parcel: string, keys: string, later: string;
  [db, shop] = ops.createTag(db, 'Hardware store', null, NOW);
  [db, post] = ops.createTag(db, 'Post office', null, NOW);
  db = ops.updateTag(db, shop, { place: place('Hardware store', 51.51, -0.12) }, NOW);
  db = ops.updateTag(db, post, { place: place('Post office', 51.6, -0.12, false) }, NOW);
  [db, screws] = ops.createTask(db, { title: 'Buy screws', tagIds: [shop] }, NOW);
  [db, drill] = ops.createTask(db, { title: 'Return drill', tagIds: [post, shop] }, NOW);
  [db, parcel] = ops.createTask(db, { title: 'Send parcel', tagIds: [post] }, NOW);
  [db, keys] = ops.createTask(db, { title: 'Pick up keys', place: place('Neighbour', 51.52, -0.13) }, NOW);
  [db, later] = ops.createTask(db, { title: 'Paint fence', tagIds: [shop], deferDate: new Date(2027, 0, 5).toISOString() }, NOW);
  return { db, shop, post, screws, drill, parcel, keys, later };
}

describe('normalizePlace and the reminder switch', () => {
  it('keeps remind only when it is on', () => {
    expect(normalizePlace(place('Shop', 1, 2))?.remind).toBe(true);
    expect(normalizePlace(place('Shop', 1, 2, false))).not.toHaveProperty('remind');
    expect(normalizePlace({ ...place('Shop', 1, 2, false), remind: false })).not.toHaveProperty('remind');
  });
});

describe('arrivalRegions', () => {
  it('watches places with reminders on, coordinates and available actions', () => {
    const { db, shop } = setup();
    const regions = arrivalRegions(buildIndex(db, NOW));
    expect(regions.map((r) => r.identifier)).toEqual([expect.stringMatching(/^own:/), `tag:${shop}`]);
    const tag = regions.find((r) => r.identifier === `tag:${shop}`)!;
    expect(tag).toEqual({ identifier: `tag:${shop}`, latitude: 51.51, longitude: -0.12, radius: ARRIVAL_RADIUS_M, notifyOnEnter: true, notifyOnExit: false });
  });

  it('skips places without coordinates or without available actions', () => {
    let { db, shop, screws, drill, keys } = setup();
    db = ops.updateTask(db, keys, { place: place('Neighbour', null, null) }, NOW);
    db = ops.completeTask(db, screws, NOW);
    expect(arrivalRegions(buildIndex(db, NOW)).map((r) => r.identifier)).toEqual([`tag:${shop}`]);
    db = ops.completeTask(db, drill, NOW);
    expect(arrivalRegions(buildIndex(db, NOW))).toEqual([]);
  });

  it('uses an action’s own place instead of its tags’ places', () => {
    let { db, screws } = setup();
    db = ops.updateTask(db, screws, { place: place('Workshop', 51.53, -0.14, false) }, NOW);
    const notice = arrivalNotice(buildIndex(db, NOW), arrivalRegions(buildIndex(db, NOW)).find((r) => r.identifier.startsWith('tag:'))!.identifier);
    expect(notice?.body).toBe('Return drill');
  });

  it('shares one region between actions whose own places are the same', () => {
    let { db } = setup();
    let other: string;
    [db, other] = ops.createTask(db, { title: 'Water plants', place: place('Neighbour', 51.52, -0.13) }, NOW);
    const own = arrivalRegions(buildIndex(db, NOW)).filter((r) => r.identifier.startsWith('own:'));
    expect(own).toHaveLength(1);
    expect(arrivalNotice(buildIndex(db, NOW), own[0].identifier)?.body).toBe('2 actions: Pick up keys, Water plants');
    expect(other).toBeTruthy();
  });

  it('keeps at most 100, those with the most actions first', () => {
    let db: Database = emptyDatabase();
    for (let i = 0; i < MAX_ARRIVAL_REGIONS + 5; i++) {
      [db] = ops.createTask(db, { title: `Errand ${i}`, place: place(`Place ${i}`, 50 + i / 1000, 0) }, NOW);
    }
    let busy: string;
    [db, busy] = ops.createTag(db, 'Busy', null, NOW);
    db = ops.updateTag(db, busy, { place: place('Busy', 49, 0) }, NOW);
    [db] = ops.createTask(db, { title: 'A', tagIds: [busy] }, NOW);
    [db] = ops.createTask(db, { title: 'B', tagIds: [busy] }, NOW);
    const regions = arrivalRegions(buildIndex(db, NOW));
    expect(regions).toHaveLength(MAX_ARRIVAL_REGIONS);
    expect(regions.map((r) => r.identifier)).toContain(`tag:${busy}`);
    expect(regionsSignature(regions)).toBe(regionsSignature(arrivalRegions(buildIndex(db, NOW))));
  });

  it('signature changes when a watched place moves', () => {
    let { db, shop } = setup();
    const before = regionsSignature(arrivalRegions(buildIndex(db, NOW)));
    db = ops.updateTag(db, shop, { place: place('Hardware store', 51.512, -0.12) }, NOW);
    expect(regionsSignature(arrivalRegions(buildIndex(db, NOW)))).not.toBe(before);
  });
});

describe('arrivalNotice', () => {
  it('lists the available actions at the place', () => {
    const { db, shop } = setup();
    expect(arrivalNotice(buildIndex(db, NOW), `tag:${shop}`)).toEqual({ title: 'At Hardware store', body: '2 actions: Buy screws, Return drill' });
  });

  it('shortens long lists', () => {
    let { db, shop } = setup();
    for (const title of ['Nails', 'Glue', 'Tape']) [db] = ops.createTask(db, { title, tagIds: [shop] }, NOW);
    expect(arrivalNotice(buildIndex(db, NOW), `tag:${shop}`)?.body).toBe('5 actions: Buy screws, Glue, Nails and 2 more');
  });

  it('is null for places that no longer remind', () => {
    let { db, shop, post } = setup();
    expect(arrivalNotice(buildIndex(db, NOW), `tag:${post}`)).toBeNull();
    expect(arrivalNotice(buildIndex(db, NOW), 'tag:missing')).toBeNull();
    db = ops.updateTag(db, shop, { place: place('Hardware store', 51.51, -0.12, false) }, NOW);
    expect(arrivalNotice(buildIndex(db, NOW), `tag:${shop}`)).toBeNull();
  });
});

describe('mayRemindAgain', () => {
  it('waits an hour between reminders for the same place', () => {
    const t = NOW.getTime();
    expect(mayRemindAgain(undefined, t)).toBe(true);
    expect(mayRemindAgain(t - 10 * 60000, t)).toBe(false);
    expect(mayRemindAgain(t - ARRIVAL_COOLDOWN_MS, t)).toBe(true);
    // A clock that went backwards doesn't block reminders.
    expect(mayRemindAgain(t + 60000, t)).toBe(true);
  });
});
