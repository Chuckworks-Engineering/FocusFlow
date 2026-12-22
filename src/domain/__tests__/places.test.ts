import { describe, expect, it } from 'vitest';
import * as ops from '../ops';
import { nearbySections } from '../perspectives';
import { actionPlaces, distanceMeters, formatDistance, mapsUrl, normalizePlace, parseCoords, placeLabel } from '../places';
import { buildIndex } from '../status';
import { type Database, emptyDatabase, type Place } from '../types';

const NOW = new Date(2026, 11, 22, 10, 0);
const place = (name: string, lat: number | null = null, lng: number | null = null, address = ''): Place => ({ name, address, lat, lng });

describe('normalizePlace', () => {
  it('trims and keeps valid coordinates', () => {
    expect(normalizePlace({ name: ' Shop ', address: ' 1 High St ', lat: 51.5, lng: -0.1 })).toEqual(place('Shop', 51.5, -0.1, '1 High St'));
  });
  it('drops coordinates out of range and fills an empty name', () => {
    expect(normalizePlace({ name: '', address: '1 High St', lat: 95, lng: 0 })).toEqual(place('1 High St', null, null, '1 High St'));
    expect(normalizePlace({ name: '', address: '', lat: 51.5, lng: -0.1 })?.name).toBe('51.50000, -0.10000');
  });
  it('is null when nothing is given', () => {
    expect(normalizePlace({ name: '  ', address: '', lat: null, lng: null })).toBeNull();
    expect(normalizePlace(null)).toBeNull();
  });
});

describe('parseCoords', () => {
  it('reads "lat, lng" in decimal degrees', () => {
    expect(parseCoords('51.5014, -0.1419')).toEqual({ lat: 51.5014, lng: -0.1419 });
    expect(parseCoords(' -33.86 151.21 ')).toEqual({ lat: -33.86, lng: 151.21 });
  });
  it('rejects addresses and out-of-range values', () => {
    expect(parseCoords('12 High Street')).toBeNull();
    expect(parseCoords('91, 0')).toBeNull();
    expect(parseCoords('10, 181')).toBeNull();
  });
});

describe('distances', () => {
  it('measures great-circle distance', () => {
    // London to Paris is about 344 km.
    const d = distanceMeters({ lat: 51.5074, lng: -0.1278 }, { lat: 48.8566, lng: 2.3522 });
    expect(d / 1000).toBeGreaterThan(340);
    expect(d / 1000).toBeLessThan(348);
    expect(distanceMeters({ lat: 1, lng: 1 }, { lat: 1, lng: 1 })).toBe(0);
  });
  it('formats metric and imperial', () => {
    expect(formatDistance(342)).toBe('340 m');
    expect(formatDistance(1234)).toBe('1.2 km');
    expect(formatDistance(23_456)).toBe('23 km');
    expect(formatDistance(100, true)).toBe('330 ft');
    expect(formatDistance(1609.344 * 2.34, true)).toBe('2.3 mi');
    expect(formatDistance(1609.344 * 15, true)).toBe('15 mi');
  });
});

describe('mapsUrl and placeLabel', () => {
  it('uses coordinates when known', () => {
    expect(mapsUrl(place('Shop', 51.5, -0.1))).toBe('https://www.google.com/maps/search/?api=1&query=51.5%2C-0.1');
  });
  it('otherwise searches the name and address', () => {
    expect(mapsUrl(place('Hardware & Co', null, null, '1 High St'))).toBe(
      'https://www.google.com/maps/search/?api=1&query=Hardware%20%26%20Co%2C%201%20High%20St',
    );
    expect(mapsUrl(place('1 High St', null, null, '1 High St'))).toBe('https://www.google.com/maps/search/?api=1&query=1%20High%20St');
  });
  it('labels with the address when it adds something', () => {
    expect(placeLabel(place('Shop', null, null, '1 High St'))).toBe('Shop · 1 High St');
    expect(placeLabel(place('1 High St', null, null, '1 High St'))).toBe('1 High St');
  });
});

function setup() {
  let db: Database = emptyDatabase();
  let shop: string, post: string, gone: string;
  [db, shop] = ops.createTag(db, 'Hardware store', null, NOW);
  [db, post] = ops.createTag(db, 'Post office', null, NOW);
  [db, gone] = ops.createTag(db, 'Old shop', null, NOW);
  db = ops.updateTag(db, shop, { place: place('Hardware store', 51.51, -0.12) }, NOW);
  db = ops.updateTag(db, post, { place: place('Post office', 51.6, -0.12, '2 Mill Rd') }, NOW);
  db = ops.updateTag(db, gone, { place: place('Old shop', 51.5, -0.12), status: 'dropped' }, NOW);
  let screws: string, parcel: string, both: string, own: string, none: string, oldOnly: string;
  [db, screws] = ops.createTask(db, { title: 'Buy screws', tagIds: [shop] }, NOW);
  [db, parcel] = ops.createTask(db, { title: 'Send parcel', tagIds: [post] }, NOW);
  [db, both] = ops.createTask(db, { title: 'Return drill', tagIds: [post, shop] }, NOW);
  [db, own] = ops.createTask(db, { title: 'Pick up keys', tagIds: [shop], place: place('Neighbour', null, null, '3 Elm St') }, NOW);
  [db, none] = ops.createTask(db, { title: 'Read book' }, NOW);
  [db, oldOnly] = ops.createTask(db, { title: 'Old errand', tagIds: [gone] }, NOW);
  return { db, shop, post, gone, screws, parcel, both, own, none, oldOnly };
}

describe('actionPlaces', () => {
  it('uses the action’s own place first, otherwise its active tags’ places', () => {
    const s = setup();
    expect(actionPlaces(s.db, s.db.tasks[s.own]).map((p) => p.source)).toEqual([`task:${s.own}`]);
    expect(actionPlaces(s.db, s.db.tasks[s.both]).map((p) => p.tagId)).toEqual([s.post, s.shop]);
    expect(actionPlaces(s.db, s.db.tasks[s.none])).toEqual([]);
    expect(actionPlaces(s.db, s.db.tasks[s.oldOnly])).toEqual([]); // dropped tag
  });
});

describe('nearbySections', () => {
  it('groups by place, nearest first, each action under its nearest place', () => {
    const s = setup();
    const here = { lat: 51.505, lng: -0.12 }; // about 0.6 km from the shop, 11 km from the post office
    const sections = nearbySections(buildIndex(s.db, NOW), 'available', here);
    expect(sections.map((x) => x.title)).toEqual(['Hardware store', 'Post office', 'Neighbour']);
    const titles = (i: number) => sections[i].rows.map((r) => (r.kind === 'task' ? s.db.tasks[r.taskId].title : ''));
    expect(titles(0).sort()).toEqual(['Buy screws', 'Return drill']);
    expect(titles(1)).toEqual(['Send parcel']);
    expect(titles(2)).toEqual(['Pick up keys']);
    expect(sections[0].subtitle).toBe('560 m');
    expect(sections[1].subtitle).toBe('11 km · 2 Mill Rd');
    expect(sections[2].subtitle).toBe('3 Elm St');
    expect(sections[0].addTarget).toEqual({ projectId: null, parentId: null, tagIds: [s.shop] });
    expect(sections[2].addTarget).toBeUndefined();
  });

  it('lists by place name without a location, under each action’s first place', () => {
    const s = setup();
    const sections = nearbySections(buildIndex(s.db, NOW), 'available', null, { imperial: true });
    expect(sections.map((x) => x.title)).toEqual(['Hardware store', 'Neighbour', 'Post office']);
    expect(sections.find((x) => x.title === 'Post office')!.rows).toHaveLength(2); // Send parcel, Return drill
  });

  it('follows the view filter', () => {
    const s = setup();
    const db = ops.updateTask(s.db, s.parcel, { completedAt: NOW.toISOString() }, NOW);
    expect(nearbySections(buildIndex(db, NOW), 'available', null).flatMap((x) => x.rows)).toHaveLength(3);
    expect(nearbySections(buildIndex(db, NOW), 'all', null).flatMap((x) => x.rows)).toHaveLength(4);
  });
});
