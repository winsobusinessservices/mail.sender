import { NextResponse } from "next/server";
import { z } from "zod";
import { addLog, getDb, type Campaign } from "@/lib/db";
import { ensureWorkerStarted, processQueueTick } from "@/lib/worker";

const ActionSchema = z.object({
  action: z.enum(["start", "pause", "retry_failed", "tick_now"]),
});

export async function POST(
  req: Request,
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

  const body = await req.json();
  const parsed = ActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const { action } = parsed.data;

  if (action === "start") {
    db.prepare(
      `UPDATE campaigns SET status = 'running', next_send_at = NULL, updated_at = datetime('now') WHERE id = ?`
    ).run(campaignId);
    addLog(
      "info",
      `Started campaign "${campaign.name}" (${campaign.dry_run ? "DRY RUN" : "LIVE SMTP"}).`,
      { campaignId }
    );
    void processQueueTick();
  } else if (action === "pause") {
    db.prepare(
      `UPDATE campaigns SET status = 'paused', updated_at = datetime('now') WHERE id = ?`
    ).run(campaignId);
    addLog("info", `Paused campaign "${campaign.name}".`, { campaignId });
  } else if (action === "retry_failed") {
    const res = db
      .prepare(
        `UPDATE recipients SET status = 'queued', error = NULL WHERE campaign_id = ? AND status = 'failed'`
      )
      .run(campaignId);
    addLog("info", `Re-queued ${res.changes} failed recipient(s) for retry.`, { campaignId });
  } else if (action === "tick_now") {
    db.prepare(
      `UPDATE campaigns SET next_send_at = NULL WHERE id = ? AND status = 'running'`
    ).run(campaignId);
    await processQueueTick();
  }

  const updated = db
    .prepare(`SELECT * FROM campaigns WHERE id = ?`)
    .get(campaignId) as unknown as Campaign;
  return NextResponse.json({ campaign: updated });
}
