import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import devKey from './tests/dev-ticket-key.json';

// Runs the *.d1.test.ts files inside workerd, against a real (local) D1 with the migrations applied.
// It names the worker file and the one binding the tests need, not wrangler.jsonc, so the app's assets and the Room are never built.
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './worker/index.ts',
      miniflare: {
        compatibilityDate: '2026-06-01',
        d1Databases: ['DB'],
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
