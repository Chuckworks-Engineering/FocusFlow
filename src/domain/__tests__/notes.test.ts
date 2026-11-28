import { describe, expect, it } from 'vitest';
import { createNote, deleteNote, noteDisplayTitle, searchNotes, sortedNotes, updateNote } from '../notes';
import { adoptKnownRecords, applyRemoteChanges, changesSince, EXISTS, initSyncMeta, recordLocalChanges } from '../sync/replica';
import { emptyDatabase } from '../types';

const T = (m: number) => new Date(Date.UTC(2026, 10, 28, 9, m));

describe('notes', () => {
  it('create, update (only when something changed), pin, delete', () => {
    let [db, id] = createNote(emptyDatabase(), { title: 'Ideas' }, T(0));
    expect(db.notes[id]).toMatchObject({ title: 'Ideas', body: '', pinned: false });
    expect(updateNote(db, id, { title: 'Ideas' }, T(1))).toBe(db);
    db = updateNote(db, id, { body: '# Hi', pinned: true }, T(2));
    expect(db.notes[id]).toMatchObject({ body: '# Hi', pinned: true, modifiedAt: T(2).toISOString() });
    expect(deleteNote(db, id).notes[id]).toBeUndefined();
    expect(deleteNote(db, 'nope')).toBe(db);
  });

  it('display titles fall back to the first line without Markdown, then "Untitled"', () => {
    expect(noteDisplayTitle({ title: ' Plan ', body: 'x' })).toBe('Plan');
    expect(noteDisplayTitle({ title: '', body: '\n## **Trip** ideas\nmore' })).toBe('Trip ideas');
    expect(noteDisplayTitle({ title: '', body: '- [ ] buy milk' })).toBe('buy milk');
    expect(noteDisplayTitle({ title: '', body: '  ' })).toBe('Untitled');
  });

  it('lists pinned first, then most recently changed; search covers title and body', () => {
    let db = emptyDatabase();
    let a: string, b: string, c: string;
    [db, a] = createNote(db, { title: 'Alpha', body: 'garden plan' }, T(0));
    [db, b] = createNote(db, { title: 'Beta' }, T(1));
    [db, c] = createNote(db, { title: 'Gamma' }, T(2));
    db = updateNote(db, a, { pinned: true }, T(3));
    expect(sortedNotes(db).map((n) => n.id)).toEqual([a, c, b]);
    expect(searchNotes(db, 'GARDEN').map((n) => n.id)).toEqual([a]);
    expect(searchNotes(db, '').length).toBe(3);
  });

  it('notes sync field by field like everything else', () => {
    let a = emptyDatabase();
    let metaA = initSyncMeta(a, 'A');
    const [a1, id] = createNote(a, { title: 'Shared', body: 'v1' }, T(0));
    metaA = recordLocalChanges(metaA, a, a1, T(0).getTime());
    a = a1;
    let b = emptyDatabase();
    let metaB = initSyncMeta(b, 'B');
    ({ db: b, meta: metaB } = applyRemoteChanges(b, metaB, changesSince(a, metaA, null), T(1).getTime()));
    expect(b.notes[id]).toMatchObject({ title: 'Shared', body: 'v1' });
    // Concurrent edits to different fields both survive.
    const a2 = updateNote(a, id, { title: 'Shared notes' }, T(2));
    metaA = recordLocalChanges(metaA, a, a2, T(2).getTime());
    a = a2;
    const b2 = updateNote(b, id, { pinned: true }, T(3));
    metaB = recordLocalChanges(metaB, b, b2, T(3).getTime());
    b = b2;
    ({ db: a } = applyRemoteChanges(a, metaA, changesSince(b, metaB, null, 'B'), T(4).getTime()));
    expect(a.notes[id]).toMatchObject({ title: 'Shared notes', pinned: true });
  });

  it('notes an older version kept aside as an unknown collection appear after upgrading', () => {
    const db = emptyDatabase();
    const meta = initSyncMeta(db, 'A');
    meta.graveyard['notes/n1'] = { [EXISTS]: true, title: 'From a newer device', body: 'hello', pinned: false };
    meta.graveyard['notes/gone'] = { [EXISTS]: false, title: 'Deleted' };
    const r = adoptKnownRecords(db, meta);
    expect(r.db.notes.n1).toMatchObject({ id: 'n1', title: 'From a newer device', body: 'hello' });
    expect(r.db.notes.gone).toBeUndefined();
    expect(r.meta.graveyard['notes/n1']).toBeUndefined();
    expect(r.meta.graveyard['notes/gone']).toBeDefined();
    // Nothing to adopt: same objects back.
    const again = adoptKnownRecords(r.db, r.meta);
    expect(again.db).toBe(r.db);
  });
});
