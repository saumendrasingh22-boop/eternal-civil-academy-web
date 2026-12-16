"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import {
  Search,
  X,
  GraduationCap,
  Newspaper,
  BookOpen,
  Bell,
  FileCheck2,
  ClipboardList,
} from "lucide-react";
import { STATES_LIST } from "@/lib/siteData";
import { loadBatches, type BatchItem } from "@/lib/batchesStore";
import { loadPremiumBooks } from "@/lib/premiumBooksStore";
import { loadNoCodeCms } from "@/lib/noCodeCmsStore";
import { STUDENT_HUB_TOOLS } from "@/lib/studentHubCatalog";
import { BilingualCurrentAffairItem } from "@/lib/bilingualCaMap";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";

interface SearchHit {
  type:
    | "Test Series"
    | "Mock Test"
    | "Batch"
    | "Current Affairs"
    | "Material"
    | "Notification"
    | "Student Tool"
    | "State Special";
  title: string;
  subtitle: string;
  href: string;
}

export default function GlobalSearchModal() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [liveArticles, setLiveArticles] = useState<BilingualCurrentAffairItem[]>([]);
  const [liveSeries, setLiveSeries] = useState<TestSeriesProgram[]>([]);
  const [liveBatches, setLiveBatches] = useState<BatchItem[]>([]);
  const [loadedOnce, setLoadedOnce] = useState(false);

  // Laptop keyboard shortcut: Ctrl+K / Cmd+K to open, Escape to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || loadedOnce) return;
    setLoadedOnce(true);

    fetch("/api/test-series-programs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.programs)) setLiveSeries(d.programs);
      })
      .catch(() => {});

    fetch("/api/batches", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = Array.isArray(d?.batches) ? d.batches : Array.isArray(d?.items) ? d.items : [];
        if (list.length > 0) setLiveBatches(list);
      })
      .catch(() => {});

    fetch("/api/current-affairs?limit=30", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.articles)) setLiveArticles(d.articles);
      })
      .catch(() => {});
  }, [open, loadedOnce]);

  const results = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const wantsSeriesGeneric =
      q.includes("test") || q.includes("series") || q.includes("mock") || q.includes("टेस्ट");
    const wantsBatchGeneric = q.includes("batch") || q.includes("course") || q.includes("बैच");

    // 1. Live Test Series Programs
    const seriesHits: SearchHit[] = liveSeries
      .filter((p) => {
        if (wantsSeriesGeneric && q.length <= 12) return true;
        const hay = `${p.titleEn || ""} ${p.titleHi || ""} ${p.examTag || ""} ${p.slug || ""} ${(p.highlights || []).join(" ")} test series mock`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 6)
      .map((p) => {
        const tCount = (p.tests || []).length;
        const planned = Number(p.totalPlannedTests) || tCount;
        return {
          type: "Test Series",
          title: p.titleEn || p.titleHi || p.slug,
          subtitle: `${p.examTag || "Exam"} • ${planned} Tests • ${p.priceInr ? `₹${p.priceInr}` : "FREE"}`,
          href: `/test-series?series=${encodeURIComponent(p.slug || p.id)}`,
        };
      });

    // 2. Individual Mock Tests inside Live Series
    const mockTestHits: SearchHit[] = [];
    for (const p of liveSeries) {
      for (const t of p.tests || []) {
        const hay = `${t.titleEn || ""} ${t.titleHi || ""} ${t.syllabus || ""} ${p.examTag || ""} ${p.titleEn || ""}`.toLowerCase();
        if (hay.includes(q)) {
          mockTestHits.push({
            type: "Mock Test",
            title: t.titleEn || t.titleHi || `Test ${t.testNumber || ""}`,
            subtitle: `${p.titleEn || p.examTag}${t.isDemoFree ? " • Free Demo" : ""}`,
            href: `/test-series?series=${encodeURIComponent(p.slug || p.id)}&test=${encodeURIComponent(t.id)}`,
          });
          if (mockTestHits.length >= 5) break;
        }
      }
      if (mockTestHits.length >= 5) break;
    }

    // 3. Live Batches (prefer live API, fallback to local store)
    const batchSource = liveBatches.length > 0 ? liveBatches : loadBatches();
    const batches: SearchHit[] = batchSource
      .filter((b) => {
        if (wantsBatchGeneric && q.length <= 10) return true;
        return `${b.title} ${b.examTag} ${b.batchType} ${b.description || ""} batch course`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 5)
      .map((b) => ({
        type: "Batch",
        title: b.title,
        subtitle: `${b.examTag} • ${b.isPaid ? `₹${b.priceInr}` : "FREE"}`,
        href: `/batches?batch=${encodeURIComponent(b.slug || b.id)}`,
      }));

    // 4. Current Affairs
    const ca: SearchHit[] = liveArticles
      .filter((a) =>
        `${a.title} ${a.titleHi || ""} ${a.examRelevance} ${a.stateName || ""} ${a.whyInNews}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 4)
      .map((a) => ({
        type: "Current Affairs",
        title: a.title,
        subtitle: `${a.examRelevance} • ${a.date}`,
        href: `/current-affairs/${a.slug}`,
      }));

    // 5. Material / Premium Books
    const books: SearchHit[] = loadPremiumBooks()
      .filter((bk) => `${bk.title} ${bk.subject}`.toLowerCase().includes(q))
      .slice(0, 4)
      .map((bk) => ({
        type: "Material",
        title: bk.title,
        subtitle: `${bk.subject} • ${bk.isPaid ? `₹${bk.priceInr}` : "FREE"}`,
        href: "/material?tab=premium-notes",
      }));

    // 6. Notifications
    const notifs: SearchHit[] = loadNoCodeCms()
      .notifications.filter((n) => `${n.title} ${n.commission}`.toLowerCase().includes(q))
      .slice(0, 3)
      .map((n) => ({
        type: "Notification",
        title: n.title,
        subtitle: `${n.commission} • ${n.date}`,
        href: "/notifications",
      }));

    // 7. Student Hub Tools
    const tools: SearchHit[] = STUDENT_HUB_TOOLS.filter((t) =>
      `${t.title} ${t.description} ${t.badge} ${t.keywords.join(" ")}`.toLowerCase().includes(q)
    )
      .slice(0, 4)
      .map((t) => ({
        type: "Student Tool",
        title: t.title,
        subtitle: `${t.category} • ${t.badge}`,
        href: `/student-hub/${t.slug}`,
      }));

    // 8. State Special
    const statePages: SearchHit[] = STATES_LIST.filter((st) =>
      `${st} state special current affairs gk`.toLowerCase().includes(q)
    ).map((st) => ({
      type: "State Special",
      title: `${st} Special Current Affairs & State GS`,
      subtitle: "Bilingual (English & हिन्दी)",
      href: `/state-special/${st.toLowerCase().replace(/\s+/g, "-")}`,
    }));

    return [...seriesHits, ...mockTestHits, ...batches, ...ca, ...books, ...tools, ...statePages, ...notifs];
  }, [query, open, liveSeries, liveBatches, liveArticles]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold transition"
        aria-label="Search Website"
        title="Search Test Series, Batches, Current Affairs, Notes... (Ctrl+K)"
      >
        <Search className="w-3.5 h-3.5 text-yellow-400" />
        <span className="hidden xl:inline">Search</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-start justify-center pt-16 px-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-slate-200">
              <Search className="w-4 h-4 text-[#E60000] shrink-0" />
              <input
                type="text"
                autoFocus
                placeholder="Search Test Series, Batches, UPSC, UPPSC, RO/ARO, Notes..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="flex-1 text-sm text-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Search"
                className="text-slate-400 hover:text-slate-700 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-96 overflow-y-auto p-3">
              {!query.trim() ? (
                <div className="text-center py-6 space-y-2.5">
                  <div className="text-xs text-slate-500">
                    Try searching <strong>Test Series</strong>, <strong>Batches</strong>,{" "}
                    <strong>UPSC</strong>, <strong>UPPSC</strong>, <strong>RO/ARO</strong>, or{" "}
                    <strong>BPSC</strong>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {["Test Series", "Batches", "UPSC", "UPPSC", "RO ARO", "BPSC"].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setQuery(chip)}
                        className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-[11px] font-bold transition"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              ) : results.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-500">
                  No matching items found for &ldquo;{query}&rdquo;.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {results.map((r, idx) => (
                    <Link
                      key={`${r.type}-${idx}`}
                      href={r.href}
                      onClick={() => setOpen(false)}
                      className="flex items-start gap-3 p-2.5 rounded-xl hover:bg-slate-50 transition"
                    >
                      <div className="mt-0.5 text-[#E60000] shrink-0">
                        {r.type === "Test Series" ? (
                          <FileCheck2 className="w-4 h-4" />
                        ) : r.type === "Mock Test" ? (
                          <ClipboardList className="w-4 h-4" />
                        ) : r.type === "Batch" ? (
                          <GraduationCap className="w-4 h-4" />
                        ) : r.type === "Current Affairs" ? (
                          <Newspaper className="w-4 h-4" />
                        ) : r.type === "Material" ? (
                          <BookOpen className="w-4 h-4" />
                        ) : (
                          <Bell className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-[#0B1B3D]">
                            {r.type}
                          </span>
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-[#0B1B3D] truncate mt-0.5">
                          {r.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{r.subtitle}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
