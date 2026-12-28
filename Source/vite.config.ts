import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// While developing, "npm run dev" serves the app and passes /api on to the
// Worker, which "npx wrangler dev" runs on port 8787 (see the README).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
  // Tests read these stylesheets as text (contrast, and the board index's scoping), so they must not be emptied like the
  // others.
  test: {
    css: { include: [/(themes|styles|room|boards|boards-more)\.css/] },
    include: ['shared/**/*.test.ts', 'worker/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/*.d1.test.ts'],
  },
});
