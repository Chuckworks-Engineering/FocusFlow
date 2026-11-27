/** Web backup: download a JSON file / pick one with a file input. */
import type { Database } from '../domain/types';
import { migrate } from '../store/useStore';

export function backupFileName(now = new Date()): string {
  return `focusflow-backup-${now.toISOString().slice(0, 10)}.json`;
}

export async function exportBackup(db: Database): Promise<void> {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = backupFileName();
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function importBackup(): Promise<Database | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        resolve(parseBackup(await file.text()));
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}

export function parseBackup(text: string): Database {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !('tasks' in parsed)) throw new Error('Not a FocusFlow backup');
  return migrate(parsed);
}
