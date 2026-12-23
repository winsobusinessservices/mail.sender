import {
  addLog,
  getDb,
  resetDailyCountsIfNeeded,
  type Campaign,
  type Recipient,
  type SenderAccount,
} from "./db";
import { appendExcelLog } from "./excel-log";
import { sendWithAccount } from "./mailer";
import { renderTemplate, splitEmails } from "./template";

const globalForWorker = globalThis as unknown as {
  __mailpilotWorkerTimer?: NodeJS.Timeout;
  __mailpilotWorkerBusy?: boolean;
};

function randomInt(min: number, max: number): number {
  const lo = Math.max(1, Math.min(min, max));
  const hi = Math.max(lo, max);
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function isWithinBusinessHours(campaign: Campaign): boolean {
  if (!campaign.business_hours_only) return true;
  const hour = new Date().getHours();
  if (campaign.start_hour <= campaign.end_hour) {
    return hour >= campaign.start_hour && hour < campaign.end_hour;
  }
  return hour >= campaign.start_hour || hour < campaign.end_hour;
}

function pickNextAccount(campaign: Campaign): SenderAccount | null {
  const db = getDb();
  resetDailyCountsIfNeeded(db);

  let selectedIds: number[] = [];
  try {
    const parsed = JSON.parse(campaign.account_ids_json || "[]");
    if (Array.isArray(parsed)) {
      selectedIds = parsed.map(Number).filter((n) => Number.isFinite(n));
    }
  } catch {
    selectedIds = [];
  }

  let accounts: SenderAccount[];
  if (selectedIds.length > 0) {
    const placeholders = selectedIds.map(() => "?").join(",");
    accounts = db
      .prepare(
        `SELECT * FROM accounts
         WHERE active = 1 AND sent_today < daily_limit AND id IN (${placeholders})
         ORDER BY COALESCE(last_sent_at, '1970-01-01') ASC, id ASC`
      )
      .all(...selectedIds) as unknown as SenderAccount[];
  } else {
    accounts = db
      .prepare(
        `SELECT * FROM accounts
         WHERE active = 1 AND sent_today < daily_limit
         ORDER BY COALESCE(last_sent_at, '1970-01-01') ASC, id ASC`
      )
      .all() as unknown as SenderAccount[];
  }

  return accounts[0] ?? null;
}

function isSuppressed(email: string): boolean {
  const db = getDb();
  const row = db
    .prepare(`SELECT id FROM suppression_list WHERE lower(email) = lower(?)`)
    .get(email.trim());
  return Boolean(row);
}

function mergeEmailLists(a: string, b: string): string {
  const merged = splitEmails(`${a},${b}`);
  return merged.join(", ");
}

export async function processQueueTick(): Promise<void> {
  if (globalForWorker.__mailpilotWorkerBusy) return;
  globalForWorker.__mailpilotWorkerBusy = true;

  try {
    const db = getDb();
    resetDailyCountsIfNeeded(db);

    const runningCampaigns = db
      .prepare(`SELECT * FROM campaigns WHERE status = 'running' ORDER BY id ASC`)
      .all() as unknown as Campaign[];

    const now = Date.now();

    for (const campaign of runningCampaigns) {
      if (!isWithinBusinessHours(campaign)) {
        continue;
      }

      if (campaign.next_send_at) {
        const nextMs = new Date(campaign.next_send_at).getTime();
        if (Number.isFinite(nextMs) && nextMs > now) {
          continue;
        }
      }

      const recipient = db
        .prepare(
          `SELECT * FROM recipients
           WHERE campaign_id = ? AND status = 'queued'
           ORDER BY id ASC LIMIT 1`
        )
        .get(campaign.id) as unknown as Recipient | undefined;

      if (!recipient) {
        db.prepare(
          `UPDATE campaigns SET status = 'completed', next_send_at = NULL, updated_at = datetime('now') WHERE id = ?`
        ).run(campaign.id);
        addLog("info", `Campaign "${campaign.name}" finished processing all queued recipients.`, {
          campaignId: campaign.id,
        });
        continue;
      }

      // Check suppression list before sending
      if (isSuppressed(recipient.to_email)) {
        db.prepare(
          `UPDATE recipients SET status = 'suppressed', error = 'In suppression list' WHERE id = ?`
        ).run(recipient.id);
        addLog("info", `Skipped ${recipient.to_email} (in suppression list).`, {
          campaignId: campaign.id,
          recipientId: recipient.id,
        });
        appendExcelLog({
          campaignId: campaign.id,
          campaignName: campaign.name,
          senderAccount: "—",
          to: recipient.to_email,
          cc: mergeEmailLists(campaign.default_cc, recipient.cc_emails),
          bcc: mergeEmailLists(campaign.default_bcc, recipient.bcc_emails),
          subject: campaign.subject_template,
          status: "Suppressed",
          error: "In suppression list",
        });
        continue;
      }

      const dryRun = Boolean(campaign.dry_run);
      const account = pickNextAccount(campaign);

      if (!dryRun && !account) {
        // Pause waiting for quota reset or active account
        const nextCheck = new Date(Date.now() + 60_000).toISOString();
        db.prepare(
          `UPDATE campaigns SET next_send_at = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(nextCheck, campaign.id);
        addLog(
          "error",
          `No active sender account with remaining daily quota for campaign "${campaign.name}". Retrying in 60s.`,
          { campaignId: campaign.id }
        );
        continue;
      }

      let vars: Record<string, string> = {};
      try {
        vars = JSON.parse(recipient.variables_json || "{}");
      } catch {
        vars = {};
      }
      vars.email = vars.email || recipient.to_email;

      const renderedSubject = renderTemplate(campaign.subject_template, vars);
      const renderedBody = renderTemplate(campaign.body_template, vars);
      const mergedCc = mergeEmailLists(campaign.default_cc, recipient.cc_emails);
      const mergedBcc = mergeEmailLists(campaign.default_bcc, recipient.bcc_emails);

      // Mark sending
      db.prepare(
        `UPDATE recipients SET status = 'sending', rendered_subject = ?, assigned_account_id = ? WHERE id = ?`
      ).run(renderedSubject, account?.id ?? null, recipient.id);

      const delaySec = randomInt(campaign.min_delay_sec, campaign.max_delay_sec);
      const nextSendIso = new Date(Date.now() + delaySec * 1000).toISOString();

      if (dryRun) {
        db.prepare(
          `UPDATE recipients
           SET status = 'sent', sent_at = datetime('now'), message_id = ?, error = NULL
           WHERE id = ?`
        ).run(`dry-run-${Date.now()}-${recipient.id}`, recipient.id);

        db.prepare(
          `UPDATE campaigns SET next_send_at = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(nextSendIso, campaign.id);

        const via = account ? account.email : "simulated-sender@local";
        const ccNote = mergedCc ? ` (CC: ${mergedCc})` : "";
        const excelRes = appendExcelLog({
          campaignId: campaign.id,
          campaignName: campaign.name,
          senderAccount: via,
          to: recipient.to_email,
          cc: mergedCc,
          bcc: mergedBcc,
          subject: renderedSubject,
          status: "Dry Run",
          messageId: `dry-run-${recipient.id}`,
        });
        addLog(
          "dry_run",
          `[DRY RUN] Would send "${renderedSubject}" to ${recipient.to_email}${ccNote} via ${via}. Next in ${delaySec}s.${
            excelRes.ok ? "" : ` (Excel log locked: ${excelRes.error})`
          }`,
          { campaignId: campaign.id, recipientId: recipient.id, accountId: account?.id ?? null }
        );
        continue;
      }

      // Real send via selected SMTP account
      try {
        const result = await sendWithAccount(account!, {
          to: recipient.to_email,
          cc: mergedCc,
          bcc: mergedBcc,
          replyTo: campaign.reply_to || undefined,
          subject: renderedSubject,
          body: renderedBody,
          bodyType: campaign.body_type,
        });

        db.prepare(
          `UPDATE recipients
           SET status = 'sent', sent_at = datetime('now'), message_id = ?, error = NULL
           WHERE id = ?`
        ).run(result.messageId, recipient.id);

        db.prepare(
          `UPDATE accounts
           SET sent_today = sent_today + 1, last_sent_at = datetime('now')
           WHERE id = ?`
        ).run(account!.id);

        db.prepare(
          `UPDATE campaigns SET next_send_at = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(nextSendIso, campaign.id);

        const ccNote = mergedCc ? ` (CC: ${mergedCc})` : "";
        const excelRes = appendExcelLog({
          campaignId: campaign.id,
          campaignName: campaign.name,
          senderAccount: account!.email,
          to: recipient.to_email,
          cc: mergedCc,
          bcc: mergedBcc,
          subject: renderedSubject,
          status: "Sent",
          messageId: result.messageId,
        });
        addLog(
          "success",
          `Sent "${renderedSubject}" to ${recipient.to_email}${ccNote} via ${account!.email}. Next in ${delaySec}s.${
            excelRes.ok ? "" : ` (Excel log locked: ${excelRes.error})`
          }`,
          { campaignId: campaign.id, recipientId: recipient.id, accountId: account!.id }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        db.prepare(
          `UPDATE recipients SET status = 'failed', error = ? WHERE id = ?`
        ).run(msg, recipient.id);

        // Short backoff before trying next recipient
        const retryIso = new Date(Date.now() + Math.min(delaySec, 30) * 1000).toISOString();
        db.prepare(
          `UPDATE campaigns SET next_send_at = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(retryIso, campaign.id);

        const excelRes = appendExcelLog({
          campaignId: campaign.id,
          campaignName: campaign.name,
          senderAccount: account!.email,
          to: recipient.to_email,
          cc: mergedCc,
          bcc: mergedBcc,
          subject: renderedSubject,
          status: "Rejected / Failed",
          error: msg,
        });
        addLog(
          "error",
          `Failed sending to ${recipient.to_email} via ${account!.email}: ${msg}${
            excelRes.ok ? "" : ` (Excel log locked: ${excelRes.error})`
          }`,
          { campaignId: campaign.id, recipientId: recipient.id, accountId: account!.id }
        );
      }
    }
  } finally {
    globalForWorker.__mailpilotWorkerBusy = false;
  }
}

export function ensureWorkerStarted() {
  if (!globalForWorker.__mailpilotWorkerTimer) {
    globalForWorker.__mailpilotWorkerTimer = setInterval(() => {
      void processQueueTick();
    }, 3000);
    // Avoid blocking Node process exit
    if (typeof globalForWorker.__mailpilotWorkerTimer.unref === "function") {
      globalForWorker.__mailpilotWorkerTimer.unref();
    }
  }
}
