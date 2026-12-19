"use client";

import React, { useState } from "react";
import { Ban, Plus, Trash2 } from "lucide-react";
import type { SuppressionDTO } from "@/lib/types";

interface Props {
  entries: SuppressionDTO[];
  onRefresh: () => Promise<void>;
}

export default function SuppressionPanel({ entries, onRefresh }: Props) {
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState("Opted out / do not email");

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/suppression", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, reason }),
    });
    if (res.ok) {
      setEmail("");
      await onRefresh();
    }
  };

  const remove = async (id: number) => {
    await fetch(`/api/suppression?id=${id}`, { method: "DELETE" });
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Suppression List (Do-Not-Email)</h2>
        <p className="text-sm text-slate-500">
          Any address here is automatically skipped across all campaigns before sending.
        </p>
      </div>

      <form
        onSubmit={add}
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="person@company.com"
          className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason"
          className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" />
          Block Email
        </button>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {entries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            <Ban className="mx-auto mb-2 h-6 w-6 text-slate-300" />
            No suppressed emails yet.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Email</th>
                <th className="px-4 py-2.5">Reason</th>
                <th className="px-4 py-2.5">Added</th>
                <th className="px-4 py-2.5 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{e.email}</td>
                  <td className="px-4 py-2.5 text-slate-600">{e.reason}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-400">{e.created_at}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => remove(e.id)}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <Trash2 className="inline h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
