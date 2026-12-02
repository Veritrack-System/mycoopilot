import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { ensureDatabaseConstraints } from "../db/ensure-constraints";
import { loadLocalEnv } from "./load-env";

/**
 * `pnpm db:test:prepare` — creates the integration-test database named by TEST_DATABASE_URL
 * (if it does not exist) and brings its schema up to date. Never touches DATABASE_URL.
 */
loadLocalEnv();

const testUrl = process.env["TEST_DATABASE_URL"];
if (!testUrl) {
  console.error(
    "Set TEST_DATABASE_URL in .env.local, for example postgres://user:pass@localhost:5432/coopilot_test",
  );
  process.exit(1);
}
if (testUrl === process.env["DATABASE_URL"]) {
  console.error("TEST_DATABASE_URL must point at a separate database: tests delete rows.");
  process.exit(1);
}

const target = new URL(testUrl);
const name = decodeURIComponent(target.pathname.slice(1));
const admin = new URL(testUrl);
admin.pathname = "/postgres";

const adminSql = postgres(admin.toString(), { max: 1 });
const [exists] = await adminSql`SELECT 1 FROM pg_database WHERE datname = ${name}`;
if (!exists) {
  await adminSql.unsafe(`CREATE DATABASE "${name.replaceAll('"', '""')}"`);
  console.info(`Created database ${name}.`);
}
await adminSql.end();

const sql = postgres(testUrl, { prepare: false, max: 1, onnotice: () => {} });
await migrate(drizzle(sql), { migrationsFolder: "src/server/db/migrations" });
await ensureDatabaseConstraints(sql);
await sql.end();
console.info(`Test database ${name} is up to date.`);
