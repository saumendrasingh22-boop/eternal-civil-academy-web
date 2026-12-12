"use client";

import React, { useEffect, useState } from "react";
import { Trophy, Lock, Users, Award, Clock } from "lucide-react";

interface OverallRankedEntry {
  rank: number;
  studentKey: string;
  studentName: string;
  testsCompleted: number;
  score: number;
  maxMarks: number;
  timeTakenSec: number;
  accuracy: number;
}

interface SeriesOverallLeaderboardProps {
  seriesTitle: string;
  linkedSlugs: string[];
  totalRequired: number;
  lang?: "en" | "hi";
}

function formatDuration(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${rem}s`;
  return `${rem}s`;
}

export default function SeriesOverallLeaderboard({
  seriesTitle,
  linkedSlugs,
  totalRequired,
  lang = "en",
}: SeriesOverallLeaderboardProps) {
  const isHi = lang === "hi";
  const [studentKey, setStudentKey] = useState("");
  const [studentName, setStudentName] = useState("");
  const [loading, setLoading] = useState(true);
  const [myTestsCompleted, setMyTestsCompleted] = useState(0);
  const [isSeriesCompletedByMe, setIsSeriesCompletedByMe] = useState(false);
  const [rank, setRank] = useState<number | null>(null);
  const [totalQualified, setTotalQualified] = useState(0);
  const [percentile, setPercentile] = useState<number | null>(null);
  const [top20, setTop20] = useState<OverallRankedEntry[]>([]);
  const [myEntry, setMyEntry] = useState<OverallRankedEntry | null>(null);

  const slugsKey = linkedSlugs.join(",");
  const effectiveRequired = Math.max(linkedSlugs.length, totalRequired || 0);

  useEffect(() => {
    if (typeof window === "undefined" || !slugsKey || effectiveRequired === 0) {
      setLoading(false);
      return;
    }
    let key = "";
    let name = "";
    try {
      const raw = window.localStorage.getItem("eca_student_profile_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        key = String(parsed?.studentKey || "");
        name = String(parsed?.studentName || "").trim();
      }
    } catch {}
    setStudentKey(key);
    setStudentName(name);

    // Do NOT fetch overall leaderboard or counts until candidate has submitted their name
    if (!key || !name) {
      setLoading(false);
      return;
    }

    fetch(
      `/api/test-series-leaderboard?mode=series&slugs=${encodeURIComponent(slugsKey)}&totalRequired=${effectiveRequired}&studentKey=${encodeURIComponent(key)}&_t=${Date.now()}`,
      { cache: "no-store" }
    )
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok) {
          setMyTestsCompleted(d.myTestsCompleted || 0);
          setIsSeriesCompletedByMe(Boolean(d.isSeriesCompletedByMe));
          setRank(d.rank);
          setTotalQualified(d.totalQualified || 0);
          setPercentile(d.percentile);
          setTop20(Array.isArray(d.top20) ? d.top20 : []);
          setMyEntry(d.myEntry || null);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [slugsKey, effectiveRequired]);

  if (effectiveRequired === 0 || linkedSlugs.length === 0) return null;

  const pctDone = Math.min(100, Math.round((myTestsCompleted / effectiveRequired) * 100));
  const isMyRowInTop20 = Boolean(myEntry && top20.some((e) => e.studentKey === myEntry.studentKey));
  const unlocked = Boolean(studentName && isSeriesCompletedByMe);

  return (
    <div className="rounded-2xl border-2 border-[#0B1B3D]/20 bg-white overflow-hidden shadow-sm">
      <div className="bg-gradient-to-r from-[#0B1B3D] to-slate-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <h3 className="text-sm sm:text-base font-extrabold">
              {isHi ? "फ़ाइनल टेस्ट सीरीज़ ओवरऑल रैंक (Top 20)" : "Final Overall Test Series Rank (Top 20)"}
            </h3>
            <p className="text-[11px] text-slate-300 font-semibold">{seriesTitle}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 bg-white/15 text-xs font-extrabold px-3 py-1 rounded-full">
          <Users className="w-3.5 h-3.5 text-amber-300" />
          {myTestsCompleted} / {effectiveRequired} {isHi ? "टेस्ट पूर्ण" : "Tests Completed"}
        </span>
      </div>

      {loading ? (
        <div className="p-5 text-center text-xs font-bold text-slate-500">
          {isHi ? "ओवरऑल रैंक लोड हो रही है..." : "Checking Overall Series Rank..."}
        </div>
      ) : !unlocked ? (
        <div className="p-5 space-y-3 bg-slate-50/70">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#E60000] shrink-0 mt-0.5" />
            <div className="text-xs text-slate-700 font-semibold leading-relaxed">
              {isHi
                ? `इस टेस्ट सीरीज़ की फ़ाइनल ओवरऑल रैंक और Top 20 लिस्ट में शामिल होने के लिए सभी ${effectiveRequired} टेस्ट पूरे करके अपना नाम सबमिट करें। (प्रगति: ${myTestsCompleted} / ${effectiveRequired} टेस्ट)`
                : `Complete all ${effectiveRequired} tests and submit your name to unlock your Final Overall Series Rank & Top 20 Leaderboard. (Progress: ${myTestsCompleted} / ${effectiveRequired} submitted)`}
            </div>
          </div>
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#E60000] rounded-full transition-all duration-300"
              style={{ width: `${pctDone}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#0B1B3D] text-white p-3">
              <div className="text-[10px] font-bold text-slate-300 flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                {isHi ? "फ़ाइनल रैंक" : "Final Rank"}
              </div>
              <div className="text-lg sm:text-xl font-black mt-0.5">
                {rank ? `#${rank}` : "—"}
                <span className="text-xs font-bold text-slate-300 ml-1">/ {totalQualified}</span>
              </div>
            </div>
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3">
              <div className="text-[10px] font-bold text-indigo-800 flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-indigo-600" />
                {isHi ? "कुल अंक" : "Total Marks"}
              </div>
              <div className="text-base sm:text-lg font-black text-indigo-950 mt-0.5">
                {myEntry ? `${Number(myEntry.score).toFixed(2)} / ${myEntry.maxMarks}` : "—"}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
              <div className="text-[10px] font-bold text-amber-900 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                {isHi ? "पर्सेंटाइल" : "Percentile"}
              </div>
              <div className="text-lg sm:text-xl font-black text-amber-950 mt-0.5">
                {percentile !== null ? `${percentile}%` : "—"}
              </div>
            </div>
          </div>

          {top20.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px] font-extrabold">
                    <th className="py-2.5 px-3">Rank</th>
                    <th className="py-2.5 px-3">Candidate Name</th>
                    <th className="py-2.5 px-3 text-right">Total Marks</th>
                    <th className="py-2.5 px-3 text-right">Total Time</th>
                    <th className="py-2.5 px-3 text-right">Accuracy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {top20.map((row) => {
                    const isMe = row.studentKey === studentKey;
                    const medal =
                      row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : `#${row.rank}`;
                    return (
                      <tr key={row.studentKey} className={isMe ? "bg-emerald-50/80 font-extrabold" : "hover:bg-slate-50"}>
                        <td className="py-2.5 px-3 font-extrabold text-[#0B1B3D] whitespace-nowrap">{medal}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          {row.studentName}
                          {isMe && (
                            <span className="ml-2 inline-block bg-emerald-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                              You
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-extrabold text-[#0B1B3D] whitespace-nowrap">
                          {Number(row.score).toFixed(2)}{" "}
                          <span className="text-[10px] font-semibold text-slate-500">/ {row.maxMarks}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-700 whitespace-nowrap">
                          {formatDuration(row.timeTakenSec)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 whitespace-nowrap">
                          {row.accuracy}%
                        </td>
                      </tr>
                    );
                  })}

                  {myEntry && !isMyRowInTop20 && (
                    <tr className="bg-emerald-50 border-t-2 border-emerald-300 font-extrabold">
                      <td className="py-2.5 px-3 text-[#0B1B3D]">#{myEntry.rank}</td>
                      <td className="py-2.5 px-3 text-slate-900">
                        {myEntry.studentName}{" "}
                        <span className="ml-1 inline-block bg-emerald-600 text-white text-[10px] px-2 py-0.5 rounded-full">
                          You
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#0B1B3D]">
                        {Number(myEntry.score).toFixed(2)} / {myEntry.maxMarks}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700">
                        {formatDuration(myEntry.timeTakenSec)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-emerald-700">{myEntry.accuracy}%</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
