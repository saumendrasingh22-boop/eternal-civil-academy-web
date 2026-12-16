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
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { computeExamCutoff } from "@/lib/examCutoffEngine";
import { readInstantCache } from "@/lib/instantCache";
import {
  readLocalStudentSnapshot,
  pushStudentCloudNow,
  saveStudentProfilePatch,
  compressAvatarFile,
  formatStudentId,
  subscribeStudentSyncUpdates,
  logoutCurrentDeviceOnly,
  type StudentProfileMeta,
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
  const [approvedOrders, setApprovedOrders] = useState<any[]>([]);
  const [testTitleMap, setTestTitleMap] = useState<
    Record<string, { title: string; titleHi?: string; seriesTitle?: string; seriesSlug?: string; testId?: string }>
  >({});
  const [courseTitleMap, setCourseTitleMap] = useState<Record<string, { title: string; titleHi?: string; seriesSlug?: string }>>({});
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
    setApprovedOrders((snap.orders || []).filter((o: any) => o?.status === "Approved"));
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
      const dataUrl = await compressAvatarFile(file);
      const updated = saveStudentProfilePatch({ customAvatarDataUrl: dataUrl });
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
    await pushStudentCloudNow(true);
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
  const displayName = (profile.fullName || "").trim() || "NAME";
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
                {profile.fullName?.trim() ? (
                  profile.fullName.trim().charAt(0).toUpperCase()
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
                        <div
                          className={`h-full rounded-full ${(() => {
                            const c = computeExamCutoff({ score: sc, maxMarks: mx, examHint: `${info.title} ${info.seriesTitle} ${slug}` });
                            return c.bottleStatus === "green"
                              ? "bg-emerald-500"
                              : c.bottleStatus === "yellow"
                              ? "bg-amber-400"
                              : "bg-[#E60000]";
                          })()}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-extrabold text-[#0B1B3D] tabular-nums">
                        {scStr} / {mx}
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

      {/* Profile Settings Form */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">Profile &amp; Exam Preferences</h2>
        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              value={profile.fullName || ""}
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
