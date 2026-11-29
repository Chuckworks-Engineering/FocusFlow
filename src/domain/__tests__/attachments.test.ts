import { describe, expect, it } from 'vitest';
import {
  addAttachment,
  ATTACHMENT_GRACE_MS,
  attachmentFileFate,
  attachmentIdOf,
  attachmentFileName,
  attachmentKind,
  attachmentsOf,
  cleanName,
  deleteAttachment,
  formatBytes,
  idsWithAttachments,
  mimeFromName,
  renameAttachment,
} from '../attachments';
import { createNote, deleteNote } from '../notes';
import * as ops from '../ops';
import { applyRemoteChanges, changesSince, initSyncMeta, recordLocalChanges, type SyncMeta } from '../sync/replica';
import { type Database, emptyDatabase } from '../types';

const file = (name: string, size = 100) => ({ name, mime: mimeFromName(name), size });
const T0 = new Date('2026-11-29T10:00:00Z');

describe('attachments', () => {
  it('adds, lists (oldest first), renames and removes attachments on actions, projects and notes', () => {
    let db = emptyDatabase();
    let taskId: string, projectId: string, noteId: string;
    [db, taskId] = ops.createTask(db, { title: 'Receipt' });
    [db, projectId] = ops.createProject(db, { title: 'Move house' });
    [db, noteId] = createNote(db, { title: 'Manual' });
    let a: string, b: string;
    [db, a] = addAttachment(db, 'task', taskId, file('receipt.jpg', 2048), T0);
    [db, b] = addAttachment(db, 'task', taskId, file('invoice.pdf'), new Date(T0.getTime() + 1000));
    [db] = addAttachment(db, 'project', projectId, file('floorplan.png'), T0);
    [db] = addAttachment(db, 'note', noteId, file('manual.pdf'), T0);

    expect(attachmentsOf(db, 'task', taskId).map((x) => x.name)).toEqual(['receipt.jpg', 'invoice.pdf']);
    expect(db.attachments[a]).toMatchObject({ mime: 'image/jpeg', size: 2048, ownerKind: 'task', ownerId: taskId });
    expect(attachmentsOf(db, 'project', projectId)).toHaveLength(1);
    expect(attachmentsOf(db, 'note', noteId)).toHaveLength(1);
    expect(idsWithAttachments(db.attachments)).toEqual(new Set([taskId, projectId, noteId]));

    db = renameAttachment(db, b, 'March invoice.pdf');
    expect(db.attachments[b].name).toBe('March invoice.pdf');
    expect(renameAttachment(db, b, '   ')).toBe(db);
    db = deleteAttachment(db, a);
    expect(attachmentsOf(db, 'task', taskId).map((x) => x.name)).toEqual(['March invoice.pdf']);
  });

  it('ignores attachments for items that don’t exist', () => {
    const db = emptyDatabase();
    const [next] = addAttachment(db, 'task', 'nope', file('x.txt'));
    expect(next).toBe(db);
  });

  it('deleting an item deletes its attachments (and a project its actions’ attachments)', () => {
    let db = emptyDatabase();
    let projectId: string, taskId: string, childId: string, noteId: string;
    [db, projectId] = ops.createProject(db, { title: 'P' });
    [db, taskId] = ops.createTask(db, { title: 'Parent', projectId });
    [db, childId] = ops.createTask(db, { title: 'Child', parentId: taskId });
    [db, noteId] = createNote(db, { title: 'N' });
    [db] = addAttachment(db, 'task', childId, file('a.txt'));
    [db] = addAttachment(db, 'project', projectId, file('b.txt'));
    [db] = addAttachment(db, 'note', noteId, file('c.txt'));

    const afterTask = ops.deleteTask(db, taskId);
    expect(Object.values(afterTask.attachments).map((x) => x.name).sort()).toEqual(['b.txt', 'c.txt']);
    expect(Object.keys(ops.deleteProject(db, projectId).attachments)).toHaveLength(1);
    expect(Object.values(deleteNote(db, noteId).attachments).map((x) => x.name).sort()).toEqual(['a.txt', 'b.txt']);
  });

  it('cleans names and describes sizes and kinds', () => {
    expect(cleanName('C:\\Users\\me\\scan.pdf')).toBe('scan.pdf');
    expect(cleanName('a/b/\u0007photo.jpg')).toBe('photo.jpg');
    expect(cleanName('  ')).toBe('Attachment');
    expect(formatBytes(1)).toBe('1 byte');
    expect(formatBytes(900)).toBe('900 bytes');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(attachmentKind('image/png')).toBe('image');
    expect(attachmentKind('application/octet-stream', 'x.PDF')).toBe('pdf');
    expect(attachmentKind('application/zip')).toBe('other');
    expect(mimeFromName('Photo.HEIC')).toBe('image/heic');
    expect(mimeFromName('noext')).toBe('application/octet-stream');
    expect(attachmentIdOf(attachmentFileName('abc'))).toBe('abc');
    expect(attachmentIdOf('abc.ffb')).toBeNull();
  });
});

describe('when an attachment’s file can be deleted', () => {
  /** A device: data and sync metadata, editing at a controllable time. */
  function device(id: string) {
    const d = {
      db: emptyDatabase() as Database,
      meta: undefined as unknown as SyncMeta,
      now: T0.getTime(),
      edit(fn: (db: Database) => Database) {
        d.now += 1000;
        const next = fn(d.db);
        d.meta = recordLocalChanges(d.meta, d.db, next, d.now);
        d.db = next;
      },
    };
    d.meta = initSyncMeta(d.db, id);
    return d;
  }

  it('keeps live files, waits during the grace period, then deletes', () => {
    const d = device('A');
    let taskId = '';
    let attId = '';
    d.edit((db) => {
      const [n, id] = ops.createTask(db, { title: 'T' });
      taskId = id;
      return n;
    });
    d.edit((db) => {
      const [n, id] = addAttachment(db, 'task', taskId, file('a.jpg'));
      attId = id;
      return n;
    });
    expect(attachmentFileFate(d.db, d.meta, attId, d.now)).toBe('keep');

    d.edit((db) => deleteAttachment(db, attId));
    expect(attachmentFileFate(d.db, d.meta, attId, d.now)).toBe('wait');
    expect(attachmentFileFate(d.db, d.meta, attId, d.now + ATTACHMENT_GRACE_MS + 1)).toBe('delete');
  });

  it('a deleted owner counts like a deleted attachment', () => {
    const d = device('A');
    let taskId = '';
    let attId = '';
    d.edit((db) => {
      const [n, id] = ops.createTask(db, { title: 'T' });
      taskId = id;
      return n;
    });
    d.edit((db) => {
      const [n, id] = addAttachment(db, 'task', taskId, file('a.jpg'));
      attId = id;
      return n;
    });
    // As after merging another device's delete of the task, while this device still has the attachment record.
    const onlyTaskGone = { ...d.db, tasks: {} };
    const meta = recordLocalChanges(d.meta, d.db, onlyTaskGone, d.now + 1000);
    expect(onlyTaskGone.attachments[attId]).toBeDefined();
    expect(attachmentFileFate(onlyTaskGone, meta, attId, d.now + 2000)).toBe('wait');
    expect(attachmentFileFate(onlyTaskGone, meta, attId, d.now + ATTACHMENT_GRACE_MS + 5000)).toBe('delete');
  });

  it('never deletes a file whose record it hasn’t seen (it may still be on its way)', () => {
    const d = device('A');
    expect(attachmentFileFate(d.db, d.meta, 'unknown', d.now + 10 * ATTACHMENT_GRACE_MS)).toBe('wait');
    expect(attachmentFileFate(d.db, null, 'unknown', d.now)).toBe('wait');
  });

  it('attachment records sync between devices', () => {
    const a = device('A');
    let taskId = '';
    a.edit((db) => {
      const [n, id] = ops.createTask(db, { title: 'T' });
      taskId = id;
      return n;
    });
    a.edit((db) => addAttachment(db, 'task', taskId, file('scan.pdf', 5000))[0]);
    const b = device('B');
    const merged = applyRemoteChanges(b.db, b.meta, changesSince(a.db, a.meta, null), a.now);
    expect(attachmentsOf(merged.db, 'task', taskId)).toEqual(attachmentsOf(a.db, 'task', taskId));
  });
});
