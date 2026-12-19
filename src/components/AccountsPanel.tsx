"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import type { AccountDTO } from "@/lib/types";

interface Props {
  accounts: AccountDTO[];
  onRefresh: () => Promise<void>;
}

const PRESETS = {
  gmail: {
    label: "Gmail / Google Workspace",
    smtp_host: "smtp.gmail.com",
    smtp_port: 465,
    smtp_secure: true,
    daily_limit: 40,
    help: "Enable 2-Step Verification on Google Account, then generate a 16-character App Password and paste it below.",
  },
  cpanel: {
    label: "GoDaddy cPanel Custom Domain",
    smtp_host: "mail.yourdomain.com",
    smtp_port: 465,
    smtp_secure: true,
    daily_limit: 40,
    help: "Check cPanel → Email Accounts → Connect Devices for your exact SMTP host (usually mail.yourdomain.com). Use port 465 (SSL) or 587 (STARTTLS).",
  },
  custom: {
    label: "Custom SMTP",
    smtp_host: "",
    smtp_port: 587,
    smtp_secure: false,
    daily_limit: 30,
    help: "Works with any standard SMTP server (Microsoft 365, Zoho, Amazon SES, etc.).",
  },
};

export default function AccountsPanel({ accounts, onRefresh }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [provider, setProvider] = useState<"gmail" | "cpanel" | "custom">("gmail");
  const [label, setLabel] = useState("");
  const [fromName, setFromName] = useState("");
  const [email, setEmail] = useState("");
  const [smtpHost, setSmtpHost] = useState("smtp.gmail.com");
  const [smtpPort, setSmtpPort] = useState(465);
  const [smtpSecure, setSmtpSecure] = useState(true);
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [dailyLimit, setDailyLimit] = useState(40);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setProvider("gmail");
    setLabel("");
    setFromName("");
    setEmail("");
    setSmtpHost(PRESETS.gmail.smtp_host);
    setSmtpPort(PRESETS.gmail.smtp_port);
    setSmtpSecure(PRESETS.gmail.smtp_secure);
    setSmtpUser("");
    setSmtpPass("");
    setDailyLimit(PRESETS.gmail.daily_limit);
  };

  const openAddForm = () => {
    if (showForm && editingId === null) {
      setShowForm(false);
      return;
    }
    resetForm();
    setShowForm(true);
  };

  const startEdit = (acc: AccountDTO) => {
    setEditingId(acc.id);
    setProvider(acc.provider);
    setLabel(acc.label);
    setFromName(acc.from_name || "");
    setEmail(acc.email);
    setSmtpHost(acc.smtp_host);
    setSmtpPort(acc.smtp_port);
    setSmtpSecure(Boolean(acc.smtp_secure));
    setSmtpUser(acc.smtp_user);
    setSmtpPass("");
    setDailyLimit(acc.daily_limit);
    setShowForm(true);
    setNotice(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const applyProvider = (p: "gmail" | "cpanel" | "custom") => {
    setProvider(p);
    setSmtpHost(PRESETS[p].smtp_host);
    setSmtpPort(PRESETS[p].smtp_port);
    setSmtpSecure(PRESETS[p].smtp_secure);
    setDailyLimit(PRESETS[p].daily_limit);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      if (editingId !== null) {
        const payload: Record<string, unknown> = {
          label: label || email,
          from_name: fromName,
          email,
          smtp_host: smtpHost,
          smtp_port: Number(smtpPort),
          smtp_secure: smtpSecure,
          smtp_user: smtpUser || email,
          daily_limit: Number(dailyLimit),
        };
        if (smtpPass.trim()) {
          payload.smtp_pass = smtpPass;
        }
        const res = await fetch(`/api/accounts/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to update account");
        setShowForm(false);
        resetForm();
        setNotice({ type: "ok", text: "Sender account updated." });
        await onRefresh();
      } else {
        const res = await fetch("/api/accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: label || email,
            provider,
            from_name: fromName,
            email,
            smtp_host: smtpHost,
            smtp_port: Number(smtpPort),
            smtp_secure: smtpSecure,
            smtp_user: smtpUser || email,
            smtp_pass: smtpPass,
            daily_limit: Number(dailyLimit),
            active: true,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save account");
        setShowForm(false);
        resetForm();
        setNotice({ type: "ok", text: "Sender account added. Click 'Test SMTP' to verify credentials." });
        await onRefresh();
      }
    } catch (err) {
      setNotice({ type: "err", text: err instanceof Error ? err.message : "Error saving account" });
    } finally {
      setSaving(false);
    }
  };

  const testAccount = async (id: number) => {
    setTestingId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/accounts/${id}/test`, { method: "POST" });
      const data = await res.json();
      setNotice({
        type: res.ok ? "ok" : "err",
        text: data.message || (res.ok ? "SMTP verified!" : "Verification failed"),
      });
      await onRefresh();
    } finally {
      setTestingId(null);
    }
  };

  const toggleActive = async (acc: AccountDTO) => {
    await fetch(`/api/accounts/${acc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !acc.active }),
    });
    await onRefresh();
  };

  const resetToday = async (id: number) => {
    await fetch(`/api/accounts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reset_today: true }),
    });
    await onRefresh();
  };

  const removeAccount = async (id: number) => {
    if (!confirm("Remove this sender account? Its SMTP credentials will be deleted locally.")) return;
    await fetch(`/api/accounts/${id}`, { method: "DELETE" });
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Sender Accounts</h2>
          <p className="text-sm text-slate-500">
            Connect multiple Gmail or GoDaddy cPanel mailboxes. Credentials are encrypted locally with AES-256-GCM.
          </p>
        </div>
        <button
          onClick={openAddForm}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Email Account
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {notice.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId !== null ? "Edit Sender Account" : "Add Sender Account"}
            </h3>
          </div>
          {editingId === null && (
            <div className="flex flex-wrap gap-2">
              {(["gmail", "cpanel", "custom"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyProvider(p)}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                    provider === p
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {PRESETS[p].label}
                </button>
              ))}
            </div>
          )}

          <div className="rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
            <strong>Setup tip:</strong> {PRESETS[provider].help}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Account Label</label>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Partnerships Inbox 1"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Display Name (From)</label>
              <input
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="e.g. Alex from Acme"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Email Address *</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (!smtpUser) setSmtpUser(e.target.value);
                }}
                placeholder={provider === "gmail" ? "you@gmail.com" : "alex@yourdomain.com"}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">SMTP Username *</label>
              <input
                required
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder="Usually same as email address"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {provider === "gmail" ? "Google App Password (16 chars)" : "SMTP / Mailbox Password"}
                {editingId === null ? " *" : " (leave blank to keep current)"}
              </label>
              <input
                required={editingId === null}
                type="password"
                value={smtpPass}
                onChange={(e) => setSmtpPass(e.target.value)}
                placeholder={editingId !== null ? "Unchanged" : "••••••••••••"}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Daily Send Limit</label>
              <input
                type="number"
                min={1}
                max={2000}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Recommended: 20–50/day for cold outreach to keep reputation safe.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">SMTP Host *</label>
              <input
                required
                value={smtpHost}
                onChange={(e) => setSmtpHost(e.target.value)}
                placeholder="smtp.gmail.com or mail.yourdomain.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Port *</label>
                <input
                  required
                  type="number"
                  value={smtpPort}
                  onChange={(e) => {
                    const p = Number(e.target.value);
                    setSmtpPort(p);
                    if (p === 465) setSmtpSecure(true);
                    if (p === 587) setSmtpSecure(false);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={smtpSecure}
                    onChange={(e) => setSmtpSecure(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  SSL/TLS (Port 465)
                </label>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : editingId !== null ? "Save Changes" : "Save Account"}
            </button>
          </div>
        </form>
      )}

      {accounts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Server className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-700">No sender accounts connected yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Add your Gmail or GoDaddy cPanel mailbox to send live emails. You can still test campaigns in Dry Run mode without any account.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {accounts.map((acc) => {
            const pct = Math.min(100, Math.round((acc.sent_today / Math.max(1, acc.daily_limit)) * 100));
            return (
              <div
                key={acc.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-slate-900">{acc.label}</h3>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-600">
                          {acc.provider}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600">
                        {acc.from_name ? `${acc.from_name} <${acc.email}>` : acc.email}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {acc.smtp_host}:{acc.smtp_port} ({acc.smtp_secure ? "SSL" : "STARTTLS"})
                      </p>
                    </div>
                    <button
                      onClick={() => toggleActive(acc)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        acc.active
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                          : "bg-slate-100 text-slate-500 ring-1 ring-slate-200"
                      }`}
                    >
                      {acc.active ? "Active" : "Paused"}
                    </button>
                  </div>

                  <div className="mt-4">
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                      <span>Daily quota</span>
                      <span className="font-medium">
                        {acc.sent_today} / {acc.daily_limit} sent today
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full transition-all ${
                          pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-500" : "bg-indigo-600"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {acc.last_test_status && (
                    <p
                      className={`mt-3 text-xs ${
                        acc.last_test_status === "ok" ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      {acc.last_test_status === "ok"
                        ? `SMTP verified (${acc.last_test_at || "recently"})`
                        : `Last test failed: ${acc.last_test_status}`}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    onClick={() => startEdit(acc)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    onClick={() => testAccount(acc.id)}
                    disabled={testingId === acc.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {testingId === acc.id ? "Testing..." : "Test SMTP"}
                  </button>
                  <button
                    onClick={() => resetToday(acc.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reset Today
                  </button>
                  <button
                    onClick={() => removeAccount(acc.id)}
                    className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
