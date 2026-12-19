import { syncCmsKeyToCloud } from "@/lib/adminTokenHelper";

export interface BatchModuleItem {
  id: string;
  order: number;
  titleEn: string;
  titleHi?: string;
  moduleType: "Live Class" | "Recorded Class" | "Notes PDF" | "Practice Set" | "Mentorship";
  scheduledDate?: string;
  videoUrl?: string;
  pdfUrl?: string;
  isDemoFree?: boolean;
  description?: string;
}

export interface BatchPrivateTelegramSlot {
  label: string;
  chatId: string;
}

export interface BatchItem {
  id: string;
  slug: string;
  title: string;
  titleHi?: string;
  examTag: string;
  batchType: string;
  startDate: string;
  duration: string;
  mode: string;
  medium: "Bilingual (English & Hindi)" | "English Medium" | "Hindi Medium";
  faculty: string;
  highlights: string[];
  description: string;
  descriptionHi?: string;
  coverImage: string;
  isPaid: boolean;
  priceInr: number;
  mrpInr: number;
  status: string;
  syllabusPdfUrl: string;
  telegramGroupUrl: string;
  privateTelegramChatId?: string;
  privateTelegramChannels?: BatchPrivateTelegramSlot[];
  hasPrivateTelegram?: boolean;
  privateTelegramCount?: number;
  customPaymentUrl?: string;
  isPublished?: boolean;
  modules?: BatchModuleItem[];
  uploadedBy: string;
  isLocked: boolean;
  createdAt: string;
  updatedAt?: string;
}

export const DEFAULT_BATCHES: BatchItem[] = [];

const STORAGE_KEY = "eca_batches_store_v1";

export function loadBatches(): BatchItem[] {
  if (typeof window === "undefined") return DEFAULT_BATCHES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BATCHES;
    const parsed = JSON.parse(raw) as BatchItem[];
    return Array.isArray(parsed) ? parsed : DEFAULT_BATCHES;
  } catch {
    return DEFAULT_BATCHES;
  }
}

export function saveBatches(batches: BatchItem[], skipCloudSync = false) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(batches));
  window.dispatchEvent(new Event("eca-batches-updated"));
  if (!skipCloudSync) {
    syncCmsKeyToCloud("batches", batches, 150);
  }
}

export async function fetchBatchesLive(): Promise<BatchItem[]> {
  try {
    const res = await fetch("/api/batches?_t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) return loadBatches();
    const data = await res.json();
    if (Array.isArray(data?.batches)) {
      saveBatches(data.batches, true);
      return data.batches;
    }
  } catch {}
  return loadBatches();
}
