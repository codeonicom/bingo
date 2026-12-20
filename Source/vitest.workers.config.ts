import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import devKey from './tests/dev-ticket-key.json';

// Runs the *.d1.test.ts files inside workerd, against a real (local) D1 with the migrations applied.
// It names the worker file and the bindings the tests need (the database and the rooms), not wrangler.jsonc, so the app's assets are never built.
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './worker/index.ts',
      miniflare: {
        compatibilityDate: '2026-06-01',
        d1Databases: ['DB'],
        durableObjects: { ROOMS: { className: 'Room', useSQLite: true } },
        bindings: {
          // Handed to worker/apply-migrations.ts so every test file starts with the real tables.
          TEST_MIGRATIONS: await readD1Migrations('./migrations'),
          TICKET_PUBLIC_KEY: JSON.stringify(devKey.publicKey),
        },
      },
    }),
  ],
  test: { include: ['worker/**/*.d1.test.ts'], setupFiles: ['./worker/apply-migrations.ts'] },
});
