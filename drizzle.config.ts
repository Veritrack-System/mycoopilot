import { defineConfig } from "drizzle-kit";

import { loadLocalEnv } from "./src/server/scripts/load-env";

loadLocalEnv();

export default defineConfig({
  schema: "./src/server/db/schema/index.ts",
  out: "./src/server/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://coopilot:coopilot@localhost:5432/coopilot",
  },
});
