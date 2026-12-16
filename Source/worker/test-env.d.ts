import type { D1Migration } from '@cloudflare/vitest-plugin';
import type { Env as WorkerEnv } from './index';

// Tells the compiler what `env` holds inside the D1 tests: the Worker's bindings plus the migrations the setup file applies.
declare global {
  namespace Cloudflare {
    interface Env extends WorkerEnv {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
