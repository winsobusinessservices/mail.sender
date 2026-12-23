import fs from "node:fs";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  buildExcelBufferFromRows,
  EXCEL_LOG_PATH,
  type ExcelLogRow,
} from "@/lib/excel-log";

interface JoinedRow {
  campaign_id: number;
  campaign_name: string;
  sender_email: string | null;
  to_email: string;
  cc_emails: string;
  bcc_emails: string;
  rendered_subject: string | null;
  subject_template: string;
  status: string;
  sent_at: string | null;
  created_at: string;
  message_id: string | null;
  error: string | null;
}

function mapStatus(raw: string, messageId: string | null): ExcelLogRow["status"] {
  if (raw === "sent") {
    return messageId?.startsWith("dry-run-") ? "Dry Run" : "Sent";
  }
  if (raw === "failed") return "Rejected / Failed";
  if (raw === "suppressed") return "Suppressed";
  return "Dry Run";
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const campaignIdParam = url.searchParams.get("campaignId");

  // If exporting a specific campaign, generate fresh from DB
  if (campaignIdParam) {
    const campaignId = Number(campaignIdParam);
    if (!Number.isFinite(campaignId)) {
      return NextResponse.json({ error: "Invalid campaignId" }, { status: 400 });
    }
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT r.campaign_id, c.name as campaign_name, a.email as sender_email,
                r.to_email, r.cc_emails, r.bcc_emails, r.rendered_subject,
                c.subject_template, r.status, r.sent_at, r.created_at, r.message_id, r.error
         FROM recipients r
         JOIN campaigns c ON c.id = r.campaign_id
         LEFT JOIN accounts a ON a.id = r.assigned_account_id
         WHERE r.campaign_id = ?
         ORDER BY r.id ASC`
      )
      .all(campaignId) as unknown as JoinedRow[];

    const excelRows: ExcelLogRow[] = rows.map((r) => ({
      timestamp: r.sent_at || r.created_at,
      campaignId: r.campaign_id,
      campaignName: r.campaign_name,
      senderAccount: r.sender_email || "—",
      to: r.to_email,
      cc: r.cc_emails,
      bcc: r.bcc_emails,
      subject: r.rendered_subject || r.subject_template,
      status:
        r.status === "queued"
          ? ("Dry Run" as const)
          : mapStatus(r.status, r.message_id),
      messageId: r.message_id || "",
      error: r.status === "queued" ? "Queued (not sent yet)" : r.error || "",
    }));

    // Fix status text cleanly for queued rows by overriding header if needed
    const buf = buildExcelBufferFromRows(excelRows);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="campaign-${campaignId}-log.xlsx"`,
      },
    });
  }

  // Otherwise serve the live appended Excel file if it exists
  if (fs.existsSync(EXCEL_LOG_PATH)) {
    const buf = fs.readFileSync(EXCEL_LOG_PATH);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="campaign_send_log.xlsx"`,
      },
    });
  }

  // Fallback: build empty workbook with headers
  const buf = buildExcelBufferFromRows([]);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="campaign_send_log.xlsx"`,
    },
  });
}
