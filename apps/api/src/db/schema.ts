import {
  pgTable,
  uuid,
  text,
  timestamp,
  varchar,
  char,
  numeric,
  jsonb,
  integer,
  index,
} from "drizzle-orm/pg-core";

import type { OracleSnapshot } from "../lib/oracle.js";
import type { ZkComplianceProof } from "../lib/zkCompliance.js";

export interface LineItem {
  id: string;
  date: string;
  counterparty: string;
  description: string;
  amount: number;
  currency: string;
  reference?: string;
}

export interface DiscrepancyItem {
  id: string;
  type: "amount_mismatch" | "missing_in_ledger" | "missing_in_invoice" | "duplicate_invoice" | "date_mismatch";
  severity: "high" | "medium" | "low";
  invoiceRef?: string;
  ledgerRef?: string;
  invoiceAmount?: number;
  ledgerAmount?: number;
  delta?: number;
  explanation: string;
  resolved: boolean;
  workerNote?: string;
}

export interface ReconciliationSummary {
  totalInvoices: number;
  totalLedgerRows: number;
  invoiceTotalAmount: number;
  ledgerTotalAmount: number;
  netVariance: number;
  matchedCount: number;
  discrepancies: DiscrepancyItem[];
}

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
  note?: string;
}

export const verifaiUsers = pgTable("verifai_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  passwordHash: text("password_hash"),
  stellarAddress: varchar("stellar_address", { length: 56 }),
  smartAccountId: varchar("smart_account_id", { length: 56 }).unique(),
  passkeyCredentialId: text("passkey_credential_id"),
  defaultRole: varchar("default_role", { length: 24 }).notNull().default("worker"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const verifaiSessions = pgTable(
  "verifai_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => verifaiUsers.id, { onDelete: "cascade" }),
    tokenHash: char("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("verifai_sessions_user_idx").on(table.userId)]
);

export const reconciliationTasks = pgTable(
  "reconciliation_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    creatorId: uuid("creator_id")
      .notNull()
      .references(() => verifaiUsers.id, { onDelete: "cascade" }),
    workerId: uuid("worker_id").references(() => verifaiUsers.id, { onDelete: "set null" }),
    title: varchar("title", { length: 180 }).notNull(),
    vertical: varchar("vertical", { length: 64 }).notNull().default("insurance_claims"),
    customVerticalLabel: varchar("custom_vertical_label", { length: 120 }),
    deliverableFormat: varchar("deliverable_format", { length: 120 }),
    deadlineAt: timestamp("deadline_at", { withTimezone: true }),
    description: text("description").notNull(),
    bountyUsdc: numeric("bounty_usdc", { precision: 18, scale: 2 }).notNull(),
    bountyAsset: varchar("bounty_asset", { length: 16 }).notNull().default("USDC"),
    status: varchar("status", { length: 32 }).notNull().default("open"),
    invoiceFilename: varchar("invoice_filename", { length: 255 }).notNull(),
    ledgerFilename: varchar("ledger_filename", { length: 255 }).notNull(),
    invoiceData: jsonb("invoice_data").$type<LineItem[]>().notNull(),
    ledgerData: jsonb("ledger_data").$type<LineItem[]>().notNull(),
    reconciliationSummary: jsonb("reconciliation_summary").$type<ReconciliationSummary>().notNull(),
    checklist: jsonb("checklist").$type<ChecklistItem[]>().notNull(),
    reportMarkdown: text("report_markdown"),
    reportHash: char("report_hash", { length: 64 }),
    zkProof: jsonb("zk_proof").$type<ZkComplianceProof>(),
    oracleSnapshot: jsonb("oracle_snapshot").$type<OracleSnapshot>(),
    x402TxHash: varchar("x402_tx_hash", { length: 128 }),
    x402VerifiedAt: timestamp("x402_verified_at", { withTimezone: true }),
    escrowContractId: varchar("escrow_contract_id", { length: 128 }),
    escrowEngagementId: varchar("escrow_engagement_id", { length: 128 }),
    escrowStatus: varchar("escrow_status", { length: 64 }),
    lastTxHash: varchar("last_tx_hash", { length: 128 }),
    documentsPurgedAt: timestamp("documents_purged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("reconciliation_tasks_status_idx").on(table.status),
    index("reconciliation_tasks_creator_idx").on(table.creatorId),
  ]
);

export const taskDocuments = pgTable(
  "task_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => reconciliationTasks.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 24 }).notNull(),
    filename: varchar("filename", { length: 255 }).notNull(),
    mimeType: varchar("mime_type", { length: 128 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256Hash: char("sha256_hash", { length: 64 }).notNull(),
    blobPathname: text("blob_pathname"),
    encryptionIv: varchar("encryption_iv", { length: 32 }),
    encryptionTag: varchar("encryption_tag", { length: 32 }),
    purgedAt: timestamp("purged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("task_documents_task_idx").on(table.taskId)]
);

export const copilotMessages = pgTable(
  "copilot_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => reconciliationTasks.id, { onDelete: "cascade" }),
    sender: varchar("sender", { length: 16 }).notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("copilot_messages_task_idx").on(table.taskId)]
);
