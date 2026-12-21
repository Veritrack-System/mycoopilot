import { closeDb } from "../db/client";
import { loadLocalEnv } from "./load-env";

/**
 * `pnpm content:migrate`: publishes any pending content migrations (src/content/migrations.ts)
 * on the live homepage now, instead of waiting for the jobs tick. Safe to run more than once.
 */
loadLocalEnv();
const { applyContentMigrations } = await import("../modules/content/migrate");
const results = await applyContentMigrations();
if (results.length === 0) console.info("No homepage document yet. Run pnpm content:init first.");
for (const result of results) {
  if (result.applied.length > 0)
    console.info(`Published version ${result.version}: ${result.applied.join(", ")}`);
  else
    console.info(result.skipped ? `Nothing applied (${result.skipped}).` : "Already up to date.");
}
await closeDb();
process.exit(0);
