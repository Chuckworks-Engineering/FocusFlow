/**
 * Readable explanations for a request that never got a response (fetch threw).
 * Browsers hide the reason (CORS, DNS, certificate and mixed content all look
 * the same to the page), so this says what's likely from the address and where
 * the app runs. React-free, so it can be tested.
 */

export interface NetworkContext {
  /** 'web' in a browser, 'node' for the MCP server (mcp/), anything else is the native app (no CORS). */
  platform: 'web' | 'native' | 'node';
  /** The page's origin in a browser, e.g. "https://focusflow.example.com". */
  pageOrigin?: string | null;
}

/** Where the code is running: a browser page, the React Native app, or plain Node (the MCP server). */
export function currentNetworkContext(): NetworkContext {
  const g = globalThis as { location?: { origin?: string }; document?: unknown; navigator?: { product?: string }; process?: { versions?: { node?: string } } };
  const loc = g.location;
  if (typeof g.document !== 'undefined' && !!loc?.origin && loc.origin !== 'null') return { platform: 'web', pageOrigin: loc.origin };
  if (typeof g.process?.versions?.node === 'string' && g.navigator?.product !== 'ReactNative') return { platform: 'node' };
  return { platform: 'native' };
}

function originOf(url: string): { origin: string; protocol: string } | null {
  try {
    const u = new URL(url);
    return { origin: `${u.protocol}//${u.host}`, protocol: u.protocol };
  } catch {
    return null;
  }
}

/** The message for a request to `url` that failed without any response. */
export function unreachableMessage(url: string, ctx: NetworkContext): string {
  const target = originOf(url);
  if (!target || (target.protocol !== 'https:' && target.protocol !== 'http:')) {
    return 'That address isn’t valid. It should start with https://, for example https://tasks.example.com.';
  }
  if (ctx.platform === 'web') {
    const page = ctx.pageOrigin ? originOf(ctx.pageOrigin) : null;
    if (page?.protocol === 'https:' && target.protocol === 'http:') {
      return `This page is on HTTPS, so the browser blocks the unencrypted address ${target.origin}. Use https:// instead.`;
    }
    if (page && page.origin === target.origin) {
      return `Couldn’t reach ${target.origin}. Check your connection. With the FocusFlow server in Docker, ${target.origin}/v1/health should show {"ok":true}.`;
    }
    return `Couldn’t reach ${target.origin}. Check the address and your connection. The browser also only allows it if that server permits this site (CORS) for ${ctx.pageOrigin ?? 'this page'}.`;
  }
  if (ctx.platform === 'node') {
    return `Couldn’t reach ${target.origin}. Check the address and that this computer can reach it (try ${target.origin} in a browser here). With a certificate from your own certificate authority, start Node with NODE_EXTRA_CA_CERTS set to that CA's certificate file.`;
  }
  if (target.protocol === 'http:') {
    return `Android blocks unencrypted addresses like ${target.origin} in apps. Use https:// instead.`;
  }
  return `Couldn’t reach ${target.origin}. Check the address, and that this phone can reach it: open ${target.origin} in the phone’s browser. If it uses a certificate from your own certificate authority, the app may not trust it even when the browser does.`;
}
