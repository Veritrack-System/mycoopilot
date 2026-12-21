import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

// These suites share one test database and the single `home` document, so they run one file at a time.
const DATABASE_SUITES = [
  "src/server/modules/analytics/ingest.test.ts",
  "src/server/modules/analytics/metrics.test.ts",
  "src/server/modules/content/media.test.ts",
  "src/server/modules/content/revisions.test.ts",
  "src/server/modules/content/migrate.test.ts",
  "src/server/modules/admin-ops/bookings.test.ts",
  "src/server/modules/admin/invitations.test.ts",
  "src/server/modules/admin/admin.test.ts",
];

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.{test,spec}.{ts,tsx}"],
          exclude: DATABASE_SUITES,
        },
      },
      {
        extends: true,
        test: {
          name: "database",
          include: DATABASE_SUITES,
          fileParallelism: false,
        },
      },
    ],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
