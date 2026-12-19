import { NextResponse } from "next/server";
import { getDb, type SendLog } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const logs = db
    .prepare(`SELECT * FROM send_logs ORDER BY id DESC LIMIT 150`)
    .all() as unknown as SendLog[];
  return NextResponse.json({ logs });
}
