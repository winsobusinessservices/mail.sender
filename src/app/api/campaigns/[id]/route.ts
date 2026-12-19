import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, type Campaign, type Recipient, type SendLog } from "@/lib/db";
import { ensureWorkerStarted } from "@/lib/worker";

const UpdateCampaignSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  subject_template: z.string().min(1).max(300).optional(),
  body_template: z.string().min(1).optional(),
  body_type: z.enum(["text", "html"]).optional(),
  dry_run: z.boolean().optional(),
  min_delay_sec: z.coerce.number().int().min(1).max(3600).optional(),
  max_delay_sec: z.coerce.number().int().min(1).max(7200).optional(),
  business_hours_only: z.boolean().optional(),
  start_hour: z.coerce.number().int().min(0).max(23).optional(),
  end_hour: z.coerce.number().int().min(1).max(24).optional(),
  default_cc: z.string().optional(),
  default_bcc: z.string().optional(),
  reply_to: z.string().optional(),
  account_ids: z.array(z.number().int()).optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  ensureWorkerStarted();
  const { id } = await context.params;
  const campaignId = Number(id);
  if (!Number.isFinite(campaignId)) {
    return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
  }

  const db = getDb();
  const campaign = db
    .prepare(`SELECT * FROM campaigns WHERE id = ?`)
    .get(campaignId) as unknown as Campaign | undefined;

  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  const recipients = db
    .prepare(`SELECT * FROM recipients WHERE campaign_id = ? ORDER BY id ASC`)
    .all(campaignId) as unknown as Recipient[];

  const logs = db
    .prepare(`SELECT * FROM send_logs WHERE campaign_id = ? ORDER BY id DESC LIMIT 100`)
    .all(campaignId) as unknown as SendLog[];

  let accountIds: number[] = [];
  try {
    accountIds = JSON.parse(campaign.account_ids_json || "[]");
  } catch {
    accountIds = [];
  }

  return NextResponse.json({
    campaign: {
      ...campaign,
      dry_run: Boolean(campaign.dry_run),
      business_hours_only: Boolean(campaign.business_hours_only),
      account_ids: accountIds,
    },
    recipients: recipients.map((r) => {
      let variables: Record<string, string> = {};
      try {
        variables = JSON.parse(r.variables_json || "{}");
      } catch {
        variables = {};
      }
      return { ...r, variables };
    }),
    logs,
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const campaignId = Number(id);
  if (!Number.isFinite(campaignId)) {
    return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
  }

  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM campaigns WHERE id = ?`)
    .get(campaignId) as unknown as Campaign | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = UpdateCampaignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const minDelay = d.min_delay_sec ?? existing.min_delay_sec;
  const maxDelay = d.max_delay_sec ?? existing.max_delay_sec;

  db.prepare(
    `UPDATE campaigns
     SET name = ?, subject_template = ?, body_template = ?, body_type = ?,
         dry_run = ?, min_delay_sec = ?, max_delay_sec = ?,
         business_hours_only = ?, start_hour = ?, end_hour = ?,
         default_cc = ?, default_bcc = ?, reply_to = ?, account_ids_json = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.name ?? existing.name,
    d.subject_template ?? existing.subject_template,
    d.body_template ?? existing.body_template,
    d.body_type ?? existing.body_type,
    d.dry_run === undefined ? existing.dry_run : d.dry_run ? 1 : 0,
    Math.min(minDelay, maxDelay),
    Math.max(minDelay, maxDelay),
    d.business_hours_only === undefined
      ? existing.business_hours_only
      : d.business_hours_only
        ? 1
        : 0,
    d.start_hour ?? existing.start_hour,
    d.end_hour ?? existing.end_hour,
    d.default_cc ?? existing.default_cc,
    d.default_bcc ?? existing.default_bcc,
    d.reply_to ?? existing.reply_to,
    d.account_ids !== undefined ? JSON.stringify(d.account_ids) : existing.account_ids_json,
    campaignId
  );

  const updated = db
    .prepare(`SELECT * FROM campaigns WHERE id = ?`)
    .get(campaignId) as unknown as Campaign;
  return NextResponse.json({ campaign: updated });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const campaignId = Number(id);
  if (!Number.isFinite(campaignId)) {
    return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
  }
  const db = getDb();
  db.prepare(`DELETE FROM campaigns WHERE id = ?`).run(campaignId);
  return NextResponse.json({ ok: true });
}
