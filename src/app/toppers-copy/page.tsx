"use client";
import LiveAdminSectionFeed from "@/components/LiveAdminSectionFeed";

import React, { useState } from "react";
import { Languages } from "lucide-react";

export default function ToppersCopyPage() {
  const [medium, setMedium] = useState<"en" | "hi">("en");

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D]">
          Toppers&apos; Copy
        </h1>

        <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-xs text-xs font-extrabold">
          <Languages className="w-3.5 h-3.5 text-[#0B1B3D] mx-1.5" />
          <button
            onClick={() => setMedium("en")}
            className={`px-3.5 py-1.5 rounded-lg transition ${
              medium === "en" ? "bg-[#0B1B3D] text-white" : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            English Medium
          </button>
          <button
            onClick={() => setMedium("hi")}
            className={`px-3.5 py-1.5 rounded-lg transition ${
              medium === "hi" ? "bg-[#E60000] text-white" : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            Hindi Medium (हिन्दी)
          </button>
        </div>
      </div>

      <LiveAdminSectionFeed
        sectionMatch="Toppers"
        hideHeader
        emptyTitle={
          medium === "hi"
            ? "Toppers' Copy PDFs जल्द अपलोड होंगी"
            : "Toppers' Copy PDFs Coming Soon"
        }
        emptyDescription={
          medium === "hi"
            ? "एडमिन पैनल से अपलोड की गई सभी टॉपर्स की उत्तर पुस्तिकाएँ यहाँ दिखेंगी।"
            : "Uploaded evaluated topper answer booklets will appear here automatically."
        }
      />
    </div>
  );
}
