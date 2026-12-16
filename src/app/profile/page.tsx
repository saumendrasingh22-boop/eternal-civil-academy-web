"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  User,
  Cloud,
  LogOut,
  CheckCircle2,
  BookOpen,
  Play,
  Bookmark,
  Award,
  Save,
  RefreshCw,
  Camera,
  Copy,
  Check,
  Trash2,
  Loader2,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import {
  readLocalStudentSnapshot,
  pushStudentCloudNow,
  pullAndMergeStudentCloud,
  saveStudentProfilePatch,
  compressAvatarFile,
  formatStudentId,
  subscribeStudentSyncUpdates,
  logoutCurrentDeviceOnly,
  getCachedActiveDeviceCount,
  type StudentProfileMeta,
} from "@/lib/studentCloudSync";

const TARGET_EXAMS = ["UPSC CSE", "UPPSC PCS", "UPPSC RO/ARO", "BPSC", "MPPSC", "RPSC", "Other State PCS"];

export default function StudentProfilePage() {
  const [authUser, setAuthUser] = useState<{ id: string; studentCode: string; email: string; avatarUrl: string } | null>(null);
  const [profile, setProfile] = useState<StudentProfileMeta>({});
  const [attempts, setAttempts] = useState<Record<string, any>>({});
  const [paused, setPaused] = useState<Record<string, any>>({});
  const [savedQCount, setSavedQCount] = useState(0);
  const [approvedOrders, setApprovedOrders] = useState<any[]>([]);
  const [saveToast, setSaveToast] = useState("");
  const [savingForm, setSavingForm] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [activeDeviceCount, setActiveDeviceCount] = useState(1);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadLocal = () => {
    const snap = readLocalStudentSnapshot();
    setProfile(snap.profile || {});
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
    setActiveDeviceCount(getCachedActiveDeviceCount());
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
      const syncRes = await pushStudentCloudNow(true);
      showToast(syncRes.ok ? "✓ Photo updated & synced to cloud!" : "✓ Photo updated on this device!");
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
    showToast("Custom photo removed.");
  };

  const handleCopyId = async () => {
    const code = authUser?.studentCode || profile.studentCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {}
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingForm(true);
    try {
      // Only patch editable form fields so customAvatarDataUrl is never overwritten by stale form state
      const updated = saveStudentProfilePatch({
        fullName: (profile.fullName || "").trim(),
        phone: (profile.phone || "").trim(),
        targetExam: profile.targetExam || "UPSC CSE",
        preferredLang: profile.preferredLang || "hi",
      });
      setProfile(updated);
      const syncRes = await pushStudentCloudNow(true);
      showToast(syncRes.ok ? "✓ Profile saved & synced to cloud!" : "✓ Profile saved on this device!");
    } catch {
      showToast("Failed to save profile.");
    } finally {
      setSavingForm(false);
    }
  };

  const handleManualSync = async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    setSyncing(true);
    try {
      const { data } = await sb.auth.getSession();
      if (data?.session?.access_token) {
        await pullAndMergeStudentCloud(data.session.access_token, {
          id: authUser?.id,
          email: authUser?.email,
          fullName: profile.fullName,
          avatarUrl: authUser?.avatarUrl,
        });
        loadLocal();
        showToast("✓ Cloud Sync Complete!");
      }
    } finally {
      setSyncing(false);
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
  const studentCode = authUser?.studentCode || profile.studentCode || "";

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

      {/* Top Profile Header */}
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
                {(profile.fullName || authUser?.email || "S").charAt(0).toUpperCase()}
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
            <h1 className="text-lg sm:text-xl font-black truncate">
              {profile.fullName || (authUser ? authUser.email.split("@")[0] : "Guest Aspirant")}
            </h1>
            <p className="text-xs text-slate-300 truncate">
              {authUser ? authUser.email : "Login to sync your scores & unlocked courses across devices"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {studentCode && (
                <button
                  type="button"
                  onClick={handleCopyId}
                  title="Copy Student ID"
                  className="inline-flex items-center gap-1 text-[11px] font-mono font-extrabold bg-white/15 hover:bg-white/25 border border-white/25 px-2.5 py-0.5 rounded-full transition"
                >
                  <span>ID: {studentCode}</span>
                  {copiedId ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3 opacity-80" />}
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-white/10 border border-white/20 px-2.5 py-0.5 rounded-full">
                <Cloud className="w-3 h-3 text-[#FF9933]" />
                <span>{authUser ? "Cloud Sync Active" : "Local Device Mode"}</span>
              </span>
              {authUser && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 px-2.5 py-0.5 rounded-full">
                  <span>Devices: {activeDeviceCount}/2</span>
                </span>
              )}
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[11px] font-bold bg-white/10 hover:bg-white/20 border border-white/20 px-2.5 py-0.5 rounded-full transition"
              >
                <Camera className="w-3 h-3 text-[#FF9933]" />
                <span>{activeAvatar ? "Change Photo" : "Upload Photo"}</span>
              </button>
              {profile.customAvatarDataUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 text-[11px] font-bold bg-white/10 hover:bg-red-500/30 border border-white/20 px-2 py-0.5 rounded-full transition"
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
            <>
              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span>Sync Now</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </>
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

      {/* Live Toast Banner right below header */}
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

      {/* Active Paid Courses */}
      {approvedOrders.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">My Unlocked Courses</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {approvedOrders.map((ord, idx) => (
              <div
                key={ord.id || idx}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">{ord.itemTitle}</div>
                  <div className="text-[11px] font-bold text-emerald-700">Active &amp; Synced</div>
                </div>
                <Link
                  href="/test-series"
                  className="bg-[#0B1B3D] text-white text-xs font-extrabold px-3 py-1.5 rounded-lg shrink-0"
                >
                  Open →
                </Link>
              </div>
            ))}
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
              return (
                <div
                  key={slug}
                  className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200"
                >
                  <div>
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">{slug}</div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      {ansCount} answered • ~{minsLeft} mins left
                    </div>
                  </div>
                  <Link
                    href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slug)}`}
                    className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl"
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
              return (
                <div
                  key={slug}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">{slug}</div>
                    <div className="flex items-center gap-2.5">
                      <div className="eca-score-track flex-1 max-w-xs h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct >= 60 ? "bg-emerald-600" : pct >= 33 ? "bg-amber-500" : "bg-[#E60000]"}`}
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
                      href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slug)}&mode=solutions`}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
                    >
                      Solutions
                    </Link>
                    <Link
                      href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slug)}`}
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
              placeholder="Your Name"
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
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Target Exam</label>
            <select
              value={profile.targetExam || "UPSC CSE"}
              onChange={(e) => setProfile((p) => ({ ...p, targetExam: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 bg-white"
            >
              {TARGET_EXAMS.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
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
