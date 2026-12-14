"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Clock,
  Download,
  IndianRupee,
  RefreshCw,
  Search,
  Smartphone,
  Users,
  CheckCircle2,
  BookOpen,
} from "lucide-react";
import AdminListToggleBar, { useExpandableList } from "@/components/AdminListToggleBar";

interface AnalyticsData {
  ok: boolean;
  generatedAt: string;
  summary: {
    totalEnrollments: number;
    todayEnrollments: number;
    totalRevenueInr: number;
    todayRevenueInr: number;
    liveActiveNow: number;
    todayVisits: number;
    todayUnique: number;
    totalVisits: number;
    avgSecondsOverall: number;
    mobileCount14d: number;
    desktopCount14d: number;
  };
  seriesBreakdown: {
    itemId: string;
    title: string;
    itemType: string;
    count: number;
    revenueInr: number;
  }[];
  dailyTrend: {
    date: string;
    visits: number;
    uniqueVisitors: number;
    avgSeconds: number;
  }[];
  topPages: {
    path: string;
    visits: number;
    avgSeconds: number;
  }[];
  enrollments: {
    id: string;
    studentName: string;
    studentContact: string;
    itemId: string;
    itemTitle: string;
    itemType: string;
    amountInr: number;
    utrNumber: string;
    isApproved: boolean;
    createdAt: string;
  }[];
}

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

function fmtIstDateTime(iso: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function friendlyPageName(path: string): string {
  if (path === "/") return "Home Page (/)";
  if (path === "/test-series") return "Test Series (/test-series)";
  if (path.startsWith("/test-series/live-cbt")) return "Live CBT Exam Window";
  if (path === "/material") return "Study Material & NCERT (/material)";
  if (path === "/current-affairs") return "Daily Current Affairs";
  if (path.startsWith("/current-affairs/")) return `CA Article: ${path.replace("/current-affairs/", "")}`;
  if (path === "/batches") return "Batches (/batches)";
  if (path.startsWith("/batches/")) return `Batch: ${path.replace("/batches/", "")}`;
  return path;
}

export default function AdminAnalyticsDashboard() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [seriesFilter, setSeriesFilter] = useState("ALL");

  const loadAnalytics = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/analytics?_t=" + Date.now(), { cache: "no-store" });
      const json = await res.json();
      if (!json?.ok) {
        setError(json?.error || "Unable to fetch analytics");
      } else {
        setData(json);
      }
    } catch (e: any) {
      setError(e?.message || "Network error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const filteredEnrollments = useMemo(() => {
    if (!data?.enrollments) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.enrollments.filter((e) => {
      if (seriesFilter !== "ALL" && e.itemId !== seriesFilter) return false;
      if (!q) return true;
      return (
        e.studentName.toLowerCase().includes(q) ||
        e.studentContact.toLowerCase().includes(q) ||
        e.itemTitle.toLowerCase().includes(q) ||
        e.utrNumber.toLowerCase().includes(q)
      );
    });
  }, [data, searchQuery, seriesFilter]);

  const exportCsv = () => {
    if (!filteredEnrollments.length) return;
    const headers = ["Date (IST)", "Student Name", "Contact", "Test Series / Item", "Type", "Amount (INR)", "Payment / UTR ID", "Status"];
    const rows = filteredEnrollments.map((e) => [
      fmtIstDateTime(e.createdAt),
      e.studentName,
      e.studentContact,
      e.itemTitle,
      e.itemType,
      String(e.amountInr),
      e.utrNumber,
      e.isApproved ? "Enrolled" : "Pending",
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ECA_Enrollments_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const s = data?.summary;
  const seriesExp = useExpandableList(data?.seriesBreakdown || [], 4);
  const pagesExp = useExpandableList(data?.topPages || [], 4);
  const enrollExp = useExpandableList(filteredEnrollments, 4);

  const maxTrendVisits = Math.max(1, ...(data?.dailyTrend || []).map((d) => d.visits));
  const maxSeriesCount = Math.max(1, ...(data?.seriesBreakdown || []).map((x) => x.count));
  const totalDevices = (s?.mobileCount14d || 0) + (s?.desktopCount14d || 0);
  const mobilePct = totalDevices > 0 ? Math.round(((s?.mobileCount14d || 0) / totalDevices) * 100) : 0;
  const desktopPct = totalDevices > 0 ? 100 - mobilePct : 0;

  return (
    <section className="mt-6 bg-white rounded-2xl border-2 border-[#0B1B3D]/15 shadow-sm overflow-hidden">
      {/* Top Executive Banner */}
      <div className="bg-gradient-to-r from-[#0B1B3D] via-[#14347A] to-[#0B1B3D] text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-b-[3px] border-[#FF9933]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#FF9933]" />
            <h2 className="text-base sm:text-lg font-black tracking-tight">
              Live Analytics, Visitors &amp; Enrollments Dashboard
            </h2>
            <span className="inline-flex items-center gap-1.5 bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live Now: {s?.liveActiveNow ?? 0} Visitors
            </span>
          </div>
          <p className="text-xs text-slate-200 mt-1">
            Real-time Supabase Enrollments, Test-Series-Wise Breakdown, Website Visitors &amp; Average Time Spent.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAnalytics}
            disabled={loading}
            className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold px-3 py-2 rounded-xl transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!filteredEnrollments.length}
            className="inline-flex items-center gap-1.5 bg-[#FF9933] hover:bg-amber-400 text-[#0B1B3D] text-xs font-black px-3.5 py-2 rounded-xl transition disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-6">
        {error && (
          <div className="bg-red-50 border border-red-200 text-[#E60000] text-xs font-bold px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        {/* 1. Six Clean Executive KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
              <span>Total Enrollments</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-[#0B1B3D] mt-1">
              {s?.totalEnrollments ?? 0}
            </div>
            <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
              +{s?.todayEnrollments ?? 0} Today
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
              <span>Total Revenue</span>
              <IndianRupee className="w-4 h-4 text-amber-700" />
            </div>
            <div className="text-2xl font-black text-[#0B1B3D] mt-1">
              ₹{(s?.totalRevenueInr ?? 0).toLocaleString("en-IN")}
            </div>
            <div className="text-[11px] font-bold text-amber-800 mt-0.5">
              ₹{(s?.todayRevenueInr ?? 0).toLocaleString("en-IN")} Today
            </div>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-blue-900">
              <span>Today&apos;s Visitors</span>
              <Users className="w-4 h-4 text-blue-700" />
            </div>
            <div className="text-2xl font-black text-[#0B1B3D] mt-1">
              {s?.todayUnique ?? 0}
            </div>
            <div className="text-[11px] font-bold text-blue-800 mt-0.5">
              {s?.todayVisits ?? 0} Page Views
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span>Total Page Visits</span>
              <Activity className="w-4 h-4 text-[#E60000]" />
            </div>
            <div className="text-2xl font-black text-[#0B1B3D] mt-1">
              {(s?.totalVisits ?? 0).toLocaleString("en-IN")}
            </div>
            <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
              All Recorded Visits
            </div>
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-indigo-900">
              <span>Avg. Time on Site</span>
              <Clock className="w-4 h-4 text-indigo-700" />
            </div>
            <div className="text-2xl font-black text-[#0B1B3D] mt-1">
              {fmtDuration(s?.avgSecondsOverall ?? 0)}
            </div>
            <div className="text-[11px] font-semibold text-indigo-700 mt-0.5">
              Per Visit Average
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span>Mobile vs Laptop</span>
              <Smartphone className="w-4 h-4 text-[#0B1B3D]" />
            </div>
            <div className="text-xl font-black text-[#0B1B3D] mt-1">
              {totalDevices > 0 ? `${mobilePct}% / ${desktopPct}%` : "—"}
            </div>
            <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
              Last 14 Days Split
            </div>
          </div>
        </div>

        {/* 2. Two-Column Analytics Row: Test-Series-Wise Enrollments + 14-Day Traffic Chart */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Test-Series-Wise Breakdown */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#0B1B3D] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#E60000]" />
                Test Series-Wise Enrollments
              </h3>
              <span className="text-[11px] font-bold text-slate-500">
                {data?.seriesBreakdown.length || 0} Active Series
              </span>
            </div>

            {!data?.seriesBreakdown.length ? (
              <div className="text-xs font-semibold text-slate-500 py-8 text-center bg-white rounded-xl border border-dashed border-slate-300">
                No paid enrollments recorded in Supabase yet. Once a student pays via Razorpay, it appears here instantly.
              </div>
            ) : (
              <div className="space-y-2.5">
                {seriesExp.visibleItems.map((item) => {
                  const pct = Math.max(8, Math.round((item.count / maxSeriesCount) * 100));
                  return (
                    <div key={item.itemId} className="bg-white rounded-xl border border-slate-200 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-[#0B1B3D] truncate">
                          {item.title}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-xs">
                          <span className="bg-[#0B1B3D] text-white font-extrabold px-2 py-0.5 rounded-md">
                            {item.count} Students
                          </span>
                          <span className="font-black text-emerald-700">
                            ₹{item.revenueInr.toLocaleString("en-IN")}
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#FF9933] to-[#E60000]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <AdminListToggleBar totalCount={seriesExp.totalCount} initialCount={4} expanded={seriesExp.expanded} onToggle={seriesExp.toggle} label="series" />
              </div>
            )}
          </div>

          {/* 14-Day Daily Visitors & Time Spent Chart */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#0B1B3D] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#14347A]" />
                Last 14 Days — Daily Visitors &amp; Avg Stay
              </h3>
              <span className="text-[11px] font-bold text-slate-500">IST Dates</span>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="grid grid-cols-14 gap-1.5 items-end h-40 pt-4" style={{ gridTemplateColumns: "repeat(14, minmax(0, 1fr))" }}>
                {(data?.dailyTrend || []).map((d) => {
                  const hPct = d.visits > 0 ? Math.max(10, Math.round((d.visits / maxTrendVisits) * 100)) : 4;
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}: ${d.visits} visits, ${d.uniqueVisitors} unique, Avg Stay ${fmtDuration(d.avgSeconds)}`}
                      className="flex flex-col items-center justify-end h-full group"
                    >
                      <span className="text-[9px] font-extrabold text-[#0B1B3D] mb-1">
                        {d.visits > 0 ? d.visits : ""}
                      </span>
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          d.visits > 0
                            ? "bg-gradient-to-t from-[#0B1B3D] to-[#14347A] group-hover:from-[#E60000] group-hover:to-[#FF9933]"
                            : "bg-slate-100"
                        }`}
                        style={{ height: `${hPct}%` }}
                      />
                      <span className="text-[8.5px] font-bold text-slate-500 mt-1">
                        {d.date.slice(8)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] font-semibold text-slate-500">
                <span>Hover any bar for exact Unique Visitors &amp; Avg Time Spent</span>
                <span>Day of Month</span>
              </div>
            </div>

            {/* Top Visited Pages Mini Table */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 text-[11px] font-extrabold text-[#0B1B3D] flex items-center justify-between">
                <span>Most Visited Pages</span>
                <span>Visits &bull; Avg Stay</span>
              </div>
              <div className="divide-y divide-slate-100">
                {!data?.topPages.length ? (
                  <div className="p-3 text-xs text-slate-500 text-center">
                    Traffic will appear live here as visitors open pages.
                  </div>
                ) : (
                  pagesExp.visibleItems.map((p) => (
                    <div key={p.path} className="px-3 py-2 flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-[#0B1B3D] truncate">{friendlyPageName(p.path)}</span>
                      <span className="font-extrabold text-slate-600 shrink-0">
                        {p.visits} &bull; <span className="text-indigo-700">{fmtDuration(p.avgSeconds)}</span>
                      </span>
                    </div>
                  ))
                )}
              </div>
              {pagesExp.hasMore && (
                <div className="px-3 pb-3">
                  <AdminListToggleBar totalCount={pagesExp.totalCount} initialCount={4} expanded={pagesExp.expanded} onToggle={pagesExp.toggle} label="pages" />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Complete Enrolled Students Table (Searchable + Filterable + CSV Export) */}
        <div className="rounded-2xl border border-slate-200 overflow-hidden">
          <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <h3 className="text-sm font-extrabold text-[#0B1B3D]">
              Enrolled Students List ({filteredEnrollments.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={seriesFilter}
                onChange={(e) => setSeriesFilter(e.target.value)}
                className="text-xs font-bold bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-[#0B1B3D]"
              >
                <option value="ALL">All Test Series</option>
                {(data?.seriesBreakdown || []).map((sb) => (
                  <option key={sb.itemId} value={sb.itemId}>
                    {sb.title} ({sb.count})
                  </option>
                ))}
              </select>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search student / payment ID..."
                  className="text-xs font-semibold bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 w-52 text-[#0B1B3D]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0B1B3D] text-white">
                  <th className="px-3.5 py-2.5 font-extrabold">Date &amp; Time (IST)</th>
                  <th className="px-3.5 py-2.5 font-extrabold">Student</th>
                  <th className="px-3.5 py-2.5 font-extrabold">Test Series / Item</th>
                  <th className="px-3.5 py-2.5 font-extrabold">Amount</th>
                  <th className="px-3.5 py-2.5 font-extrabold">Payment / UTR ID</th>
                  <th className="px-3.5 py-2.5 font-extrabold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {filteredEnrollments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-semibold">
                      No matching enrollment records found yet.
                    </td>
                  </tr>
                ) : (
                  enrollExp.visibleItems.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-semibold text-slate-600">
                        {fmtIstDateTime(e.createdAt)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="font-extrabold text-[#0B1B3D]">{e.studentName}</div>
                        <div className="text-[11px] text-slate-500">{e.studentContact}</div>
                      </td>
                      <td className="px-3.5 py-2.5 font-bold text-[#0B1B3D]">{e.itemTitle}</td>
                      <td className="px-3.5 py-2.5 font-black text-[#E60000] whitespace-nowrap">
                        ₹{e.amountInr}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {e.utrNumber}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`text-[10.5px] font-extrabold px-2 py-0.5 rounded-full ${
                            e.isApproved
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {e.isApproved ? "✓ Enrolled" : "Pending"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {enrollExp.hasMore && (
            <div className="px-4 pb-3 bg-white border-t border-slate-100">
              <AdminListToggleBar totalCount={enrollExp.totalCount} initialCount={4} expanded={enrollExp.expanded} onToggle={enrollExp.toggle} label="enrollments" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
