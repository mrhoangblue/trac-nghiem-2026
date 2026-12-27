"use client";

import { useSyncExternalStore } from "react";
import { ESSAY_MAX_FILES } from "@/utils/examStructure";
import { prepareFile, type PreparedFile } from "@/utils/prepareUpload";
import { planUpload, uploadFailure } from "@/utils/uploadQueue";
import type { EssayFileView, EssayUploadState } from "@/utils/essayTypes";

/**
 * Hàng chờ tải ảnh tự luận, để ngoài giao diện: em chuyển câu hoặc bấm Nộp bài thì
 * ảnh đang tải vẫn chạy tiếp, ảnh lỗi mạng vẫn còn để gửi lại, không phải chụp lại.
 */
export interface FailedUpload { id: number; file: File; name: string; retry: boolean; text: string }
export interface EssayUploads {
  files: EssayFileView[];
  loaded: boolean;
  /** Đang gửi ảnh lên (khác với xóa, đổi thứ tự). */
  uploading: boolean;
  busy: string | null;
  failed: FailedUpload[];
  error: string;
}

type GetToken = () => Promise<string>;
const EMPTY: EssayUploads = { files: [], loaded: false, uploading: false, busy: null, failed: [], error: "" };
const states = new Map<string, EssayUploads>();
const listeners = new Set<() => void>();
let nextId = 1;

const read = (id: string | null) => (id ? states.get(id) : undefined) ?? EMPTY;
function write(id: string, patch: Partial<EssayUploads>) {
  states.set(id, { ...read(id), ...patch });
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useEssayUploads(submissionId: string | null): EssayUploads {
  return useSyncExternalStore(subscribe, () => read(submissionId), () => EMPTY);
}

const endpoint = (id: string) => `/api/submissions/${encodeURIComponent(id)}/essay`;

async function call(id: string, getToken: GetToken, body: Record<string, unknown>) {
  const response = await fetch(endpoint(id), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await getToken()}` },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null) as { files?: EssayFileView[]; key?: string; uploadUrl?: string; error?: string } | null;
  if (!response.ok) throw new Error(payload?.error ?? "REQUEST_FAILED");
  return payload ?? {};
}

export async function loadEssayUploads(id: string, getToken: GetToken): Promise<EssayUploadState | null> {
  try {
    const response = await fetch(endpoint(id), { headers: { Authorization: `Bearer ${await getToken()}` }, cache: "no-store" });
    const payload = await response.json().catch(() => null) as EssayUploadState | null;
    if (!response.ok || !payload) return null;
    // Đang gửi ảnh thì danh sách trên máy mới hơn bản vừa đọc.
    if (!read(id).busy) write(id, { files: payload.files });
    return payload;
  } catch (error) {
    console.warn("Không tải được bài tự luận:", error);
    return null;
  } finally {
    write(id, { loaded: true });
  }
}

async function send(id: string, getToken: GetToken, file: File): Promise<EssayFileView[] | undefined> {
  let prepared: PreparedFile;
  try { prepared = await prepareFile(file); } catch { throw new Error("UNREADABLE"); }
  const signed = await call(id, getToken, { action: "presign", contentType: prepared.contentType, size: prepared.blob.size });
  if (!signed.uploadUrl || !signed.key) throw new Error("REQUEST_FAILED");
  const put = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": prepared.contentType }, body: prepared.blob });
  if (!put.ok) throw new Error("PUT_FAILED");
  return (await call(id, getToken, { action: "attach", key: signed.key, width: prepared.width, height: prepared.height, name: prepared.name })).files;
}

export async function uploadEssayFiles(id: string, getToken: GetToken, selected: File[]): Promise<void> {
  if (!selected.length || read(id).busy) return;
  const { accepted, notice } = planUpload(selected, read(id).files.length, ESSAY_MAX_FILES);
  write(id, { error: notice, uploading: accepted.length > 0 });
  for (const [index, file] of accepted.entries()) {
    write(id, { busy: accepted.length > 1 ? `Đang gửi ảnh ${index + 1}/${accepted.length}…` : "Đang gửi ảnh…" });
    try {
      const files = await send(id, getToken, file);
      if (files) write(id, { files });
    } catch (error) {
      const failure = uploadFailure(error instanceof Error ? error.message : "");
      write(id, { failed: [...read(id).failed, { id: nextId++, file, name: file.name, ...failure }] });
    }
  }
  write(id, { busy: null, uploading: false });
}

export async function retryEssayUploads(id: string, getToken: GetToken): Promise<void> {
  if (read(id).busy) return;
  const waiting = read(id).failed.filter((item) => item.retry);
  write(id, { failed: read(id).failed.filter((item) => !item.retry) });
  await uploadEssayFiles(id, getToken, waiting.map((item) => item.file));
}

export function dismissFailedUpload(id: string, failedId: number) {
  write(id, { failed: read(id).failed.filter((item) => item.id !== failedId) });
}

export async function removeEssayFile(id: string, getToken: GetToken, key: string): Promise<void> {
  if (read(id).busy) return;
  write(id, { busy: "Đang xóa…", error: "" });
  try {
    const result = await call(id, getToken, { action: "remove", key });
    write(id, { files: result.files ?? read(id).files.filter((file) => file.key !== key) });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    write(id, { error: code === "UPLOAD_CLOSED" ? uploadFailure(code).text : "Không xóa được trang này." });
  } finally {
    write(id, { busy: null });
  }
}

export async function moveEssayFile(id: string, getToken: GetToken, index: number, delta: number): Promise<void> {
  const { files, busy } = read(id);
  const target = index + delta;
  if (busy || target < 0 || target >= files.length) return;
  const next = [...files];
  [next[index], next[target]] = [next[target], next[index]];
  write(id, { files: next, busy: "Đang đổi thứ tự…", error: "" });
  try {
    await call(id, getToken, { action: "reorder", keys: next.map((file) => file.key) });
  } catch {
    write(id, { files, error: "Không đổi được thứ tự trang." });
  } finally {
    write(id, { busy: null });
  }
}
