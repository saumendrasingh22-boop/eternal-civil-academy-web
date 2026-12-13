"use client";
import LiveAdminSectionFeed from "@/components/LiveAdminSectionFeed";
import FlagshipSchemesGrid from "@/components/FlagshipSchemesGrid";
import StateSchemesGrid from "@/components/StateSchemesGrid";

import React, { useState, useEffect } from "react";
import { STATES_LIST } from "@/lib/siteData";
import { loadNoCodeCms } from "@/lib/noCodeCmsStore";
import { Languages } from "lucide-react";

export default function SchemesPage() {
  const [scope, setScope] = useState<"central" | "state">("central");
  const [lang, setLang] = useState<"en" | "hi">("hi");
  const [statesList, setStatesList] = useState<string[]>(STATES_LIST);
  const [selectedState, setSelectedState] = useState("Uttar Pradesh");

  useEffect(() => {
    const sync = () => {
      const list = loadNoCodeCms().states;
      if (list.length > 0) setStatesList(list);
    };
    sync();
    window.addEventListener("eca-nocode-cms-updated", sync);
    return () => window.removeEventListener("eca-nocode-cms-updated", sync);
  }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D]">
          Schemes
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-xs text-xs font-extrabold">
            <Languages className="w-3.5 h-3.5 text-[#0B1B3D] mx-1.5" />
            <button
              onClick={() => setLang("en")}
              className={`px-3 py-1.5 rounded-lg transition ${
                lang === "en" ? "bg-[#0B1B3D] text-white" : "text-slate-700"
              }`}
            >
              English
            </button>
            <button
              onClick={() => setLang("hi")}
              className={`px-3 py-1.5 rounded-lg transition ${
                lang === "hi" ? "bg-[#E60000] text-white" : "text-slate-700"
              }`}
            >
              हिन्दी
            </button>
          </div>

          <div className="flex bg-white p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setScope("central")}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${
                scope === "central" ? "bg-[#0B1B3D] text-white" : "text-slate-700"
              }`}
            >
              Central Schemes
            </button>
            <button
              onClick={() => setScope("state")}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition ${
                scope === "state" ? "bg-[#E60000] text-white" : "text-slate-700"
              }`}
            >
              State Schemes
            </button>
          </div>
        </div>
      </div>

      {scope === "state" && (
        <div className="flex flex-wrap gap-2 mb-6">
          {statesList.map((st) => (
            <button
              key={st}
              onClick={() => setSelectedState(st)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border ${
                selectedState === st
                  ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                  : "bg-white text-slate-700 border-slate-200"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      )}

      {scope === "central" && <FlagshipSchemesGrid lang={lang} />}
      {scope === "state" && <StateSchemesGrid lang={lang} selectedState={selectedState} />}
      <LiveAdminSectionFeed sectionMatch="Schemes" />
    </div>
  );
}
