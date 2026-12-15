"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { User, X, Mail, CheckCircle2, Cloud, Loader2 } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { pullAndMergeStudentCloud } from "@/lib/studentCloudSync";

interface AuthUserSummary {
  id: string;
  email: string;
  name: string;
  avatarUrl: string;
}

export default function StudentAuthButton() {
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setMounted(true);
    const sb = getSupabaseBrowserClient();
    if (!sb) return;

    const applySession = (session: any, shouldSync: boolean) => {
      const u = session?.user;
      if (!u) {
        setUser(null);
        return;
      }
      const meta = u.user_metadata || {};
      const summary: AuthUserSummary = {
        id: u.id,
        email: u.email || "",
        name: meta.full_name || meta.name || (u.email ? u.email.split("@")[0] : "Student"),
        avatarUrl: meta.avatar_url || meta.picture || "",
      };
      setUser(summary);
      if (shouldSync && session?.access_token) {
        void pullAndMergeStudentCloud(session.access_token, {
          email: summary.email,
          fullName: summary.name,
          avatarUrl: summary.avatarUrl,
        });
      }
    };

    sb.auth.getSession().then(({ data }) => {
      if (data?.session) {
        const syncedFlag = window.sessionStorage.getItem("eca_cloud_pulled_v1");
        applySession(data.session, !syncedFlag);
        if (!syncedFlag) {
          try {
            window.sessionStorage.setItem("eca_cloud_pulled_v1", "1");
          } catch {}
        }
      }
    });

    const { data: listener } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) {
        applySession(session, true);
        setModalOpen(false);
        setOtpSent(false);
        setOtpCode("");
        setMsg(null);
      } else if (event === "SIGNED_OUT") {
        setUser(null);
        try {
          window.sessionStorage.removeItem("eca_cloud_pulled_v1");
        } catch {}
      }
    });

    const openTrigger = () => {
      setMsg(null);
      setModalOpen(true);
    };
    window.addEventListener("eca-open-login-modal", openTrigger);

    return () => {
      listener?.subscription?.unsubscribe();
      window.removeEventListener("eca-open-login-modal", openTrigger);
    };
  }, []);

  const handleGoogleLogin = async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      setMsg({ type: "err", text: "Cloud login is not configured yet." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const redirectTo = `${window.location.origin}${window.location.pathname}${window.location.search}`;
      const { error } = await sb.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) {
        setMsg({ type: "err", text: error.message });
        setBusy(false);
      }
    } catch (e: any) {
      setMsg({ type: "err", text: e?.message || "Google sign-in failed." });
      setBusy(false);
    }
  };

  const handleSendEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setMsg({ type: "err", text: "Please enter a valid email address." });
      return;
    }
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      setMsg({ type: "err", text: "Cloud login is not configured yet." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await sb.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/profile`,
        },
      });
      if (error) {
        setMsg({ type: "err", text: error.message });
      } else {
        setOtpSent(true);
        setMsg({
          type: "ok",
          text: "Login link & 6-digit code sent to your Email! Enter the code below or tap the link in your inbox.",
        });
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Failed to send code." });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otpCode.trim();
    if (code.length < 6) {
      setMsg({ type: "err", text: "Please enter the 6-digit code from your email." });
      return;
    }
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await sb.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: code,
        type: "email",
      });
      if (error) {
        setMsg({ type: "err", text: error.message });
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Invalid code." });
    } finally {
      setBusy(false);
    }
  };

  const initial = (user?.name || "S").charAt(0).toUpperCase();

  return (
    <>
      {user ? (
        <Link
          href="/profile"
          title={`My Profile (${user.name})`}
          aria-label="My Profile"
          className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 border border-white/25 rounded-lg px-2 py-1 text-white text-xs font-extrabold transition shrink-0"
        >
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              className="w-5 h-5 rounded-full object-cover border border-white/40"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="w-5 h-5 rounded-full bg-[#FF9933] text-[#0B1B3D] text-[11px] font-black flex items-center justify-center">
              {initial}
            </span>
          )}
          <span className="hidden md:inline max-w-[84px] truncate">{user.name.split(" ")[0]}</span>
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => {
            setMsg(null);
            setModalOpen(true);
          }}
          title="Student Login / Cloud Sync"
          aria-label="Student Login"
          className="inline-flex items-center gap-1 bg-white/15 hover:bg-white/25 border border-white/25 rounded-lg px-2.5 py-1.5 text-white text-[11px] sm:text-xs font-extrabold transition shrink-0"
        >
          <User className="w-3.5 h-3.5" />
          <span>Login</span>
        </button>
      )}

      {mounted &&
        modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10050] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="bg-[#0B1B3D] text-white px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Cloud className="w-5 h-5 text-[#FF9933]" />
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold leading-tight">
                      Student Login &amp; Cloud Sync
                    </h2>
                    <p className="text-[11px] text-slate-300">
                      Save scores, paused tests &amp; courses across devices
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close login modal"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* 1-Click Google Login */}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center gap-2.5 bg-white hover:bg-slate-50 border-2 border-slate-200 text-slate-800 text-sm font-extrabold py-3 px-4 rounded-xl shadow-xs transition disabled:opacity-60"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.94H1.28v3.1A12 12 0 0 0 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.3A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.58.38-2.3V6.6H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.4l4-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.94 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.28 6.6l4 3.1C6.23 6.87 8.88 4.76 12 4.76z"
                    />
                  </svg>
                  <span>Continue with Google (1-Click)</span>
                </button>

                <div className="flex items-center gap-3 text-[11px] font-bold text-slate-400">
                  <span className="flex-1 h-px bg-slate-200" />
                  <span>OR LOGIN WITH EMAIL</span>
                  <span className="flex-1 h-px bg-slate-200" />
                </div>

                {!otpSent ? (
                  <form onSubmit={handleSendEmailOtp} className="space-y-2.5">
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your Email address"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full flex items-center justify-center gap-2 bg-[#0B1B3D] hover:bg-[#14347A] text-white text-sm font-extrabold py-2.5 rounded-xl transition disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                      <span>Send Login Code to Email</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-2.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="Enter 6-digit code from Email"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-center text-base font-black tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold py-2.5 rounded-xl transition disabled:opacity-60"
                      >
                        {busy ? "Verifying..." : "Verify & Login"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setOtpCode("");
                        }}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                      >
                        Change
                      </button>
                    </div>
                  </form>
                )}

                {msg && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-xs font-bold flex items-start gap-2 ${
                      msg.type === "ok"
                        ? "bg-emerald-50 border border-emerald-200 text-emerald-800"
                        : "bg-red-50 border border-red-200 text-[#E60000]"
                    }`}
                  >
                    {msg.type === "ok" ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : null}
                    <span>{msg.text}</span>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                  Your existing local test attempts, paused tests &amp; unlocked courses are automatically merged safely into your account.
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
