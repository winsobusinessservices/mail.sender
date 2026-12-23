"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Download,
  Mail,
  Plus,
  ScrollText,
  Server,
  Trash2,
} from "lucide-react";
import AccountsPanel from "@/components/AccountsPanel";
import CampaignDetail from "@/components/CampaignDetail";
import SuppressionPanel from "@/components/SuppressionPanel";
import type { AccountDTO, CampaignDTO, SendLogDTO, SuppressionDTO } from "@/lib/types";

type NavKey = "campaigns" | "accounts" | "suppression" | "logs";

export default function HomePage() {
  const [nav, setNav] = useState<NavKey>("campaigns");
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignDTO[]>([]);
  const [suppression, setSuppression] = useState<SuppressionDTO[]>([]);
  const [logs, setLogs] = useState<SendLogDTO[]>([]);
  const [activeCampaignId, setActiveCampaignId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);

  const refreshAll = useCallback(async () => {
    const [accRes, campRes, supRes, logRes] = await Promise.all([
      fetch("/api/accounts"),
      fetch("/api/campaigns"),
      fetch("/api/suppression"),
      fetch("/api/logs"),
    ]);
    if (accRes.ok) {
      const d = await accRes.json();
      setAccounts(d.accounts || []);
    }
    if (campRes.ok) {
      const d = await campRes.json();
      setCampaigns(d.campaigns || []);
    }
    if (supRes.ok) {
      const d = await supRes.json();
      setSuppression(d.entries || []);
    }
    if (logRes.ok) {
      const d = await logRes.json();
      setLogs(d.logs || []);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    const timer = setInterval(() => {
      void refreshAll();
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshAll]);

  const createCampaign = async () => {
    setCreating(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Partnership Outreach #${campaigns.length + 1}`,
          subject_template: "Quick partnership idea for {{company|your team}}",
          body_template:
            "Hi {{first_name|there}},\n\n{{custom_note}}\n\nWould love to explore a collaboration with {{company|your team}}. Open to a quick chat next week?\n\nBest,\nYour Name\n\n(If this isn't relevant, just reply \"no thanks\" and I won't follow up.)",
          body_type: "text",
          dry_run: true,
          min_delay_sec: 45,
          max_delay_sec: 120,
          business_hours_only: false,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        await refreshAll();
        setActiveCampaignId(data.campaign.id);
        setNav("campaigns");
      }
    } finally {
      setCreating(false);
    }
  };

  const deleteCampaign = async (id: number) => {
    if (!confirm("Delete this campaign and all its queued recipients?")) return;
    await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
    if (activeCampaignId === id) setActiveCampaignId(null);
    await refreshAll();
  };

  const deleteLog = async (id: number) => {
    await fetch(`/api/logs?id=${id}`, { method: "DELETE" });
    await refreshAll();
  };

  const clearAllLogs = async () => {
    if (!confirm("Clear all activity logs? This cannot be undone.")) return;
    await fetch("/api/logs", { method: "DELETE" });
    await refreshAll();
  };

  const totalSentToday = accounts.reduce((sum, a) => sum + a.sent_today, 0);
  const totalQuotaToday = accounts.reduce((sum, a) => sum + (a.active ? a.daily_limit : 0), 0);

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside className="w-60 shrink-0 border-r border-slate-200 bg-white px-4 py-5">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Mail className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">MailPilot</div>
            <div className="text-[11px] text-slate-500">Local Outreach Studio</div>
          </div>
        </div>

        <nav className="space-y-1">
          {(
            [
              ["campaigns", "Campaigns", Mail, campaigns.length],
              ["accounts", "Sender Accounts", Server, accounts.length],
              ["suppression", "Suppression List", Ban, suppression.length],
              ["logs", "Activity Logs", ScrollText, logs.length],
            ] as const
          ).map(([key, label, Icon, count]) => (
            <button
              key={key}
              onClick={() => {
                setNav(key);
                if (key !== "campaigns") setActiveCampaignId(null);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                nav === key
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                {label}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                {count}
              </span>
            </button>
          ))}
        </nav>

        <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div className="font-semibold text-slate-800">Today&apos;s Send Quota</div>
          <div className="mt-1 text-slate-600">
            {totalSentToday} / {totalQuotaToday} emails used
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-indigo-600 transition-all"
              style={{
                width: `${totalQuotaToday ? Math.min(100, (totalSentToday / totalQuotaToday) * 100) : 0}%`,
              }}
            />
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Keep SPF, DKIM &amp; DMARC configured on GoDaddy DNS for your custom domain.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="mx-auto max-w-6xl">
          {nav === "campaigns" && activeCampaignId !== null ? (
            <CampaignDetail
              campaignId={activeCampaignId}
              accounts={accounts}
              onBack={() => setActiveCampaignId(null)}
              onChanged={refreshAll}
            />
          ) : nav === "campaigns" ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold text-slate-900">Campaigns</h1>
                  <p className="text-sm text-slate-500">
                    Personalized outreach with per-recipient CC/BCC, randomized pacing, and multi-account rotation.
                  </p>
                </div>
                <button
                  onClick={createCampaign}
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  New Campaign
                </button>
              </div>

              {campaigns.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
                  <Mail className="mx-auto mb-2 h-8 w-8 text-slate-400" />
                  <p className="text-sm font-medium text-slate-700">No campaigns yet</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Click &ldquo;New Campaign&rdquo; to import a CSV list, add CC recipients, and preview emails in Dry Run mode.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {campaigns.map((c) => {
                    const stats = c.stats || {
                      total: 0,
                      queued: 0,
                      sending: 0,
                      sent: 0,
                      failed: 0,
                      suppressed: 0,
                    };
                    return (
                      <div
                        key={c.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <button
                              onClick={() => setActiveCampaignId(c.id)}
                              className="text-left font-semibold text-slate-900 hover:text-indigo-600"
                            >
                              {c.name}
                            </button>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                  c.dry_run
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {c.dry_run ? "Dry Run" : "Live"}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                  c.status === "running"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {c.status}
                              </span>
                            </div>
                          </div>
                          <p className="mt-1 truncate text-xs text-slate-500">
                            Subject: {c.subject_template}
                          </p>
                          <div className="mt-4 grid grid-cols-4 gap-2 rounded-lg bg-slate-50 p-2.5 text-center text-xs">
                            <div>
                              <div className="font-semibold text-slate-900">{stats.total}</div>
                              <div className="text-[10px] text-slate-500">Total</div>
                            </div>
                            <div>
                              <div className="font-semibold text-indigo-600">{stats.queued}</div>
                              <div className="text-[10px] text-slate-500">Queued</div>
                            </div>
                            <div>
                              <div className="font-semibold text-emerald-600">{stats.sent}</div>
                              <div className="text-[10px] text-slate-500">Sent</div>
                            </div>
                            <div>
                              <div className="font-semibold text-rose-600">{stats.failed}</div>
                              <div className="text-[10px] text-slate-500">Failed</div>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                          <span className="text-[11px] text-slate-400">
                            Delay: {c.min_delay_sec}–{c.max_delay_sec}s
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => deleteCampaign(c.id)}
                              className="rounded p-1.5 text-rose-500 hover:bg-rose-50"
                              title="Delete campaign"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setActiveCampaignId(c.id)}
                              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : nav === "accounts" ? (
            <AccountsPanel accounts={accounts} onRefresh={refreshAll} />
          ) : nav === "suppression" ? (
            <SuppressionPanel entries={suppression} onRefresh={refreshAll} />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">Activity Logs</h2>
                  <p className="text-sm text-slate-500">
                    Real-time audit log across all campaigns. Every email is auto-appended to{" "}
                    <code className="rounded bg-slate-100 px-1 text-xs">data/campaign_send_log.xlsx</code>.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href="/api/logs/export"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-100"
                  >
                    <Download className="h-4 w-4" />
                    Download Excel (.xlsx)
                  </a>
                  {logs.length > 0 && (
                    <button
                      onClick={clearAllLogs}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" />
                      Clear All Logs
                    </button>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                {logs.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">No logs yet.</p>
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
                          onClick={() => deleteLog(l.id)}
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
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
