"use client";

import React, { useEffect, useState } from "react";
import {
  Tag,
  Plus,
  Trash2,
  CheckCircle2,
  PauseCircle,
  ArrowLeft,
  UserCheck,
  GraduationCap,
  FileText,
  Mail,
  Phone,
  User,
} from "lucide-react";
import { getFreshAdminAccessToken } from "@/lib/adminTokenHelper";
import AdminListToggleBar, { useExpandableList } from "@/components/AdminListToggleBar";
import type { CouponCode, CouponDiscountType, CouponScopeType } from "@/lib/couponsHelper";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";
import { loadBatches, type BatchItem } from "@/lib/batchesStore";

interface DirectFreeGrant {
  id: string;
  email: string;
  phone: string;
  rawPhone: string;
  studentName: string;
  itemId: string;
  itemType: "test_series" | "batch";
  itemTitle: string;
  paymentRef: string;
  note?: string;
  grantedAt: string;
  grantedBy: string;
  isActive: boolean;
}

interface AdminCouponManagerProps {
  programs: TestSeriesProgram[];
  onBack: () => void;
}

export default function AdminCouponManager({ programs, onBack }: AdminCouponManagerProps) {
  const [coupons, setCoupons] = useState<CouponCode[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [grants, setGrants] = useState<DirectFreeGrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Coupon Form State
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("percent");
  const [discountValue, setDiscountValue] = useState<number>(100);
  const [scopeType, setScopeType] = useState<CouponScopeType>("specific");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [maxUses, setMaxUses] = useState<number>(0);
  const [expiresAt, setExpiresAt] = useState<string>("");

  // Direct Free Access Grant State
  const [grantEmail, setGrantEmail] = useState("");
  const [grantPhone, setGrantPhone] = useState("");
  const [grantName, setGrantName] = useState("");
  const [grantSelectedKeys, setGrantSelectedKeys] = useState<string[]>([]); // "test_series:<id>" or "batch:<id>"
  const [grantBusy, setGrantBusy] = useState(false);
  const [grantMsg, setGrantMsg] = useState("");

  const loadAll = async () => {
    setLoading(true);
    try {
      const token = await getFreshAdminAccessToken();
      if (!token) {
        setMsg("Admin session expired. Please refresh and login again.");
        setBatches(loadBatches());
        return;
      }
      const headers = { Authorization: `Bearer ${token}` };
      const [cpnRes, batchRes, grantRes] = await Promise.all([
        fetch(`/api/coupons?_t=${Date.now()}`, { headers, cache: "no-store" }),
        fetch(`/api/batches?admin=1&_t=${Date.now()}`, { headers, cache: "no-store" }),
        fetch(`/api/admin/direct-access?_t=${Date.now()}`, { headers, cache: "no-store" }),
      ]);

      const cpnData = await cpnRes.json().catch(() => ({}));
      if (Array.isArray(cpnData?.coupons)) setCoupons(cpnData.coupons);

      const batchData = await batchRes.json().catch(() => ({}));
      if (Array.isArray(batchData?.batches)) {
        setBatches(batchData.batches);
      } else {
        setBatches(loadBatches());
      }

      const grantData = await grantRes.json().catch(() => ({}));
      if (Array.isArray(grantData?.grants)) setGrants(grantData.grants);
    } catch {
      setBatches(loadBatches());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleItemId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleGrantKey = (key: string) => {
    setGrantSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    if (scopeType === "specific" && selectedIds.length === 0) {
      setMsg("Please tick at least one Test Series or Batch below (or switch to All Paid Content).");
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

  const handleGrantDirectAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setGrantMsg("");
    const cleanEmail = grantEmail.trim().toLowerCase();
    const cleanPhone = grantPhone.trim();
    if (!cleanEmail && !cleanPhone) {
      setGrantMsg("Please enter Student Email ID or Mobile Number (या दोनों)।");
      return;
    }
    if (grantSelectedKeys.length === 0) {
      setGrantMsg("Please tick at least one Test Series or Batch to grant free access.");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setGrantMsg("Admin session expired. Please refresh and login again.");
      return;
    }

    const items = grantSelectedKeys
      .map((key) => {
        const [itemType, ...rest] = key.split(":");
        const itemId = rest.join(":");
        if (itemType === "batch") {
          const b = batches.find((x) => x.id === itemId);
          return {
            itemId,
            itemType: "batch" as const,
            itemTitle: b?.title || itemId,
          };
        }
        const p = programs.find((x) => x.id === itemId);
        return {
          itemId,
          itemType: "test_series" as const,
          itemTitle: p?.titleEn || p?.titleHi || p?.slug || itemId,
        };
      })
      .filter((x) => x.itemId);

    setGrantBusy(true);
    try {
      const res = await fetch("/api/admin/direct-access", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "grant",
          email: cleanEmail,
          phone: cleanPhone,
          studentName: grantName.trim(),
          items,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setGrantMsg(d?.error || "Could not grant free access.");
        return;
      }
      if (Array.isArray(d.grants)) setGrants(d.grants);
      setGrantEmail("");
      setGrantPhone("");
      setGrantName("");
      setGrantSelectedKeys([]);
      setGrantMsg(
        `✓ Free access granted for ${d.grantedCount} item(s)! ${
          d.matchedExistingAccount
            ? "Existing student account immediately unlocked."
            : "Student will unlock automatically as soon as they login with this Email / Mobile."
        }`
      );
    } catch (err: any) {
      setGrantMsg(err?.message || "Network error");
    } finally {
      setGrantBusy(false);
    }
  };

  const handleRevokeGrant = async (g: DirectFreeGrant) => {
    if (
      !window.confirm(
        `Revoke free access of "${g.itemTitle}" for ${g.email || g.rawPhone || g.phone}?`
      )
    ) {
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) return;
    const res = await fetch("/api/admin/direct-access", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "revoke", id: g.id }),
    });
    const d = await res.json();
    if (d?.ok && Array.isArray(d.grants)) {
      setGrants(d.grants);
      setGrantMsg(`Revoked free access for "${g.itemTitle}".`);
    }
  };

  const couponsExp = useExpandableList(coupons, 4);
  const grantsExp = useExpandableList(grants, 6);

  const itemNameById = new Map<string, string>();
  programs.forEach((p) => itemNameById.set(p.id, p.titleEn || p.titleHi || p.slug));
  batches.forEach((b) => itemNameById.set(b.id, `[Batch] ${b.title}`));

  return (
    <div className="space-y-6">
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
            <Tag className="w-5 h-5 text-[#E60000]" /> Coupon Codes & Direct Free Access Manager
          </h2>
          <p className="text-xs text-slate-500">
            Create 100% Free or Discount coupons for Test Series &amp; Batches, or directly grant free access using student Email ID &amp; Mobile Number.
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
              placeholder="e.g., BPSC100 or BATCH50"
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

        {/* Strict Scope Selection: Test Series + Batches */}
        <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-3">
          <div className="text-xs font-extrabold text-[#0B1B3D]">
            Where should this Coupon Code work? (कूपन किस-किस टेस्ट सीरीज / बैच पर लागू हो?)
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-slate-800">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="couponScope"
                checked={scopeType === "specific"}
                onChange={() => setScopeType("specific")}
              />
              Selected Test Series &amp; Batches Only (सिर्फ चुने हुए टेस्ट सीरीज / बैच पर)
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
            <div className="space-y-3 pt-1">
              {/* Test Series checkboxes */}
              <div>
                <div className="text-[11px] font-extrabold text-indigo-900 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" /> Test Series ({programs.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                            onChange={() => toggleItemId(p.id)}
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
              </div>

              {/* Batches checkboxes */}
              <div>
                <div className="text-[11px] font-extrabold text-sky-900 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5" /> Batches ({batches.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {batches.length === 0 ? (
                    <div className="text-xs text-slate-500">No Batches created yet.</div>
                  ) : (
                    batches.map((b) => {
                      const checked = selectedIds.includes(b.id);
                      return (
                        <label
                          key={b.id}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                            checked
                              ? "bg-sky-50 border-sky-400 text-sky-950"
                              : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleItemId(b.id)}
                            className="rounded border-sky-400"
                          />
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 shrink-0">
                            Batch
                          </span>
                          <span className="truncate flex-1">{b.title}</span>
                          <span className="text-[10px] font-extrabold text-slate-500 shrink-0">
                            {b.priceInr > 0 ? `₹${b.priceInr}` : "Free"}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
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
                        <span className="text-indigo-800">All Paid Content (Test Series + Batches)</span>
                      ) : (
                        <span className="text-indigo-800">
                          {c.applicableItemIds
                            .map((id) => itemNameById.get(id) || id)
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
            <AdminListToggleBar
              totalCount={couponsExp.totalCount}
              initialCount={couponsExp.initialCount}
              expanded={couponsExp.expanded}
              onToggle={couponsExp.toggle}
              label="coupons"
            />
          </div>
        )}
      </div>

      {/* NEW SECTION: Direct Free Access Grant by Email & Mobile Number */}
      <div className="border-t-2 border-slate-200 pt-6 space-y-4">
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-extrabold text-[#0B1B3D] flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-emerald-600" /> Direct Free Access Grant (Email &amp; Mobile से सीधे फ्री एक्सेस दें)
          </h3>
          <p className="text-xs text-slate-600">
            किसी भी स्टूडेंट की Email ID और Mobile Number डालकर सीधे किसी भी Test Series या Batch में 100% फ्री एक्सेस दे दें। स्टूडेंट के लॉगिन करते ही (या पहले से लॉगिन होने पर तुरंत) एक्सेस और बैच का प्राइवेट Telegram लिंक अनलॉक हो जाएगा।
          </p>
        </div>

        {grantMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold px-4 py-2.5 rounded-xl">
            {grantMsg}
          </div>
        )}

        <form
          onSubmit={handleGrantDirectAccess}
          className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="flex items-center gap-1 text-[11px] font-extrabold text-slate-700 mb-1">
                <Mail className="w-3.5 h-3.5 text-emerald-700" /> Student Email ID *
              </label>
              <input
                type="email"
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="student@gmail.com"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0B1B3D]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[11px] font-extrabold text-slate-700 mb-1">
                <Phone className="w-3.5 h-3.5 text-emerald-700" /> Mobile Number *
              </label>
              <input
                type="tel"
                value={grantPhone}
                onChange={(e) => setGrantPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0B1B3D]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[11px] font-extrabold text-slate-700 mb-1">
                <User className="w-3.5 h-3.5 text-slate-500" /> Student Name (Optional)
              </label>
              <input
                type="text"
                value={grantName}
                onChange={(e) => setGrantName(e.target.value)}
                placeholder="e.g. Rahul Kumar"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0B1B3D]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-white p-3.5 space-y-3">
            <div className="text-xs font-extrabold text-[#0B1B3D]">
              Select Test Series and/or Batches to Unlock Free (जिनमें फ्री एक्सेस देना है उन्हें टिक करें)
            </div>

            {/* Test Series checkboxes for Direct Grant */}
            <div>
              <div className="text-[11px] font-extrabold text-indigo-900 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" /> Test Series ({programs.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {programs.length === 0 ? (
                  <div className="text-xs text-slate-500">No Test Series uploaded yet.</div>
                ) : (
                  programs.map((p) => {
                    const key = `test_series:${p.id}`;
                    const checked = grantSelectedKeys.includes(key);
                    return (
                      <label
                        key={key}
                        className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          checked
                            ? "bg-emerald-50 border-emerald-400 text-emerald-950"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleGrantKey(key)}
                          className="rounded border-emerald-500"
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
            </div>

            {/* Batches checkboxes for Direct Grant */}
            <div>
              <div className="text-[11px] font-extrabold text-sky-900 uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5" /> Batches ({batches.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {batches.length === 0 ? (
                  <div className="text-xs text-slate-500">No Batches created yet.</div>
                ) : (
                  batches.map((b) => {
                    const key = `batch:${b.id}`;
                    const checked = grantSelectedKeys.includes(key);
                    return (
                      <label
                        key={key}
                        className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          checked
                            ? "bg-emerald-50 border-emerald-400 text-emerald-950"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleGrantKey(key)}
                          className="rounded border-emerald-500"
                        />
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 shrink-0">
                          Batch
                        </span>
                        <span className="truncate flex-1">{b.title}</span>
                        <span className="text-[10px] font-extrabold text-slate-500 shrink-0">
                          {b.priceInr > 0 ? `₹${b.priceInr}` : "Free"}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={grantBusy}
            className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl shadow-xs transition"
          >
            <UserCheck className="w-4 h-4" />{" "}
            {grantBusy ? "Granting Access..." : "Grant Free Access Now"}
          </button>
        </form>

        {/* Granted Free Accesses History */}
        <div className="space-y-2">
          <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
            Direct Free Access Granted ({grants.length})
          </div>
          {grants.length === 0 ? (
            <div className="text-xs font-semibold text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl p-5 text-center">
              No direct free access granted yet.
            </div>
          ) : (
            <div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {grantsExp.visibleItems.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            g.itemType === "batch"
                              ? "bg-sky-100 text-sky-800"
                              : "bg-indigo-100 text-indigo-800"
                          }`}
                        >
                          {g.itemType === "batch" ? "Batch" : "Test Series"}
                        </span>
                        <span className="text-xs font-extrabold text-[#0B1B3D] truncate">
                          {g.itemTitle}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-700 space-x-2">
                        {g.studentName && <span>{g.studentName}</span>}
                        {g.email && <span className="text-indigo-700">{g.email}</span>}
                        {(g.rawPhone || g.phone) && (
                          <span className="text-emerald-700 font-mono">{g.rawPhone || g.phone}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Granted: {new Date(g.grantedAt).toLocaleString("en-IN")}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeGrant(g)}
                      className="text-red-600 hover:bg-red-50 px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold shrink-0 border border-red-200"
                      title="Revoke Free Access"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
              <AdminListToggleBar
                totalCount={grantsExp.totalCount}
                initialCount={grantsExp.initialCount}
                expanded={grantsExp.expanded}
                onToggle={grantsExp.toggle}
                label="grants"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
