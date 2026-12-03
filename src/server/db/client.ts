import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";

import { getServerEnv } from "../env";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

let sqlClient: Sql | undefined;
let database: Database | undefined;

export function getSql(): Sql {
  if (!sqlClient) {
    const env = getServerEnv();
    sqlClient = postgres(env.DATABASE_URL, {
      prepare: false,
      max: env.NODE_ENV === "production" || process.env["VITEST"] ? 1 : 10,
    });
  }
  return sqlClient;
}

export function getDb(): Database {
  if (!database) database = drizzle(getSql(), { schema });
  return database;
}

export async function closeDb(): Promise<void> {
  await sqlClient?.end({ timeout: 5 });
  sqlClient = undefined;
  database = undefined;
}
