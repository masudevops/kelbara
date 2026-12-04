import { defineConfig } from "vitest/config";

/// Two projects (see tests/README.md):
/// - unit: pure logic in tests/unit/, no database, no env needed.
/// - integration: real tRPC → RLS → Postgres against the LOCAL Supabase
///   stack only. Run via `npm run test:integration`, which loads
///   .env.test.local; tests/setup.ts refuses anything that isn't the
///   Kelbara local database.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/*.test.ts"],
          setupFiles: ["./tests/setup.ts"],
          // One worker at a time keeps fixture creation/cleanup from
          // racing across test files.
          fileParallelism: false,
          testTimeout: 20_000,
        },
      },
    ],
  },
});
