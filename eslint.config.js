// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

const jestGlobals = Object.fromEntries(
  ['jest', 'expect', 'test', 'it', 'describe', 'beforeEach', 'afterEach', 'beforeAll', 'afterAll'].map((g) => [g, 'readonly']),
);

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', 'mcp/dist/*'],
  },
  {
    // Jest setup, mocks and Android render tests.
    files: ['jest.setup.js', 'test/**/*.js', 'src/**/*.native.test.tsx'],
    languageOptions: { globals: jestGlobals },
    rules: {
      // Lazy require() inside tests is deliberate (after mocks are registered).
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    // The MCP server package has its own dependencies (mcp/node_modules), which the Android release
    // workflow doesn't install; `npm --prefix mcp run check` checks its imports in CI.
    files: ['mcp/**/*.ts', 'mcp/**/*.mjs'],
    rules: { 'import/no-unresolved': 'off' },
  },
  {
    // The sync server runs on plain Node.
    files: ['server/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', fetch: 'readonly' } },
  },
]);
