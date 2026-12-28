import React from "react";

export default function TestSeriesLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5 animate-pulse">
      <div className="h-10 w-64 bg-slate-200 rounded-xl" />
      <div className="flex gap-2 overflow-hidden">
        <div className="h-9 w-28 bg-slate-200 rounded-full shrink-0" />
        <div className="h-9 w-28 bg-slate-200 rounded-full shrink-0" />
        <div className="h-9 w-28 bg-slate-200 rounded-full shrink-0" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="h-64 bg-slate-200 rounded-2xl" />
        <div className="h-64 bg-slate-200 rounded-2xl" />
        <div className="h-64 bg-slate-200 rounded-2xl" />
      </div>
    </div>
  );
}
