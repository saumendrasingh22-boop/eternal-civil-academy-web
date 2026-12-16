"use client";

import React, { useState } from "react";
import { Search, KeyRound, Unlock, UserCheck, Loader2, CheckCircle2 } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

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

export default function AdminStudentSupportDesk() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [student, setStudent] = useState<any>(null);
  const [newPin, setNewPin] = useState("");
  const [unlockItemId, setUnlockItemId] = useState("");
  const [unlockItemTitle, setUnlockItemTitle] = useState("");
  const [unlockItemType, setUnlockItemType] = useState<"test_series" | "batch">("test_series");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setMsg(null);
    setStudent(null);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "admin_lookup", query: query.trim() }),
      });
      const d = await res.json();
      if (!res.ok || !d?.student) {
        setMsg({ type: "err", text: d?.error || "Student not found." });
        return;
      }
      setStudent(d.student);
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Lookup failed." });
    } finally {
      setLoading(false);
    }
  };

  const handleResetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student?.userId || !/^\d{4}$/.test(newPin)) {
      setMsg({ type: "err", text: "Enter a valid 4-digit PIN." });
      return;
    }
    setLoading(true);
    setMsg(null);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action: "admin_reset_pin", userId: student.userId, newPin }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg({ type: "err", text: d?.error || "PIN reset failed." });
        return;
      }
      setMsg({ type: "ok", text: `4-Digit PIN updated to ${newPin} for ${student.fullName}!` });
      setNewPin("");
    } finally {
      setLoading(false);
    }
  };

  const handleManualUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student?.userId || !unlockItemId.trim()) return;
    setLoading(true);
    setMsg(null);
    try {
      const headers = await getAdminAuthHeaders();
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          action: "admin_manual_unlock",
          userId: student.userId,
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
      setStudent((prev: any) => ({ ...prev, orders: d.orders || prev.orders }));
      setMsg({ type: "ok", text: "Course unlocked permanently in student's cloud account!" });
      setUnlockItemId("");
      setUnlockItemTitle("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#14347A]">
          <UserCheck className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
            Student Support Desk (PIN Reset &amp; Manual Unlock)
          </h2>
          <p className="text-xs text-slate-500">
            Search any student by 10-digit Mobile or Email to reset their 4-digit PIN or unlock courses.
          </p>
        </div>
      </div>

      <form onSubmit={handleLookup} className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter Student Mobile Number or Email..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-900"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs font-extrabold disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          <span>Find Student</span>
        </button>
      </form>

      {msg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 ${
            msg.type === "ok"
              ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
              : "bg-red-50 border border-red-200 text-[#E60000]"
          }`}
        >
          {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : null}
          <span>{msg.text}</span>
        </div>
      )}

      {student && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <div className="text-sm font-extrabold text-[#0B1B3D]">{student.fullName}</div>
              <div className="text-xs text-slate-600">
                Mobile: <strong>{student.phone || "Not set"}</strong> • Email:{" "}
                <strong>{student.email || "—"}</strong>
              </div>
            </div>
            <span className="text-[11px] font-extrabold bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full">
              {(student.orders || []).length} Cloud Orders
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <form onSubmit={handleResetPin} className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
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
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-black tracking-widest"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1B3D] text-white text-xs font-extrabold"
                >
                  Update PIN
                </button>
              </div>
            </form>

            <form onSubmit={handleManualUnlock} className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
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
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                />
                <select
                  value={unlockItemType}
                  onChange={(e) => setUnlockItemType(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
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
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-extrabold"
                >
                  Unlock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
