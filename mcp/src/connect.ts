/** Opens the assistant's FocusFlow device from its saved settings. */
import { HeadlessDevice } from '../../src/agent/device';
import type { ToolContext } from '../../src/agent/tools';
import { fromBase64 } from '../../src/domain/sync/bytes';
import { FocusFlowServerTransport } from '../../src/sync/serverClient';
import type { SyncTransport } from '../../src/sync/transport';
import { WebDavTransport } from '../../src/sync/webdav';
import { type Config, type Connection, fileStore } from './files';

export function transportFor(c: Connection): SyncTransport {
  return c.kind === 'server' ? new FocusFlowServerTransport(c.url, c.token) : new WebDavTransport(c.url, c.username, c.password);
}

export function openDevice(dir: string, config: Config): Promise<HeadlessDevice> {
  return HeadlessDevice.open({
    transport: transportFor(config.connection),
    key: fromBase64(config.dataKey),
    store: fileStore(dir),
    name: config.deviceName,
    platform: 'mcp',
  });
}

/**
 * A tool context that opens (and first syncs) the device on the first tool call, so the server
 * starts even when the sync server is unreachable; a failed open is retried on the next call.
 */
export function lazyContext(open: () => Promise<HeadlessDevice>): ToolContext {
  let device: Promise<HeadlessDevice> | null = null;
  const get = () => {
    device ??= open().catch((e: unknown) => {
      device = null;
      throw e;
    });
    return device;
  };
  return {
    refresh: async () => (await get()).refresh(),
    edit: async (fn) => (await get()).edit(fn),
    now: () => new Date(),
  };
}
