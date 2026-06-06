import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Integration + tenant-isolation suites share one Postgres test DB and each
    // TRUNCATE it; running test files in parallel workers would let them stomp
    // each other. Serialize files to keep the suite deterministic.
    fileParallelism: false,
  },
});
