import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// While developing, "npm run dev" serves the app and passes /api on to the
// Worker, which "npx wrangler dev" runs on port 8787 (see the README).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
  // themes.css and styles.css are read as text by the contrast test, so it must not be emptied like the other stylesheets.
  test: {
    css: { include: [/(themes|styles)\.css/] },
    include: ['shared/**/*.test.ts', 'worker/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/*.d1.test.ts'],
  },
});
