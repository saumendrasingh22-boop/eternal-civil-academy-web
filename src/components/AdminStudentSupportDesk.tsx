"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  KeyRound,
  Unlock,
  Users,
  Loader2,
  CheckCircle2,
  RefreshCw,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

interface StudentRecord {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  loginMethod?: string;
  createdAt?: string;
  lastSignInAt?: string;
  isPaid?: boolean;
  orders: Array<{
    id?: string;
    itemId?: string;
    itemTitle?: string;
    itemType?: string;
    priceInr?: number;
    submittedAt?: string;
  }>;
}

interface DirectoryStats {
  total: number;
  paid: number;
  free: number;
  today: number;
}

const PAGE_SIZE = 25;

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

function formatDateShort(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function csvEscape(val: unknown): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default function AdminStudentSupportDesk() {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [stats, setStats] = useState<DirectoryStats>({ total: 0, paid: 0, free: 0, today: 0 });
  const [listLoading, setListLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  const [filterMode, setFilterMode] = useState<"all" | "free" | "paid">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [unlockItemId, setUnlockItemId] = useState("");
  const [unlockItemTitle, setUnlockItemTitle] = useState("");
  const [unlockItemType, setUnlockItemType] = useState<"test_series" | "batch">("test_series");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadDirectory = useCallback(async () => {
    setListLoading(true);
    setMsg(null);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "admin_list_students" }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg({ type: "err", text: d?.error || "Could not load student directory." });
        return;
      }
      setStudents(Array.isArray(d.students) ? d.students : []);
      if (d.stats) {
        setStats(d.stats);
      }
      setHasLoaded(true);
      setPage(1);
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Failed to load students." });
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((st) => {
      const isPaid = Boolean(st.isPaid || (st.orders && st.orders.length > 0));
      if (filterMode === "paid" && !isPaid) return false;
      if (filterMode === "free" && isPaid) return false;
      if (!q) return true;
      return (
        (st.fullName || "").toLowerCase().includes(q) ||
        (st.phone || "").toLowerCase().includes(q) ||
        (st.email || "").toLowerCase().includes(q)
      );
    });
  }, [students, filterMode, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [filteredStudents, safePage]);

  useEffect(() => {
    setPage(1);
  }, [filterMode, searchQuery]);

  const handleExportCsv = () => {
    if (!filteredStudents.length) return;
    const headers = ["Name", "Mobile", "Email", "Status", "Courses Count", "Login Method", "Joined Date"];
    const rows = filteredStudents.map((st) => {
      const ordersCount = (st.orders || []).length;
      return [
        csvEscape(st.fullName || "Student"),
        csvEscape(st.phone || ""),
        csvEscape(st.email || ""),
        csvEscape(ordersCount > 0 ? "Paid" : "Free"),
        csvEscape(ordersCount),
        csvEscape(st.loginMethod || "Mobile + PIN"),
        csvEscape(formatDateShort(st.createdAt)),
      ].join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `eca-students-${filterMode}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleResetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent?.userId || !/^\d{4}$/.test(newPin)) {
      setMsg({ type: "err", text: "Enter a valid 4-digit PIN." });
      return;
    }
    setActionBusy(true);
    setMsg(null);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "admin_reset_pin", userId: selectedStudent.userId, newPin }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg({ type: "err", text: d?.error || "PIN reset failed." });
        return;
      }
      setMsg({ type: "ok", text: `4-Digit PIN updated to ${newPin} for ${selectedStudent.fullName}.` });
      setNewPin("");
    } finally {
      setActionBusy(false);
    }
  };

  const handleManualUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent?.userId || !unlockItemId.trim()) return;
    setActionBusy(true);
    setMsg(null);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "admin_manual_unlock",
          userId: selectedStudent.userId,
          itemId: unlockItemId.trim(),
          itemTitle: unlockItemTitle.trim() || unlockItemId.trim(),
          itemType: unlockItemType,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg({ type: "err", text: d?.error || "Manual unlock failed." });
        return;
      }
      const nextOrders = Array.isArray(d.orders) ? d.orders : selectedStudent.orders;
      const wasFree = (selectedStudent.orders || []).length === 0;
      const updatedRecord: StudentRecord = {
        ...selectedStudent,
        orders: nextOrders,
        isPaid: nextOrders.length > 0,
      };
      setSelectedStudent(updatedRecord);
      setStudents((prev) =>
        prev.map((item) => (item.userId === selectedStudent.userId ? updatedRecord : item))
      );
      if (wasFree && nextOrders.length > 0) {
        setStats((prev) => ({
          ...prev,
          paid: prev.paid + 1,
          free: Math.max(0, prev.free - 1),
        }));
      }
      setMsg({ type: "ok", text: `Course unlocked for ${selectedStudent.fullName}.` });
      setUnlockItemId("");
      setUnlockItemTitle("");
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#14347A] shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1B3D] leading-tight">
              Registered Students &amp; Support Desk
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All logged-in student profiles (Free &amp; Paid), 4-digit PIN reset, and 1-click course unlock.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDirectory()}
            disabled={listLoading}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${listLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!filteredStudents.length}
            className="px-3 py-2 rounded-xl bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 4 Crisp Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Total Profiles
          </div>
          <div className="text-2xl font-black text-[#0B1B3D] mt-1">
            {listLoading && !hasLoaded ? "—" : stats.total}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
            Paid Students
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1">
            {listLoading && !hasLoaded ? "—" : stats.paid}
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-amber-800">
            Free Profiles
          </div>
          <div className="text-2xl font-black text-amber-900 mt-1">
            {listLoading && !hasLoaded ? "—" : stats.free}
          </div>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wide text-[#14347A]">
            Joined (Last 24h)
          </div>
          <div className="text-2xl font-black text-[#14347A] mt-1">
            {listLoading && !hasLoaded ? "—" : stats.today}
          </div>
        </div>
      </div>

      {/* Status Message */}
      {msg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
              : "bg-red-50 border border-red-200 text-[#E60000]"
          }`}
        >
          <div className="flex items-center gap-2">
            {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : null}
            <span>{msg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setMsg(null)}
            className="opacity-60 hover:opacity-100 p-0.5"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Focused Selected Student Support Panel (Only visible when Manage is clicked) */}
      {selectedStudent && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-blue-100 pb-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-extrabold text-[#0B1B3D]">
                  {selectedStudent.fullName}
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    (selectedStudent.orders || []).length > 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {(selectedStudent.orders || []).length > 0
                    ? `Paid (${selectedStudent.orders.length})`
                    : "Free Profile"}
                </span>
              </div>
              <div className="text-xs text-slate-600 mt-1">
                Mobile: <strong>{selectedStudent.phone || "Not set"}</strong> • Email:{" "}
                <strong>{selectedStudent.email || "—"}</strong>
              </div>
              {(selectedStudent.orders || []).length > 0 && (
                <div className="text-[11px] text-emerald-800 font-semibold mt-1">
                  Unlocked:{" "}
                  {selectedStudent.orders
                    .map((o) => o.itemTitle || o.itemId)
                    .filter(Boolean)
                    .join(", ")}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedStudent(null)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <form
              onSubmit={handleResetPin}
              className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5"
            >
              <div className="text-xs font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#E60000]" />
                <span>Set New 4-Digit PIN</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="4-Digit PIN"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-black tracking-widest text-slate-900"
                />
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs font-extrabold disabled:opacity-50"
                >
                  Update PIN
                </button>
              </div>
            </form>

            <form
              onSubmit={handleManualUnlock}
              className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5"
            >
              <div className="text-xs font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
                <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                <span>1-Click Manual Course Unlock</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={unlockItemId}
                  onChange={(e) => setUnlockItemId(e.target.value)}
                  placeholder="Program/Batch ID"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900"
                />
                <select
                  value={unlockItemType}
                  onChange={(e) => setUnlockItemType(e.target.value as "test_series" | "batch")}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white"
                >
                  <option value="test_series">Test Series</option>
                  <option value="batch">Batch</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={unlockItemTitle}
                  onChange={(e) => setUnlockItemTitle(e.target.value)}
                  placeholder="Display Title (optional)"
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900"
                />
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50"
                >
                  Unlock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unified Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
          {(
            [
              { key: "all", label: `All (${stats.total})` },
              { key: "free", label: `Free (${stats.free})` },
              { key: "paid", label: `Paid (${stats.paid})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterMode(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                filterMode === tab.key
                  ? "bg-white text-[#0B1B3D] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Name, Mobile, or Email..."
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#14347A]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Clean 5-Column Directory Table */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="py-2.5 px-3.5">Student</th>
                <th className="py-2.5 px-3.5">Mobile</th>
                <th className="py-2.5 px-3.5">Status</th>
                <th className="py-2.5 px-3.5">Joined</th>
                <th className="py-2.5 px-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {listLoading && !hasLoaded ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2 font-semibold">
                      <Loader2 className="w-4 h-4 animate-spin text-[#14347A]" />
                      <span>Loading registered students...</span>
                    </div>
                  </td>
                </tr>
              ) : pageItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500 font-medium">
                    No students match this filter.
                  </td>
                </tr>
              ) : (
                pageItems.map((st) => {
                  const paidCount = (st.orders || []).length;
                  const isSelected = selectedStudent?.userId === st.userId;
                  return (
                    <tr
                      key={st.userId}
                      className={`transition ${
                        isSelected ? "bg-blue-50/60" : "hover:bg-slate-50/70"
                      }`}
                    >
                      <td className="py-2.5 px-3.5">
                        <div className="font-bold text-[#0B1B3D] leading-snug">
                          {st.fullName || "Student"}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                          {st.email || "—"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{st.phone || "—"}</div>
                        <div className="text-[10px] text-slate-400 font-medium">
                          {st.loginMethod || "Mobile + PIN"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        {paidCount > 0 ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                            Paid ({paidCount})
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                            Free
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap text-slate-600 font-medium">
                        {formatDateShort(st.createdAt)}
                      </td>
                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStudent(st);
                            setMsg(null);
                          }}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                            isSelected
                              ? "bg-[#14347A] text-white"
                              : "border border-slate-200 bg-white hover:bg-slate-100 text-[#0B1B3D]"
                          }`}
                        >
                          {isSelected ? "Selected" : "Manage"}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Clean Pagination Footer */}
        {filteredStudents.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
            <span className="font-medium">
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredStudents.length)} of{" "}
              <strong className="text-slate-900">{filteredStudents.length}</strong> students
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 font-bold disabled:opacity-40 inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 font-bold text-slate-700">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 font-bold disabled:opacity-40 inline-flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
