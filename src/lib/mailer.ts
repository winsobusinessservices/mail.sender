import nodemailer from "nodemailer";
import { decryptSecret } from "./crypto";
import type { SenderAccount } from "./db";
import { htmlToPlainText, splitEmails, textToSimpleHtml } from "./template";

export interface OutgoingEmail {
  to: string;
  cc?: string;
  bcc?: string;
  replyTo?: string;
  subject: string;
  body: string;
  bodyType: "html" | "text";
}

function createTransport(account: SenderAccount) {
  const password = decryptSecret(account.smtp_pass_enc);
  return nodemailer.createTransport({
    host: account.smtp_host,
    port: account.smtp_port,
    secure: Boolean(account.smtp_secure), // true for 465 (SSL), false for 587 (STARTTLS)
    auth: {
      user: account.smtp_user,
      pass: password,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
}

export async function verifyAccountSmtp(account: SenderAccount): Promise<{ ok: boolean; message: string }> {
  try {
    const transporter = createTransport(account);
    await transporter.verify();
    return { ok: true, message: "SMTP connection verified successfully." };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: msg };
  }
}

export async function sendWithAccount(
  account: SenderAccount,
  email: OutgoingEmail
): Promise<{ messageId: string }> {
  const transporter = createTransport(account);
  const fromHeader = account.from_name
    ? `"${account.from_name.replace(/"/g, '\\"')}" <${account.email}>`
    : account.email;

  const ccList = splitEmails(email.cc || "");
  const bccList = splitEmails(email.bcc || "");

  const textBody = email.bodyType === "html" ? htmlToPlainText(email.body) : email.body;
  const htmlBody = email.bodyType === "html" ? email.body : textToSimpleHtml(email.body);

  const info = await transporter.sendMail({
    from: fromHeader,
    to: email.to,
    cc: ccList.length ? ccList : undefined,
    bcc: bccList.length ? bccList : undefined,
    replyTo: email.replyTo || undefined,
    subject: email.subject,
    text: textBody,
    html: htmlBody,
  });

  return { messageId: info.messageId };
}

export const PROVIDER_PRESETS = {
  gmail: {
    label: "Gmail / Google Workspace",
    smtp_host: "smtp.gmail.com",
    smtp_port: 465,
    smtp_secure: true,
    note: "Requires 2-Step Verification and a 16-character Google App Password (not your normal password).",
  },
  cpanel: {
    label: "GoDaddy cPanel Custom Domain",
    smtp_host: "mail.yourdomain.com",
    smtp_port: 465,
    smtp_secure: true,
    note: "Use your cPanel mail server (e.g. mail.yourdomain.com) on port 465 (SSL) or 587 (STARTTLS). Verify SPF/DKIM in GoDaddy DNS.",
  },
  custom: {
    label: "Custom SMTP",
    smtp_host: "",
    smtp_port: 587,
    smtp_secure: false,
    note: "Any standard SMTP server (Microsoft 365, Zoho, Amazon SES, etc.).",
  },
} as const;
