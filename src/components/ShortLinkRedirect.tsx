"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function ShortLinkRedirect({
  to,
  title,
}: {
  to: string;
  title?: string;
}) {
  const router = useRouter();

  useEffect(() => {
    if (!to) return;
    try {
      router.replace(to);
    } catch {
      window.location.replace(to);
    }
  }, [to, router]);

  return (
    <div className="min-h-[65vh] flex flex-col items-center justify-center px-4 text-center space-y-3">
      <div className="w-8 h-8 rounded-full border-2 border-[#0B1B3D] border-t-transparent animate-spin" />
      <p className="text-sm font-extrabold text-[#0B1B3D]">
        {title ? `Opening ${title}...` : "Opening link..."}
      </p>
      <Link
        href={to}
        className="text-xs font-bold text-[#14347A] underline hover:text-[#E60000]"
      >
        Click here if not redirected automatically →
      </Link>
    </div>
  );
}
