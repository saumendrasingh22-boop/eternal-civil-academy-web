"use client";

import React, { useEffect, useState } from "react";
import { Trophy, Clock, Users, Target, Award } from "lucide-react";

interface RankedEntry {
  rank: number;
  studentKey: string;
  studentName: string;
  score: number;
  maxMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSec: number;
  submittedAt: string;
}

interface CbtLeaderboardCardProps {
  slug: string;
  score: number;
  maxMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSec: number;
  lang?: "en" | "hi";
}

function formatDuration(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${rem}s`;
  if (mins > 0) return `${mins}m ${rem}s`;
  return `${rem}s`;
}

function getOrCreateStudentKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem("eca_student_profile_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.studentKey) return String(parsed.studentKey);
    }
    const key = `stu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem("eca_student_profile_v1", JSON.stringify({ studentKey: key, studentName: "" }));
    return key;
  } catch {
    return `stu-${Date.now().toString(36)}`;
  }
}

export default function CbtLeaderboardCard({
  slug,
  score,
  maxMarks,
  correct,
  wrong,
  skipped,
  accuracy,
  timeTakenSec,
  lang = "en",
}: CbtLeaderboardCardProps) {
  const isHi = lang === "hi";
  const [studentKey, setStudentKey] = useState("");
  const [studentName, setStudentName] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingName, setSavingName] = useState(false);
  const [rank, setRank] = useState<number | null>(null);
  const [totalParticipants, setTotalParticipants] = useState<number>(0);
  const [percentile, setPercentile] = useState<number | null>(null);
  const [top20, setTop20] = useState<RankedEntry[]>([]);
  const [myEntry, setMyEntry] = useState<RankedEntry | null>(null);

  const submitAndLoad = async (sKey: string, sName: string) => {
    if (!slug) {
      setLoading(false);
      return;
    }
    setSavingName(true);
    try {
      const res = await fetch("/api/test-series-leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          studentKey: sKey,
          studentName: sName,
          score,
          maxMarks,
          correct,
          wrong,
          skipped,
          accuracy,
          timeTakenSec,
        }),
      });
      const d = await res.json();
      if (d?.ok) {
        setRank(d.rank);
        setTotalParticipants(d.totalParticipants || 0);
        setPercentile(d.percentile);
        setTop20(Array.isArray(d.top20) ? d.top20 : []);
        setMyEntry(d.myEntry || null);
      }
    } catch {
    } finally {
      setSavingName(false);
      setLoading(false);
    }
  };

  const fetchOnly = async (sKey: string) => {
    if (!slug) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(
        `/api/test-series-leaderboard?slug=${encodeURIComponent(slug)}&studentKey=${encodeURIComponent(sKey)}&_t=${Date.now()}`,
        { cache: "no-store" }
      );
      const d = await res.json();
      if (d?.ok) {
        setRank(d.rank);
        setTotalParticipants(d.totalParticipants || 0);
        setPercentile(d.percentile);
        setTop20(Array.isArray(d.top20) ? d.top20 : []);
        setMyEntry(d.myEntry || null);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = getOrCreateStudentKey();
    setStudentKey(key);
    let savedName = "";
    try {
      const raw = window.localStorage.getItem("eca_student_profile_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        savedName = String(parsed?.studentName || "").trim();
      }
    } catch {}
    if (savedName) {
      setStudentName(savedName);
      setNameInput(savedName);
      submitAndLoad(key, savedName);
    } else {
      fetchOnly(key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    const key = studentKey || getOrCreateStudentKey();
    setStudentName(cleaned);
    try {
      window.localStorage.setItem(
        "eca_student_profile_v1",
        JSON.stringify({ studentKey: key, studentName: cleaned })
      );
    } catch {}
    await submitAndLoad(key, cleaned);
  };

  const isMyRowInTop20 = Boolean(myEntry && top20.some((e) => e.studentKey === myEntry.studentKey));

  return (
    <div className="mt-6 space-y-5">
      {/* Testbook-style 4-KPI Rank & Time Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#0B1B3D] text-white p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            {isHi ? "आपकी रैंक" : "Your Rank"}
          </div>
          <div className="text-xl font-black mt-1">
            {rank ? `#${rank}` : "—"}
            <span className="text-xs font-bold text-slate-300 ml-1">
              / {totalParticipants || 1}
            </span>
          </div>
        </div>

        <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-800">
            <Award className="w-3.5 h-3.5 text-indigo-600" />
            {isHi ? "पर्सेंटाइल" : "Percentile"}
          </div>
          <div className="text-xl font-black text-indigo-950 mt-1">
            {percentile !== null ? `${percentile}%` : "—"}
          </div>
        </div>

        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            {isHi ? "लिया गया समय" : "Time Taken"}
          </div>
          <div className="text-xl font-black text-amber-950 mt-1">
            {formatDuration(myEntry?.timeTakenSec || timeTakenSec)}
          </div>
        </div>

        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
            <Target className="w-3.5 h-3.5 text-emerald-600" />
            {isHi ? "सटीकता (Accuracy)" : "Accuracy"}
          </div>
          <div className="text-xl font-black text-emerald-950 mt-1">{accuracy}%</div>
        </div>
      </div>

      {/* Name Entry Bar (Only shown if student hasn't saved their name yet) */}
      {!studentName && (
        <form
          onSubmit={handleSaveName}
          className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <div className="flex-1">
            <div className="text-xs font-extrabold text-amber-950">
              {isHi
                ? "🏆 Top 20 लीडरबोर्ड में अपनी रैंक देखने के लिए अपना नाम लिखें:"
                : "🏆 Enter your name to see your Rank in Top 20 Leaderboard:"}
            </div>
            <input
              type="text"
              required
              maxLength={60}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={isHi ? "अपना पूरा नाम लिखें (जैसे: राहुल शर्मा)" : "Enter your Full Name (e.g., Rahul Sharma)"}
              className="mt-1.5 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-[#0B1B3D]"
            />
          </div>
          <button
            type="submit"
            disabled={savingName}
            className="bg-[#E60000] hover:bg-red-700 disabled:opacity-60 text-white text-xs font-extrabold px-5 py-2.5 rounded-xl shadow transition shrink-0"
          >
            {savingName
              ? isHi
                ? "सेव हो रहा है..."
                : "Saving..."
              : isHi
              ? "रैंक देखें →"
              : "Save & Show Rank →"}
          </button>
        </form>
      )}

      {/* Testbook-Style Top 20 Rankers Leaderboard Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="bg-[#0B1B3D] text-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm sm:text-base font-extrabold">
              {isHi ? "Top 20 रैंकर्स लीडरबोर्ड" : "Top 20 Rankers Leaderboard"}
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 bg-white/15 text-xs font-bold px-3 py-1 rounded-full">
            <Users className="w-3.5 h-3.5 text-amber-300" />
            {totalParticipants} {isHi ? "विद्यार्थियों ने टेस्ट दिया" : "Aspirants Attempted"}
          </span>
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs font-bold text-slate-500">
            {isHi ? "लीडरबोर्ड लोड हो रहा है..." : "Loading Top 20 Leaderboard..."}
          </div>
        ) : top20.length === 0 ? (
          <div className="p-6 text-center text-xs font-bold text-slate-500">
            {isHi
              ? "अभी तक कोई एंट्री नहीं—ऊपर अपना नाम लिखकर #1 रैंक पाएं!"
              : "No entries yet — enter your name above to claim Rank #1!"}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px] font-extrabold">
                  <th className="py-2.5 px-3 sm:px-4">Rank</th>
                  <th className="py-2.5 px-3 sm:px-4">Candidate Name</th>
                  <th className="py-2.5 px-3 sm:px-4 text-right">Marks</th>
                  <th className="py-2.5 px-3 sm:px-4 text-right">Time Taken</th>
                  <th className="py-2.5 px-3 sm:px-4 text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {top20.map((row) => {
                  const isMe = row.studentKey === studentKey;
                  const medal =
                    row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : `#${row.rank}`;
                  return (
                    <tr
                      key={row.studentKey}
                      className={isMe ? "bg-emerald-50/80 font-extrabold" : "hover:bg-slate-50"}
                    >
                      <td className="py-2.5 px-3 sm:px-4 font-extrabold text-[#0B1B3D] whitespace-nowrap">
                        {medal}
                      </td>
                      <td className="py-2.5 px-3 sm:px-4 font-bold text-slate-900">
                        {row.studentName}
                        {isMe && (
                          <span className="ml-2 inline-block bg-emerald-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                            You
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 sm:px-4 text-right font-extrabold text-[#0B1B3D] whitespace-nowrap">
                        {Number(row.score).toFixed(2)}{" "}
                        <span className="text-[10px] font-semibold text-slate-500">/ {row.maxMarks}</span>
                      </td>
                      <td className="py-2.5 px-3 sm:px-4 text-right font-bold text-slate-700 whitespace-nowrap">
                        {formatDuration(row.timeTakenSec)}
                      </td>
                      <td className="py-2.5 px-3 sm:px-4 text-right font-bold text-emerald-700 whitespace-nowrap">
                        {row.accuracy}%
                      </td>
                    </tr>
                  );
                })}

                {myEntry && !isMyRowInTop20 && (
                  <tr className="bg-emerald-50 border-t-2 border-emerald-300 font-extrabold">
                    <td className="py-2.5 px-3 sm:px-4 text-[#0B1B3D]">#{myEntry.rank}</td>
                    <td className="py-2.5 px-3 sm:px-4 text-slate-900">
                      {myEntry.studentName}{" "}
                      <span className="ml-1 inline-block bg-emerald-600 text-white text-[10px] px-2 py-0.5 rounded-full">
                        You
                      </span>
                    </td>
                    <td className="py-2.5 px-3 sm:px-4 text-right text-[#0B1B3D]">
                      {Number(myEntry.score).toFixed(2)} / {myEntry.maxMarks}
                    </td>
                    <td className="py-2.5 px-3 sm:px-4 text-right text-slate-700">
                      {formatDuration(myEntry.timeTakenSec)}
                    </td>
                    <td className="py-2.5 px-3 sm:px-4 text-right text-emerald-700">
                      {myEntry.accuracy}%
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
