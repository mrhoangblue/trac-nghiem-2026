"use client";

import { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { readView, writeView } from "@/lib/viewCache";
import type { CatalogStatus } from "@/utils/examCatalog";
import type { PartCounts } from "@/utils/examStructure";

export interface CatalogExam {
  id: string;
  title: string;
  description: string;
  questionCount: number;
  gradeLevel?: string;
  examType?: string;
  coverImageUrl?: string;
  duration?: number;
  requiresPassword?: boolean;
  /** Xem examAudience.ts. Kho đề chỉ nhận đề công khai ("all" | "both"). */
  targetType?: "all" | "classes" | "both";
  targetClassIds?: string[];
  partCounts?: PartCounts | null;
  status?: CatalogStatus;
  /** Bài em đã nộp gần nhất ở đề này. */
  submissionId?: string | null;
  /** Đã làm nhưng còn lượt. */
  canRetake?: boolean;
  /** null: chưa làm hoặc còn chờ chấm. */
  total?: number | null;
}

/** Kho đề: đổi khối hay quay lại thì hiện ngay bản vừa xem, rồi cập nhật ngầm. */
export function useExamCatalog(user: User | null) {
  const [exams, setExams] = useState<CatalogExam[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!user) return;
    if (signal?.aborted) return;
    setError(null);
    const cached = readView<CatalogExam[]>(user.uid, "catalog");
    setExams(cached);
    try {
      const response = await fetch("/api/exams/catalog", { headers: { Authorization: `Bearer ${await user.getIdToken()}` }, cache: "no-store", signal });
      if (!response.ok) throw new Error("LOAD_FAILED");
      const payload = await response.json() as { exams: CatalogExam[] };
      if (signal?.aborted) return;
      setExams(payload.exams);
      writeView(user.uid, "catalog", payload.exams);
    } catch {
      if (!signal?.aborted && !cached) setError("Chưa tải được kho đề. Kiểm tra mạng rồi thử lại.");
    }
  }, [user]);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => void load(controller.signal));
    return () => controller.abort();
  }, [load]);
  return { exams: exams ?? [], loading: exams === null && !error, error, reload: load };
}
