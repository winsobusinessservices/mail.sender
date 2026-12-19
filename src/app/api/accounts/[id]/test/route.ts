import { NextResponse } from "next/server";
import { getDb, type SenderAccount } from "@/lib/db";
import { verifyAccountSmtp } from "@/lib/mailer";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const accountId = Number(id);
  if (!Number.isFinite(accountId)) {
    return NextResponse.json({ error: "Invalid account ID" }, { status: 400 });
  }

  const db = getDb();
  const account = db
    .prepare(`SELECT * FROM accounts WHERE id = ?`)
    .get(accountId) as unknown as SenderAccount | undefined;

  if (!account) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }

  const result = await verifyAccountSmtp(account);
  db.prepare(
    `UPDATE accounts SET last_test_status = ?, last_test_at = datetime('now') WHERE id = ?`
  ).run(result.ok ? "ok" : result.message, accountId);

  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
