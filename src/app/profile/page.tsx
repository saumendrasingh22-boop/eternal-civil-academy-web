"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  User,
  LogOut,
  CheckCircle2,
  BookOpen,
  Play,
  Bookmark,
  Award,
  Save,
  Camera,
  Trash2,
  Loader2,
  Smartphone,
  Monitor,
  Lock,
  ChevronDown,
  ChevronUp,
  Target,
  TrendingUp,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { computeExamCutoff } from "@/lib/examCutoffEngine";
import { readInstantCache } from "@/lib/instantCache";
import {
  readLocalStudentSnapshot,
  pushStudentCloudNow,
  saveStudentProfilePatch,
  uploadStudentAvatarToCloud,
  deleteStudentAvatarFromCloud,
  formatStudentId,
  subscribeStudentSyncUpdates,
  logoutCurrentDeviceOnly,
  fetchActiveDevices,
  revokeOtherDevice,
  removeSavedQuestionLocal,
  getOrCreateDeviceId,
  type StudentProfileMeta,
  type ActiveDeviceInfo,
} from "@/lib/studentCloudSync";

const PRESET_TARGET_EXAMS = [
  "UPSC CSE",
  "UPPSC PCS",
  "UPPSC RO/ARO",
  "BPSC",
  "MPPSC",
  "RPSC",
  "SSC / Banking / Railway",
];
const CUSTOM_EXAM_VALUE = "__CUSTOM__";

export default function StudentProfilePage() {
  const [authUser, setAuthUser] = useState<{ id: string; studentCode: string; email: string; avatarUrl: string } | null>(null);
  const [profile, setProfile] = useState<StudentProfileMeta>({});
  const [customExamMode, setCustomExamMode] = useState(false);
  const [attempts, setAttempts] = useState<Record<string, any>>({});
  const [paused, setPaused] = useState<Record<string, any>>({});
  const [savedQCount, setSavedQCount] = useState(0);
  const [savedQuestionsMap, setSavedQuestionsMap] = useState<Record<string, Record<string, any>>>({});
  const [savedQFilter, setSavedQFilter] = useState<string>("all");
  const [openSavedAnsMap, setOpenSavedAnsMap] = useState<Record<string, boolean>>({});
  const [activeDevices, setActiveDevices] = useState<ActiveDeviceInfo[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [revokingDeviceId, setRevokingDeviceId] = useState<string>("");
  const [approvedOrders, setApprovedOrders] = useState<any[]>([]);
  const [testTitleMap, setTestTitleMap] = useState<
    Record<string, { title: string; titleHi?: string; seriesTitle?: string; seriesSlug?: string; testId?: string }>
  >({});
  const [courseTitleMap, setCourseTitleMap] = useState<Record<string, { title: string; titleHi?: string; seriesSlug?: string }>>({});
  const [seriesCatalog, setSeriesCatalog] = useState<any[]>([]);
  const [saveToast, setSaveToast] = useState("");
  const [savingForm, setSavingForm] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadLocal = () => {
    const snap = readLocalStudentSnapshot();
    const prof = snap.profile || {};
    setProfile(prof);
    if (prof.targetExam && !PRESET_TARGET_EXAMS.includes(prof.targetExam)) {
      setCustomExamMode(true);
    }
    setAttempts(snap.attempts || {});
    setPaused(snap.paused || {});
    let qCount = 0;
    for (const map of Object.values(snap.savedQuestions || {})) {
      if (map && typeof map === "object") {
        qCount += Object.values(map).filter(Boolean).length;
      }
    }
    setSavedQCount(qCount);
    setSavedQuestionsMap(snap.savedQuestions || {});
    setApprovedOrders((snap.orders || []).filter((o: any) => o && (o.isApproved === true || String(o.status || "").trim().toLowerCase() === "approved")));
  };

  useEffect(() => {
    loadLocal();
    const unsubSync = subscribeStudentSyncUpdates(loadLocal);
    const sb = getSupabaseBrowserClient();

    if (sb) {
      sb.auth.getSession().then(({ data }) => {
        const u = data?.session?.user;
        if (u) {
          setAuthUser({
            id: u.id,
            studentCode: formatStudentId(u.id),
            email: u.email || "",
            avatarUrl: u.user_metadata?.avatar_url || u.user_metadata?.picture || "",
          });
        }
      });
      const { data: sub } = sb.auth.onAuthStateChange((_ev, session) => {
        const u = session?.user;
        if (u) {
          setAuthUser({
            id: u.id,
            studentCode: formatStudentId(u.id),
            email: u.email || "",
            avatarUrl: u.user_metadata?.avatar_url || u.user_metadata?.picture || "",
          });
          loadLocal();
        } else {
          setAuthUser(null);
        }
      });
      return () => {
        unsubSync();
        sub?.subscription?.unsubscribe();
      };
    }

    return () => {
      unsubSync();
    };
  }, []);

  // Fetch Active Devices (Max 2) when logged in
  useEffect(() => {
    if (!authUser) {
      setActiveDevices([]);
      return;
    }
    let active = true;
    setDevicesLoading(true);
    fetchActiveDevices()
      .then((list) => {
        if (active) setActiveDevices(list);
      })
      .finally(() => {
        if (active) setDevicesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authUser]);

  const handleRevokeDevice = async (targetId: string) => {
    setRevokingDeviceId(targetId);
    try {
      const res = await revokeOtherDevice(targetId);
      if (res.ok) {
        if (Array.isArray(res.activeDevices)) {
          setActiveDevices(res.activeDevices);
        } else {
          setActiveDevices((prev) => prev.filter((d) => d.deviceId !== targetId));
        }
        showToast("✓ Device removed successfully.");
      } else {
        showToast(res.error || "Could not remove device.");
      }
    } finally {
      setRevokingDeviceId("");
    }
  };

  const formatLastSeen = (iso?: string) => {
    if (!iso) return "Active recently";
    const diffMin = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
    if (!Number.isFinite(diffMin)) return "Active recently";
    if (diffMin < 2) return "Active now";
    if (diffMin < 60) return `${diffMin}m ago`;
    const hrs = Math.floor(diffMin / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  };

  // Resolve real human-readable Test Names & Course Names for Unlocked, Paused, and Attempted items
  useEffect(() => {
    let active = true;
    const tMap: Record<string, { title: string; titleHi?: string; seriesTitle?: string; seriesSlug?: string; testId?: string }> = {};
    const cMap: Record<string, { title: string; titleHi?: string; seriesSlug?: string }> = {};

    const indexPrograms = (programs: any[]) => {
      if (!Array.isArray(programs)) return;
      for (const p of programs) {
        const pTitleEn = String(p?.titleEn || p?.title || p?.name || "").trim();
        const pTitleHi = String(p?.titleHi || pTitleEn).trim();
        const pSlug = String(p?.slug || p?.id || "").trim();
        const cEntry = { title: pTitleEn || pTitleHi, titleHi: pTitleHi || pTitleEn, seriesSlug: pSlug };
        if (p?.id && cEntry.title) {
          cMap[String(p.id)] = cEntry;
          cMap[String(p.id).toLowerCase()] = cEntry;
        }
        if (p?.slug && cEntry.title) {
          cMap[String(p.slug)] = cEntry;
          cMap[String(p.slug).toLowerCase()] = cEntry;
        }
        if (Array.isArray(p?.tests)) {
          for (const t of p.tests) {
            const rawEn = String(t?.titleEn || t?.title || "").trim();
            const rawHi = String(t?.titleHi || rawEn).trim();
            const prefix = t?.testNumber ? `Test ${t.testNumber}: ` : "";
            const titleEn = rawEn ? (rawEn.toLowerCase().startsWith("test ") ? rawEn : `${prefix}${rawEn}`) : "";
            const titleHi = rawHi ? (rawHi.toLowerCase().startsWith("test ") || rawHi.startsWith("टेस्ट ") ? rawHi : `${prefix}${rawHi}`) : titleEn;
            const tEntry = {
              title: titleEn || titleHi,
              titleHi: titleHi || titleEn,
              seriesTitle: pTitleEn || pTitleHi,
              seriesSlug: pSlug,
              testId: String(t?.id || ""),
            };
            const keys = [t?.linkedSmartQuizSlug, t?.id].filter(Boolean).map((k) => String(k).trim());
            for (const k of keys) {
              if (tEntry.title) {
                tMap[k] = tEntry;
                tMap[k.toLowerCase()] = tEntry;
              }
            }
          }
        }
      }
    };

    const indexQuizzes = (quizzes: any[]) => {
      if (!Array.isArray(quizzes)) return;
      for (const q of quizzes) {
        const qTitle = String(q?.title || q?.titleEn || q?.name || "").trim();
        const qTitleHi = String(q?.titleHi || qTitle).trim();
        if (!qTitle) continue;
        const keys = [q?.slug, q?.id].filter(Boolean).map((k) => String(k).trim());
        for (const k of keys) {
          if (!tMap[k]) {
            tMap[k] = { title: qTitle, titleHi: qTitleHi };
            tMap[k.toLowerCase()] = { title: qTitle, titleHi: qTitleHi };
          }
        }
      }
    };

    // 0ms instant hydration from local cache
    try {
      const cached = readInstantCache<any[]>("eca_ts_programs_cache_v1");
      if (Array.isArray(cached) && cached.length > 0) {
        setSeriesCatalog(cached);
        indexPrograms(cached);
        setTestTitleMap({ ...tMap });
        setCourseTitleMap({ ...cMap });
      }
    } catch {}

    // Live refresh from Test Series, Smart Quizzes & Batches APIs
    Promise.allSettled([
      fetch("/api/test-series-programs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/smart-quizzes", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/batches", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    ]).then(([progRes, quizRes, batchRes]) => {
      if (!active) return;
      if (progRes.status === "fulfilled" && Array.isArray(progRes.value?.programs)) {
        setSeriesCatalog(progRes.value.programs);
        indexPrograms(progRes.value.programs);
      }
      if (quizRes.status === "fulfilled" && Array.isArray(quizRes.value?.quizzes)) {
        indexQuizzes(quizRes.value.quizzes);
      }
      if (batchRes.status === "fulfilled" && Array.isArray(batchRes.value?.batches)) {
        for (const b of batchRes.value.batches) {
          const bTitle = String(b?.title || "").trim();
          const bTitleHi = String(b?.titleHi || bTitle).trim();
          const bSlug = String(b?.slug || b?.id || "").trim();
          if (!bTitle) continue;
          const entry = { title: bTitle, titleHi: bTitleHi, seriesSlug: `batch:${bSlug}` };
          if (b?.id) {
            cMap[String(b.id)] = entry;
            cMap[String(b.id).toLowerCase()] = entry;
          }
          if (b?.slug) {
            cMap[String(b.slug)] = entry;
            cMap[String(b.slug).toLowerCase()] = entry;
          }
        }
      }
      setTestTitleMap({ ...tMap });
      setCourseTitleMap({ ...cMap });
    });

    return () => {
      active = false;
    };
  }, []);

  const prettifySlugFallback = (raw: string) => {
    const cleaned = String(raw || "")
      .trim()
      .replace(/^(ts|smart|quiz|test|eca)[-_]+/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned || /^[a-z0-9]{10,}$/i.test(cleaned)) return "Mock Test";
    return cleaned.replace(/([a-z])/g, (m) => m.toUpperCase());
  };

  const resolveTestDisplay = (slug: string, rec?: any) => {
    const isHi = profile.preferredLang === "hi";
    const hit = testTitleMap[slug] || testTitleMap[slug.toLowerCase()];
    if (hit?.title) {
      return {
        title: (isHi && hit.titleHi ? hit.titleHi : hit.title).trim(),
        seriesTitle: hit.seriesTitle || "",
        seriesSlug: hit.seriesSlug || "",
        testId: hit.testId || "",
      };
    }
    const savedTitle = String(rec?.testTitle || rec?.title || "").trim();
    if (savedTitle && savedTitle !== slug) {
      return { title: savedTitle, seriesTitle: "", seriesSlug: "", testId: "" };
    }
    return { title: prettifySlugFallback(slug), seriesTitle: "", seriesSlug: "", testId: "" };
  };

  const resolveCourseDisplay = (ord: any) => {
    const isHi = profile.preferredLang === "hi";
    const idKey = String(ord?.itemId || "").trim();
    const titleKey = String(ord?.itemTitle || "").trim();
    const hit =
      (idKey ? courseTitleMap[idKey] || courseTitleMap[idKey.toLowerCase()] : undefined) ||
      (titleKey ? courseTitleMap[titleKey] || courseTitleMap[titleKey.toLowerCase()] : undefined) ||
      (idKey ? testTitleMap[idKey] || testTitleMap[idKey.toLowerCase()] : undefined) ||
      (titleKey ? testTitleMap[titleKey] || testTitleMap[titleKey.toLowerCase()] : undefined);
    if (hit?.title) {
      const slugVal = hit.seriesSlug || "";
      const href = slugVal.startsWith("batch:")
        ? `/batches?batch=${encodeURIComponent(slugVal.slice(6))}`
        : slugVal
        ? `/test-series?series=${encodeURIComponent(slugVal)}`
        : "/test-series";
      return {
        title: (isHi && hit.titleHi ? hit.titleHi : hit.title).trim(),
        href,
      };
    }
    const looksLikeId = !titleKey || (/^[a-z0-9_-]+$/i.test(titleKey) && !titleKey.includes(" "));
    return {
      title: looksLikeId ? prettifySlugFallback(titleKey || idKey || "Unlocked Test Series") : titleKey,
      href: "/test-series",
    };
  };

  const showToast = (text: string) => {
    setSaveToast(text);
    window.setTimeout(() => setSaveToast(""), 2600);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    try {
      const avatarUrlOrData = await uploadStudentAvatarToCloud(file);
      const updated = saveStudentProfilePatch({ customAvatarDataUrl: avatarUrlOrData });
      setProfile(updated);
      await pushStudentCloudNow(true);
      showToast("✓ Photo updated!");
    } catch (err: any) {
      showToast(err?.message || "Could not upload photo.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = async () => {
    const updated = saveStudentProfilePatch({ customAvatarDataUrl: "" });
    setProfile(updated);
    await Promise.all([deleteStudentAvatarFromCloud(), pushStudentCloudNow(true)]);
    showToast("Photo removed.");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingForm(true);
    try {
      const updated = saveStudentProfilePatch({
        fullName: (profile.fullName || "").trim(),
        phone: (profile.phone || "").trim(),
        targetExam: (profile.targetExam || "UPSC CSE").trim(),
        preferredLang: profile.preferredLang || "hi",
      });
      setProfile(updated);
      await pushStudentCloudNow(true);
      showToast("✓ Profile saved!");
    } catch {
      showToast("Failed to save profile.");
    } finally {
      setSavingForm(false);
    }
  };

  const handleLogout = async () => {
    await logoutCurrentDeviceOnly();
    setAuthUser(null);
  };

  const attemptEntries = Object.entries(attempts).filter(([, v]) => Number(v?.attempts || 0) > 0);
  const pausedEntries = Object.entries(paused).filter(([, v]) => Number(v?.timeLeft || 0) > 0);

  const avgPct =
    attemptEntries.length > 0
      ? Math.round(
          attemptEntries.reduce((acc, [, v]) => {
            const sc = Number(v?.lastScore ?? v?.firstScore ?? 0);
            const mx = Math.max(1, Number(v?.lastMax ?? v?.firstMax ?? 100));
            return acc + Math.max(0, Math.min(100, (sc / mx) * 100));
          }, 0) / attemptEntries.length
        )
      : 0;

  const activeAvatar = profile.customAvatarDataUrl || authUser?.avatarUrl || "";
  const cleanProfileName = (v?: string) => {
    const t = String(v || "").trim();
    if (!t || /^(owner|super\s*admin(\s*\(owner\))?|admin|user|student)$/i.test(t)) return "";
    return t;
  };
  const effectiveFullName = cleanProfileName(profile.fullName);
  const displayName = effectiveFullName || "NAME";
  const selectedExamDropdown =
    customExamMode || (profile.targetExam && !PRESET_TARGET_EXAMS.includes(profile.targetExam))
      ? CUSTOM_EXAM_VALUE
      : profile.targetExam || "UPSC CSE";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
        aria-label="Upload profile photo"
      />

      {/* Clean Top Profile Header: Only Photo, Name, Email, Change Photo & Login/Logout */}
      <div className="bg-gradient-to-br from-[#0B1B3D] via-[#102552] to-[#14347A] text-white rounded-2xl p-5 sm:p-6 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            {activeAvatar ? (
              <img
                src={activeAvatar}
                alt="Profile"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-[#FF9933] object-cover shadow-md"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#FF9933] text-[#0B1B3D] text-2xl font-black flex items-center justify-center border-2 border-white/30 shadow-md">
                {effectiveFullName ? (
                  effectiveFullName.charAt(0).toUpperCase()
                ) : (
                  <User className="w-8 h-8 stroke-[2.3]" />
                )}
              </div>
            )}
            <button
              type="button"
              disabled={photoBusy}
              onClick={() => fileInputRef.current?.click()}
              title="फोटो लगाएँ / बदलें"
              aria-label="Upload Profile Photo"
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#FF9933] hover:bg-amber-400 text-[#0B1B3D] flex items-center justify-center shadow-md ring-2 ring-[#0B1B3D] transition"
            >
              {photoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-4 h-4 stroke-[2.4]" />}
            </button>
          </div>

          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black truncate">{displayName}</h1>
            {authUser?.email && <p className="text-xs text-slate-300 truncate">{authUser.email}</p>}
            {approvedOrders.length > 0 && (
              <div className="mt-1.5">
                <span className="inline-flex items-center px-2 py-[2px] rounded-md text-[10px] font-bold tracking-wider uppercase bg-white/15 text-slate-100 border border-white/25">
                  Premium
                </span>
              </div>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-white/15 hover:bg-white/25 border border-white/25 px-3 py-1 rounded-full transition"
              >
                <Camera className="w-3.5 h-3.5 text-[#FF9933]" />
                <span>{activeAvatar ? "Change Photo" : "Upload Photo"}</span>
              </button>
              {profile.customAvatarDataUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 text-xs font-bold bg-white/10 hover:bg-red-500/30 border border-white/20 px-2.5 py-1 rounded-full transition"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {authUser ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("eca-open-login-modal"))}
              className="inline-flex items-center gap-1.5 bg-[#FF9933] hover:bg-amber-500 text-[#0B1B3D] text-xs sm:text-sm font-black px-4 py-2.5 rounded-xl shadow transition"
            >
              <User className="w-4 h-4" />
              <span>1-Click Google / Email Login</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Toast Banner */}
      {saveToast && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* 4 Compact Performance KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Tests Attempted
          </div>
          <div className="text-2xl font-black text-[#0B1B3D] mt-1 tabular-nums">{attemptEntries.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-[#FF9933]" /> Avg. Score %
          </div>
          <div className="text-2xl font-black text-[#0B1B3D] mt-1 tabular-nums">{avgPct}%</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-[#14347A]" /> Saved Questions
          </div>
          <div className="text-2xl font-black text-[#0B1B3D] mt-1 tabular-nums">{savedQCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#E60000]" /> Unlocked Courses
          </div>
          <div className="text-2xl font-black text-[#0B1B3D] mt-1 tabular-nums">{approvedOrders.length}</div>
        </div>
      </div>

      {/* Lightweight Performance & Focus Insight (Zero chart bloat, instant clarity) */}
      {attemptEntries.length > 0 && (() => {
        const scoredList = attemptEntries.map(([slug, rec]) => {
          const sc = Number(rec?.lastScore ?? rec?.firstScore ?? 0);
          const mx = Math.max(1, Number(rec?.lastMax ?? rec?.firstMax ?? 100));
          const pct = Math.max(0, Math.min(100, Math.round((sc / mx) * 100)));
          const info = resolveTestDisplay(slug, rec);
          return { slug, pct, title: info.title, seriesTitle: info.seriesTitle, seriesSlug: info.seriesSlug, testId: info.testId };
        });
        const sortedDesc = [...scoredList].sort((a, b) => b.pct - a.pct);
        const bestTest = sortedDesc[0];
        const focusTests = [...scoredList].filter((x) => x.pct < 50).sort((a, b) => a.pct - b.pct).slice(0, 2);
        const strongCount = scoredList.filter((x) => x.pct >= 65).length;

        return (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D] inline-flex items-center gap-1.5">
                <Target className="w-4 h-4 text-[#14347A]" />
                <span>Performance &amp; Focus Insight</span>
              </h2>
              {strongCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  <TrendingUp className="w-3 h-3" /> {strongCount} Strong Test{strongCount > 1 ? "s" : ""} (65%+)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {bestTest && (
                <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">Best Performance</div>
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate mt-0.5">{bestTest.title}</div>
                  </div>
                  <span className="text-sm font-black text-emerald-700 bg-white border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0 tabular-nums">
                    {bestTest.pct}%
                  </span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  {focusTests.length > 0 ? "Needs Revision (< 50%)" : "Consistency Status"}
                </div>
                {focusTests.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {focusTests.map((ft) => (
                      <Link
                        key={ft.slug}
                        href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(ft.slug)}&mode=solutions${
                          ft.seriesSlug ? `&series=${encodeURIComponent(ft.seriesSlug)}` : ""
                        }${ft.testId ? `&testId=${encodeURIComponent(ft.testId)}` : ""}`}
                        className="inline-flex items-center gap-1.5 max-w-full text-[11px] font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg transition"
                      >
                        <span className="truncate max-w-[170px]">{ft.title}</span>
                        <span className="font-black text-[#E60000] shrink-0">{ft.pct}%</span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs font-bold text-emerald-700">
                    Great consistency! All attempted tests are at or above 50%.
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Active Paid Courses (Crisp in Light & Dark Mode) */}
      {approvedOrders.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">My Unlocked Courses</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {approvedOrders.map((ord, idx) => {
              const info = resolveCourseDisplay(ord);
              return (
                <div
                  key={ord.id || idx}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">{info.title}</div>
                    <div className="text-[11px] font-bold text-emerald-700 mt-0.5">Active Course</div>
                  </div>
                  <Link
                    href={info.href}
                    className="bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs font-extrabold px-3.5 py-2 rounded-lg shrink-0 transition"
                  >
                    Open →
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Series-Wise Progress Tracker (Lives cleanly inside Profile, keeping Test Series uncluttered) */}
      {(() => {
        const seriesProgress = seriesCatalog
          .map((prog) => {
            const pTests = Array.isArray(prog?.tests) ? prog.tests : [];
            const total = Math.max(pTests.length, Number(prog?.totalPlannedTests || 0));
            if (total === 0) return null;
            let done = 0;
            let pctSum = 0;
            for (const t of pTests) {
              const sk = String(t?.linkedSmartQuizSlug || "").trim();
              const rec = sk ? attempts[sk] : null;
              if (rec && Number(rec.attempts) > 0) {
                done += 1;
                const sc = Number(rec.lastScore ?? rec.firstScore ?? 0);
                const mx = Math.max(1, Number(rec.lastMax ?? rec.firstMax ?? 100));
                pctSum += Math.max(0, Math.min(100, (sc / mx) * 100));
              }
            }
            if (done === 0) return null;
            return {
              id: prog.id,
              slug: prog.slug || prog.id,
              title: String(prog.titleEn || prog.title || "Test Series"),
              done,
              total,
              completionPct: Math.min(100, Math.round((done / total) * 100)),
              avgPct: Math.round(pctSum / done),
            };
          })
          .filter(Boolean) as Array<{
          id: string;
          slug: string;
          title: string;
          done: number;
          total: number;
          completionPct: number;
          avgPct: number;
        }>;
        if (seriesProgress.length === 0) return null;
        return (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">My Test Series Progress</h2>
            <div className="space-y-3">
              {seriesProgress.map((sp) => (
                <div
                  key={sp.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">{sp.title}</div>
                      <div className="text-[11px] font-semibold text-slate-600">
                        {sp.done} / {sp.total} Tests Completed ({sp.completionPct}%) • Avg Score: {sp.avgPct}%
                      </div>
                    </div>
                    <Link
                      href={`/test-series?series=${encodeURIComponent(sp.slug)}`}
                      className="text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] shrink-0"
                    >
                      Continue →
                    </Link>
                  </div>
                  <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#14347A] rounded-full transition-all"
                      style={{ width: `${sp.completionPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {/* Paused Tests (Continue Where You Left Off) */}
      {pausedEntries.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">Paused Tests — Continue</h2>
          <div className="space-y-2.5">
            {pausedEntries.map(([slug, rec]) => {
              const minsLeft = Math.max(1, Math.ceil(Number(rec?.timeLeft || 0) / 60));
              const ansCount = Object.keys(rec?.answers || {}).length;
              const info = resolveTestDisplay(slug, rec);
              const resumeHref = `/test-series/live-cbt?smartQuiz=${encodeURIComponent(slug)}${
                info.seriesSlug ? `&series=${encodeURIComponent(info.seriesSlug)}` : ""
              }${info.testId ? `&testId=${encodeURIComponent(info.testId)}` : ""}`;
              return (
                <div
                  key={slug}
                  className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">{info.title}</div>
                    <div className="text-[11px] font-semibold text-slate-600 truncate">
                      {info.seriesTitle ? `${info.seriesTitle} • ` : ""}
                      {ansCount} answered • ~{minsLeft} mins left
                    </div>
                  </div>
                  <Link
                    href={resumeHref}
                    className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" /> Resume Test
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Attempted Tests History */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">My Attempted Tests</h2>
          <Link href="/test-series" className="text-xs font-extrabold text-[#E60000] hover:underline">
            Explore All Tests →
          </Link>
        </div>

        {attemptEntries.length === 0 ? (
          <p className="text-xs text-slate-500 font-semibold py-4">
            You haven&apos;t submitted a test yet. Attempt a Free Demo or Live Test to track your performance here.
          </p>
        ) : (
          <div className="space-y-2.5">
            {attemptEntries.map(([slug, rec]) => {
              const sc = Number(rec?.lastScore ?? rec?.firstScore ?? 0);
              const mx = Math.max(1, Number(rec?.lastMax ?? rec?.firstMax ?? 100));
              const pct = Math.max(0, Math.min(100, (sc / mx) * 100));
              const scStr = Number.isInteger(sc) ? String(sc) : sc.toFixed(2).replace(/\.?0+$/, "");
              const info = resolveTestDisplay(slug, rec);
              const extraQuery = `${info.seriesSlug ? `&series=${encodeURIComponent(info.seriesSlug)}` : ""}${
                info.testId ? `&testId=${encodeURIComponent(info.testId)}` : ""
              }`;
              return (
                <div
                  key={slug}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">{info.title}</div>
                    {info.seriesTitle && (
                      <div className="text-[11px] font-semibold text-slate-500 truncate">{info.seriesTitle}</div>
                    )}
                    <div className="flex items-center gap-2.5">
                      <div className="eca-score-track flex-1 max-w-xs h-2 bg-slate-200 rounded-full overflow-hidden">
                        {pct > 0 && (
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${(() => {
                              const c = computeExamCutoff({ score: sc, maxMarks: mx, examHint: `${info.title} ${info.seriesTitle} ${slug}` });
                              return c.bottleStatus === "green"
                                ? "bg-emerald-500"
                                : c.bottleStatus === "yellow"
                                ? "bg-amber-400"
                                : "bg-[#E60000]";
                            })()}`}
                            style={{ width: `${pct}%` }}
                          />
                        )}
                      </div>
                      <span className="text-xs font-extrabold text-[#0B1B3D] tabular-nums inline-flex items-center gap-1.5">
                        <span>{scStr} / {mx}</span>
                        {Number(rec?.attempts) >= 2 && Number(rec?.lastScore ?? 0) > Number(rec?.firstScore ?? 0) && (
                          <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                            +{(Number(rec.lastScore) - Number(rec.firstScore)).toFixed(1).replace(/\.0$/, "")} ↑
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slug)}&mode=solutions${extraQuery}`}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
                    >
                      Solutions
                    </Link>
                    <Link
                      href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slug)}${extraQuery}`}
                      className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
                    >
                      Re-Attempt
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* My Saved Questions Revision Viewer (Clean, Collapsible, Lock-Protected) */}
      {savedQCount > 0 && (() => {
        const savedEntries: Array<{
          key: string;
          slug: string;
          qId: string;
          testTitle: string;
          seriesSlug: string;
          testId: string;
          isSubmitted: boolean;
          snap: any;
        }> = [];
        const slugSet = new Map<string, string>();
        for (const [slug, qMap] of Object.entries(savedQuestionsMap || {})) {
          if (!qMap || typeof qMap !== "object") continue;
          const isSub = Number(attempts[slug]?.attempts || 0) > 0;
          const info = resolveTestDisplay(slug, attempts[slug]);
          for (const [qId, val] of Object.entries(qMap)) {
            if (!val) continue;
            const snapObj = typeof val === "object" ? val : null;
            const resolvedTitle =
              info.title && info.title !== "Mock Test"
                ? info.title
                : String(snapObj?.t || info.title || "Mock Test");
            slugSet.set(slug, resolvedTitle);
            savedEntries.push({
              key: `${slug}::${qId}`,
              slug,
              qId,
              testTitle: resolvedTitle,
              seriesSlug: info.seriesSlug,
              testId: info.testId,
              isSubmitted: isSub,
              snap: snapObj,
            });
          }
        }
        if (savedEntries.length === 0) return null;
        const filteredSaved =
          savedQFilter === "all" ? savedEntries : savedEntries.filter((e) => e.slug === savedQFilter);
        const isHi = profile.preferredLang === "hi";

        return (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D] inline-flex items-center gap-1.5">
                <Bookmark className="w-4 h-4 text-[#14347A]" />
                <span>My Saved Questions ({savedEntries.length})</span>
              </h2>
              {slugSet.size >= 2 && (
                <select
                  value={savedQFilter}
                  onChange={(e) => setSavedQFilter(e.target.value)}
                  aria-label="Filter saved questions by test"
                  className="text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 max-w-[220px] truncate"
                >
                  <option value="all">All Tests ({savedEntries.length})</option>
                  {Array.from(slugSet.entries()).map(([sl, ttl]) => (
                    <option key={sl} value={sl}>
                      {ttl}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
              {filteredSaved.map((item) => {
                const qText = item.snap
                  ? (isHi ? item.snap.qHi || item.snap.qEn : item.snap.qEn || item.snap.qHi) || ""
                  : "";
                const ansText = item.snap
                  ? (isHi ? item.snap.ansHi || item.snap.ansEn : item.snap.ansEn || item.snap.ansHi) || ""
                  : "";
                const expText = item.snap
                  ? (isHi ? item.snap.expHi || item.snap.expEn : item.snap.expEn || item.snap.expHi) || ""
                  : "";
                const isOpen = Boolean(openSavedAnsMap[item.key]);
                const solHref = `/test-series/live-cbt?smartQuiz=${encodeURIComponent(item.slug)}&mode=solutions${
                  item.seriesSlug ? `&series=${encodeURIComponent(item.seriesSlug)}` : ""
                }${item.testId ? `&testId=${encodeURIComponent(item.testId)}` : ""}`;

                return (
                  <div
                    key={item.key}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-black bg-[#0B1B3D] text-white px-2 py-0.5 rounded-md">
                            Q.{item.qId}
                          </span>
                          <span className="text-[11px] font-bold text-[#14347A] truncate max-w-[240px]">
                            {item.testTitle}
                          </span>
                          {item.snap?.s && (
                            <span className="text-[10px] font-bold text-slate-600 bg-slate-200/70 px-2 py-0.5 rounded-md">
                              {item.snap.s}
                            </span>
                          )}
                        </div>
                        {qText ? (
                          <p className="text-xs sm:text-sm font-semibold text-slate-800 mt-1.5 leading-relaxed whitespace-pre-line">
                            {qText}
                          </p>
                        ) : (
                          <p className="text-xs font-semibold text-slate-500 mt-1">
                            Saved Question #{item.qId} — open in test solutions to revise.
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          removeSavedQuestionLocal(item.slug, item.qId);
                          loadLocal();
                        }}
                        title="Remove saved question"
                        aria-label="Remove saved question"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#E60000] hover:bg-red-50 transition shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70">
                      {!item.isSubmitted ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                          <Lock className="w-3 h-3 text-slate-400" />
                          <span>Submit test first to unlock answer &amp; explanation</span>
                        </span>
                      ) : (
                        <>
                          {item.snap?.c ? (
                            <button
                              type="button"
                              onClick={() =>
                                setOpenSavedAnsMap((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                              }
                              className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700 hover:text-emerald-800 transition"
                            >
                              {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              <span>{isOpen ? "Hide Answer" : "View Answer & Explanation"}</span>
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-500">Submitted</span>
                          )}
                          <Link
                            href={solHref}
                            className="text-[11px] font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition"
                          >
                            Open in Solutions →
                          </Link>
                        </>
                      )}
                    </div>

                    {item.isSubmitted && isOpen && item.snap?.c && (
                      <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80 space-y-1 text-xs">
                        <div className="font-extrabold text-emerald-800">
                          Correct Answer: ({item.snap.c}) {ansText}
                        </div>
                        {expText && (
                          <p className="text-slate-700 font-medium leading-relaxed whitespace-pre-line">
                            {expText}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* Active Devices Management (Max 2 Devices — Logged-in Students Only) */}
      {authUser && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">Active Devices (Max 2)</h2>
              <p className="text-[11px] font-semibold text-slate-500">
                Your account can stay logged in on up to 2 devices (e.g., 1 Mobile + 1 Laptop).
              </p>
            </div>
            <span className="text-[11px] font-extrabold text-[#14347A] bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-full">
              {activeDevices.length || 1} / 2 Active
            </span>
          </div>

          {devicesLoading && activeDevices.length === 0 ? (
            <div className="text-xs font-semibold text-slate-500 py-2">Loading active devices...</div>
          ) : activeDevices.length === 0 ? (
            <div className="text-xs font-semibold text-slate-500 py-2">
              This device is currently active.
            </div>
          ) : (
            <div className="space-y-2">
              {activeDevices.map((dev) => {
                const isCurrent = dev.deviceId === getOrCreateDeviceId();
                const isMobile = /android|iphone|ipad|mobile/i.test(dev.label || "");
                return (
                  <div
                    key={dev.deviceId}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#0B1B3D]/10 text-[#0B1B3D] flex items-center justify-center shrink-0">
                        {isMobile ? <Smartphone className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">
                            {dev.label || "Device"}
                          </span>
                          {isCurrent && (
                            <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
                              This Device
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500">
                          {formatLastSeen(dev.lastSeen)}
                        </div>
                      </div>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        disabled={revokingDeviceId === dev.deviceId}
                        onClick={() => handleRevokeDevice(dev.deviceId)}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-[#E60000] hover:bg-red-50 border border-red-200 px-3 py-1.5 rounded-lg transition disabled:opacity-50"
                      >
                        {revokingDeviceId === dev.deviceId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <LogOut className="w-3.5 h-3.5" />
                        )}
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Profile Settings Form */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">Profile &amp; Exam Preferences</h2>
        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              value={effectiveFullName}
              onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))}
              placeholder="NAME"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Mobile / WhatsApp (Optional)</label>
            <input
              type="tel"
              value={profile.phone || ""}
              onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
              placeholder="10-digit mobile number"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-600 mb-1">Target Exam</label>
            <select
              value={selectedExamDropdown}
              onChange={(e) => {
                const val = e.target.value;
                if (val === CUSTOM_EXAM_VALUE) {
                  setCustomExamMode(true);
                  if (PRESET_TARGET_EXAMS.includes(profile.targetExam || "")) {
                    setProfile((p) => ({ ...p, targetExam: "" }));
                  }
                } else {
                  setCustomExamMode(false);
                  setProfile((p) => ({ ...p, targetExam: val }));
                }
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 bg-white"
            >
              {PRESET_TARGET_EXAMS.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
              <option value={CUSTOM_EXAM_VALUE}>Other / Custom Exam (खुद लिखें)...</option>
            </select>
            {selectedExamDropdown === CUSTOM_EXAM_VALUE && (
              <input
                type="text"
                value={profile.targetExam || ""}
                onChange={(e) => setProfile((p) => ({ ...p, targetExam: e.target.value }))}
                placeholder="अपना Target Exam लिखें (जैसे: UKPSC, RAS, NDA...)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Preferred Language</label>
            <select
              value={profile.preferredLang || "hi"}
              onChange={(e) => setProfile((p) => ({ ...p, preferredLang: e.target.value as "en" | "hi" }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 bg-white"
            >
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={savingForm}
              className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl transition disabled:opacity-60"
            >
              {savingForm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{savingForm ? "Saving..." : "Save Profile"}</span>
            </button>
            {saveToast && <span className="text-xs font-extrabold text-emerald-700">{saveToast}</span>}
          </div>
        </form>
      </section>
    </div>
  );
}
