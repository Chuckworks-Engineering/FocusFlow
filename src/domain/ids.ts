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
