"use client";

import React, { useEffect, useState } from "react";
import { Database, Trash2, RefreshCw, ShieldCheck, AlertTriangle, CheckSquare, Square } from "lucide-react";
import { getFreshAdminAccessToken } from "@/lib/adminTokenHelper";

interface CleanupCategoryStat {
  id: string;
  title: string;
  subtitle: string;
  rowCount: number;
  approxKb: number;
  safety: "safe" | "caution";
}

function formatSize(kb: number): string {
  if (kb >= 1024) return `${(kb / 1024).toFixed(2)} MB`;
  return `${kb.toFixed(1)} KB`;
}

export default function AdminSupabaseCleaner() {
  const [categories, setCategories] = useState<CleanupCategoryStat[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [totalKb, setTotalKb] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [msg, setMsg] = useState("");
  const [scannedOnce, setScannedOnce] = useState(false);

  const scanSupabase = async () => {
    setLoading(true);
    setMsg("");
    try {
      const token = await getFreshAdminAccessToken();
      if (!token) {
        setMsg("Admin session expired. Please refresh and login again.");
        return;
      }
      const res = await fetch(`/api/admin/supabase-cleanup?_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg(d?.error || "Could not scan Supabase storage.");
        return;
      }
      setCategories(Array.isArray(d.categories) ? d.categories : []);
      setTotalRows(Number(d.totalRows) || 0);
      setTotalKb(Number(d.totalKb) || 0);
      setScannedOnce(true);
    } catch (e: any) {
      setMsg(e?.message || "Network error during scan");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    scanSupabase();
  }, []);

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllNonEmpty = () => {
    const nonEmpty = categories.filter((c) => c.rowCount > 0 || c.approxKb > 0).map((c) => c.id);
    setSelectedIds(nonEmpty.length > 0 ? nonEmpty : categories.map((c) => c.id));
  };

  const deselectAll = () => setSelectedIds([]);

  const runCleanup = async (mode: "selected" | "all") => {
    if (mode === "selected" && selectedIds.length === 0) {
      setMsg("Please tick at least one data category first (कम से कम एक डेटा चुनें)।");
      return;
    }

    const confirmText =
      mode === "all"
        ? `Are you sure you want to CLEAR ALL ${categories.length} cleanable Supabase log/cache categories?\n\n(Your Test Series, Batches, Cover Slides, Coupons, Direct Free Grants, and Student Accounts remain 100% SAFE.)`
        : `Clear ${selectedIds.length} selected Supabase data categor${selectedIds.length === 1 ? "y" : "ies"} permanently?\n\n(Core Test Series, Batches, and Student Accounts are never touched.)`;

    if (!window.confirm(confirmText)) return;

    setCleaning(true);
    setMsg("");
    try {
      const token = await getFreshAdminAccessToken();
      if (!token) {
        setMsg("Admin session expired. Please refresh and sign in again.");
        return;
      }
      const res = await fetch("/api/admin/supabase-cleanup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode,
          categoryIds: mode === "selected" ? selectedIds : undefined,
        }),
      });
      const d = await res.json();
      if (Array.isArray(d?.categories)) {
        setCategories(d.categories);
        setTotalRows(Number(d.totalRows) || 0);
        setTotalKb(Number(d.totalKb) || 0);
      }
      setSelectedIds([]);
      if (!res.ok) {
        setMsg(d?.error || "Cleanup encountered an error.");
        return;
      }
      const clearedCount = Array.isArray(d?.cleared) ? d.cleared.length : 0;
      const errCount = Array.isArray(d?.errors) ? d.errors.length : 0;
      setMsg(
        errCount > 0
          ? `Cleared ${clearedCount} category(ies), ${errCount} skipped/error.`
          : `✓ Successfully cleared ${clearedCount} Supabase data category(ies)! Load reduced.`
      );
    } catch (e: any) {
      setMsg(e?.message || "Network error during cleanup");
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="mt-6 bg-white rounded-2xl border-2 border-red-200 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="bg-red-50 text-[#E60000] text-[10px] font-extrabold px-2.5 py-0.5 rounded uppercase">
            Super Admin Storage Control
          </span>
          <h2 className="text-base sm:text-lg font-extrabold text-[#0B1B3D] mt-1.5 flex items-center gap-2">
            <Database className="w-5 h-5 text-[#E60000]" /> Supabase Load &amp; Data Cleaner (Clear Selected / Clear All)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Supabase पर लोड बढ़ाने वाले पुराने UPI लॉग्स, ऑडिट लॉग्स, एनालिटिक्स, लीडरबोर्ड और कैश डेटा को एक क्लिक में साफ करें।
          </p>
        </div>

        <div className="flex items-center gap-2">
          {scannedOnce && (
            <div className="bg-slate-100 border border-slate-200 rounded-xl px-3 py-1.5 text-right">
              <div className="text-[10px] font-bold text-slate-500 uppercase">Cleanable Load</div>
              <div className="text-xs font-extrabold text-[#0B1B3D]">
                {totalRows.toLocaleString("en-IN")} rows • {formatSize(totalKb)}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={scanSupabase}
            disabled={loading || cleaning}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-extrabold text-[#0B1B3D] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Scanning..." : "Refresh Scan"}
          </button>
        </div>
      </div>

      <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-[11px] font-bold text-emerald-900 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" />
        <span>
          Protected Forever: Active Test Series, Batches, Cover Slides, Coupons, Direct Free Access Grants, and Student Accounts are NEVER deleted by this cleaner.
        </span>
      </div>

      {msg && (
        <div className="bg-blue-50 border border-blue-200 text-[#0B1B3D] text-xs font-bold px-4 py-2.5 rounded-xl">
          {msg}
        </div>
      )}

      {/* Action Bar: Select All / Deselect / Clear Selected / Clear All */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={selectAllNonEmpty}
            disabled={cleaning || categories.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800"
          >
            <CheckSquare className="w-3.5 h-3.5 text-indigo-700" /> Select All Data
          </button>
          <button
            type="button"
            onClick={deselectAll}
            disabled={cleaning || selectedIds.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-600 disabled:opacity-40"
          >
            <Square className="w-3.5 h-3.5" /> Unselect All
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => runCleanup("selected")}
            disabled={cleaning || selectedIds.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-[#13295A] disabled:opacity-40 text-white text-xs font-extrabold transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {cleaning ? "Clearing..." : `Clear Selected Data (${selectedIds.length})`}
          </button>

          <button
            type="button"
            onClick={() => runCleanup("all")}
            disabled={cleaning || categories.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#E60000] hover:bg-red-700 disabled:opacity-40 text-white text-xs font-extrabold transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {cleaning ? "Clearing..." : "Clear All Data"}
          </button>
        </div>
      </div>

      {/* Category Grid */}
      {loading && categories.length === 0 ? (
        <div className="text-xs font-bold text-slate-500 py-6 text-center">
          Scanning Supabase tables &amp; storage load...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {categories.map((cat) => {
            const checked = selectedIds.includes(cat.id);
            const hasData = cat.rowCount > 0 || cat.approxKb > 0;
            return (
              <label
                key={cat.id}
                className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition ${
                  checked
                    ? "bg-red-50/70 border-red-400"
                    : hasData
                    ? "bg-slate-50 border-slate-200 hover:bg-slate-100"
                    : "bg-white border-slate-200 opacity-65 hover:opacity-100"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleId(cat.id)}
                  className="mt-0.5 rounded border-red-400"
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-extrabold text-[#0B1B3D] leading-snug">
                      {cat.title}
                    </span>
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                        hasData ? "bg-red-100 text-red-800" : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {cat.rowCount} rows • {formatSize(cat.approxKb)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">{cat.subtitle}</p>
                  {cat.safety === "caution" ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800">
                      <AlertTriangle className="w-3 h-3" /> Optional / Caution
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                      <ShieldCheck className="w-3 h-3" /> 100% Safe to Clear
                    </span>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
