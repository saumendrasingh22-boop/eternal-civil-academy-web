"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Landmark, Star } from "lucide-react";
import type { FlagshipScheme } from "@/lib/flagshipSchemesData";
import { readInstantCache, writeInstantCache } from "@/lib/instantCache";

export default function FlagshipSchemesGrid({ lang }: { lang: "en" | "hi" }) {
  const [schemes, setSchemes] = useState<FlagshipScheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const isHi = lang === "hi";

  useEffect(() => {
    let active = true;
    const cached = readInstantCache<FlagshipScheme[]>("eca_flagship_schemes_v1", 7 * 24 * 60 * 60 * 1000);
    if (Array.isArray(cached) && cached.length > 0) {
      setSchemes(cached);
      setLoading(false);
    }
    fetch("/api/schemes-data?type=flagship")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !Array.isArray(d?.items)) return;
        setSchemes(d.items);
        writeInstantCache("eca_flagship_schemes_v1", d.items);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4 mb-8">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <span className="inline-block bg-red-50 text-[#E60000] text-[11px] font-extrabold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
            {isHi ? "150 प्रमुख केंद्रीय योजनाएं (PIB सत्यापित)" : "150 Flagship Central Schemes (PIB Verified)"}
          </span>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1B3D] mt-1">
            {isHi ? "UPSC / UPPSC / BPSC के लिए विस्तृत सरकारी योजनाएं" : "Comprehensive Government Schemes for Prelims & Mains"}
          </h2>
        </div>
      </div>

      {loading && schemes.length === 0 ? (<div className="p-6 bg-white rounded-2xl border border-slate-200 text-xs font-bold text-slate-500 animate-pulse">Loading Government Schemes...</div>) : null}
      <div className="grid grid-cols-1 gap-4">
        {schemes.map((s, idx) => {
          const isOpen = Boolean(openIds[s.id]);
          const provisions = isHi ? s.keyProvisionsHi : s.keyProvisionsEn;
          const facts = isHi ? s.prelimsFactsHi : s.prelimsFactsEn;
          return (
            <div key={s.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))}
                className="w-full text-left p-5 flex items-start justify-between gap-4 hover:bg-slate-50/70 transition"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="bg-[#0B1B3D] text-white font-extrabold px-2.5 py-0.5 rounded-md">
                      #{idx + 1} &bull; {s.category}
                    </span>
                    <span className="bg-red-50 text-[#E60000] font-extrabold px-2.5 py-0.5 rounded-md">
                      {isHi ? "शुभारंभ:" : "Launched:"} {s.launched}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-600 font-bold">
                      <Landmark className="w-3.5 h-3.5 text-[#0B1B3D]" />
                      {isHi ? s.ministryHi : s.ministryEn}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#0B1B3D]">
                    {isHi ? s.titleHi : s.titleEn}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {isHi ? s.summaryHi : s.summaryEn}
                  </p>
                </div>
                <span className="p-2 rounded-xl bg-slate-100 text-[#0B1B3D] shrink-0">
                  {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {isOpen && (
                <div className="px-5 pb-5 pt-2 border-t border-slate-100 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1B3D] mb-2">
                        {isHi ? "मुख्य प्रावधान एवं लाभ" : "Key Provisions & Benefits"}
                      </h4>
                      <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc pl-4">
                        {provisions.map((p, pi) => (
                          <li key={pi}>{p}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="bg-amber-50/70 rounded-xl p-4 border border-amber-200">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#E60000] mb-2 flex items-center gap-1">
                        <Star className="w-3.5 h-3.5" /> {isHi ? "प्रीलिम्स विशेष तथ्य" : "Prelims Key Facts"}
                      </h4>
                      <ul className="space-y-1.5 text-xs sm:text-sm text-slate-800 list-disc pl-4">
                        {facts.map((f, fi) => (
                          <li key={fi}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="bg-[#0B1B3D] text-white rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs sm:text-sm leading-relaxed">
                      <span className="font-extrabold text-yellow-300 uppercase mr-1.5">
                        {isHi ? "मुख्य परीक्षा दृष्टिकोण:" : "Mains Relevance:"}
                      </span>
                      {isHi ? s.mainsAngleHi : s.mainsAngleEn}
                    </div>
                    <a
                      href={s.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-lg shrink-0 transition"
                    >
                      PIB Source <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
