import { NextResponse } from "next/server";
import { z } from "zod";
import { encryptSecret } from "@/lib/crypto";
import { getDb, type SenderAccount } from "@/lib/db";

const UpdateAccountSchema = z.object({
  label: z.string().min(1).max(100).optional(),
  from_name: z.string().max(100).optional(),
  email: z.string().email().optional(),
  smtp_host: z.string().min(1).optional(),
  smtp_port: z.coerce.number().int().min(1).max(65535).optional(),
  smtp_secure: z.boolean().optional(),
  smtp_user: z.string().min(1).optional(),
  smtp_pass: z.string().min(1).optional(),
  daily_limit: z.coerce.number().int().min(1).max(2000).optional(),
  active: z.boolean().optional(),
  reset_today: z.boolean().optional(),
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

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const accountId = Number(id);
  if (!Number.isFinite(accountId)) {
    return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM accounts WHERE id = ?`)
    .get(accountId) as unknown as SenderAccount | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = UpdateAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const smtpPassEnc = d.smtp_pass ? encryptSecret(d.smtp_pass) : existing.smtp_pass_enc;

  db.prepare(
    `UPDATE accounts
     SET label = ?, from_name = ?, email = ?, smtp_host = ?, smtp_port = ?, smtp_secure = ?,
         smtp_user = ?, smtp_pass_enc = ?, daily_limit = ?, active = ?,
         sent_today = CASE WHEN ? = 1 THEN 0 ELSE sent_today END
     WHERE id = ?`
  ).run(
    d.label ?? existing.label,
    d.from_name ?? existing.from_name,
    d.email ?? existing.email,
    d.smtp_host ?? existing.smtp_host,
    d.smtp_port ?? existing.smtp_port,
    d.smtp_secure === undefined ? existing.smtp_secure : d.smtp_secure ? 1 : 0,
    d.smtp_user ?? existing.smtp_user,
    smtpPassEnc,
    d.daily_limit ?? existing.daily_limit,
    d.active === undefined ? existing.active : d.active ? 1 : 0,
    d.reset_today ? 1 : 0,
    accountId
  );

  const updated = db
    .prepare(`SELECT * FROM accounts WHERE id = ?`)
    .get(accountId) as unknown as SenderAccount;
  return NextResponse.json({ account: sanitize(updated) });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const accountId = Number(id);
  if (!Number.isFinite(accountId)) {
    return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
  }
  const db = getDb();
  db.prepare(`DELETE FROM accounts WHERE id = ?`).run(accountId);
  return NextResponse.json({ ok: true });
}
