export interface AccountDTO {
  id: number;
  label: string;
  provider: "gmail" | "cpanel" | "custom";
  from_name: string;
  email: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  smtp_user: string;
  daily_limit: number;
  sent_today: number;
  last_reset_date: string;
  last_sent_at: string | null;
  active: boolean;
  last_test_status: string | null;
  last_test_at: string | null;
  created_at: string;
}

export interface CampaignStats {
  total: number;
  queued: number;
  sending: number;
  sent: number;
  failed: number;
  suppressed: number;
}

export interface CampaignDTO {
  id: number;
  name: string;
  subject_template: string;
  body_template: string;
  body_type: "html" | "text";
  status: "draft" | "running" | "paused" | "completed";
  dry_run: boolean;
  min_delay_sec: number;
  max_delay_sec: number;
  business_hours_only: boolean;
  start_hour: number;
  end_hour: number;
  default_cc: string;
  default_bcc: string;
  reply_to: string;
  account_ids: number[];
  next_send_at: string | null;
  created_at: string;
  updated_at: string;
  stats?: CampaignStats;
}

export interface RecipientDTO {
  id: number;
  campaign_id: number;
  to_email: string;
  cc_emails: string;
  bcc_emails: string;
  variables: Record<string, string>;
  status: "queued" | "sending" | "sent" | "failed" | "suppressed";
  assigned_account_id: number | null;
  sent_at: string | null;
  message_id: string | null;
  error: string | null;
  rendered_subject: string | null;
}

export interface SendLogDTO {
  id: number;
  campaign_id: number | null;
  recipient_id: number | null;
  account_id: number | null;
  level: "info" | "success" | "error" | "dry_run";
  message: string;
  created_at: string;
}

export interface SuppressionDTO {
  id: number;
  email: string;
  reason: string;
  created_at: string;
}

export function previewTemplate(
  template: string,
  variables: Record<string, string | undefined>
): string {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(variables)) {
    normalized[k.trim().toLowerCase()] = v ?? "";
  }
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_.\- ]+?)(?:\|([^}]*))?\s*\}\}/g,
    (_, rawKey, fallback) => {
      const key = String(rawKey).trim().toLowerCase();
      const val = normalized[key];
      if (val !== undefined && val !== "") return val;
      return fallback !== undefined ? String(fallback) : "";
    }
  );
}
