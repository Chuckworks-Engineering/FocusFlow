/**
 * Native (Android/iOS) backup: writes JSON to the cache directory and opens
 * the system share sheet (save to Files/Drive, email, etc.). Import uses the
 * system file picker. The web build resolves `backup.web.ts` instead.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Database } from '../domain/types';
import { migrate } from '../store/useStore';

export function backupFileName(now = new Date()): string {
  return `focusflow-backup-${now.toISOString().slice(0, 10)}.json`;
}

export async function exportBackup(db: Database): Promise<void> {
  const file = new File(Paths.cache, backupFileName());
  file.create({ overwrite: true });
  await file.write(JSON.stringify(db, null, 2));
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save FocusFlow backup' });
}

/** Returns the parsed backup, or null if the user cancelled. Throws on invalid files. */
export async function importBackup(): Promise<Database | null> {
  // Android often labels .json files as octet-stream, so accept any file and validate the contents.
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  if (picked.canceled || !picked.result) return null;
  return parseBackup(await picked.result.text());
}

export function parseBackup(text: string): Database {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !('tasks' in parsed)) throw new Error('Not a FocusFlow backup');
  return migrate(parsed);
}
