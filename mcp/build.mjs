// Bundles the server, the FocusFlow code it uses (../src) and the MCP SDK into one file that only needs Node.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Releases stamp the app's version (FOCUSFLOW_VERSION, set by the Android release workflow).
const version =
  process.env.FOCUSFLOW_VERSION || JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/focusflow-mcp.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  define: { __VERSION__: JSON.stringify(version) },
  // Some bundled CommonJS dependencies call require() for Node built-ins.
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __ffCreateRequire } from 'node:module';\nconst require = __ffCreateRequire(import.meta.url);" },
  // The shared code in ../src imports packages (@noble) that this package installs itself, so
  // building needs only `npm ci` here, not the app's dependencies at the repository root.
  nodePaths: [fileURLToPath(new URL('./node_modules', import.meta.url))],
  // Use this package's tsconfig for every file, not the app's (which extends Expo's).
  tsconfig: 'tsconfig.json',
  logLevel: 'warning',
});
