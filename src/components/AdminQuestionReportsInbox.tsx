"use client";

import React, { useEffect, useState } from "react";
import { Flag, CheckCircle2, RefreshCw, Trash2, AlertTriangle } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

interface QuestionReportItem {
  id: string;
  slug: string;
  testTitle: string;
  questionNo: number;
  questionId: number;
  questionPreview: string;
  reason: string;
  note?: string;
  lang: "en" | "hi";
  reportedAt: string;
  status?: "open" | "resolved";
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  try {
    const sb = getSupabaseBrowserClient();
    if (!sb) return {};
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export default function AdminQuestionReportsInbox() {
  const [reports, setReports] = useState<QuestionReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"open" | "all" | "resolved">("open");
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchReports = async () => {
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/question-reports?_t=" + Date.now(), {
        cache: "no-store",
        headers,
      });
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d?.reports)) setReports(d.reports);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const updateStatus = async (id: string, status: "open" | "resolved") => {
    setBusyId(id);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/question-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) {
        setReports((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const deleteReport = async (id: string) => {
    setBusyId(id);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch(`/api/question-reports?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers,
      });
      if (res.ok) {
        setReports((prev) => prev.filter((r) => r.id !== id));
      }
    } finally {
      setBusyId(null);
    }
  };

  const openCount = reports.filter((r) => r.status !== "resolved").length;
  const visible = reports.filter((r) =>
    filter === "all" ? true : filter === "resolved" ? r.status === "resolved" : r.status !== "resolved"
  );

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-[#E60000]">
            <Flag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D] flex items-center gap-2">
              <span>Student Question Reports Inbox</span>
              {openCount > 0 && (
                <span className="text-[11px] font-black bg-[#E60000] text-white px-2 py-0.5 rounded-full">
                  {openCount} Open
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              Review wrong answer key / typo flags submitted by students from CBT Solutions.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {(["open", "resolved", "all"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 rounded-lg capitalize transition ${
                  filter === tab
                    ? "bg-[#0B1B3D] text-white shadow-xs"
                    : "text-slate-600 hover:text-[#0B1B3D]"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={fetchReports}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0B1B3D] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-500 font-semibold">
          Loading student question reports...
        </div>
      ) : visible.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
          No {filter === "all" ? "" : filter} question reports found.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          {visible.map((r) => (
            <div
              key={r.id}
              className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                r.status === "resolved"
                  ? "bg-emerald-50/40 border-emerald-200"
                  : "bg-slate-50/80 border-slate-200"
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-[#0B1B3D] text-white">
                    Q.{r.questionNo}
                  </span>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-200 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    {r.reason}
                  </span>
                  {r.status === "resolved" && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Resolved
                    </span>
                  )}
                </div>
                <div className="text-xs font-extrabold text-[#0B1B3D] truncate">
                  {r.testTitle || r.slug}
                </div>
                {r.questionPreview && (
                  <p className="text-[11px] text-slate-600 line-clamp-2 italic">
                    {r.questionPreview}
                  </p>
                )}
                {r.note && (
                  <p className="text-xs text-slate-800 font-medium leading-relaxed whitespace-pre-wrap">
                    Note: {r.note}
                  </p>
                )}
                <div className="text-[11px] text-slate-500">
                  {r.reportedAt ? new Date(r.reportedAt).toLocaleString("en-IN") : ""} • {r.lang?.toUpperCase()}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {r.status !== "resolved" ? (
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => updateStatus(r.id, "resolved")}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Mark Resolved</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => updateStatus(r.id, "open")}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-extrabold disabled:opacity-50"
                  >
                    Reopen
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => deleteReport(r.id)}
                  aria-label="Delete Report"
                  className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
