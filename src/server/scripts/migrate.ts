import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { ensureDatabaseConstraints } from "../db/ensure-constraints";
import { loadLocalEnv } from "./load-env";

loadLocalEnv();

const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  console.error("DATABASE_URL is missing. Add it to .env.local, then run pnpm db:migrate again.");
  process.exit(1);
}

const sql = postgres(databaseUrl, { prepare: false, max: 1 });
const db = drizzle(sql);

await migrate(db, { migrationsFolder: "src/server/db/migrations" });
await ensureDatabaseConstraints(sql);
await sql.end();
console.info("Database schema is up to date.");
