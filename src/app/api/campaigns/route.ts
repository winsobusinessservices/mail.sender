import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, type Campaign } from "@/lib/db";
import { ensureWorkerStarted } from "@/lib/worker";

const CreateCampaignSchema = z.object({
  name: z.string().min(1).max(160),
  subject_template: z.string().min(1).max(300),
  body_template: z.string().min(1),
  body_type: z.enum(["text", "html"]).default("text"),
  dry_run: z.boolean().default(true),
  min_delay_sec: z.coerce.number().int().min(1).max(3600).default(45),
  max_delay_sec: z.coerce.number().int().min(1).max(7200).default(120),
  business_hours_only: z.boolean().default(false),
  start_hour: z.coerce.number().int().min(0).max(23).default(9),
  end_hour: z.coerce.number().int().min(1).max(24).default(18),
  default_cc: z.string().optional().default(""),
  default_bcc: z.string().optional().default(""),
  reply_to: z.string().optional().default(""),
  account_ids: z.array(z.number().int()).optional().default([]),
});

export async function GET() {
  ensureWorkerStarted();
  const db = getDb();
  const campaigns = db
    .prepare(`SELECT * FROM campaigns ORDER BY id DESC`)
    .all() as unknown as Campaign[];

  const enriched = campaigns.map((c) => {
    const counts = db
      .prepare(
        `SELECT status, COUNT(*) as count
         FROM recipients WHERE campaign_id = ? GROUP BY status`
      )
      .all(c.id) as unknown as Array<{ status: string; count: number }>;

    const stats = { total: 0, queued: 0, sending: 0, sent: 0, failed: 0, suppressed: 0 };
    for (const row of counts) {
      const n = Number(row.count);
      stats.total += n;
      if (row.status in stats) {
        stats[row.status as keyof typeof stats] = n;
      }
    }

    let accountIds: number[] = [];
    try {
      accountIds = JSON.parse(c.account_ids_json || "[]");
    } catch {
      accountIds = [];
    }

    return {
      ...c,
      dry_run: Boolean(c.dry_run),
      business_hours_only: Boolean(c.business_hours_only),
      account_ids: accountIds,
      stats,
    };
  });

  return NextResponse.json({ campaigns: enriched });
}

export async function POST(req: Request) {
  ensureWorkerStarted();
  const body = await req.json();
  const parsed = CreateCampaignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid campaign data", details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const d = parsed.data;
  const db = getDb();
  const minDelay = Math.min(d.min_delay_sec, d.max_delay_sec);
  const maxDelay = Math.max(d.min_delay_sec, d.max_delay_sec);

  const result = db
    .prepare(
      `INSERT INTO campaigns
       (name, subject_template, body_template, body_type, status, dry_run, min_delay_sec, max_delay_sec,
        business_hours_only, start_hour, end_hour, default_cc, default_bcc, reply_to, account_ids_json)
       VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      d.name.trim(),
      d.subject_template,
      d.body_template,
      d.body_type,
      d.dry_run ? 1 : 0,
      minDelay,
      maxDelay,
      d.business_hours_only ? 1 : 0,
      d.start_hour,
      d.end_hour,
      d.default_cc.trim(),
      d.default_bcc.trim(),
      d.reply_to.trim(),
      JSON.stringify(d.account_ids)
    );

  const created = db
    .prepare(`SELECT * FROM campaigns WHERE id = ?`)
    .get(Number(result.lastInsertRowid)) as unknown as Campaign;

  return NextResponse.json(
    {
      campaign: {
        ...created,
        dry_run: Boolean(created.dry_run),
        business_hours_only: Boolean(created.business_hours_only),
        account_ids: d.account_ids,
        stats: { total: 0, queued: 0, sending: 0, sent: 0, failed: 0, suppressed: 0 },
      },
    },
    { status: 201 }
  );
}
