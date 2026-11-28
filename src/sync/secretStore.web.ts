/** Web: no separate secret store; secrets are saved with the sync settings (see secretStore.ts). */
export const SECRETS_SEPARATE = false;

export async function loadSecrets(): Promise<string | null> {
  return null;
}

export async function saveSecrets(_json: string | null): Promise<void> {}
