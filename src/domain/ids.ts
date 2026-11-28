let counter = 0;

/**
 * Generates a collision-resistant id without relying on `crypto.randomUUID`,
 * which is not available on every JS engine React Native targets.
 */
export function newId(): string {
  counter = (counter + 1) % 1679616; // 36^4
  const time = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 36 ** 8).toString(36).padStart(8, '0');
  return `${time}${counter.toString(36).padStart(4, '0')}${rand}`;
}

function fnv1a(s: string, basis: number): number {
  let h = basis >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * A deterministic id derived from `seed` (64 bits from two FNV-1a hashes).
 * Two devices deriving from the same seed get the same id: used so that
 * completing the same repeating action on two devices yields one next
 * occurrence after sync, not two.
 */
export function stableId(seed: string): string {
  return `d${fnv1a(seed, 0x811c9dc5).toString(36)}${fnv1a(seed, 0x01000193 ^ 0x9e3779b9).toString(36)}`;
}
