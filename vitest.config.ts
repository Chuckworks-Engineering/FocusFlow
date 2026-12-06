import { defineConfig } from 'vitest/config';

// Vitest runs the pure domain tests; Jest (jest-expo/android) runs the
// React Native render tests in `*.native.test.tsx`.
export default defineConfig({
  test: { include: ['src/domain/**/*.test.ts', 'src/sync/**/*.test.ts', 'src/agent/**/*.test.ts', 'mcp/test/**/*.test.ts', 'plugins/**/*.test.js'] },
});
