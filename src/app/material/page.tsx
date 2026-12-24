"use client";
import SmartQuizzesFeed from "@/components/SmartQuizzesFeed";
import LiveAdminSectionFeed from "@/components/LiveAdminSectionFeed";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { BookCoverItem } from "@/lib/siteData";
import { getItemUnlockState } from "@/lib/paymentOrdersStore";
import DualPdfButton from "@/components/DualPdfButton";
import NcertBooksLibrary from "@/components/NcertBooksLibrary";
import DailyPdfArchiveSection from "@/components/DailyPdfArchiveSection";
import UpiUnlockModal from "@/components/UpiUnlockModal";
import { CheckCircle2, Flame } from "lucide-react";

export default function MaterialPage() {
  const [subTab, setSubTab] = useState<
    "ncert-books" | "ncert-crux" | "premium-notes" | "essay-editorial" | "daily-pdf"
  >("ncert-books");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const selectSubTab = (
    nextTab: "ncert-books" | "ncert-crux" | "premium-notes" | "essay-editorial" | "daily-pdf"
  ) => {
    setSubTab(nextTab);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", nextTab);
        window.history.pushState({ ecaMaterialTab: nextTab }, "", url.toString());
      } catch {}
    }
  };

  const [refreshTick, setRefreshTick] = useState(0);
  const [premiumBooks, setPremiumBooks] = useState<BookCoverItem[]>([]);
  const [booksLoading, setBooksLoading] = useState(true);

  useEffect(() => {
    const normalize = (arr: any[]) =>
      arr.map((b: any) => ({
        ...b,
        priceInr: Number(b?.priceInr || 0),
        isPaid: Number(b?.priceInr || 0) > 0,
      }));
    const loadBooks = () => {
      try {
        const raw = window.localStorage.getItem("eca_premium_books_v1");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setPremiumBooks(normalize(parsed));
        }
      } catch {}
    };
    loadBooks();
    fetch("/api/cms-state?key=premium_books")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.synced && Array.isArray(d.value)) {
          const norm = normalize(d.value);
          setPremiumBooks(norm);
          try {
            window.localStorage.setItem("eca_premium_books_v1", JSON.stringify(norm));
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setBooksLoading(false));
    window.addEventListener("eca-premium-books-updated", loadBooks);
    return () => window.removeEventListener("eca-premium-books-updated", loadBooks);
  }, []);

  useEffect(() => {
    const syncTabFromUrl = () => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab === "premium-notes") setSubTab("premium-notes");
      else if (tab === "essay-material" || tab === "essay-editorial" || tab === "editorial") setSubTab("essay-editorial");
      else if (tab === "daily-pdf") setSubTab("daily-pdf");
      else if (tab === "ncert-crux") setSubTab("ncert-crux");
      else setSubTab("ncert-books");
    };
    syncTabFromUrl();
    window.addEventListener("popstate", syncTabFromUrl);
    const handler = () => setRefreshTick((t) => t + 1);
    window.addEventListener("eca-upi-orders-updated", handler);
    return () => {
      window.removeEventListener("eca-upi-orders-updated", handler);
      window.removeEventListener("popstate", syncTabFromUrl);
    };
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8" data-tick={refreshTick}>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D]">
          Material
        </h1>

        {/* Global Language Filter inside Material Section (English & Hindi only, no translator icon) */}
        <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-sm text-xs font-extrabold">
          <button
            onClick={() => setLang("en")}
            className={`px-3 py-1.5 rounded-lg transition ${
              lang === "en" ? "bg-[#0B1B3D] text-white" : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            English
          </button>
          <button
            onClick={() => setLang("hi")}
            className={`px-3 py-1.5 rounded-lg transition ${
              lang === "hi" ? "bg-[#E60000] text-white" : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            हिन्दी
          </button>
        </div>
      </div>

      {/* Sub-Tabs: Clean 2-Row Layout (Row 1: NCERT Books | NCERT Crux | Premium Notes, Row 2: Essay Material / Editorial PDFs | Daily Current Affairs) */}
      <div className="bg-white p-1.5 rounded-xl border border-slate-200 mb-6 space-y-1.5">
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: "ncert-books", label: "NCERT Books" },
            { id: "ncert-crux", label: "NCERT Crux" },
            { id: "premium-notes", label: "Premium Notes" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => selectSubTab(tab.id as any)}
              className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-extrabold transition text-center whitespace-nowrap ${
                subTab === tab.id
                  ? "bg-[#E60000] text-white shadow-sm"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          <button
            onClick={() => selectSubTab("essay-editorial")}
            className={`min-w-0 px-1.5 sm:px-3.5 py-2 rounded-lg text-[10.5px] sm:text-xs font-extrabold transition text-center whitespace-nowrap truncate ${
              subTab === "essay-editorial"
                ? "bg-[#E60000] text-white shadow-sm"
                : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            Essay Material / Editorial PDFs
          </button>
          <button
            onClick={() => selectSubTab("daily-pdf")}
            className={`min-w-0 px-1.5 sm:px-3.5 py-2 rounded-lg text-[10.5px] sm:text-xs font-extrabold transition text-center whitespace-nowrap truncate ${
              subTab === "daily-pdf"
                ? "bg-[#E60000] text-white shadow-sm"
                : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            Daily Current Affairs PDF
          </button>
          <Link
            href="/trending-topics"
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-w-0 px-2.5 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-extrabold transition-all text-center whitespace-nowrap bg-gradient-to-r from-[#0B1B3D] to-[#173068] text-white hover:from-[#E60000] hover:to-[#C80000] shadow-sm ring-1 ring-[#0B1B3D]/10"
          >
            <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Trending Topics</span>
            <span className="px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide rounded bg-amber-300 text-[#0B1B3D] leading-none">
              New
            </span>
          </Link>
        </div>
      </div>

      {/* Sub-Tab 1: NCERT Books (Merged library including Class 6 History) */}
      {subTab === "ncert-books" && <NcertBooksLibrary lang={lang} />}

      {/* Sub-Tab 2: NCERT Crux (Live Admin Content Only) */}
      {subTab === "ncert-crux" && (
        <LiveAdminSectionFeed
          sectionMatch="NCERT Crux"
          hideHeader
          emptyTitle={lang === "hi" ? "NCERT Crux PDFs जल्द अपलोड होंगे" : "NCERT Crux PDFs Coming Soon"}
          emptyDescription={
            lang === "hi"
              ? "एडमिन पैनल से अपलोड किए गए सभी NCERT Crux PDFs यहाँ दिखेंगे।"
              : "Uploaded NCERT Crux PDFs will appear here automatically."
          }
        />
      )}

      {/* Sub-Tab 4: Combined Essay Material / Editorial PDFs */}
      {subTab === "essay-editorial" && (
        <div className="space-y-6">
          <LiveAdminSectionFeed
            sectionMatch="Essay"
            hideHeader
            emptyTitle={lang === "hi" ? "Essay Material जल्द अपलोड होगा" : "Essay Material Coming Soon"}
            emptyDescription={
              lang === "hi"
                ? "एडमिन पैनल से अपलोड किए गए Essay Material PDFs यहाँ दिखेंगे।"
                : "Uploaded Essay Material PDFs will appear here automatically."
            }
          />
          <LiveAdminSectionFeed
            sectionMatch="Editorial"
            hideHeader
            emptyTitle={lang === "hi" ? "Daily Editorial PDFs जल्द अपलोड होंगे" : "Daily Editorial PDFs Coming Soon"}
            emptyDescription={
              lang === "hi"
                ? "एडमिन पैनल से अपलोड किए गए Daily Editorial PDFs यहाँ दिखेंगे।"
                : "Uploaded Daily Editorial PDFs will appear here automatically."
            }
          />
        </div>
      )}

      {/* Sub-Tab 4: Daily Current Affairs PDFs (12-Month Dropdown Filter) */}
      {subTab === "daily-pdf" && <DailyPdfArchiveSection />}

      {/* Sub-Tab 6: Premium Notes (Real Uploaded Books from Supabase) */}
      {subTab === "premium-notes" && (
        booksLoading && premiumBooks.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
            {lang === "hi" ? "Premium Notes लोड हो रहे हैं..." : "Loading Premium Notes..."}
          </div>
        ) : premiumBooks.length === 0 ? (
          <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
            <p className="text-sm font-extrabold text-[#0B1B3D]">
              {lang === "hi" ? "अभी कोई Premium Notes उपलब्ध नहीं है" : "No Premium Notes Available Yet"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {premiumBooks.map((book) => {
              const unlockState = book.isPaid
                ? getItemUnlockState(book.id)
                : { status: "approved" as const };

              return (
                <div
                  key={book.id}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="relative aspect-[3/4] bg-slate-100">
                      <img
                        src={book.coverImage}
                        alt={book.title}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 right-2.5 bg-[#0B1B3D] text-white text-xs font-extrabold px-3 py-1 rounded-full">
                        {book.isPaid ? `₹${book.priceInr}` : "FREE"}
                      </span>
                    </div>
                    <div className="p-4">
                      <span className="text-[11px] font-bold text-slate-500">
                        {book.subject} • {lang === "hi" ? "हिन्दी" : "English"}
                      </span>
                      <h3 className="text-base font-extrabold text-[#0B1B3D] mt-0.5">{book.title}</h3>
                    </div>
                  </div>

                  <div className="px-4 pb-4">
                    {unlockState.status === "approved" ? (
                      <div className="flex items-center justify-between gap-2">
                        {book.isPaid && (
                          <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> Unlocked
                          </span>
                        )}
                        <DualPdfButton
                          title={book.title}
                          englishUrl={
                            book.isPaid &&
                            unlockState.utr &&
                            !String(book.englishPdfUrl || "").startsWith("http") &&
                            !String(book.englishPdfUrl || "").startsWith("#")
                              ? `/api/premium-download?file=${encodeURIComponent(book.englishPdfUrl)}&itemId=${encodeURIComponent(book.id)}&utr=${encodeURIComponent(unlockState.utr)}`
                              : book.englishPdfUrl
                          }
                          hindiUrl={
                            book.isPaid &&
                            unlockState.utr &&
                            !String(book.hindiPdfUrl || "").startsWith("http") &&
                            !String(book.hindiPdfUrl || "").startsWith("#")
                              ? `/api/premium-download?file=${encodeURIComponent(book.hindiPdfUrl)}&itemId=${encodeURIComponent(book.id)}&utr=${encodeURIComponent(unlockState.utr)}`
                              : book.hindiPdfUrl
                          }
                          compact
                        />
                      </div>
                    ) : (
                      <UpiUnlockModal
                        itemId={book.id}
                        itemType="premium_notes"
                        itemTitle={book.title}
                        priceInr={book.priceInr}
                        unlockStatus={unlockState.status}
                        pendingUtr={unlockState.utr}
                        onOrderSubmitted={() => setRefreshTick((t) => t + 1)}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      <SmartQuizzesFeed targetSection="material" />
    </div>
  );
}
