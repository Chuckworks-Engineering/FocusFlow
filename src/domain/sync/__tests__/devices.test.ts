import { describe, expect, it } from 'vitest';
import * as ops from '../../ops';
import { emptyDatabase } from '../../types';
import { applyRemoteChanges, changesSince, initSyncMeta, lastChange, recordLocalChanges } from '../replica';

const T0 = Date.UTC(2026, 10, 29, 10);

describe('devices and "last changed"', () => {
  it('a device names itself; empty or unchanged names change nothing', () => {
    let db = emptyDatabase();
    db = ops.setDevice(db, 'dev-a', { name: '  Pixel 8 ', platform: 'android' });
    expect(db.devices['dev-a']).toMatchObject({ id: 'dev-a', name: 'Pixel 8', platform: 'android' });
    expect(ops.setDevice(db, 'dev-a', { name: 'Pixel 8', platform: 'android' })).toBe(db);
    expect(ops.setDevice(db, 'dev-a', { name: '   ', platform: 'android' })).toBe(db);
    expect(ops.setDevice(db, 'dev-a', { name: 'Work phone', platform: 'android' }).devices['dev-a'].name).toBe('Work phone');
  });

  it('device names sync, and lastChange says which device changed a record last', () => {
    // Device A names itself and creates an action.
    let dbA = emptyDatabase();
    let metaA = initSyncMeta(dbA, 'aaaa');
    const named = ops.setDevice(dbA, 'aaaa', { name: 'Laptop', platform: 'web' });
    metaA = recordLocalChanges(metaA, dbA, named, T0);
    dbA = named;
    const [withTask, id] = ops.createTask(dbA, { title: 'Call Sam' });
    metaA = recordLocalChanges(metaA, dbA, withTask, T0 + 1000);
    dbA = withTask;
    expect(lastChange(metaA, 'tasks', id)).toEqual({ device: 'aaaa', at: new Date(T0 + 1000) });

    // Device B receives everything, then edits the action.
    let dbB = emptyDatabase();
    let metaB = initSyncMeta(dbB, 'bbbb');
    const r = applyRemoteChanges(dbB, metaB, changesSince(dbA, metaA, null), T0 + 2000);
    dbB = r.db;
    metaB = r.meta;
    expect(dbB.devices.aaaa.name).toBe('Laptop');
    expect(lastChange(metaB, 'tasks', id)?.device).toBe('aaaa');
    const edited = ops.updateTask(dbB, id, { flagged: true });
    metaB = recordLocalChanges(metaB, dbB, edited, T0 + 3000);
    expect(lastChange(metaB, 'tasks', id)).toEqual({ device: 'bbbb', at: new Date(T0 + 3000) });
    expect(lastChange(metaB, 'tasks', 'missing')).toBeNull();
  });
});
