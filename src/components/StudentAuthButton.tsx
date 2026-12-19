"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  User,
  X,
  Mail,
  CheckCircle2,
  Cloud,
  Loader2,
  Camera,
  LogOut,
  Award,
  Copy,
  Check,
  Trash2,
  Pencil,
  ChevronRight,
  Phone,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import {
  pullAndMergeStudentCloud,
  readLocalStudentSnapshot,
  saveStudentProfilePatch,
  pushStudentCloudNow,
  uploadStudentAvatarToCloud,
  deleteStudentAvatarFromCloud,
  formatStudentId,
  subscribeStudentSyncUpdates,
  verifyDeviceSession,
  logoutCurrentDeviceOnly,
} from "@/lib/studentCloudSync";

interface AuthUserSummary {
  id: string;
  studentCode: string;
  email: string;
  name: string;
  googleAvatarUrl: string;
}


function FourBoxPinInput({
  idPrefix,
  label,
  value,
  onChange,
  disabled,
}: {
  idPrefix: string;
  label: string;
  value: string;
  onChange: (nextVal: string) => void;
  disabled?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);
  const digits = [0, 1, 2, 3].map((i) => value[i] || "");

  const setDigitAt = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, "");
    if (clean.length > 1) {
      const merged = (value.slice(0, idx) + clean).replace(/\D/g, "").slice(0, 4);
      onChange(merged);
      const nextFocus = Math.min(3, merged.length);
      refs.current[nextFocus]?.focus();
      return;
    }
    const arr = [0, 1, 2, 3].map((i) => value[i] || "");
    arr[idx] = clean;
    onChange(arr.join("").slice(0, 4));
    if (clean && idx < 3) {
      refs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (digits[idx]) {
        const arr = [0, 1, 2, 3].map((i) => value[i] || "");
        arr[idx] = "";
        onChange(arr.join(""));
      } else if (idx > 0) {
        const arr = [0, 1, 2, 3].map((i) => value[i] || "");
        arr[idx - 1] = "";
        onChange(arr.join(""));
        refs.current[idx - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      refs.current[idx - 1]?.focus();
      e.preventDefault();
    } else if (e.key === "ArrowRight" && idx < 3) {
      refs.current[idx + 1]?.focus();
      e.preventDefault();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    refs.current[Math.min(3, pasted.length)]?.focus();
  };

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={`${idPrefix}-0`}
        className="block text-[11px] font-extrabold uppercase tracking-wide text-slate-600"
      >
        {label}
      </label>
      <div className="grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((idx) => (
          <input
            key={idx}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            id={`${idPrefix}-${idx}`}
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={1}
            autoComplete="new-password"
            disabled={disabled}
            required
            aria-label={`${label} digit ${idx + 1}`}
            value={digits[idx]}
            onChange={(e) => setDigitAt(idx, e.target.value)}
            onKeyDown={(e) => handleKeyDown(idx, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.currentTarget.select()}
            className={`w-full h-11 rounded-xl border-2 text-center text-base font-black text-slate-900 bg-white focus:outline-none focus:border-[#0B1B3D] focus:ring-2 focus:ring-[#14347A]/25 transition ${
              digits[idx] ? "border-[#14347A]" : "border-slate-300"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export default function StudentAuthButton({
  size = "md",
  enableGlobalModalListener = true,
}: {
  size?: "sm" | "md";
  enableGlobalModalListener?: boolean;
} = {}) {
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [customPhoto, setCustomPhoto] = useState<string>("");
  const [customName, setCustomName] = useState<string>("");
  const [modalOpen, setModalOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [authTab, setAuthTab] = useState<"login" | "register" | "forgot">("login");
  const [fullNameInput, setFullNameInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [email, setEmail] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [confirmPinInput, setConfirmPinInput] = useState("");
  const [forgotIdentifier, setForgotIdentifier] = useState("");
  const [needsPinSetup, setNeedsPinSetup] = useState(false);
  const [isPremiumUser, setIsPremiumUser] = useState(false);
  const [setupName, setSetupName] = useState("");
  const [setupPhone, setSetupPhone] = useState("");
  const [setupPin, setSetupPin] = useState("");
  const [setupConfirmPin, setSetupConfirmPin] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [popoverToast, setPopoverToast] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [revokedNotice, setRevokedNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuWrapperRef = useRef<HTMLDivElement | null>(null);
  const [drawerDragX, setDrawerDragX] = useState(0);
  const [drawerDragging, setDrawerDragging] = useState(false);
  const dragRef = useRef<{ x: number; y: number; time: number; locked: null | "h" | "v"; moved: boolean } | null>(null);

  const refreshLocalProfile = () => {
    const snap = readLocalStudentSnapshot();
    setCustomPhoto(snap.profile?.customAvatarDataUrl || "");
    setCustomName(snap.profile?.fullName || "");
    const paid =
      Array.isArray(snap.orders) &&
      snap.orders.some(
        (o: any) =>
          o &&
          (o.isApproved === true || String(o.status || "").trim().toLowerCase() === "approved")
      );
    setIsPremiumUser(paid);
  };

  const showPopoverToast = (text: string) => {
    setPopoverToast(text);
    window.setTimeout(() => setPopoverToast(""), 2400);
  };

  useEffect(() => {
    setMounted(true);
    refreshLocalProfile();
    const unsubSync = subscribeStudentSyncUpdates(refreshLocalProfile);

    const sb = getSupabaseBrowserClient();
    if (!sb) {
      return () => unsubSync();
    }

    const applySession = (session: any, registerDevice: boolean) => {
      const u = session?.user;
      if (!u) {
        setUser(null);
        return;
      }
      const meta = u.user_metadata || {};
      const summary: AuthUserSummary = {
        id: u.id,
        studentCode: formatStudentId(u.id),
        email: u.email || "",
        name: meta.full_name || meta.name || "",
        googleAvatarUrl: meta.avatar_url || meta.picture || "",
      };
      setUser(summary);

      const syncedUser = window.sessionStorage.getItem("eca_cloud_pulled_uid_v2");
      const needsPull = syncedUser !== u.id;
      const hasPhoneAndPin = Boolean(meta.pin_configured && meta.phone);
      const checkProfileCompletion = () => {
        if (!enableGlobalModalListener) return;
        try {
          if (window.localStorage.getItem(`eca_pin_done_${u.id}`) === "1") {
            setNeedsPinSetup(false);
            return;
          }
          if (window.sessionStorage.getItem(`eca_pin_dismissed_${u.id}`) === "1") {
            setNeedsPinSetup(false);
            return;
          }
        } catch {}
        const snap = readLocalStudentSnapshot();
        const hasPurchasedCourse =
          Array.isArray(snap.orders) &&
          snap.orders.some(
            (o: any) =>
              o &&
              (o.isApproved === true || String(o.status || "").trim().toLowerCase() === "approved")
          );
        // Free / non-paying users should NEVER see the Purchase Protection popup
        if (!hasPurchasedCourse) {
          setNeedsPinSetup(false);
          return;
        }
        const localOk = Boolean(
          ((snap.profile as any)?.pinConfigured && snap.profile?.phone) ||
          (meta.pin_configured && (meta.phone || snap.profile?.phone))
        );
        if (!hasPhoneAndPin && !localOk) {
          setSetupName(snap.profile?.fullName || summary.name || "");
          setSetupPhone(snap.profile?.phone || String(meta.phone || ""));
          setNeedsPinSetup(true);
        } else {
          try {
            window.localStorage.setItem(`eca_pin_done_${u.id}`, "1");
          } catch {}
          setNeedsPinSetup(false);
        }
      };

      if (needsPull && session?.access_token) {
        try {
          window.sessionStorage.setItem("eca_cloud_pulled_uid_v2", u.id);
        } catch {}
        void pullAndMergeStudentCloud(session.access_token, {
          id: summary.id,
          email: summary.email,
          fullName: summary.name,
          avatarUrl: summary.googleAvatarUrl,
          registerDevice,
        }).then(() => {
          refreshLocalProfile();
          checkProfileCompletion();
        });
      } else {
        refreshLocalProfile();
        checkProfileCompletion();
      }
    };

    sb.auth.getSession().then(({ data }) => {
      if (data?.session) {
        // Returning session: validate against 2-device limit (registerDevice=false)
        applySession(data.session, false);
        if (enableGlobalModalListener) {
          void verifyDeviceSession(true);
        }
      }
    });

    const { data: listener } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) {
        // Explicit sign-in registers this device (and evicts oldest if > 2 devices)
        const isFreshLogin = window.sessionStorage.getItem("eca_fresh_login_pending") === "1";
        if (isFreshLogin) {
          try {
            window.sessionStorage.removeItem("eca_fresh_login_pending");
            window.sessionStorage.removeItem("eca_cloud_pulled_uid_v2");
          } catch {}
        }
        applySession(session, isFreshLogin);
        setModalOpen(false);
        setOtpSent(false);
        setOtpCode("");
        setMsg(null);
        setRevokedNotice(false);
      } else if (event === "USER_UPDATED" && session) {
        applySession(session, false);
      } else if (event === "SIGNED_OUT") {
        setUser(null);
        setProfileMenuOpen(false);
        try {
          window.sessionStorage.removeItem("eca_cloud_pulled_uid_v2");
        } catch {}
      }
    });

    const openTrigger = () => {
      if (!enableGlobalModalListener) return;
      setMsg(null);
      setProfileMenuOpen(false);
      setModalOpen(true);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void verifyDeviceSession(false);
      }
    };

    const onRevoked = () => {
      setUser(null);
      setProfileMenuOpen(false);
      if (enableGlobalModalListener) {
        setRevokedNotice(true);
      }
    };

    const onOrdersUpdated = () => {
      if (!enableGlobalModalListener) return;
      sb.auth.getSession().then(({ data }) => {
        if (data?.session) {
          applySession(data.session, false);
        }
      }).catch(() => {});
    };

    if (enableGlobalModalListener) {
      window.addEventListener("eca-open-login-modal", openTrigger);
      window.addEventListener("eca-upi-orders-updated", onOrdersUpdated);
      document.addEventListener("visibilitychange", onVisibility);
    }
    window.addEventListener("eca-device-revoked", onRevoked);

    return () => {
      unsubSync();
      listener?.subscription?.unsubscribe();
      if (enableGlobalModalListener) {
        window.removeEventListener("eca-open-login-modal", openTrigger);
        window.removeEventListener("eca-upi-orders-updated", onOrdersUpdated);
        document.removeEventListener("visibilitychange", onVisibility);
      }
      window.removeEventListener("eca-device-revoked", onRevoked);
    };
  }, [enableGlobalModalListener]);

  useEffect(() => {
    if (!profileMenuOpen) {
      setEditingName(false);
      setDrawerDragX(0);
      setDrawerDragging(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [profileMenuOpen]);

  const finishLeftDrag = (dx: number, startTime: number) => {
    const dt = Math.max(1, Date.now() - startTime);
    const vx = Math.abs(dx) / dt;
    if (dx < -65 || (dx < -28 && vx > 0.45)) {
      setProfileMenuOpen(false);
    }
    setDrawerDragging(false);
    setDrawerDragX(0);
    dragRef.current = null;
  };

  const handleLeftTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    dragRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), locked: null, moved: false };
  };

  const handleLeftTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (!st.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      st.locked = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
    }
    if (st.locked !== "h") return;
    const clamped = Math.min(0, dx);
    st.moved = true;
    setDrawerDragging(true);
    setDrawerDragX(clamped);
  };

  const handleLeftTouchEnd = () => {
    const st = dragRef.current;
    if (!st) return;
    if (st.moved) {
      finishLeftDrag(drawerDragX, st.time);
    } else {
      dragRef.current = null;
    }
  };

  const handleLeftMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startTime = Date.now();
    let locked: null | "h" | "v" = null;
    let lastDx = 0;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!locked) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        locked = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      }
      if (locked !== "h") return;
      const clamped = Math.min(0, dx);
      lastDx = clamped;
      setDrawerDragging(true);
      setDrawerDragX(clamped);
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (locked === "h") {
        finishLeftDrag(lastDx, startTime);
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    try {
      const avatarUrlOrData = await uploadStudentAvatarToCloud(file);
      saveStudentProfilePatch({ customAvatarDataUrl: avatarUrlOrData });
      setCustomPhoto(avatarUrlOrData);
      const syncRes = await pushStudentCloudNow(true);
      showPopoverToast(syncRes.ok ? "Photo updated & synced!" : "Photo updated!");
    } catch (err: any) {
      showPopoverToast(err?.message || "Photo upload failed");
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemoveCustomPhoto = async () => {
    saveStudentProfilePatch({ customAvatarDataUrl: "" });
    setCustomPhoto("");
    await Promise.all([deleteStudentAvatarFromCloud(), pushStudentCloudNow(true)]);
    showPopoverToast("Photo removed");
  };

  const handleSaveQuickName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim();
    if (!cleaned) return;
    saveStudentProfilePatch({ fullName: cleaned });
    setCustomName(cleaned);
    setEditingName(false);
    const syncRes = await pushStudentCloudNow(true);
    showPopoverToast(syncRes.ok ? "Name updated & synced!" : "Name updated!");
  };

  const handleCopyId = async () => {
    if (!user?.studentCode) return;
    try {
      await navigator.clipboard.writeText(user.studentCode);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {}
  };

  const handleLogout = async () => {
    await logoutCurrentDeviceOnly();
    setUser(null);
    setProfileMenuOpen(false);
  };

  const handleGoogleLogin = async () => {
    const sb = getSupabaseBrowserClient();
    if (!sb) {
      setMsg({ type: "err", text: "Cloud login is not configured yet." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      try {
        window.sessionStorage.setItem("eca_fresh_login_pending", "1");
      } catch {}
      const returnPath = `${window.location.pathname}${window.location.search}`;
      // Prefer direct eternalcivilacademy.com Google OAuth (hides supabase.co from Google screen & emails)
      try {
        const chk = await fetch("/api/auth/google/start?check=1", { cache: "no-store" });
        const chkData = await chk.json().catch(() => ({}));
        if (chk.ok && chkData?.configured) {
          window.location.href = `/api/auth/google/start?returnTo=${encodeURIComponent(returnPath)}`;
          return;
        }
      } catch {}

      const redirectTo = `${window.location.origin}${returnPath}`;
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

  const handleMobilePinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneInput.replace(/\D/g, "").slice(-10);
    const cleanPin = pinInput.replace(/\D/g, "");
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setMsg({ type: "err", text: "Please enter a valid 10-digit mobile number." });
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setMsg({ type: "err", text: "Please enter your 4-digit PIN." });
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
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resolve_phone", phone: cleanPhone, pin: cleanPin }),
      });
      const d = await res.json();
      if (!res.ok || !d?.email || !d?.encodedPassword) {
        setMsg({ type: "err", text: d?.error || "Account not found." });
        return;
      }
      try {
        window.sessionStorage.setItem("eca_fresh_login_pending", "1");
      } catch {}
      const { error } = await sb.auth.signInWithPassword({
        email: d.email,
        password: d.encodedPassword,
      });
      if (error) {
        setMsg({ type: "err", text: "Incorrect 4-digit PIN. Use Forgot PIN if needed." });
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Login failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleMobileRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneInput.replace(/\D/g, "").slice(-10);
    const cleanPin = pinInput.replace(/\D/g, "");
    const cleanConfirm = confirmPinInput.replace(/\D/g, "");
    const cleanEmail = email.trim().toLowerCase();

    if (fullNameInput.trim().length < 2) {
      setMsg({ type: "err", text: "Please enter your full name." });
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setMsg({ type: "err", text: "Please enter a valid 10-digit mobile number." });
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMsg({ type: "err", text: "Valid Email ID is mandatory for PIN recovery." });
      return;
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      setMsg({ type: "err", text: "New PIN must be exactly 4 digits." });
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setMsg({ type: "err", text: "New PIN and Confirm PIN do not match." });
      return;
    }
    const sb = getSupabaseBrowserClient();
    if (!sb) return;

    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register",
          fullName: fullNameInput.trim(),
          phone: cleanPhone,
          email: cleanEmail,
          pin: cleanPin,
          confirmPin: cleanConfirm,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg({ type: "err", text: d?.error || "Could not create account." });
        return;
      }
      try {
        window.sessionStorage.setItem("eca_fresh_login_pending", "1");
      } catch {}
      const { error } = await sb.auth.signInWithPassword({
        email: d.email,
        password: d.encodedPassword,
      });
      if (error) {
        setMsg({ type: "err", text: error.message });
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Registration failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotIdentifier.trim()) {
      setMsg({ type: "err", text: "Enter your registered Mobile Number or Email ID." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "forgot_pin",
          identifier: forgotIdentifier.trim(),
          origin: window.location.origin,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg({ type: "err", text: d?.error || "Could not send reset email." });
        return;
      }
      setMsg({
        type: "ok",
        text: `PIN reset link sent to ${d.maskedEmail}! Open your Email and tap the link to set a new 4-digit PIN.`,
      });
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Failed to send reset link." });
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteGoogleProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = setupPhone.replace(/\D/g, "").slice(-10);
    const cleanPin = setupPin.replace(/\D/g, "");
    const cleanConfirm = setupConfirmPin.replace(/\D/g, "");
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setMsg({ type: "err", text: "Please enter a valid 10-digit mobile number." });
      return;
    }
    if (!/^\d{4}$/.test(cleanPin) || cleanPin !== cleanConfirm) {
      setMsg({ type: "err", text: "New PIN and Confirm PIN must be matching 4 digits." });
      return;
    }
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) {
        setMsg({ type: "err", text: "Session expired. Please login again." });
        return;
      }
      const res = await fetch("/api/student-auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "complete_profile_pin",
          fullName: setupName.trim(),
          phone: cleanPhone,
          pin: cleanPin,
          confirmPin: cleanConfirm,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.ok) {
        setMsg({ type: "err", text: d?.error || "Could not save profile." });
        return;
      }
      try {
        if (user?.id) {
          window.localStorage.setItem(`eca_pin_done_${user.id}`, "1");
        }
      } catch {}
      saveStudentProfilePatch({
        fullName: setupName.trim() || undefined,
        phone: cleanPhone,
        pinConfigured: true,
      } as any);
      setNeedsPinSetup(false);
      setSetupPin("");
      setSetupConfirmPin("");
      setMsg(null);
      // Re-sign-in cleanly with the newly set PIN because Supabase invalidates old JWTs on password change
      if (d.email && d.encodedPassword) {
        await sb.auth.signInWithPassword({
          email: d.email,
          password: d.encodedPassword,
        }).catch(() => {});
      } else {
        await sb.auth.refreshSession().catch(() => {});
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err?.message || "Save failed." });
    } finally {
      setBusy(false);
    }
  };

  const sanitizeName = (v?: string) => {
    const t = String(v || "").trim();
    if (!t || /^(owner|super\s*admin(\s*\(owner\))?|admin|user|student)$/i.test(t)) return "";
    return t;
  };
  const resolvedName = sanitizeName(customName) || sanitizeName(user?.name);
  const displayName = resolvedName || "NAME";
  const activeAvatar = customPhoto || user?.googleAvatarUrl || "";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div ref={menuWrapperRef} className="relative shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoUpload}
        className="hidden"
        aria-label="Upload profile photo"
      />

      {user ? (
        <button
          type="button"
          onClick={() => setProfileMenuOpen((v) => !v)}
          title={displayName}
          aria-label="Open Student Profile Menu"
          className={`relative group flex items-center justify-center ${size === "sm" ? "w-8 h-8" : "w-9 h-9 sm:w-10 sm:h-10"} rounded-full ring-2 ring-[#FF9933] hover:ring-white bg-[#14347A] shadow-md transition shrink-0 focus:outline-none`}
        >
          {activeAvatar ? (
            <img
              src={activeAvatar}
              alt={displayName}
              className="w-full h-full rounded-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="w-full h-full rounded-full bg-gradient-to-br from-[#FF9933] to-amber-500 text-[#0B1B3D] text-sm sm:text-base font-black flex items-center justify-center">
              {initial}
            </span>
          )}
          <span
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0B1B3D]"
            aria-hidden="true"
          />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setMsg(null);
            setModalOpen(true);
          }}
          title="Student Login / Profile"
          aria-label="Student Login"
          className={`relative group flex items-center justify-center ${size === "sm" ? "w-8 h-8" : "w-9 h-9 sm:w-10 sm:h-10"} rounded-full bg-gradient-to-br from-[#14347A] to-[#0B1B3D] ring-2 ring-white/40 hover:ring-[#FF9933] text-white shadow-md transition shrink-0 focus:outline-none`}
        >
          {activeAvatar ? (
            <img
              src={activeAvatar}
              alt="Student"
              className="w-full h-full rounded-full object-cover"
            />
          ) : (
            <User className="w-4 h-4 sm:w-5 sm:h-5 text-white stroke-[2.2]" />
          )}
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 bg-[#FF9933] text-[#0B1B3D] text-[8px] sm:text-[8.5px] font-black leading-none px-1.5 py-[2px] rounded-full shadow tracking-tight uppercase whitespace-nowrap">
            Login
          </span>
        </button>
      )}

      {/* Smooth Left Slide-In Student Profile Drawer (Swipe / Drag Left to Close) */}
      {mounted &&
        user &&
        createPortal(
          <div
            className={`fixed inset-0 z-[10040] ${
              profileMenuOpen ? "pointer-events-auto" : "pointer-events-none"
            }`}
            aria-hidden={!profileMenuOpen}
          >
            {/* Fading Backdrop */}
            <div
              onClick={() => setProfileMenuOpen(false)}
              style={{
                opacity: profileMenuOpen
                  ? drawerDragging
                    ? Math.max(0.08, 1 - Math.abs(drawerDragX) / 280)
                    : 1
                  : 0,
              }}
              className={`absolute inset-0 bg-slate-950/45 backdrop-blur-[1px] ${
                drawerDragging ? "transition-none" : "transition-opacity duration-300 ease-out"
              }`}
            />

            {/* Left Slide-In Panel */}
            <aside
              role="dialog"
              aria-label="Student Profile Drawer"
              onTouchStart={handleLeftTouchStart}
              onTouchMove={handleLeftTouchMove}
              onTouchEnd={handleLeftTouchEnd}
              onTouchCancel={handleLeftTouchEnd}
              onMouseDown={handleLeftMouseDown}
              style={{
                transform: profileMenuOpen
                  ? `translate3d(${drawerDragX}px, 0, 0)`
                  : "translate3d(-100%, 0, 0)",
                touchAction: "pan-y",
              }}
              className={`fixed top-0 left-0 bottom-0 z-[10041] w-[82vw] max-w-[320px] bg-white text-slate-900 border-r border-slate-200 shadow-2xl flex flex-col overflow-hidden select-none ${
                drawerDragging
                  ? "transition-none"
                  : "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              }`}
            >
              {/* Drawer Header */}
              <div className="bg-gradient-to-br from-[#0B1B3D] via-[#102552] to-[#14347A] text-white p-4 pt-5 relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen(false)}
                  aria-label="Close Profile Drawer"
                  className="absolute top-3 right-3 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-3 pr-8">
                  <div className="relative shrink-0">
                    {activeAvatar ? (
                      <img
                        src={activeAvatar}
                        alt={displayName}
                        className="w-14 h-14 rounded-full object-cover border-2 border-[#FF9933]"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-[#FF9933] text-[#0B1B3D] text-xl font-black flex items-center justify-center border-2 border-white/30">
                        {initial}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => fileInputRef.current?.click()}
                      title="फोटो लगाएँ / बदलें"
                      aria-label="Change Profile Photo"
                      className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#FF9933] hover:bg-amber-400 text-[#0B1B3D] flex items-center justify-center shadow ring-2 ring-[#0B1B3D] transition"
                    >
                      {photoBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 stroke-[2.4]" />
                      )}
                    </button>
                  </div>

                  <div className="min-w-0 flex-1">
                    {editingName ? (
                      <form onSubmit={handleSaveQuickName} className="flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={nameDraft}
                          onChange={(e) => setNameDraft(e.target.value)}
                          placeholder="NAME"
                          className="w-full min-w-0 px-2 py-1 rounded-md text-xs font-bold text-slate-900 bg-white focus:outline-none select-text"
                        />
                        <button
                          type="submit"
                          className="px-2 py-1 rounded-md bg-[#FF9933] text-[#0B1B3D] text-[11px] font-black shrink-0"
                        >
                          Save
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <div className="text-[16px] font-extrabold tracking-tight truncate">{displayName}</div>
                        <button
                          type="button"
                          onClick={() => {
                            setNameDraft(resolvedName || "");
                            setEditingName(true);
                          }}
                          title="Edit Name"
                          className="p-1 rounded-md bg-white/10 hover:bg-white/20 text-white shrink-0"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div className="text-xs text-slate-300 truncate mt-0.5">{user.email}</div>
                    {isPremiumUser && (
                      <div className="mt-1.5">
                        <span className="inline-flex items-center px-2 py-[2px] rounded-md text-[10px] font-bold tracking-wider uppercase bg-white/15 text-slate-100 border border-white/25">
                          Premium
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {popoverToast && (
                  <div className="mt-2.5 text-[11px] font-extrabold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 rounded-lg px-2.5 py-1 text-center">
                    {popoverToast}
                  </div>
                )}
              </div>

              {/* Drawer Actions */}
              <div className="p-3.5 space-y-2.5 flex-1 overflow-y-auto">
                <Link
                  href="/profile"
                  onClick={() => setProfileMenuOpen(false)}
                  className="group w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100 hover:border-slate-300 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#14347A]/10 text-[#14347A] flex items-center justify-center shrink-0">
                      <Award className="w-[18px] h-[18px] stroke-[2.2]" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-bold tracking-[-0.01em] text-[#0B1B3D] leading-snug">
                        My Profile &amp; Performance
                      </div>
                      <div className="text-[11.5px] font-medium text-slate-500 truncate mt-0.5">
                        Scores, progress &amp; saved questions
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#0B1B3D] group-hover:translate-x-0.5 transition shrink-0" />
                </Link>

                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="group w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-slate-100 hover:border-slate-300 transition text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
                      <Camera className="w-[18px] h-[18px] stroke-[2.2]" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-bold tracking-[-0.01em] text-[#0B1B3D] leading-snug">
                        {photoBusy ? "Uploading Photo..." : "Upload / Change Photo"}
                      </div>
                      <div className="text-[11.5px] font-medium text-slate-500 truncate mt-0.5">
                        Update your profile picture
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#0B1B3D] group-hover:translate-x-0.5 transition shrink-0" />
                </button>

                {customPhoto && (
                  <button
                    type="button"
                    onClick={handleRemoveCustomPhoto}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>Remove Custom Photo</span>
                  </button>
                )}

                <div className="border-t border-slate-200/80 my-2" />

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-red-200/80 bg-red-50/60 hover:bg-red-50 text-[#E60000] transition text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-red-100 text-[#E60000] flex items-center justify-center shrink-0">
                      <LogOut className="w-[18px] h-[18px] stroke-[2.2]" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14.5px] font-bold tracking-[-0.01em] leading-snug">
                        Logout
                      </div>
                      <div className="text-[11.5px] font-medium text-red-600/80 truncate mt-0.5">
                        Sign out from this device
                      </div>
                    </div>
                  </div>
                </button>
              </div>

              {/* Subtle bottom swipe hint */}
              <div className="px-4 py-2.5 border-t border-slate-100 text-[10px] font-semibold text-slate-400 text-center">
                ← Swipe left or tap outside to close
              </div>
            </aside>
          </div>,
          document.body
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
                  <span>OR MOBILE NUMBER + 4-DIGIT PIN</span>
                  <span className="flex-1 h-px bg-slate-200" />
                </div>

                {/* Login / Register / Forgot Tabs */}
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-extrabold">
                  <button
                    type="button"
                    onClick={() => { setAuthTab("login"); setMsg(null); }}
                    className={`py-2 rounded-lg transition ${authTab === "login" ? "bg-[#0B1B3D] text-white shadow-xs" : "text-slate-600 hover:text-[#0B1B3D]"}`}
                  >
                    Mobile + PIN Login
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAuthTab("register"); setMsg(null); }}
                    className={`py-2 rounded-lg transition ${authTab === "register" ? "bg-[#0B1B3D] text-white shadow-xs" : "text-slate-600 hover:text-[#0B1B3D]"}`}
                  >
                    New Registration
                  </button>
                </div>

                {authTab === "login" ? (
                  <form onSubmit={handleMobilePinLogin} className="space-y-2.5">
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, "").slice(0, 10))}
                        placeholder="10-Digit Mobile Number"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                      />
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                        placeholder="4-Digit PIN"
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-black tracking-[0.35em] text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => { setAuthTab("forgot"); setMsg(null); }}
                        className="text-[11px] font-bold text-[#14347A] hover:underline"
                      >
                        Forgot 4-Digit PIN?
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full flex items-center justify-center gap-2 bg-[#0B1B3D] hover:bg-[#14347A] text-white text-sm font-extrabold py-2.5 rounded-xl transition disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                      <span>Login with Mobile &amp; PIN</span>
                    </button>
                  </form>
                ) : authTab === "register" ? (
                  <form onSubmit={handleMobileRegister} autoComplete="on" className="space-y-3">
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        name="name"
                        autoComplete="name"
                        required
                        value={fullNameInput}
                        onChange={(e) => setFullNameInput(e.target.value)}
                        placeholder="Full Name"
                        className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                      />
                    </div>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        name="tel"
                        autoComplete="tel"
                        inputMode="numeric"
                        maxLength={10}
                        required
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, "").slice(0, 10))}
                        placeholder="10-Digit Mobile Number"
                        className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                      />
                    </div>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="eca-register-email"
                        type="email"
                        name="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Email ID (Tap for 1-Click Autofill)"
                        className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                      />
                    </div>
                    <div className="space-y-2.5 pt-0.5">
                      <FourBoxPinInput
                        idPrefix="eca-reg-pin"
                        label="Generate PIN"
                        value={pinInput}
                        onChange={setPinInput}
                        disabled={busy}
                      />
                      <FourBoxPinInput
                        idPrefix="eca-reg-confirm-pin"
                        label="Confirm PIN"
                        value={confirmPinInput}
                        onChange={setConfirmPinInput}
                        disabled={busy}
                      />
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] leading-snug text-amber-950 font-semibold">
                      <strong className="font-extrabold">Important:</strong> Remember this 4-Digit PIN carefully — it is required to keep your account and all purchased Test Series &amp; Batches safe.
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full flex items-center justify-center gap-2 bg-[#E60000] hover:bg-red-700 text-white text-sm font-extrabold py-2.5 rounded-xl transition disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                      <span>Create Account &amp; Login</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleForgotPin} className="space-y-2.5">
                    <div className="text-xs text-slate-600 font-semibold">
                      Enter your registered Mobile Number or Email ID to receive a PIN Reset link on your Email:
                    </div>
                    <input
                      type="text"
                      required
                      value={forgotIdentifier}
                      onChange={(e) => setForgotIdentifier(e.target.value)}
                      placeholder="10-Digit Mobile or Email ID"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="flex-1 bg-[#0B1B3D] hover:bg-[#14347A] text-white text-sm font-extrabold py-2.5 rounded-xl transition disabled:opacity-60"
                      >
                        {busy ? "Sending..." : "Send Reset Link"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAuthTab("login"); setMsg(null); }}
                        className="px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                      >
                        Back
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

      {mounted &&
        revokedNotice &&
        createPortal(
          <div
            className="fixed inset-0 z-[10060] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setRevokedNotice(false)}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-[#E60000] text-white px-5 py-3.5 flex items-center justify-between">
                <h3 className="text-sm font-black">2-Device Limit Reached</h3>
                <button
                  type="button"
                  onClick={() => setRevokedNotice(false)}
                  aria-label="Close notice"
                  className="p-1 rounded-lg bg-white/15 hover:bg-white/25 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3.5">
                <p className="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">
                  आपका अकाउंट 2 अन्य डिवाइस पर लॉगिन हो गया है (अधिकतम 2 डिवाइस की अनुमति है), इसलिए इस डिवाइस से ऑटो-लॉगआउट कर दिया गया है।
                </p>
                <p className="text-[11px] text-slate-500">
                  Your account is active on 2 other devices. Log in again to use it on this device.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRevokedNotice(false);
                      setModalOpen(true);
                    }}
                    className="flex-1 bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs font-extrabold py-2.5 rounded-xl transition"
                  >
                    Login Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevokedNotice(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {mounted &&
        user &&
        needsPinSetup &&
        enableGlobalModalListener &&
        createPortal(
          <div className="fixed inset-0 z-[10055] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
              <div className="bg-[#0B1B3D] text-white px-5 py-4 flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-[#FF9933] shrink-0" />
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold leading-tight">
                      Purchase Protection
                    </h2>
                    <p className="text-[11px] text-slate-300">
                      Secure your purchased courses with your Mobile Number &amp; 4-Digit PIN
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      if (user?.id) window.sessionStorage.setItem(`eca_pin_dismissed_${user.id}`, "1");
                    } catch {}
                    setNeedsPinSetup(false);
                    setMsg(null);
                  }}
                  aria-label="Close"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCompleteGoogleProfile} className="p-5 space-y-3">
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={setupName}
                    onChange={(e) => setSetupName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                  />
                </div>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={setupPhone}
                    onChange={(e) => setSetupPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    placeholder="10-Digit Mobile Number"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#14347A]"
                  />
                </div>
                <div className="space-y-2.5">
                  <FourBoxPinInput
                    idPrefix="eca-setup-pin"
                    label="Generate PIN"
                    value={setupPin}
                    onChange={setSetupPin}
                    disabled={busy}
                  />
                  <FourBoxPinInput
                    idPrefix="eca-setup-confirm-pin"
                    label="Confirm PIN"
                    value={setupConfirmPin}
                    onChange={setSetupConfirmPin}
                    disabled={busy}
                  />
                </div>
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-[11.5px] leading-snug text-amber-950 font-semibold">
                  <strong className="font-extrabold">Important:</strong> Please remember your Mobile Number and 4-Digit PIN carefully. This will serve as your Profile ID and Purchase Protection for accessing your purchased courses.
                </div>
                {msg && (
                  <div className="rounded-xl px-3.5 py-2 text-xs font-bold bg-red-50 border border-red-200 text-[#E60000]">
                    {msg.text}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full bg-[#E60000] hover:bg-red-700 text-white text-sm font-extrabold py-2.5 rounded-xl transition disabled:opacity-60"
                >
                  {busy ? "Saving..." : "Save & Continue"}
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
