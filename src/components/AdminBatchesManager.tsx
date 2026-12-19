"use client";

import React, { useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Upload,
  Save,
  CheckCircle2,
  Edit3,
  ArrowLeft,
  FolderOpen,
  RefreshCw,
  GraduationCap,
  Pin,
  Image as ImageIcon,
  FileText,
  Video,
  Unlock,
  Lock,
  X,
} from "lucide-react";
import {
  loadBatches,
  saveBatches,
  type BatchItem,
  type BatchModuleItem,
  type BatchPrivateTelegramSlot,
} from "@/lib/batchesStore";
import { getFreshAdminAccessToken } from "@/lib/adminTokenHelper";
import CloudStorageUploadModal from "./CloudStorageUploadModal";
import AdminListToggleBar from "@/components/AdminListToggleBar";

type ViewMode = "list" | "batch_form" | "modules";

const MAX_PRIVATE_TG_SLOTS = 15;

function getTelegramSlots(batch?: Partial<BatchItem>): BatchPrivateTelegramSlot[] {
  const raw = Array.isArray(batch?.privateTelegramChannels)
    ? batch!.privateTelegramChannels!
    : [];
  if (raw.length > 0) {
    return raw.slice(0, MAX_PRIVATE_TG_SLOTS).map((existing, i) => ({
      label: existing?.label ?? (i === 0 ? "Join Private Channel" : ""),
      chatId: existing?.chatId ?? "",
    }));
  }
  const legacyId = String(batch?.privateTelegramChatId || "").trim();
  return [{ label: "Join Private Channel", chatId: legacyId }];
}

function emptyBatch(): BatchItem {
  return {
    id: "",
    slug: "",
    title: "",
    examTag: "UPSC CSE 2027",
    batchType: "Foundation",
    startDate: "Upcoming",
    duration: "12 Months",
    mode: "Online Live + Recorded",
    medium: "Bilingual (English & Hindi)",
    faculty: "Saum Yadav & Team ECA",
    highlights: [
      "Complete Syllabus Coverage (Prelims + Mains)",
      "Bilingual Class Notes PDF (English & Hindi)",
      "Weekly Sectional Tests & Personal Mentorship",
    ],
    description: "",
    coverImage: "",
    isPaid: true,
    priceInr: 1499,
    mrpInr: 2999,
    status: "Admissions Open",
    syllabusPdfUrl: "",
    telegramGroupUrl: "https://t.me/EternalCivilAcademy",
    privateTelegramChatId: "",
    privateTelegramChannels: getTelegramSlots(),
    isPublished: true,
    modules: [],
    uploadedBy: "admin",
    isLocked: false,
    createdAt: "",
  };
}

function emptyModule(nextOrder: number): BatchModuleItem {
  return {
    id: "",
    order: nextOrder,
    titleEn: "",
    moduleType: "Live Class",
    scheduledDate: "",
    videoUrl: "",
    pdfUrl: "",
    isDemoFree: nextOrder === 1,
    description: "",
  };
}

export default function AdminBatchesManager({
  onPinToCover,
  canPinToCover = false,
}: {
  onPinToCover?: (batch: BatchItem) => void;
  canPinToCover?: boolean;
}) {
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [view, setView] = useState<ViewMode>("list");
  const [showAllList, setShowAllList] = useState(false);

  const [formBatch, setFormBatch] = useState<BatchItem>(emptyBatch());
  const [highlightsText, setHighlightsText] = useState("");

  const [activeBatchId, setActiveBatchId] = useState<string>("");
  const [editingModule, setEditingModule] = useState<BatchModuleItem | null>(null);

  const [pendingUpload, setPendingUpload] = useState<{
    file: File;
    label: string;
    onDone: (url: string) => void;
  } | null>(null);

  const activeBatch = batches.find((b) => b.id === activeBatchId) || null;

  const flashMsg = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(""), 4000);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const token = await getFreshAdminAccessToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/batches?admin=1&_t=" + Date.now(), {
        headers,
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.batches)) {
          setBatches(data.batches);
          saveBatches(data.batches, true);
          setLoading(false);
          return;
        }
      }
    } catch {}
    setBatches(loadBatches());
    setLoading(false);
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const persistBatchToApi = async (batchToSave: BatchItem): Promise<BatchItem | null> => {
    setSaving(true);
    try {
      let token = await getFreshAdminAccessToken(false);
      const makeHeaders = (t: string) => {
        const h: Record<string, string> = { "Content-Type": "application/json" };
        if (t) h.Authorization = `Bearer ${t}`;
        return h;
      };
      let res = await fetch("/api/batches", {
        method: "POST",
        headers: makeHeaders(token),
        body: JSON.stringify({ batch: batchToSave }),
      });
      if (res.status === 401) {
        token = await getFreshAdminAccessToken(true);
        if (token) {
          res = await fetch("/api/batches", {
            method: "POST",
            headers: makeHeaders(token),
            body: JSON.stringify({ batch: batchToSave }),
          });
        }
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        flashMsg(`Save failed: ${data?.error || res.statusText}`);
        return null;
      }
      if (Array.isArray(data?.batches)) {
        setBatches(data.batches);
        saveBatches(data.batches, true);
      }
      return data?.batch || batchToSave;
    } catch (err: any) {
      flashMsg(`Network error: ${err?.message || "Could not save"}`);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const openNewBatchForm = () => {
    const fresh = emptyBatch();
    setFormBatch(fresh);
    setHighlightsText(fresh.highlights.join("\n"));
    setView("batch_form");
  };

  const openEditBatchForm = (b: BatchItem) => {
    setFormBatch({
      ...b,
      titleHi: undefined,
      privateTelegramChannels: getTelegramSlots(b),
    });
    setHighlightsText((b.highlights || []).join("\n"));
    setView("batch_form");
  };

  const handleSaveBatchForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formBatch.title.trim()) {
      flashMsg("Please enter a Batch Title.");
      return;
    }
    const parsedHighlights = highlightsText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const priceNum = Math.max(0, Number(formBatch.priceInr) || 0);
    const mrpNum = Math.max(priceNum, Number(formBatch.mrpInr) || priceNum);
    const cleanedTgChannels = getTelegramSlots(formBatch)
      .map((s, idx) => ({
        label: (s.label || "").trim() || (idx === 0 ? "Join Private Channel" : `Private Channel ${idx + 1}`),
        chatId: (s.chatId || "").trim(),
      }))
      .filter((s) => s.chatId.length > 0);
    const payload: BatchItem = {
      ...formBatch,
      titleHi: undefined,
      descriptionHi: undefined,
      coverImage: (formBatch.coverImage || "").trim(),
      highlights: parsedHighlights,
      priceInr: priceNum,
      mrpInr: mrpNum,
      isPaid: priceNum > 0,
      privateTelegramChatId: cleanedTgChannels[0]?.chatId || "",
      privateTelegramChannels: cleanedTgChannels,
      description:
        (formBatch.description || "").trim() ||
        `${formBatch.title.trim()} — structured ${formBatch.examTag} preparation programme by ETERNAL CIVIL ACADEMY.`,
    };
    const saved = await persistBatchToApi(payload);
    if (saved) {
      flashMsg(`✓ Saved "${saved.title}"!`);
      setView("list");
    }
  };

  const handleDeleteBatch = async (b: BatchItem) => {
    if (!window.confirm(`Delete batch "${b.title}" permanently?`)) return;
    setSaving(true);
    try {
      const token = await getFreshAdminAccessToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/api/batches?id=${encodeURIComponent(b.id)}`, {
        method: "DELETE",
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data?.batches)) {
        setBatches(data.batches);
        saveBatches(data.batches, true);
        flashMsg(`Deleted "${b.title}".`);
      } else {
        flashMsg(`Delete failed: ${data?.error || res.statusText}`);
      }
    } catch {
      flashMsg("Failed to delete batch.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch || !editingModule || !editingModule.titleEn.trim()) return;
    const existing = activeBatch.modules || [];
    const modToSave: BatchModuleItem = {
      ...editingModule,
      id: editingModule.id || `mod-${Date.now()}`,
      order: Math.max(1, Number(editingModule.order) || existing.length + 1),
      titleEn: editingModule.titleEn.trim(),
      scheduledDate: (editingModule.scheduledDate || "").trim() || undefined,
      videoUrl: (editingModule.videoUrl || "").trim() || undefined,
      pdfUrl: (editingModule.pdfUrl || "").trim() || undefined,
      description: (editingModule.description || "").trim() || undefined,
    };
    const existsIdx = existing.findIndex((m) => m.id === modToSave.id);
    const nextModules =
      existsIdx >= 0
        ? existing.map((m, i) => (i === existsIdx ? modToSave : m))
        : [...existing, modToSave];
    nextModules.sort((a, b) => (a.order || 0) - (b.order || 0));

    const saved = await persistBatchToApi({ ...activeBatch, modules: nextModules });
    if (saved) {
      setEditingModule(null);
      flashMsg(`✓ Saved "${modToSave.titleEn}"!`);
    }
  };

  const handleDeleteModule = async (mod: BatchModuleItem) => {
    if (!activeBatch) return;
    if (!window.confirm(`Remove "${mod.titleEn}" from this batch?`)) return;
    const nextModules = (activeBatch.modules || []).filter((m) => m.id !== mod.id);
    const saved = await persistBatchToApi({ ...activeBatch, modules: nextModules });
    if (saved) {
      flashMsg(`Removed "${mod.titleEn}".`);
    }
  };

  const triggerFileUpload = (accept: string, label: string, onDone: (url: string) => void) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) setPendingUpload({ file: f, label, onDone });
    };
    input.click();
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#08132B] via-[#0B1B3D] to-[#162F66] text-white px-5 py-4 border-b-4 border-[#E60000] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FF9933] text-[#0B1B3D] flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold leading-tight">
              Batches Manager
            </h2>
            <p className="text-[11px] text-slate-300">
              Create &amp; edit batch cover, info, price, syllabus &amp; classes anytime
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view !== "list" && (
            <button
              type="button"
              onClick={() => {
                setView("list");
                setEditingModule(null);
              }}
              className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-bold px-3 py-2 rounded-xl transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All Batches
            </button>
          )}
          <button
            type="button"
            onClick={fetchAll}
            className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-2 rounded-xl transition"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          {view === "list" && (
            <button
              type="button"
              onClick={openNewBatchForm}
              className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl shadow transition"
            >
              <Plus className="w-4 h-4" /> New Batch
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="mx-5 mt-4 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* VIEW 1: BATCHES LIST */}
      {view === "list" && (
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="text-center py-8 text-xs font-bold text-slate-500">
              Loading batches...
            </div>
          ) : batches.length === 0 ? (
            <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-300">
              <GraduationCap className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-extrabold text-[#0B1B3D]">No Batches Yet</p>
              <button
                type="button"
                onClick={openNewBatchForm}
                className="mt-3 inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
              >
                <Plus className="w-4 h-4" /> Create First Batch
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(showAllList ? batches : batches.slice(0, 6)).map((b) => (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden flex flex-col justify-between"
                  >
                    <div className="p-4 space-y-3">
                      {b.coverImage && (
                        <div className="w-full rounded-xl overflow-hidden bg-[#08132B] border border-slate-200 flex items-center justify-center">
                          <img
                            src={b.coverImage}
                            alt={b.title}
                            className="w-full h-auto max-h-44 object-contain"
                          />
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="bg-[#E60000] text-white font-extrabold px-2 py-0.5 rounded-full">
                            {b.examTag}
                          </span>
                          <span className="bg-slate-200 text-slate-800 font-bold px-2 py-0.5 rounded-full">
                            {b.status}
                          </span>
                          <span className="bg-emerald-100 text-emerald-800 font-extrabold px-2 py-0.5 rounded-full">
                            {b.isPaid ? `₹${b.priceInr}` : "FREE"}
                          </span>
                          {b.isPublished === false && (
                            <span className="bg-amber-400 text-[#0B1B3D] font-black px-2 py-0.5 rounded-full">
                              DRAFT
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-extrabold text-[#0B1B3D] leading-snug">
                          {b.title}
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-600 truncate">
                          {b.startDate} • {b.duration} • {b.medium}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditBatchForm(b)}
                          className="inline-flex items-center gap-1 bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs font-extrabold px-3 py-1.5 rounded-lg transition"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBatchId(b.id);
                            setEditingModule(null);
                            setView("modules");
                          }}
                          className="inline-flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-extrabold px-3 py-1.5 rounded-lg transition"
                        >
                          <FolderOpen className="w-3.5 h-3.5" /> Classes ({(b.modules || []).length})
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {canPinToCover && onPinToCover && (
                          <button
                            type="button"
                            onClick={() => onPinToCover(b)}
                            className="inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold px-2.5 py-1.5 rounded-lg"
                            title="Pin to Home Cover Page"
                          >
                            <Pin className="w-3 h-3" /> Pin
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteBatch(b)}
                          className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-[#E60000]"
                          title="Delete Batch"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <AdminListToggleBar
                totalCount={batches.length}
                initialCount={6}
                expanded={showAllList}
                onToggle={() => setShowAllList((v) => !v)}
                label="batches"
              />
            </>
          )}
        </div>
      )}

      {/* VIEW 2: CLEAN CREATE / EDIT BATCH FORM */}
      {view === "batch_form" && (
        <form onSubmit={handleSaveBatchForm} className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-base font-extrabold text-[#0B1B3D]">
              {formBatch.id ? `Edit Batch — ${formBatch.title}` : "Create New Batch"}
            </h3>
            <label className="inline-flex items-center gap-2 text-xs font-extrabold text-[#0B1B3D] cursor-pointer">
              <input
                type="checkbox"
                checked={formBatch.isPublished !== false}
                onChange={(e) => setFormBatch((p) => ({ ...p, isPublished: e.target.checked }))}
              />
              <span>Published</span>
            </label>
          </div>

          {/* Flexible Cover Image Upload with On-Image Cut/Remove (X) Icon */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#E60000]" /> Cover Image (Auto-adjusts to 16:9 or any size)
              </label>
              <button
                type="button"
                onClick={() =>
                  triggerFileUpload("image/*", "Batch Cover Image", (url) =>
                    setFormBatch((p) => ({ ...p, coverImage: url }))
                  )
                }
                className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
              >
                <Upload className="w-3.5 h-3.5" /> {formBatch.coverImage ? "Change Cover" : "Upload Cover"}
              </button>
            </div>

            {formBatch.coverImage ? (
              <div className="relative w-full max-w-md mx-auto rounded-xl overflow-hidden bg-[#08132B] border border-slate-300 shadow-xs flex items-center justify-center">
                <img
                  src={formBatch.coverImage}
                  alt="Cover Preview"
                  className="w-full h-auto max-h-64 object-contain"
                />
                <button
                  type="button"
                  onClick={() => setFormBatch((p) => ({ ...p, coverImage: "" }))}
                  title="Remove Cover Image"
                  aria-label="Remove Cover Image"
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-slate-950/80 hover:bg-[#E60000] text-white flex items-center justify-center shadow-md border border-white/25 transition"
                >
                  <X className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() =>
                  triggerFileUpload("image/*", "Batch Cover Image", (url) =>
                    setFormBatch((p) => ({ ...p, coverImage: url }))
                  )
                }
                className="w-full aspect-video max-h-52 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#0B1B3D] bg-white flex flex-col items-center justify-center gap-1.5 text-slate-500 hover:text-[#0B1B3D] transition"
              >
                <Upload className="w-6 h-6" />
                <span className="text-xs font-extrabold">Click to Upload Cover Image</span>
                <span className="text-[11px] font-medium text-slate-400">Supports 16:9, square, portrait — adjusts automatically</span>
              </button>
            )}
          </div>

          {/* English-only Batch Title */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Batch Title *</label>
            <input
              type="text"
              required
              value={formBatch.title}
              onChange={(e) => setFormBatch((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. UPSC CSE 2027 Foundation Batch"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold"
            />
          </div>

          {/* Core Info Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Exam Tag</label>
              <input
                type="text"
                list="eca-batch-exam-list"
                value={formBatch.examTag}
                onChange={(e) => setFormBatch((p) => ({ ...p, examTag: e.target.value }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
              />
              <datalist id="eca-batch-exam-list">
                {["UPSC CSE", "UPPSC PCS", "UPPSC RO/ARO", "BPSC", "RPSC", "MPPSC", "HPSC", "JPSC"].map((ex) => (
                  <option key={ex}>{ex}</option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Batch Type</label>
              <input
                type="text"
                list="eca-batch-type-list"
                value={formBatch.batchType}
                onChange={(e) => setFormBatch((p) => ({ ...p, batchType: e.target.value }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
              />
              <datalist id="eca-batch-type-list">
                <option>Foundation</option>
                <option>Prelims Target</option>
                <option>Mains Mentorship</option>
                <option>Optional</option>
                <option>Crash Course</option>
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
              <input
                type="text"
                list="eca-batch-status-list"
                value={formBatch.status}
                onChange={(e) => setFormBatch((p) => ({ ...p, status: e.target.value }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
              />
              <datalist id="eca-batch-status-list">
                <option>Admissions Open</option>
                <option>Live Now</option>
                <option>Upcoming</option>
                <option>Completed</option>
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Faculty</label>
              <input
                type="text"
                value={formBatch.faculty}
                onChange={(e) => setFormBatch((p) => ({ ...p, faculty: e.target.value }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Start Date</label>
              <input
                type="text"
                value={formBatch.startDate}
                onChange={(e) => setFormBatch((p) => ({ ...p, startDate: e.target.value }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Duration</label>
              <input
                type="text"
                value={formBatch.duration}
                onChange={(e) => setFormBatch((p) => ({ ...p, duration: e.target.value }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Medium</label>
              <select
                value={formBatch.medium}
                onChange={(e) => setFormBatch((p) => ({ ...p, medium: e.target.value as BatchItem["medium"] }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
              >
                <option>Bilingual (English & Hindi)</option>
                <option>English Medium</option>
                <option>Hindi Medium</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Fee INR (0 = Free)</label>
              <input
                type="number"
                min={0}
                value={formBatch.priceInr}
                onChange={(e) => setFormBatch((p) => ({ ...p, priceInr: Number(e.target.value) || 0 }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-extrabold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">MRP INR</label>
              <input
                type="number"
                min={0}
                value={formBatch.mrpInr}
                onChange={(e) => setFormBatch((p) => ({ ...p, mrpInr: Number(e.target.value) || 0 }))}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          {/* Syllabus PDF & Telegram Link */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Syllabus / Schedule PDF (Optional)</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    triggerFileUpload("application/pdf", "Batch Syllabus PDF", (url) =>
                      setFormBatch((p) => ({ ...p, syllabusPdfUrl: url }))
                    )
                  }
                  className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-bold px-3 py-2 rounded-xl shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" /> Upload PDF
                </button>
                <input
                  type="text"
                  value={formBatch.syllabusPdfUrl}
                  onChange={(e) => setFormBatch((p) => ({ ...p, syllabusPdfUrl: e.target.value }))}
                  placeholder="PDF link..."
                  className="flex-1 min-w-0 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Telegram Group URL (Free/Public)</label>
              <input
                type="text"
                value={formBatch.telegramGroupUrl}
                onChange={(e) => setFormBatch((p) => ({ ...p, telegramGroupUrl: e.target.value }))}
                placeholder="https://t.me/..."
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Paid Batch Private Telegram Channels / Groups (Starts with 1, Add New Channel/Group up to 15) */}
          <div className="bg-sky-50/80 border border-sky-200 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-extrabold text-[#0B1B3D]">
                Private Telegram Channels / Groups (1 Payment = 1 Person Auto-Link)
              </label>
              <span className="text-[10px] font-bold text-sky-800 bg-white border border-sky-200 px-2 py-0.5 rounded-full">
                Env: TELEGRAM_BOT_GROUP_ACCESS
              </span>
            </div>
            <div className="space-y-2">
              {getTelegramSlots(formBatch).map((slot, idx, allSlots) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={slot.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormBatch((p) => {
                          const next = getTelegramSlots(p);
                          next[idx] = { ...next[idx], label: val };
                          return { ...p, privateTelegramChannels: next };
                        });
                      }}
                      placeholder={
                        idx === 0
                          ? "Join Private Channel"
                          : `Channel / Group ${idx + 1} Name (e.g. Notes, Doubt Group)`
                      }
                      className="w-full border border-sky-200 bg-white rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div className={allSlots.length > 1 ? "sm:col-span-6" : "sm:col-span-7"}>
                    <input
                      type="text"
                      value={slot.chatId}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setFormBatch((p) => {
                          const next = getTelegramSlots(p);
                          next[idx] = { ...next[idx], chatId: val };
                          return {
                            ...p,
                            privateTelegramChatId: next[0]?.chatId || "",
                            privateTelegramChannels: next,
                          };
                        });
                      }}
                      placeholder={`Channel / Group ${idx + 1} ID (e.g. -100234567890${idx + 1})`}
                      className="w-full border border-sky-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  {allSlots.length > 1 && (
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        title="Remove Channel / Group"
                        onClick={() => {
                          setFormBatch((p) => {
                            const next = getTelegramSlots(p).filter((_, i) => i !== idx);
                            const safeNext = next.length > 0 ? next : [{ label: "Join Private Channel", chatId: "" }];
                            return {
                              ...p,
                              privateTelegramChatId: safeNext[0]?.chatId || "",
                              privateTelegramChannels: safeNext,
                            };
                          });
                        }}
                        className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {getTelegramSlots(formBatch).length < MAX_PRIVATE_TG_SLOTS ? (
                <button
                  type="button"
                  onClick={() => {
                    setFormBatch((p) => {
                      const next = getTelegramSlots(p);
                      if (next.length >= MAX_PRIVATE_TG_SLOTS) return p;
                      return {
                        ...p,
                        privateTelegramChannels: [...next, { label: "", chatId: "" }],
                      };
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1B3D] text-white hover:bg-[#13295A] text-xs font-bold shadow-sm transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add New Channel / Group
                </button>
              ) : (
                <span className="text-[11px] font-bold text-sky-800">
                  Max {MAX_PRIVATE_TG_SLOTS} channels/groups reached
                </span>
              )}
              <span className="text-[11px] text-slate-500">
                {getTelegramSlots(formBatch).filter((s) => s.chatId.trim()).length} active / {getTelegramSlots(formBatch).length} added
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Start with 1 channel or click <b>+ Add New Channel / Group</b> to add 5, 6, 7+ channels/groups. Add your Bot as Admin (<b>Invite Users via Link</b>) in each one — after payment, the student gets a unique 1-person (<code>member_limit=1</code>) link for every filled channel/group.
            </p>
          </div>

          {/* Batch Intro (English) & Key Highlights */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Batch Intro (English)</label>
              <textarea
                rows={4}
                value={formBatch.description}
                onChange={(e) => setFormBatch((p) => ({ ...p, description: e.target.value }))}
                placeholder="Write a clear English introduction for this batch..."
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Key Highlights (one per line)</label>
              <textarea
                rows={4}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setView("list")}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl shadow transition disabled:opacity-60"
            >
              <Save className="w-4 h-4" /> {saving ? "Saving..." : "Save Batch"}
            </button>
          </div>
        </form>
      )}

      {/* VIEW 3: CLASSES / MODULES MANAGER */}
      {view === "modules" && activeBatch && (
        <div className="p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <div className="text-[11px] font-extrabold text-[#E60000] uppercase">{activeBatch.examTag}</div>
              <h3 className="text-base font-extrabold text-[#0B1B3D]">{activeBatch.title} — Classes &amp; Materials</h3>
            </div>
            <button
              type="button"
              onClick={() => setEditingModule(emptyModule((activeBatch.modules || []).length + 1))}
              className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl"
            >
              <Plus className="w-4 h-4" /> Add Class / PDF
            </button>
          </div>

          {editingModule && (
            <form
              onSubmit={handleSaveModule}
              className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Title *</label>
                  <input
                    type="text"
                    required
                    value={editingModule.titleEn}
                    onChange={(e) => setEditingModule((m) => (m ? { ...m, titleEn: e.target.value } : m))}
                    placeholder="e.g. Lecture 1: Indian Constitution Overview"
                    className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Type</label>
                  <select
                    value={editingModule.moduleType}
                    onChange={(e) =>
                      setEditingModule((m) =>
                        m ? { ...m, moduleType: e.target.value as BatchModuleItem["moduleType"] } : m
                      )
                    }
                    className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <option>Live Class</option>
                    <option>Recorded Class</option>
                    <option>Notes PDF</option>
                    <option>Practice Set</option>
                    <option>Mentorship</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Order #</label>
                  <input
                    type="number"
                    min={1}
                    value={editingModule.order}
                    onChange={(e) =>
                      setEditingModule((m) => (m ? { ...m, order: Number(e.target.value) || 1 } : m))
                    }
                    className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Schedule (Optional)</label>
                  <input
                    type="text"
                    value={editingModule.scheduledDate || ""}
                    onChange={(e) =>
                      setEditingModule((m) => (m ? { ...m, scheduledDate: e.target.value } : m))
                    }
                    placeholder="e.g. 20 Dec 2026 • 7:00 PM"
                    className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editingModule.isDemoFree)}
                      onChange={(e) =>
                        setEditingModule((m) => (m ? { ...m, isDemoFree: e.target.checked } : m))
                      }
                    />
                    <span>Free Demo</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Video / Class Link</label>
                  <input
                    type="text"
                    value={editingModule.videoUrl || ""}
                    onChange={(e) =>
                      setEditingModule((m) => (m ? { ...m, videoUrl: e.target.value } : m))
                    }
                    placeholder="YouTube / Live class URL"
                    className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Notes PDF</label>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileUpload("application/pdf", "Class Notes PDF", (url) =>
                          setEditingModule((m) => (m ? { ...m, pdfUrl: url } : m))
                        )
                      }
                      className="inline-flex items-center gap-1 bg-[#0B1B3D] text-white text-[11px] font-bold px-2.5 py-2 rounded-xl shrink-0"
                    >
                      <Upload className="w-3 h-3" /> PDF
                    </button>
                    <input
                      type="text"
                      value={editingModule.pdfUrl || ""}
                      onChange={(e) =>
                        setEditingModule((m) => (m ? { ...m, pdfUrl: e.target.value } : m))
                      }
                      placeholder="https://..."
                      className="flex-1 border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingModule(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 bg-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold px-4 py-2 rounded-xl"
                >
                  <Save className="w-3.5 h-3.5" /> Save Item
                </button>
              </div>
            </form>
          )}

          {(activeBatch.modules || []).length === 0 ? (
            <p className="text-xs font-semibold text-slate-500 text-center py-6 bg-slate-50 rounded-xl border border-dashed border-slate-300">
              No classes or PDFs added yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {(activeBatch.modules || []).map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="bg-[#0B1B3D] text-white font-extrabold px-2 py-0.5 rounded">
                        #{m.order}
                      </span>
                      <span className="bg-indigo-50 text-indigo-800 font-bold px-2 py-0.5 rounded">
                        {m.moduleType}
                      </span>
                      {m.isDemoFree ? (
                        <span className="inline-flex items-center gap-0.5 bg-emerald-100 text-emerald-800 font-extrabold px-2 py-0.5 rounded">
                          <Unlock className="w-2.5 h-2.5" /> FREE DEMO
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 bg-slate-100 text-slate-600 font-bold px-2 py-0.5 rounded">
                          <Lock className="w-2.5 h-2.5" /> Enrolled Only
                        </span>
                      )}
                      {m.scheduledDate && (
                        <span className="text-slate-500 font-semibold">{m.scheduledDate}</span>
                      )}
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] mt-1">{m.titleEn}</div>
                    <div className="flex flex-wrap gap-2 mt-1 text-[11px] font-semibold text-slate-500">
                      {m.videoUrl && (
                        <span className="inline-flex items-center gap-1 text-red-600">
                          <Video className="w-3 h-3" /> Video attached
                        </span>
                      )}
                      {m.pdfUrl && (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <FileText className="w-3 h-3" /> PDF attached
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingModule({ ...m })}
                      className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1B3D]"
                      title="Edit"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteModule(m)}
                      className="p-2 rounded-lg bg-red-50 hover:bg-red-100 text-[#E60000]"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <CloudStorageUploadModal
        file={pendingUpload?.file || null}
        label={pendingUpload?.label}
        onClose={() => setPendingUpload(null)}
        onUploaded={({ url, storageMode }) => {
          pendingUpload?.onDone(url);
          flashMsg(
            `Uploaded via ${storageMode === "github" ? "GitHub Releases" : "Supabase Storage"} & attached!`
          );
          setPendingUpload(null);
        }}
      />
    </div>
  );
}
