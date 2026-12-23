"use client";

import React, { useEffect, useState } from "react";
import Papa from "papaparse";
import {
  ArrowLeft,
  Download,
  Eye,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import {
  previewTemplate,
  type AccountDTO,
  type CampaignDTO,
  type RecipientDTO,
  type SendLogDTO,
} from "@/lib/types";

interface Props {
  campaignId: number;
  accounts: AccountDTO[];
  onBack: () => void;
  onChanged: () => Promise<void>;
}

const SAMPLE_CSV = `to,cc,first_name,company,custom_note
sarah@example.com,manager@example.com,Sarah,Acme Corp,Loved your recent product launch
david@example.com,,David,Northstar Labs,Saw your team is expanding partnerships in Q1`;

export default function CampaignDetail({ campaignId, accounts, onBack, onChanged }: Props) {
  const [campaign, setCampaign] = useState<CampaignDTO | null>(null);
  const [recipients, setRecipients] = useState<RecipientDTO[]>([]);
  const [logs, setLogs] = useState<SendLogDTO[]>([]);
  const [tab, setTab] = useState<"compose" | "recipients" | "preview" | "logs">("compose");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Editable campaign state
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [bodyType, setBodyType] = useState<"text" | "html">("text");
  const [dryRun, setDryRun] = useState(true);
  const [minDelay, setMinDelay] = useState(45);
  const [maxDelay, setMaxDelay] = useState(120);
  const [bizHours, setBizHours] = useState(false);
  const [startHour, setStartHour] = useState(9);
  const [endHour, setEndHour] = useState(18);
  const [defaultCc, setDefaultCc] = useState("");
  const [defaultBcc, setDefaultBcc] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [selectedAccountIds, setSelectedAccountIds] = useState<number[]>([]);

  // Manual recipient form
  const [mTo, setMTo] = useState("");
  const [mCc, setMCc] = useState("");
  const [mBcc, setMBcc] = useState("");
  const [mCustomFields, setMCustomFields] = useState<Array<{ key: string; value: string }>>([
    { key: "first_name", value: "" },
    { key: "company", value: "" },
    { key: "custom_note", value: "" },
  ]);
  const [pasteCsv, setPasteCsv] = useState("");
  const [previewIdx, setPreviewIdx] = useState(0);

  const load = async (hydrateForm = false) => {
    const res = await fetch(`/api/campaigns/${campaignId}`);
    if (!res.ok) return;
    const data = await res.json();
    const c: CampaignDTO = data.campaign;
    setCampaign(c);
    setRecipients(data.recipients || []);
    setLogs(data.logs || []);
    if (hydrateForm) {
      setName(c.name);
      setSubject(c.subject_template);
      setBody(c.body_template);
      setBodyType(c.body_type);
      setDryRun(Boolean(c.dry_run));
      setMinDelay(c.min_delay_sec);
      setMaxDelay(c.max_delay_sec);
      setBizHours(Boolean(c.business_hours_only));
      setStartHour(c.start_hour);
      setEndHour(c.end_hour);
      setDefaultCc(c.default_cc || "");
      setDefaultBcc(c.default_bcc || "");
      setReplyTo(c.reply_to || "");
      setSelectedAccountIds(c.account_ids || []);
    }
  };

  useEffect(() => {
    void load(true);
    const timer = setInterval(() => {
      void load(false);
    }, 3000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const saveSettings = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          subject_template: subject,
          body_template: body,
          body_type: bodyType,
          dry_run: dryRun,
          min_delay_sec: Number(minDelay),
          max_delay_sec: Number(maxDelay),
          business_hours_only: bizHours,
          start_hour: Number(startHour),
          end_hour: Number(endHour),
          default_cc: defaultCc,
          default_bcc: defaultBcc,
          reply_to: replyTo,
          account_ids: selectedAccountIds,
        }),
      });
      if (!res.ok) throw new Error("Failed to save campaign");
      flash("Campaign settings saved.");
      await load(false);
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (action: "start" | "pause" | "retry_failed" | "tick_now") => {
    if (action === "start" && !dryRun) {
      const ok = confirm(
        "This campaign is in LIVE SMTP mode and will send real emails. Continue?"
      );
      if (!ok) return;
    }
    await fetch(`/api/campaigns/${campaignId}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await load(false);
    await onChanged();
  };

  const importParsedRows = async (rows: Record<string, string>[]) => {
    const mapped = rows
      .map((row) => {
        const lower: Record<string, string> = {};
        for (const [k, v] of Object.entries(row)) {
          lower[k.trim().toLowerCase()] = (v ?? "").toString().trim();
        }
        const to = lower.to || lower.to_email || lower.email || "";
        const cc = lower.cc || lower.cc_emails || "";
        const bcc = lower.bcc || lower.bcc_emails || "";
        if (!to || !to.includes("@")) return null;
        return {
          to_email: to,
          cc_emails: cc,
          bcc_emails: bcc,
          variables: lower,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (mapped.length === 0) {
      flash("No valid email rows found. Make sure there is a 'to' or 'email' column.");
      return;
    }

    const res = await fetch(`/api/campaigns/${campaignId}/recipients`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipients: mapped }),
    });
    const data = await res.json();
    if (res.ok) {
      flash(`Imported ${data.inserted} recipient(s).`);
      setPasteCsv("");
      await load(false);
      await onChanged();
    } else {
      flash(data.error || "Import failed.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        void importParsedRows(results.data);
      },
    });
    e.target.value = "";
  };

  const handlePasteImport = () => {
    if (!pasteCsv.trim()) return;
    const parsed = Papa.parse<Record<string, string>>(pasteCsv.trim(), {
      header: true,
      skipEmptyLines: true,
    });
    void importParsedRows(parsed.data);
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const row: Record<string, string> = {
      to: mTo,
      cc: mCc,
      bcc: mBcc,
    };
    for (const f of mCustomFields) {
      const k = f.key.trim().toLowerCase().replace(/\s+/g, "_");
      if (k) row[k] = f.value;
    }
    await importParsedRows([row]);
    setMTo("");
    setMCc("");
    setMBcc("");
    setMCustomFields((prev) => prev.map((f) => ({ ...f, value: "" })));
  };

  const updateCustomField = (index: number, part: "key" | "value", val: string) => {
    setMCustomFields((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [part]: val } : item))
    );
  };

  const addCustomField = () => {
    setMCustomFields((prev) => [...prev, { key: "", value: "" }]);
  };

  const removeCustomField = (index: number) => {
    setMCustomFields((prev) => prev.filter((_, i) => i !== index));
  };

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mailpilot-sample-recipients.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const deleteRecipient = async (rid: number) => {
    await fetch(`/api/campaigns/${campaignId}/recipients?recipientId=${rid}`, {
      method: "DELETE",
    });
    await load(false);
    await onChanged();
  };

  const toggleAccountSelect = (id: number) => {
    setSelectedAccountIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  if (!campaign) {
    return <div className="p-8 text-sm text-slate-500">Loading campaign...</div>;
  }

  const queuedCount = recipients.filter((r) => r.status === "queued").length;
  const sentCount = recipients.filter((r) => r.status === "sent").length;
  const failedCount = recipients.filter((r) => r.status === "failed").length;
  const suppressedCount = recipients.filter((r) => r.status === "suppressed").length;
  const previewRec = recipients[previewIdx] || null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold text-slate-900">{campaign.name}</h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                  campaign.dry_run
                    ? "bg-amber-100 text-amber-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {campaign.dry_run ? "Dry Run" : "Live SMTP"}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                {campaign.status}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {sentCount} sent · {queuedCount} queued · {failedCount} failed · {suppressedCount} suppressed
              {campaign.status === "running" && campaign.next_send_at
                ? ` · Next send: ${new Date(campaign.next_send_at).toLocaleTimeString()}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={saveSettings}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save"}
          </button>
          {failedCount > 0 && (
            <button
              onClick={() => runAction("retry_failed")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-100"
            >
              <RotateCcw className="h-4 w-4" />
              Retry Failed
            </button>
          )}
          {campaign.status === "running" ? (
            <>
              <button
                onClick={() => runAction("tick_now")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
              >
                <Send className="h-4 w-4" />
                Send Next Now
              </button>
              <button
                onClick={() => runAction("pause")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
            </>
          ) : (
            <button
              onClick={() => runAction("start")}
              disabled={queuedCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              Start Campaign
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm text-indigo-800">
          {notice}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex gap-1 border-b border-slate-200">
        {(
          [
            ["compose", "Compose & Schedule"],
            ["recipients", `Recipients (${recipients.length})`],
            ["preview", "Preview Email"],
            ["logs", `Activity Log (${logs.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === key
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Compose & Schedule Tab */}
      {tab === "compose" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Campaign Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Default CC (all emails)
                </label>
                <input
                  value={defaultCc}
                  onChange={(e) => setDefaultCc(e.target.value)}
                  placeholder="boss@company.com, sales@..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Default BCC (optional)
                </label>
                <input
                  value={defaultBcc}
                  onChange={(e) => setDefaultBcc(e.target.value)}
                  placeholder="crm@company.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Reply-To</label>
                <input
                  value={replyTo}
                  onChange={(e) => setReplyTo(e.target.value)}
                  placeholder="replies@company.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subject Line (supports {"{{variable|fallback}}"})
              </label>
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Quick partnership idea for {{company|your team}}"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">Email Body</label>
                <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setBodyType("text")}
                    className={`rounded px-2 py-0.5 ${
                      bodyType === "text" ? "bg-slate-900 text-white" : "text-slate-600"
                    }`}
                  >
                    Plain Text
                  </button>
                  <button
                    type="button"
                    onClick={() => setBodyType("html")}
                    className={`rounded px-2 py-0.5 ${
                      bodyType === "html" ? "bg-slate-900 text-white" : "text-slate-600"
                    }`}
                  >
                    HTML
                  </button>
                </div>
              </div>
              <textarea
                rows={12}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={`Hi {{first_name|there}},\n\n{{custom_note}}\n\nWould love to explore a partnership with {{company|your team}}.\n\nBest,\nAlex\n\n(If this isn't relevant, just reply "no thanks" and I won't follow up.)`}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Safety & Pacing</h3>
              <label className="mb-4 flex cursor-pointer items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <input
                  type="checkbox"
                  checked={dryRun}
                  onChange={(e) => setDryRun(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600"
                />
                <div>
                  <div className="text-xs font-semibold text-amber-900">Dry Run Mode (Safe Test)</div>
                  <div className="text-[11px] text-amber-800">
                    Simulates queue rotation & logs rendered emails without actually sending via SMTP.
                  </div>
                </div>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Min Delay (sec)</label>
                  <input
                    type="number"
                    min={1}
                    value={minDelay}
                    onChange={(e) => setMinDelay(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Max Delay (sec)</label>
                  <input
                    type="number"
                    min={1}
                    value={maxDelay}
                    onChange={(e) => setMaxDelay(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Randomized delay between each email helps avoid burst/spam detection.
              </p>

              <div className="mt-4 border-t border-slate-100 pt-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={bizHours}
                    onChange={(e) => setBizHours(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  Send only during business hours (local time)
                </label>
                {bizHours && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={startHour}
                      onChange={(e) => setStartHour(Number(e.target.value))}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={endHour}
                      onChange={(e) => setEndHour(Number(e.target.value))}
                      className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-1 text-sm font-semibold text-slate-900">Sender Account Pool</h3>
              <p className="mb-3 text-[11px] text-slate-500">
                Leave unchecked to rotate across all active accounts.
              </p>
              {accounts.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No accounts added yet. Add Gmail or GoDaddy cPanel accounts in the Accounts tab.
                </p>
              ) : (
                <div className="space-y-2">
                  {accounts.map((acc) => (
                    <label
                      key={acc.id}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs hover:bg-slate-50"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedAccountIds.includes(acc.id)}
                          onChange={() => toggleAccountSelect(acc.id)}
                          className="h-3.5 w-3.5 rounded text-indigo-600"
                        />
                        <span className="font-medium text-slate-800">{acc.email}</span>
                      </span>
                      <span className="text-slate-400">
                        {acc.sent_today}/{acc.daily_limit}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Recipients Tab */}
      {tab === "recipients" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* CSV Upload + Paste */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Import from CSV</h3>
                <button
                  type="button"
                  onClick={downloadSample}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Sample CSV
                </button>
              </div>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center hover:bg-slate-100">
                <Upload className="mb-1 h-5 w-5 text-slate-500" />
                <span className="text-xs font-medium text-slate-700">Click to upload .csv file</span>
                <span className="text-[11px] text-slate-500">
                  Columns: to, cc, bcc, first_name, company, custom_note (or any custom columns)
                </span>
                <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} className="hidden" />
              </label>
              <div>
                <textarea
                  rows={3}
                  value={pasteCsv}
                  onChange={(e) => setPasteCsv(e.target.value)}
                  placeholder="Or paste CSV rows here (with header line)..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handlePasteImport}
                  className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Import Pasted CSV
                </button>
              </div>
            </div>

            {/* Manual Single Recipient */}
            <form
              onSubmit={handleAddManual}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Add Single Recipient</h3>
                <button
                  type="button"
                  onClick={addCustomField}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50"
                >
                  <Plus className="h-3 w-3" />
                  Add Custom Field
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  required
                  type="email"
                  value={mTo}
                  onChange={(e) => setMTo(e.target.value)}
                  placeholder="To email *"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <input
                  value={mCc}
                  onChange={(e) => setMCc(e.target.value)}
                  placeholder="CC email(s)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <input
                  value={mBcc}
                  onChange={(e) => setMBcc(e.target.value)}
                  placeholder="BCC email(s)"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>

              <div className="space-y-2">
                {mCustomFields.map((field, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      value={field.key}
                      onChange={(e) => updateCustomField(idx, "key", e.target.value)}
                      placeholder="field_name (e.g. city)"
                      className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-[11px]"
                    />
                    <input
                      value={field.value}
                      onChange={(e) => updateCustomField(idx, "value", e.target.value)}
                      placeholder={
                        field.key.trim()
                          ? `Value for {{${field.key.trim().toLowerCase().replace(/\s+/g, "_")}}}`
                          : "Value"
                      }
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeCustomField(idx)}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Remove field"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-slate-500">
                Use any field name in your email as <code className="rounded bg-slate-100 px-1">{"{{field_name}}"}</code> or{" "}
                <code className="rounded bg-slate-100 px-1">{"{{field_name|fallback}}"}</code>. Spaces convert to underscores.
              </p>

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Recipient
              </button>
            </form>
          </div>

          {/* Recipient Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">To</th>
                    <th className="px-4 py-2.5">CC</th>
                    <th className="px-4 py-2.5">Details</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Error / Sent At</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recipients.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No recipients added yet. Upload a CSV or add one above.
                      </td>
                    </tr>
                  ) : (
                    recipients.map((r, idx) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-900">{r.to_email}</td>
                        <td className="px-4 py-2.5 text-slate-600">{r.cc_emails || "—"}</td>
                        <td className="max-w-[240px] truncate px-4 py-2.5 text-slate-500">
                          {Object.entries(r.variables)
                            .filter(([k]) => !["to", "cc", "bcc", "email"].includes(k))
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(" · ") || "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              r.status === "sent"
                                ? "bg-emerald-50 text-emerald-700"
                                : r.status === "failed"
                                  ? "bg-rose-50 text-rose-700"
                                  : r.status === "suppressed"
                                    ? "bg-slate-200 text-slate-600"
                                    : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="max-w-[220px] truncate px-4 py-2.5 text-slate-500">
                          {r.error || r.sent_at || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            onClick={() => {
                              setPreviewIdx(idx);
                              setTab("preview");
                            }}
                            className="mr-2 text-indigo-600 hover:text-indigo-800"
                            title="Preview rendered email"
                          >
                            <Eye className="inline h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => deleteRecipient(r.id)}
                            className="text-rose-500 hover:text-rose-700"
                            title="Remove"
                          >
                            <Trash2 className="inline h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Preview Tab */}
      {tab === "preview" && (
        <div className="space-y-4">
          {!previewRec ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Add at least one recipient to preview how your personalized email will look.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">
                  Previewing recipient {previewIdx + 1} of {recipients.length}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={previewIdx <= 0}
                    onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={previewIdx >= recipients.length - 1}
                    onClick={() => setPreviewIdx((i) => Math.min(recipients.length - 1, i + 1))}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-b border-slate-100 pb-4 text-sm">
                <div>
                  <span className="w-20 inline-block text-xs font-medium text-slate-400">TO:</span>
                  <span className="font-medium text-slate-900">{previewRec.to_email}</span>
                </div>
                {(defaultCc || previewRec.cc_emails) && (
                  <div>
                    <span className="w-20 inline-block text-xs font-medium text-slate-400">CC:</span>
                    <span className="text-slate-700">
                      {[defaultCc, previewRec.cc_emails].filter(Boolean).join(", ")}
                    </span>
                  </div>
                )}
                {(defaultBcc || previewRec.bcc_emails) && (
                  <div>
                    <span className="w-20 inline-block text-xs font-medium text-slate-400">BCC:</span>
                    <span className="text-slate-700">
                      {[defaultBcc, previewRec.bcc_emails].filter(Boolean).join(", ")}
                    </span>
                  </div>
                )}
                <div>
                  <span className="w-20 inline-block text-xs font-medium text-slate-400">SUBJECT:</span>
                  <span className="font-semibold text-slate-900">
                    {previewTemplate(subject, { ...previewRec.variables, email: previewRec.to_email })}
                  </span>
                </div>
              </div>

              <div className="pt-4 text-sm whitespace-pre-wrap text-slate-800 leading-relaxed">
                {previewTemplate(body, { ...previewRec.variables, email: previewRec.to_email })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Logs Tab */}
      {tab === "logs" && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500">
              Auto-appended to{" "}
              <code className="rounded bg-slate-100 px-1">data/campaign_send_log.xlsx</code> as emails are processed.
            </span>
            <div className="flex items-center gap-2">
              <a
                href={`/api/logs/export?campaignId=${campaignId}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
              >
                <Download className="h-3.5 w-3.5" />
                Export Excel (.xlsx)
              </a>
              {logs.length > 0 && (
                <button
                  onClick={async () => {
                    if (!confirm("Clear all logs for this campaign?")) return;
                    await fetch(`/api/logs?campaignId=${campaignId}`, { method: "DELETE" });
                    await load(false);
                    await onChanged();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Campaign Logs
                </button>
              )}
            </div>
          </div>
          {logs.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No activity yet.</p>
          ) : (
            <div className="space-y-1.5 font-mono text-xs">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className={`flex items-start justify-between gap-2 rounded px-3 py-1.5 ${
                    l.level === "error"
                      ? "bg-rose-50 text-rose-800"
                      : l.level === "success"
                        ? "bg-emerald-50 text-emerald-800"
                        : l.level === "dry_run"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-slate-50 text-slate-700"
                  }`}
                >
                  <div className="min-w-0 flex-1 break-words">
                    <span className="mr-2 text-slate-400">{l.created_at}</span>
                    <span className="mr-2 font-semibold uppercase">[{l.level}]</span>
                    <span>{l.message}</span>
                  </div>
                  <button
                    onClick={async () => {
                      await fetch(`/api/logs?id=${l.id}`, { method: "DELETE" });
                      await load(false);
                      await onChanged();
                    }}
                    className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-white/60 hover:text-rose-600"
                    title="Delete log entry"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
