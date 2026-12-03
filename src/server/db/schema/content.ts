import { sql } from "drizzle-orm";
import {
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { HomeSnapshot } from "@/content/schema";
import { organisations } from "./identity";

export const contentDocuments = pgTable(
  "content_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    publishedRevisionId: uuid("published_revision_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("content_documents_org_key_idx").on(table.orgId, table.key)],
);

export const contentRevisions = pgTable(
  "content_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => contentDocuments.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    schemaVersion: integer("schema_version").notNull(),
    snapshot: jsonb("snapshot").$type<HomeSnapshot>().notNull(),
    status: text("status").notNull(),
    basedOnVersion: integer("based_on_version"),
    changeNote: text("change_note"),
    createdBy: uuid("created_by"),
    submittedAt: timestamp("submitted_at", { withTimezone: true, mode: "date" }),
    approvedBy: uuid("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true, mode: "date" }),
    publishedBy: uuid("published_by"),
    publishedAt: timestamp("published_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    editSeq: integer("edit_seq").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    lastEditedBy: uuid("last_edited_by"),
    reviewNote: text("review_note"),
    contributors: uuid("contributors").array().notNull().default(sql`'{}'::uuid[]`),
  },
  (table) => [
    uniqueIndex("content_revisions_version_idx").on(table.documentId, table.version),
    uniqueIndex("content_revisions_one_open_idx")
      .on(table.documentId)
      .where(sql`${table.status} IN ('draft','pending_approval','approved')`),
    check(
      "content_revisions_status_chk",
      sql`${table.status} IN ('draft','pending_approval','approved','published','superseded','rejected')`,
    ),
  ],
);

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    url: text("url").notNull(),
    mime: text("mime").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    alt: text("alt").notNull().default(""),
    focalX: integer("focal_x"),
    focalY: integer("focal_y"),
    usageNote: text("usage_note"),
    uploadedBy: uuid("uploaded_by"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [uniqueIndex("media_assets_storage_key_idx").on(table.storageKey)],
);
