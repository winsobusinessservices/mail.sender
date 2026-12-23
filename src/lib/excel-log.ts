import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";

const DATA_DIR = path.join(process.cwd(), "data");
export const EXCEL_LOG_PATH = path.join(DATA_DIR, "campaign_send_log.xlsx");
const SHEET_NAME = "Send History";

export interface ExcelLogRow {
  timestamp?: string;
  campaignId: number;
  campaignName: string;
  senderAccount: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  status: "Sent" | "Rejected / Failed" | "Suppressed" | "Dry Run";
  messageId?: string;
  error?: string;
}

const HEADERS = [
  "Timestamp",
  "Campaign ID",
  "Campaign Name",
  "Sender Account",
  "To",
  "CC",
  "BCC",
  "Subject",
  "Status",
  "Message ID",
  "Error / Reason",
];

function formatLocalTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

function rowToArray(row: ExcelLogRow): (string | number)[] {
  return [
    row.timestamp || formatLocalTimestamp(),
    row.campaignId,
    row.campaignName,
    row.senderAccount,
    row.to,
    row.cc || "",
    row.bcc || "",
    row.subject,
    row.status,
    row.messageId || "",
    row.error || "",
  ];
}

export function appendExcelLog(row: ExcelLogRow): { ok: boolean; error?: string } {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    let workbook: XLSX.WorkBook;
    let existingRows: (string | number)[][] = [];

    if (fs.existsSync(EXCEL_LOG_PATH)) {
      const fileBuf = fs.readFileSync(EXCEL_LOG_PATH);
      workbook = XLSX.read(fileBuf, { type: "buffer" });
      const ws = workbook.Sheets[SHEET_NAME] || workbook.Sheets[workbook.SheetNames[0]];
      if (ws) {
        existingRows = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1 });
      }
    } else {
      workbook = XLSX.utils.book_new();
    }

    if (existingRows.length === 0) {
      existingRows.push(HEADERS);
    }

    existingRows.push(rowToArray(row));

    const newSheet = XLSX.utils.aoa_to_sheet(existingRows);
    newSheet["!cols"] = [
      { wch: 20 }, // Timestamp
      { wch: 12 }, // Campaign ID
      { wch: 24 }, // Campaign Name
      { wch: 28 }, // Sender Account
      { wch: 28 }, // To
      { wch: 24 }, // CC
      { wch: 20 }, // BCC
      { wch: 36 }, // Subject
      { wch: 18 }, // Status
      { wch: 28 }, // Message ID
      { wch: 40 }, // Error / Reason
    ];

    if (workbook.SheetNames.includes(SHEET_NAME)) {
      workbook.Sheets[SHEET_NAME] = newSheet;
    } else {
      XLSX.utils.book_append_sheet(workbook, newSheet, SHEET_NAME);
    }

    const outBuf = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
    fs.writeFileSync(EXCEL_LOG_PATH, outBuf);
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: msg };
  }
}

export function buildExcelBufferFromRows(rows: ExcelLogRow[]): Buffer {
  const aoa: (string | number)[][] = [HEADERS, ...rows.map(rowToArray)];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 20 },
    { wch: 12 },
    { wch: 24 },
    { wch: 28 },
    { wch: 28 },
    { wch: 24 },
    { wch: 20 },
    { wch: 36 },
    { wch: 18 },
    { wch: 28 },
    { wch: 40 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, SHEET_NAME);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
