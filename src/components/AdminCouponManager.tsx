"use client";

import React, { useEffect, useState } from "react";
import { Tag, Plus, Trash2, CheckCircle2, PauseCircle, ArrowLeft } from "lucide-react";
import { getFreshAdminAccessToken } from "@/lib/adminTokenHelper";
import AdminListToggleBar, { useExpandableList } from "@/components/AdminListToggleBar";
import type { CouponCode, CouponDiscountType, CouponScopeType } from "@/lib/couponsHelper";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";

interface AdminCouponManagerProps {
  programs: TestSeriesProgram[];
  onBack: () => void;
}

export default function AdminCouponManager({ programs, onBack }: AdminCouponManagerProps) {
  const [coupons, setCoupons] = useState<CouponCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("percent");
  const [discountValue, setDiscountValue] = useState<number>(100);
  const [scopeType, setScopeType] = useState<CouponScopeType>("specific");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [maxUses, setMaxUses] = useState<number>(0);
  const [expiresAt, setExpiresAt] = useState<string>("");

  const loadCoupons = async () => {
    setLoading(true);
    try {
      const token = await getFreshAdminAccessToken();
      if (!token) {
        setMsg("Admin session expired. Please refresh and login again.");
        return;
      }
      const res = await fetch(`/api/coupons?_t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const d = await res.json();
      if (Array.isArray(d?.coupons)) {
        setCoupons(d.coupons);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoupons();
  }, []);

  const toggleProgramId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    if (scopeType === "specific" && selectedIds.length === 0) {
      setMsg("Please tick at least one Test Series below (or switch to All Paid Content).");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setMsg("Admin session expired. Please refresh and sign in again.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "save_coupon",
          coupon: {
            code: code.trim().toUpperCase(),
            discountType,
            discountValue,
            scopeType,
            applicableItemIds: scopeType === "specific" ? selectedIds : [],
            maxUses,
            expiresAt,
            isActive: true,
          },
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg(d?.error || "Could not save coupon.");
        return;
      }
      setCoupons(Array.isArray(d.coupons) ? d.coupons : coupons);
      setCode("");
      setSelectedIds([]);
      setMsg(`Coupon "${d.coupon?.code}" created & active!`);
    } catch (err: any) {
      setMsg(err?.message || "Network error");
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (id: string) => {
    const token = await getFreshAdminAccessToken();
    if (!token) return;
    const res = await fetch("/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "toggle_coupon", id }),
    });
    const d = await res.json();
    if (d?.ok && Array.isArray(d.coupons)) setCoupons(d.coupons);
  };

  const handleDelete = async (id: string, cCode: string) => {
    if (!window.confirm(`Delete coupon "${cCode}"?`)) return;
    const token = await getFreshAdminAccessToken();
    if (!token) return;
    const res = await fetch("/api/coupons", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "delete_coupon", id }),
    });
    const d = await res.json();
    if (d?.ok && Array.isArray(d.coupons)) setCoupons(d.coupons);
  };

  const couponsExp = useExpandableList(coupons, 4);
  const programNameById = new Map(programs.map((p) => [p.id, p.titleEn || p.titleHi || p.slug]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-600 hover:text-[#0B1B3D]"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to All Test Series
          </button>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1B3D] flex items-center gap-2">
            <Tag className="w-5 h-5 text-[#E60000]" /> Coupon Codes Manager
          </h2>
          <p className="text-xs text-slate-500">
            Create 100% Free or Discount coupons and choose exactly which Test Series each coupon applies to.
          </p>
        </div>
      </div>

      {msg && (
        <div className="bg-blue-50 border border-blue-200 text-[#0B1B3D] text-xs font-bold px-4 py-2.5 rounded-xl">
          {msg}
        </div>
      )}

      {/* Create Coupon Form */}
      <form
        onSubmit={handleCreateCoupon}
        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4"
      >
        <div className="text-sm font-extrabold text-[#0B1B3D]">+ Create New Coupon Code</div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Coupon Code *
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={30}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ""))}
              placeholder="e.g., BPSC100 or SAVE50"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold uppercase text-[#0B1B3D]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              Discount Type
            </label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as CouponDiscountType)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0B1B3D]"
            >
              <option value="percent">Percentage (% OFF — 100% = FREE)</option>
              <option value="flat">Flat Amount (₹ OFF)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
              {discountType === "percent" ? "Discount % (100 = FREE)" : "Flat Discount (₹)"}
            </label>
            <input
              type="number"
              required
              min={1}
              max={discountType === "percent" ? 100 : 100000}
              value={discountValue}
              onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0B1B3D]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Max Uses (0=∞)
              </label>
              <input
                type="number"
                min={0}
                value={maxUses}
                onChange={(e) => setMaxUses(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-[#0B1B3D]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                Expiry (Optional)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-bold text-[#0B1B3D]"
              />
            </div>
          </div>
        </div>

        {/* Strict Scope Selection */}
        <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-3">
          <div className="text-xs font-extrabold text-[#0B1B3D]">
            Where should this Coupon Code work? (कूपन किस-किस पर लागू हो?)
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-800">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="couponScope"
                checked={scopeType === "specific"}
                onChange={() => setScopeType("specific")}
              />
              Selected Test Series Only (सिर्फ चुनी हुई टेस्ट सीरीज पर)
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="couponScope"
                checked={scopeType === "all"}
                onChange={() => setScopeType("all")}
              />
              All Paid Content (पूरी वेबसाइट पर)
            </label>
          </div>

          {scopeType === "specific" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              {programs.length === 0 ? (
                <div className="text-xs text-slate-500">No Test Series uploaded yet.</div>
              ) : (
                programs.map((p) => {
                  const checked = selectedIds.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        checked
                          ? "bg-indigo-50 border-indigo-400 text-indigo-950"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProgramId(p.id)}
                        className="rounded border-indigo-400"
                      />
                      <span className="truncate flex-1">{p.titleEn || p.titleHi}</span>
                      <span className="text-[10px] font-extrabold text-slate-500 shrink-0">
                        ₹{p.priceInr}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl shadow-xs transition"
        >
          <Plus className="w-4 h-4" /> {busy ? "Saving..." : "Create Coupon Code"}
        </button>
      </form>

      {/* Active Coupons List */}
      <div className="space-y-2.5">
        <div className="text-sm font-extrabold text-[#0B1B3D]">
          All Created Coupons ({coupons.length})
        </div>
        {loading ? (
          <div className="text-xs font-bold text-slate-500 py-4">Loading coupons...</div>
        ) : coupons.length === 0 ? (
          <div className="text-xs font-semibold text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center">
            No coupon codes created yet. Create your first coupon above!
          </div>
        ) : (
          <div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {couponsExp.visibleItems.map((c) => (
              <div
                key={c.id}
                className={`rounded-2xl border p-4 bg-white flex flex-col justify-between gap-3 ${
                  c.isActive ? "border-slate-200" : "border-slate-200 opacity-60 bg-slate-50"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 bg-[#0B1B3D] text-amber-300 text-xs font-black tracking-wider px-3 py-1 rounded-lg">
                      <Tag className="w-3.5 h-3.5" /> {c.code}
                    </span>
                    <span
                      className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
                        c.discountType === "percent" && c.discountValue >= 100
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-indigo-100 text-indigo-900"
                      }`}
                    >
                      {c.discountType === "percent"
                        ? c.discountValue >= 100
                          ? "100% FREE"
                          : `${c.discountValue}% OFF`
                        : `₹${c.discountValue} OFF`}
                    </span>
                  </div>

                  <div className="text-[11px] font-bold text-slate-700">
                    Applies to:{" "}
                    {c.scopeType === "all" ? (
                      <span className="text-indigo-800">All Paid Content</span>
                    ) : (
                      <span className="text-indigo-800">
                        {c.applicableItemIds
                          .map((id) => programNameById.get(id) || id)
                          .join(", ")}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
                    <span>
                      Used: <strong>{c.usedCount || 0}</strong> / {c.maxUses > 0 ? c.maxUses : "∞"}
                    </span>
                    {c.expiresAt && <span>Expires: {c.expiresAt}</span>}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleToggle(c.id)}
                    className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1.5 rounded-lg border transition ${
                      c.isActive
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                        : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                    }`}
                  >
                    {c.isActive ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Active (Click to Pause)
                      </>
                    ) : (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" /> Paused (Click to Activate)
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(c.id, c.code)}
                    className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg"
                    title="Delete Coupon"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <AdminListToggleBar totalCount={couponsExp.totalCount} initialCount={4} expanded={couponsExp.expanded} onToggle={couponsExp.toggle} label="coupons" />
          </div>
        )}
      </div>
    </div>
  );
}
