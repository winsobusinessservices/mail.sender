import { NextResponse } from "next/server";
import { getDb, type SendLog } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const logs = db
    .prepare(`SELECT * FROM send_logs ORDER BY id DESC LIMIT 150`)
    .all() as unknown as SendLog[];
  return NextResponse.json({ logs });
}

export async function DELETE(req: Request) {
  const db = getDb();
  const url = new URL(req.url);
  const idParam = url.searchParams.get("id");
  const campaignIdParam = url.searchParams.get("campaignId");

  if (idParam) {
    const id = Number(idParam);
    if (!Number.isFinite(id)) {
      return NextResponse.json({ error: "Invalid log id" }, { status: 400 });
    }
    const res = db.prepare(`DELETE FROM send_logs WHERE id = ?`).run(id);
    return NextResponse.json({ deleted: Number(res.changes) });
  }

  if (campaignIdParam) {
    const campaignId = Number(campaignIdParam);
    if (!Number.isFinite(campaignId)) {
      return NextResponse.json({ error: "Invalid campaignId" }, { status: 400 });
    }
    const res = db
      .prepare(`DELETE FROM send_logs WHERE campaign_id = ?`)
      .run(campaignId);
    return NextResponse.json({ deleted: Number(res.changes) });
  }

  const res = db.prepare(`DELETE FROM send_logs`).run();
  return NextResponse.json({ deleted: Number(res.changes) });
}
