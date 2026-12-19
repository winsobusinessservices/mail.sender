import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";

const RecipientItemSchema = z.object({
  to_email: z.string().email(),
  cc_emails: z.string().optional().default(""),
  bcc_emails: z.string().optional().default(""),
  variables: z.record(z.string(), z.string()).optional().default({}),
});

const BulkRecipientsSchema = z.object({
  recipients: z.array(RecipientItemSchema).min(1).max(2000),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const campaignId = Number(id);
  if (!Number.isFinite(campaignId)) {
    return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
  }

  const db = getDb();
  const exists = db.prepare(`SELECT id FROM campaigns WHERE id = ?`).get(campaignId);
  if (!exists) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = BulkRecipientsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid recipient list", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const insert = db.prepare(
    `INSERT INTO recipients (campaign_id, to_email, cc_emails, bcc_emails, variables_json, status)
     VALUES (?, ?, ?, ?, ?, 'queued')`
  );

  let inserted = 0;
  for (const r of parsed.data.recipients) {
    insert.run(
      campaignId,
      r.to_email.trim(),
      r.cc_emails.trim(),
      r.bcc_emails.trim(),
      JSON.stringify(r.variables)
    );
    inserted += 1;
  }

  // If campaign was completed and we added new queued recipients, move back to paused
  db.prepare(
    `UPDATE campaigns SET status = 'paused', updated_at = datetime('now')
     WHERE id = ? AND status = 'completed'`
  ).run(campaignId);

  return NextResponse.json({ inserted }, { status: 201 });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const campaignId = Number(id);
  if (!Number.isFinite(campaignId)) {
    return NextResponse.json({ error: "Invalid campaign ID" }, { status: 400 });
  }

  const url = new URL(req.url);
  const recipientId = url.searchParams.get("recipientId");
  const db = getDb();

  if (recipientId) {
    db.prepare(`DELETE FROM recipients WHERE id = ? AND campaign_id = ?`).run(
      Number(recipientId),
      campaignId
    );
  } else {
    db.prepare(`DELETE FROM recipients WHERE campaign_id = ? AND status = 'queued'`).run(
      campaignId
    );
  }

  return NextResponse.json({ ok: true });
}
