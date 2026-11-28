/** Web: the browser's WebCrypto does everything (the default provider). */
export async function kdfImplementation(): Promise<'native' | 'javascript'> {
  return 'native';
}

export function installPlatformCrypto() {}
