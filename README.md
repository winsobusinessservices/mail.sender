# MailPilot — Local Multi-Account Outreach Studio

A local Next.js + SQLite web app for sending personalized marketing & partnership emails that look and behave like manual 1:1 emails, with:

- **Multiple Sender Accounts:** Connect **Gmail** (via Google App Password SMTP) and **GoDaddy cPanel custom domain** mailboxes (SMTP SSL/STARTTLS). Credentials are encrypted locally at rest (`AES-256-GCM`).
- **Account Rotation & Safe Pacing:** Per-account daily caps, randomized delays between sends, optional business-hours window, and active/pause controls.
- **CSV Import + CC/BCC:** Upload or paste CSV recipient lists (`to`, `cc`, `bcc`, `first_name`, `company`, `custom_note`, or any custom columns) and map them with `{{variable|fallback}}` templates.
- **Live Preview & Dry Run Mode:** Preview every rendered email before launching. Campaigns default to **Dry Run** mode so you can test safely without sending real emails.
- **Suppression List & Logs:** Automatic skip list for opt-outs/do-not-email addresses and real-time send logs.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

> Uses Node.js built-in `node:sqlite` (Node 22.5+ / Node 24+). Your local database and encryption key are stored in `data/` (gitignored).

## Connecting Accounts

### Gmail / Google Workspace
1. Turn on **2-Step Verification** on the Google account.
2. Create a 16-character **App Password** under Google Account → Security → App passwords.
3. In **Sender Accounts → Add Email Account**, select **Gmail / Google Workspace** (`smtp.gmail.com`, port `465`, SSL/TLS) and paste the App Password.
4. Click **Test SMTP**.

### GoDaddy cPanel Custom Domain
1. In cPanel → **Email Accounts → Connect Devices**, check your outgoing SMTP host (usually `mail.yourdomain.com`).
2. Select **GoDaddy cPanel Custom Domain** (`mail.yourdomain.com`, port `465` SSL or `587` STARTTLS) and enter your mailbox password.
3. Make sure your GoDaddy DNS has valid **SPF**, **DKIM**, and **DMARC** records before sending live outreach.
