"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export function useExpandableList<T>(items: T[], initialCount = 4) {
  const [expanded, setExpanded] = useState(false);
  const totalCount = items.length;
  const hasMore = totalCount > initialCount;
  const visibleItems = expanded || !hasMore ? items : items.slice(0, initialCount);
  const hiddenCount = Math.max(0, totalCount - initialCount);

  return {
    visibleItems,
    expanded,
    setExpanded,
    toggle: () => setExpanded((prev) => !prev),
    hasMore,
    hiddenCount,
    totalCount,
    initialCount,
  };
}

interface AdminListToggleBarProps {
  totalCount: number;
  initialCount?: number;
  expanded: boolean;
  onToggle: () => void;
  label?: string;
}

export default function AdminListToggleBar({
  totalCount,
  initialCount = 4,
  expanded,
  onToggle,
  label = "items",
}: AdminListToggleBarProps) {
  if (totalCount <= initialCount) return null;
  const hiddenCount = totalCount - initialCount;

  return (
    <div className="pt-3 flex justify-center">
      <button
        type="button"
        onClick={onToggle}
        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold transition shadow-xs"
      >
        {expanded ? (
          <>
            <ChevronUp className="w-4 h-4 shrink-0" />
            <span>
              Collapse List — Show Latest {initialCount} {label} Only
            </span>
          </>
        ) : (
          <>
            <ChevronDown className="w-4 h-4 shrink-0" />
            <span>
              Expand Full List (+{hiddenCount} more {label} • Total {totalCount})
            </span>
          </>
        )}
      </button>
    </div>
  );
}
