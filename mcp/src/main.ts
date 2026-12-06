/**
 * focusflow-mcp: an MCP server (stdio) that lets an AI assistant read and change FocusFlow data.
 *
 *   focusflow-mcp setup     sign in and unlock once
 *   focusflow-mcp           serve MCP on stdin/stdout (what assistant apps run)
 *   focusflow-mcp status    check the connection
 *
 * FOCUSFLOW_MCP_READONLY=1 (or --read-only) offers only the tools that change nothing.
 * FOCUSFLOW_MCP_DIR overrides where settings and data are kept.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { fileURLToPath } from 'node:url';
import { toolsFor } from '../../src/agent/tools';
import { lazyContext, openDevice } from './connect';
import { configDir, loadConfig } from './files';
import { createServer, errorText } from './server';
import { setup, terminalPrompter } from './setup';

declare const __VERSION__: string;
const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';

const HELP = `focusflow-mcp ${VERSION}: FocusFlow for AI assistants (Model Context Protocol)

Usage:
  focusflow-mcp setup        Sign in to your sync server or WebDAV folder and unlock your data
  focusflow-mcp [serve]      Run the MCP server on stdin/stdout (add this to your assistant app)
  focusflow-mcp status       Sync once and show what the assistant sees
  focusflow-mcp --read-only  Serve only tools that change nothing (or FOCUSFLOW_MCP_READONLY=1)

Settings and data: ${configDir()}`;

const truthy = (v: string | undefined) => !!v && /^(1|true|yes|on)$/i.test(v);

async function needConfig(dir: string) {
  const config = await loadConfig(dir);
  if (!config) throw new Error(`Not set up yet. Run: focusflow-mcp setup`);
  return config;
}

async function main(argv: string[]): Promise<number> {
  const flags = new Set(argv.filter((a) => a.startsWith('-')));
  const cmd = argv.find((a) => !a.startsWith('-')) ?? 'serve';
  const dir = configDir();
  if (flags.has('--help') || flags.has('-h') || cmd === 'help') {
    console.log(HELP);
    return 0;
  }
  if (flags.has('--version')) {
    console.log(VERSION);
    return 0;
  }

  if (cmd === 'setup') {
    const p = terminalPrompter();
    try {
      await setup(dir, p);
      const self = fileURLToPath(import.meta.url);
      p.say(`\nAdd it to your assistant app, for example:\n  Claude Code:    claude mcp add focusflow -- node "${self}"\n  Claude Desktop: "mcpServers": { "focusflow": { "command": "node", "args": ["${self}"] } }`);
      return 0;
    } finally {
      p.close();
    }
  }

  if (cmd === 'status') {
    const config = await needConfig(dir);
    const device = await openDevice(dir, config);
    const db = device.db;
    const open = Object.values(db.tasks).filter((t) => !t.completedAt && !t.droppedAt).length;
    console.log(`Connected as “${config.deviceName}” (${config.connection.kind === 'server' ? 'FocusFlow server' : 'WebDAV'} ${config.connection.url}).`);
    console.log(`${open} open actions, ${Object.keys(db.projects).length} projects, ${Object.keys(db.tags).length} tags.`);
    return 0;
  }

  if (cmd === 'serve') {
    const config = await needConfig(dir);
    const readOnly = flags.has('--read-only') || truthy(process.env.FOCUSFLOW_MCP_READONLY);
    const server = createServer(
      lazyContext(() => openDevice(dir, config)),
      toolsFor(readOnly),
      VERSION,
    );
    await server.connect(new StdioServerTransport());
    return -1; // keeps running until stdin closes
  }

  console.error(`Unknown command “${cmd}”.\n\n${HELP}`);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    if (code >= 0) process.exitCode = code;
  },
  (e: unknown) => {
    // stdout belongs to the MCP protocol: messages go to stderr.
    console.error(errorText(e).replace(/^FocusFlow couldn’t do that: /, ''));
    process.exitCode = 1;
  },
);
