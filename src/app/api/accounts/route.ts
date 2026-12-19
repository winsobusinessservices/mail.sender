import { NextResponse } from "next/server";
import { z } from "zod";
import { encryptSecret } from "@/lib/crypto";
import { getDb, resetDailyCountsIfNeeded, todayIsoDate, type SenderAccount } from "@/lib/db";
import { ensureWorkerStarted } from "@/lib/worker";

const CreateAccountSchema = z.object({
  label: z.string().min(1).max(100),
  provider: z.enum(["gmail", "cpanel", "custom"]),
  from_name: z.string().max(100).optional().default(""),
  email: z.string().email(),
  smtp_host: z.string().min(1),
  smtp_port: z.coerce.number().int().min(1).max(65535),
  smtp_secure: z.boolean().default(true),
  smtp_user: z.string().min(1),
  smtp_pass: z.string().min(1),
  daily_limit: z.coerce.number().int().min(1).max(2000).default(30),
  active: z.boolean().default(true),
});

function sanitize(row: SenderAccount) {
  const { smtp_pass_enc: _removed, ...rest } = row;
  void _removed;
  return {
    ...rest,
    smtp_secure: Boolean(row.smtp_secure),
    active: Boolean(row.active),
  };
}

export async function GET() {
  ensureWorkerStarted();
  const db = getDb();
  resetDailyCountsIfNeeded(db);
  const rows = db
    .prepare(`SELECT * FROM accounts ORDER BY id DESC`)
    .all() as unknown as SenderAccount[];
  return NextResponse.json({ accounts: rows.map(sanitize) });
}

export async function POST(req: Request) {
  ensureWorkerStarted();
  try {
    const body = await req.json();
    const parsed = CreateAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid account data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const encPass = encryptSecret(d.smtp_pass);
    const db = getDb();

    const result = db
      .prepare(
        `INSERT INTO accounts
         (label, provider, from_name, email, smtp_host, smtp_port, smtp_secure, smtp_user, smtp_pass_enc, daily_limit, sent_today, last_reset_date, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
      .run(
        d.label.trim(),
        d.provider,
        d.from_name.trim(),
        d.email.trim(),
        d.smtp_host.trim(),
        d.smtp_port,
        d.smtp_secure ? 1 : 0,
        d.smtp_user.trim(),
        encPass,
        d.daily_limit,
        todayIsoDate(),
        d.active ? 1 : 0
      );

    const created = db
      .prepare(`SELECT * FROM accounts WHERE id = ?`)
      .get(Number(result.lastInsertRowid)) as unknown as SenderAccount;

    return NextResponse.json({ account: sanitize(created) }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create account" },
      { status: 500 }
    );
  }
}
