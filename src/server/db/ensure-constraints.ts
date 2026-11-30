import type { Sql } from "postgres";

/**
 * Constraints Drizzle cannot express: a deferrable owner foreign key,
 * same-organisation composite keys, and the booking overlap exclusion.
 * Safe to run after every migrate.
 */
export async function ensureDatabaseConstraints(sql: Sql): Promise<void> {
  await sql.unsafe(`CREATE EXTENSION IF NOT EXISTS btree_gist`);

  await sql.unsafe(`
    DO $$
    DECLARE constraint_name text;
    BEGIN
      SELECT con.conname INTO constraint_name
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
      WHERE rel.relname = 'organisations'
        AND att.attname = 'owner_membership_id'
        AND con.contype = 'f'
      LIMIT 1;
      IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE organisations DROP CONSTRAINT %I', constraint_name);
      END IF;
    END $$
  `);

  await sql.unsafe(`
    ALTER TABLE organisations
      ADD CONSTRAINT organisations_owner_fk
      FOREIGN KEY (owner_membership_id) REFERENCES memberships (id)
      DEFERRABLE INITIALLY DEFERRED
  `);

  await sql.unsafe(`
    ALTER TABLE membership_roles DROP CONSTRAINT IF EXISTS membership_roles_member_org_fk;
    ALTER TABLE membership_roles DROP CONSTRAINT IF EXISTS membership_roles_role_org_fk;
    ALTER TABLE membership_roles
      ADD CONSTRAINT membership_roles_member_org_fk
      FOREIGN KEY (org_id, membership_id) REFERENCES memberships (org_id, id);
    ALTER TABLE membership_roles
      ADD CONSTRAINT membership_roles_role_org_fk
      FOREIGN KEY (org_id, role_id) REFERENCES roles (org_id, id);

    ALTER TABLE invitation_roles DROP CONSTRAINT IF EXISTS invitation_roles_role_org_fk;
    ALTER TABLE invitation_roles
      ADD CONSTRAINT invitation_roles_role_org_fk
      FOREIGN KEY (org_id, role_id) REFERENCES roles (org_id, id);
  `);

  await sql.unsafe(`
    ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_no_overlap;
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_no_overlap
      EXCLUDE USING gist (host_membership_id WITH =, block_range WITH &&)
      WHERE (active)
  `);

  await sql.unsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS calendar_selections_write_target_idx
      ON calendar_selections (connection_id)
      WHERE is_write_target
  `);
}
