import { customType } from "drizzle-orm/pg-core";

/** AES-GCM ciphertext and IV stored as bytea. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/**
 * Half-open timestamp range. Drizzle has no native tstzrange, so callers pass
 * a Postgres literal such as `["2026-06-01 09:00:00+00","2026-06-01 09:45:00+00")`.
 */
export const tstzrange = customType<{ data: string; driverData: string }>({
  dataType() {
    return "tstzrange";
  },
});
