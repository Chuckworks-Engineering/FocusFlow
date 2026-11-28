// Types for the parts of server.mjs used by the app's integration tests.
import type { Server } from 'node:http';

export interface StoreApi {
  addUser(name: string, password: string): Promise<void>;
  revokeDevices(name: string): Promise<number>;
}
export function createApp(opts: { dataDir: string; allowedOrigins?: string[]; maxBody?: number }): { store: StoreApi; server: Server };
