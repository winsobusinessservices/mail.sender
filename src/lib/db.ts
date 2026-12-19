import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "mailpilot.sqlite");

export interface SenderAccount {
  id: number;
  label: string;
  provider: "gmail" | "cpanel" | "custom";
  from_name: string;
  email: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: number; // 1 = SSL/TLS (465), 0 = STARTTLS (587)
  smtp_user: string;
  smtp_pass_enc: string;
  daily_limit: number;
  sent_today: number;
  last_reset_date: string;
  last_sent_at: string | null;
  active: number;
  last_test_status: string | null;
  last_test_at: string | null;
  created_at: string;
}

export interface Campaign {
  id: number;
  name: string;
  subject_template: string;
  body_template: string;
  body_type: "html" | "text";
  status: "draft" | "running" | "paused" | "completed";
  dry_run: number;
  min_delay_sec: number;
  max_delay_sec: number;
  business_hours_only: number;
  start_hour: number;
  end_hour: number;
  default_cc: string;
  default_bcc: string;
  reply_to: string;
  account_ids_json: string; // JSON array of account IDs; empty [] means all active
  next_send_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Recipient {
  id: number;
  campaign_id: number;
  to_email: string;
  cc_emails: string;
  bcc_emails: string;
  variables_json: string;
  status: "queued" | "sending" | "sent" | "failed" | "suppressed";
  assigned_account_id: number | null;
  sent_at: string | null;
  message_id: string | null;
  error: string | null;
  rendered_subject: string | null;
  created_at: string;
}

export interface SendLog {
  id: number;
  campaign_id: number | null;
  recipient_id: number | null;
  account_id: number | null;
  level: "info" | "success" | "error" | "dry_run";
  message: string;
  created_at: string;
}

export interface SuppressionEntry {
  id: number;
  email: string;
  reason: string;
  created_at: string;
}

const globalForDb = globalThis as unknown as { __mailpilotDb?: DatabaseSync };

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'custom',
      from_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL,
      smtp_host TEXT NOT NULL,
      smtp_port INTEGER NOT NULL DEFAULT 587,
      smtp_secure INTEGER NOT NULL DEFAULT 0,
      smtp_user TEXT NOT NULL,
      smtp_pass_enc TEXT NOT NULL,
      daily_limit INTEGER NOT NULL DEFAULT 30,
      sent_today INTEGER NOT NULL DEFAULT 0,
      last_reset_date TEXT NOT NULL DEFAULT '',
      last_sent_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      last_test_status TEXT,
      last_test_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      subject_template TEXT NOT NULL,
      body_template TEXT NOT NULL,
      body_type TEXT NOT NULL DEFAULT 'text',
      status TEXT NOT NULL DEFAULT 'draft',
      dry_run INTEGER NOT NULL DEFAULT 1,
      min_delay_sec INTEGER NOT NULL DEFAULT 45,
      max_delay_sec INTEGER NOT NULL DEFAULT 120,
      business_hours_only INTEGER NOT NULL DEFAULT 0,
      start_hour INTEGER NOT NULL DEFAULT 9,
      end_hour INTEGER NOT NULL DEFAULT 18,
      default_cc TEXT NOT NULL DEFAULT '',
      default_bcc TEXT NOT NULL DEFAULT '',
      reply_to TEXT NOT NULL DEFAULT '',
      account_ids_json TEXT NOT NULL DEFAULT '[]',
      next_send_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recipients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER NOT NULL,
      to_email TEXT NOT NULL,
      cc_emails TEXT NOT NULL DEFAULT '',
      bcc_emails TEXT NOT NULL DEFAULT '',
      variables_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'queued',
      assigned_account_id INTEGER,
      sent_at TEXT,
      message_id TEXT,
      error TEXT,
      rendered_subject TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
      FOREIGN KEY (assigned_account_id) REFERENCES accounts(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_recipients_campaign_status
      ON recipients(campaign_id, status);

    CREATE TABLE IF NOT EXISTS suppression_list (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      reason TEXT NOT NULL DEFAULT 'Unsubscribed / manual block',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS send_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id INTEGER,
      recipient_id INTEGER,
      account_id INTEGER,
      level TEXT NOT NULL DEFAULT 'info',
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_send_logs_campaign
      ON send_logs(campaign_id, id DESC);
  `);
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__mailpilotDb) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const db = new DatabaseSync(DB_PATH);
    initSchema(db);
    globalForDb.__mailpilotDb = db;
  }
  return globalForDb.__mailpilotDb;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function resetDailyCountsIfNeeded(db: DatabaseSync) {
  const today = todayIsoDate();
  db.prepare(
    `UPDATE accounts SET sent_today = 0, last_reset_date = ? WHERE last_reset_date != ?`
  ).run(today, today);
}

export function addLog(
  level: SendLog["level"],
  message: string,
  opts?: { campaignId?: number | null; recipientId?: number | null; accountId?: number | null }
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO send_logs (campaign_id, recipient_id, account_id, level, message)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    opts?.campaignId ?? null,
    opts?.recipientId ?? null,
    opts?.accountId ?? null,
    level,
    message
  );
}
