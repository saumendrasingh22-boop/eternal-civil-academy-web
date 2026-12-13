"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Download, Search } from "lucide-react";

export interface NcertBookItem {
  id: string;
  className: string;
  subject: string;
  edition?: "New NCERT" | "Old NCERT" | string;
  medium: "en" | "hi";
  title: string;
  pdfUrl: string;
  sizeMb?: number;
  fileName?: string;
}

const DEFAULT_SUBJECTS = [
  "History",
  "Geography",
  "Polity",
  "Economy",
  "Science",
  "Environment",
  "Art & Culture",
  "Sociology",
  "Mathematics",
  "General",
];

const DEFAULT_CLASSES = [
  "All Classes",
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
  "Class 11",
  "Class 12",
  "Combined",
];

function resolveDownloadUrl(rawUrl: string): string {
  const u = String(rawUrl || "").trim();
  if (!u) return "#";
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//i.test(u)) {
    return `/api/test-series-download?variant=media&url=${encodeURIComponent(u)}`;
  }
  return u;
}

export default function NcertBooksLibrary({ lang = "en" }: { lang?: "en" | "hi" }) {
  const [books, setBooks] = useState<NcertBookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEdition, setSelectedEdition] = useState<"All" | "New NCERT" | "Old NCERT">("All");
  const [selectedSubject, setSelectedSubject] = useState<string>("All");
  const [selectedClass, setSelectedClass] = useState<string>("All Classes");
  const [query, setQuery] = useState("");

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem("eca_fast_ncert_v1");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setBooks(parsed);
          setLoading(false);
        }
      }
    } catch {}
    fetch("/api/ncert-books")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.books)) {
          setBooks(d.books);
          try {
            sessionStorage.setItem("eca_fast_ncert_v1", JSON.stringify(d.books));
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const langMatchedBooks = useMemo(() => {
    const byLang = books.filter((b) => b.medium === lang);
    return byLang.length > 0 ? byLang : books;
  }, [books, lang]);

  const editionMatchedBooks = useMemo(() => {
    if (selectedEdition === "All") return langMatchedBooks;
    return langMatchedBooks.filter((b) => (b.edition || "New NCERT") === selectedEdition);
  }, [langMatchedBooks, selectedEdition]);

  const subjects = useMemo(() => {
    const extra = Array.from(new Set(editionMatchedBooks.map((b) => b.subject).filter(Boolean)));
    const ordered = ["All", ...DEFAULT_SUBJECTS];
    for (const s of extra) {
      if (!ordered.includes(s)) ordered.push(s);
    }
    return ordered;
  }, [editionMatchedBooks]);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return editionMatchedBooks.filter((b) => {
      if (selectedSubject !== "All" && b.subject !== selectedSubject) return false;
      if (selectedClass !== "All Classes" && b.className !== selectedClass) return false;
      if (q) {
        const hay = `${b.title} ${b.subject} ${b.className} ${b.edition || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [editionMatchedBooks, selectedSubject, selectedClass, query]);

  const countForEdition = (ed: "All" | "New NCERT" | "Old NCERT") =>
    ed === "All"
      ? langMatchedBooks.length
      : langMatchedBooks.filter((b) => (b.edition || "New NCERT") === ed).length;

  const countForSubject = (subj: string) =>
    subj === "All"
      ? editionMatchedBooks.length
      : editionMatchedBooks.filter((b) => b.subject === subj).length;

  const countForClass = (cls: string) =>
    cls === "All Classes"
      ? editionMatchedBooks.filter((b) => selectedSubject === "All" || b.subject === selectedSubject).length
      : editionMatchedBooks.filter(
          (b) => (selectedSubject === "All" || b.subject === selectedSubject) && b.className === cls
        ).length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5">
      {/* Edition Switcher: All | New NCERT | Old NCERT (Locked 1-Row Grid on Mobile, Clean Flex on Laptop) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pb-3 border-b border-slate-100">
        <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto sm:flex sm:items-center sm:gap-2">
          {(["All", "New NCERT", "Old NCERT"] as const).map((ed) => {
            const cnt = countForEdition(ed);
            return (
              <button
                key={ed}
                type="button"
                onClick={() => setSelectedEdition(ed)}
                className={`px-2 sm:px-3.5 py-2 sm:py-1.5 rounded-xl text-[11px] sm:text-xs font-extrabold border transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  selectedEdition === ed
                    ? ed === "Old NCERT"
                      ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                      : "bg-[#0B1B3D] text-white border-[#0B1B3D] shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400"
                }`}
              >
                <span className="truncate">
                  {ed === "All" ? (lang === "hi" ? "सभी NCERT" : "All NCERTs") : ed}
                </span>
                {cnt > 0 && (
                  <span
                    className={`hidden sm:inline-flex text-[10px] px-1.5 rounded-full ${
                      selectedEdition === ed ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={lang === "hi" ? "किताब, कक्षा या विषय खोजें..." : "Search book, class, subject..."}
            className="w-full pl-9 pr-3 py-2 sm:py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:border-[#0B1B3D]"
          />
        </div>
      </div>

      {/* 1. Subject Filter (Zero-Shift 3-Col Mobile Grid, Clean Wrap on Laptop) */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="text-xs font-extrabold text-[#0B1B3D] uppercase">
            1. Subject
          </div>
          {!loading && (
            <span className="text-[11px] font-bold text-slate-500">
              {filteredBooks.length} {lang === "hi" ? "किताबें" : filteredBooks.length === 1 ? "Book" : "Books"}
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
          {subjects.map((subj) => {
            const cnt = countForSubject(subj);
            return (
              <button
                key={subj}
                type="button"
                onClick={() => setSelectedSubject(subj)}
                className={`px-2 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-bold border transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  selectedSubject === subj
                    ? "bg-[#0B1B3D] text-white border-[#0B1B3D] shadow-xs"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0B1B3D]/40"
                }`}
              >
                <span className="truncate">{subj}</span>
                {cnt > 0 && (
                  <span
                    className={`hidden sm:inline-flex text-[10px] font-extrabold px-1.5 rounded-full ${
                      selectedSubject === subj
                        ? "bg-white/20 text-white"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Class Filter (Zero-Shift 4-Col Mobile Grid, Clean Wrap on Laptop) */}
      <div>
        <div className="text-xs font-extrabold text-[#E60000] uppercase mb-2">
          2. Class
        </div>
        <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
          {DEFAULT_CLASSES.map((cls) => {
            const cnt = countForClass(cls);
            return (
              <button
                key={cls}
                type="button"
                onClick={() => setSelectedClass(cls)}
                className={`px-1.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold border transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  selectedClass === cls
                    ? "bg-[#E60000] text-white border-[#E60000] shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:border-[#E60000]/40"
                }`}
              >
                <span className="truncate">{cls}</span>
                {cnt > 0 && (
                  <span
                    className={`hidden sm:inline-flex text-[10px] font-extrabold px-1.5 rounded-full ${
                      selectedClass === cls
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {cnt}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Book Cards */}
      <div className="pt-4 border-t border-slate-100">
        {loading ? (
          <div className="py-8 text-center text-xs font-bold text-slate-500">
            {lang === "hi" ? "NCERT किताबें लोड हो रही हैं..." : "Loading NCERT Books..."}
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-1">
            <div className="text-xs font-extrabold text-[#0B1B3D]">
              {books.length === 0
                ? lang === "hi"
                  ? "NCERT किताबें जल्द अपलोड की जा रही हैं"
                  : "NCERT Books Uploading Soon"
                : lang === "hi"
                ? "इस फ़िल्टर में कोई किताब नहीं मिली"
                : "No books found for this filter"}
            </div>
            {books.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedEdition("All");
                  setSelectedSubject("All");
                  setSelectedClass("All Classes");
                  setQuery("");
                }}
                className="text-[11px] font-extrabold text-[#E60000] hover:underline"
              >
                {lang === "hi" ? "सभी किताबें दिखाएं" : "Show All NCERT Books"}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredBooks.map((book) => {
              const isOld = (book.edition || "New NCERT") === "Old NCERT";
              return (
                <div
                  key={book.id}
                  className="flex items-center justify-between gap-3 bg-slate-50 hover:bg-white border border-slate-200 hover:border-[#0B1B3D]/40 p-4 rounded-xl transition"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold">
                      <span className="bg-[#0B1B3D] text-white px-2 py-0.5 rounded-md">
                        {book.className}
                      </span>
                      <span className="bg-red-50 text-[#E60000] border border-red-200 px-2 py-0.5 rounded-md">
                        {book.subject}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border ${
                          isOld
                            ? "bg-amber-100 text-amber-900 border-amber-300"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200"
                        }`}
                      >
                        {isOld ? "OLD NCERT" : "NEW NCERT"}
                      </span>
                      <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded-md">
                        {book.medium === "hi" ? "हिन्दी" : "English"}
                      </span>
                      {book.sizeMb ? (
                        <span className="text-slate-500">{book.sizeMb} MB</span>
                      ) : null}
                    </div>
                    <h3 className="text-sm font-extrabold text-[#0B1B3D] leading-snug flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#E60000] shrink-0" />
                      <span className="truncate">{book.title}</span>
                    </h3>
                  </div>

                  <a
                    href={resolveDownloadUrl(book.pdfUrl)}
                    download
                    className="shrink-0 inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl shadow-xs transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{lang === "hi" ? "PDF" : "Download"}</span>
                  </a>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
