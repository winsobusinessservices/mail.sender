import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, type SuppressionEntry } from "@/lib/db";

const AddSchema = z.object({
  email: z.string().email(),
  reason: z.string().max(200).optional().default("Manual opt-out / do-not-email"),
});

export async function GET() {
  const db = getDb();
  const entries = db
    .prepare(`SELECT * FROM suppression_list ORDER BY id DESC`)
    .all() as unknown as SuppressionEntry[];
  return NextResponse.json({ entries });
}

export async function POST(req: Request) {
  const body = await req.json();
  const parsed = AddSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
  }
  const db = getDb();
  db.prepare(
    `INSERT OR IGNORE INTO suppression_list (email, reason) VALUES (?, ?)`
  ).run(parsed.data.email.trim().toLowerCase(), parsed.data.reason.trim());
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const id = Number(url.searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "Valid id required" }, { status: 400 });
  }
  const db = getDb();
  db.prepare(`DELETE FROM suppression_list WHERE id = ?`).run(id);
  return NextResponse.json({ ok: true });
}
