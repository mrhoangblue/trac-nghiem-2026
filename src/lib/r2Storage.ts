import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "node:crypto";

const R2_ENV_KEYS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
] as const;

export interface R2Status {
  configured: boolean;
  publicAccessConfigured: boolean;
  missing: string[];
  bucket: string | null;
}

interface R2Config {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl?: string;
}

export type R2ObjectFolder = "exam-imports" | "exam-assets" | "exam-sources" | "learning-materials" | "course-assets" | "tikz-renders" | "avatars" | "essay-submissions" | "class-assignment-files" | "paper-ink";

let cachedClient: S3Client | null = null;

function cleanEnvValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) ? trimmed.slice(1, -1).trim() : trimmed;
}

function cleanBaseUrl(value: string | undefined): string | undefined {
  const trimmed = cleanEnvValue(value)?.replace(/\/+$/, "");
  return trimmed || undefined;
}

function s3Endpoint(accountId: string): string {
  const defaultEndpoint = `https://${accountId}.r2.cloudflarestorage.com`;
  const configured = cleanBaseUrl(process.env.R2_ENDPOINT);
  if (!configured) return defaultEndpoint;
  try {
    const parsed = new URL(configured);
    return parsed.protocol === "https:" && parsed.hostname === `${accountId}.r2.cloudflarestorage.com`
      ? configured
      : defaultEndpoint;
  } catch {
    return defaultEndpoint;
  }
}

function getConfig(): R2Config | null {
  const missing = R2_ENV_KEYS.filter((key) => !cleanEnvValue(process.env[key]));
  if (missing.length > 0) return null;

  const accountId = cleanEnvValue(process.env.R2_ACCOUNT_ID)!;
  return {
    endpoint: s3Endpoint(accountId),
    accessKeyId: cleanEnvValue(process.env.R2_ACCESS_KEY_ID)!,
    secretAccessKey: cleanEnvValue(process.env.R2_SECRET_ACCESS_KEY)!,
    bucket: cleanEnvValue(process.env.R2_BUCKET_NAME)!,
    publicBaseUrl: cleanBaseUrl(process.env.R2_PUBLIC_BASE_URL),
  };
}

const CLASS_ASSIGNMENT_PREFIX = "class-assignment-files/";

export function classAssignmentStorageConfigured(): boolean {
  const config = getConfig();
  const privateBucket = cleanEnvValue(process.env.R2_CLASS_ASSIGNMENTS_BUCKET_NAME);
  return Boolean(config && privateBucket && privateBucket !== config.bucket);
}

/**
 * Tệp chứa bài làm của học sinh: lưu ở bucket riêng (không bật URL công khai),
 * chỉ cấp liên kết có chữ ký sau khi máy chủ kiểm tra quyền.
 */
const PRIVATE_PREFIXES = [CLASS_ASSIGNMENT_PREFIX, "essay-submissions/", "paper-ink/"];

function objectConfig(config: R2Config, key: string): R2Config {
  if (!PRIVATE_PREFIXES.some((prefix) => key.startsWith(prefix))) return config;
  const bucket = cleanEnvValue(process.env.R2_CLASS_ASSIGNMENTS_BUCKET_NAME);
  if (!bucket || bucket === config.bucket) throw new Error("R2_PRIVATE_BUCKET_NOT_CONFIGURED");
  return { ...config, bucket, publicBaseUrl: undefined };
}

export function getR2Status(): R2Status {
  const missing = R2_ENV_KEYS.filter((key) => !cleanEnvValue(process.env[key]));
  return {
    configured: missing.length === 0,
    publicAccessConfigured: Boolean(cleanBaseUrl(process.env.R2_PUBLIC_BASE_URL)),
    missing,
    bucket: cleanEnvValue(process.env.R2_BUCKET_NAME) || null,
  };
}

function getClient(config: R2Config): S3Client {
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }
  return cachedClient;
}

function safeFileName(fileName: string): string {
  const normalized = fileName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const safe = normalized.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
  return safe.replace(/^[-.]+|[-.]+$/g, "") || "file";
}

function createObjectKey(
  folder: R2ObjectFolder,
  fileName: string,
): string {
  const date = new Date().toISOString().slice(0, 10);
  return `${folder}/${date}/${randomUUID()}-${safeFileName(fileName)}`;
}

function publicUrl(config: R2Config, key: string): string | null {
  return config.publicBaseUrl
    ? `${config.publicBaseUrl}/${key.split("/").map(encodeURIComponent).join("/")}`
    : null;
}

export async function uploadToR2(input: {
  body: Uint8Array | Buffer;
  contentType: string;
  fileName: string;
  folder: R2ObjectFolder;
  objectKey?: string;
  metadata?: Record<string, string>;
}): Promise<{ key: string; url: string | null }> {
  const config = getConfig();
  if (!config) {
    throw new Error("R2_NOT_CONFIGURED");
  }

  const requestedKey = input.objectKey?.trim().replace(/^\/+/, "");
  if (requestedKey && (!requestedKey.startsWith(`${input.folder}/`) || requestedKey.includes(".."))) {
    throw new Error("R2_OBJECT_KEY_INVALID");
  }
  const key = requestedKey || createObjectKey(input.folder, input.fileName);
  await getClient(config).send(
    new PutObjectCommand({
      Bucket: objectConfig(config, key).bucket,
      Key: key,
      Body: input.body,
      ContentType: input.contentType || "application/octet-stream",
      Metadata: input.metadata,
    }),
  );

  return {
    key,
    url: publicUrl(objectConfig(config, key), key),
  };
}

export async function createR2UploadUrl(input: {
  contentType: string;
  fileName: string;
  folder: R2ObjectFolder;
  metadata?: Record<string, string>;
  size?: number;
}): Promise<{ key: string; uploadUrl: string; url: string | null }> {
  const config = getConfig();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  const key = createObjectKey(input.folder, input.fileName);
  const command = new PutObjectCommand({
    Bucket: objectConfig(config, key).bucket,
    Key: key,
    ContentType: input.contentType || "application/octet-stream",
    Metadata: input.metadata,
    ContentLength: input.size,
  });
  return {
    key,
    uploadUrl: await getSignedUrl(getClient(config), command, {
      expiresIn: 10 * 60,
      ...(input.size !== undefined && { signableHeaders: new Set(["content-type", "content-length"]) }),
    }),
    url: publicUrl(objectConfig(config, key), key),
  };
}

export async function downloadFromR2(key: string): Promise<Uint8Array> {
  const config = getConfig();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  const response = await getClient(config).send(new GetObjectCommand({ Bucket: objectConfig(config, key).bucket, Key: key }));
  if (!response.Body) throw new Error("R2_OBJECT_EMPTY");
  return response.Body.transformToByteArray();
}

export async function createR2DownloadUrl(key: string, expiresIn = 10 * 60, inlinePdf = false): Promise<string> {
  const config = getConfig();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  const normalizedKey = key.trim().replace(/^\/+/, "");
  const allowed = ["learning-materials/", "course-assets/", "exam-assets/", "tikz-renders/", "essay-submissions/", CLASS_ASSIGNMENT_PREFIX]
    .some((prefix) => normalizedKey.startsWith(prefix));
  if (!normalizedKey || !allowed || normalizedKey.includes("..")) {
    throw new Error("R2_OBJECT_KEY_INVALID");
  }
  return getSignedUrl(
    getClient(config),
    new GetObjectCommand({ Bucket: objectConfig(config, normalizedKey).bucket, Key: normalizedKey, ...(inlinePdf ? { ResponseContentType: "application/pdf", ResponseContentDisposition: "inline" } : {}) }),
    { expiresIn: Math.max(60, Math.min(expiresIn, 60 * 60)) },
  );
}

export async function getR2ObjectMetadata(key: string): Promise<{
  size: number;
  contentType: string | null;
  metadata: Record<string, string>;
}> {
  const config = getConfig();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  const response = await getClient(config).send(new HeadObjectCommand({ Bucket: objectConfig(config, key).bucket, Key: key }));
  return {
    size: Number(response.ContentLength ?? 0),
    contentType: response.ContentType ?? null,
    metadata: response.Metadata ?? {},
  };
}

export async function deleteFromR2(key: string): Promise<void> {
  const config = getConfig();
  if (!config) throw new Error("R2_NOT_CONFIGURED");
  const normalizedKey = key.trim().replace(/^\/+/, "");
  const allowedPrefix = ["exam-imports/", "exam-assets/", "exam-sources/", "learning-materials/", "course-assets/", "tikz-renders/", "avatars/", "essay-submissions/", "paper-ink/", CLASS_ASSIGNMENT_PREFIX]
    .some((prefix) => normalizedKey.startsWith(prefix));
  if (!normalizedKey || !allowedPrefix) throw new Error("R2_OBJECT_KEY_INVALID");
  await getClient(config).send(new DeleteObjectCommand({ Bucket: objectConfig(config, normalizedKey).bucket, Key: normalizedKey }));
}

/** Xóa nháp làm bài quá hạn giữ; trả về số file đã xóa. Chỉ đụng tới thư mục paper-ink/. */
export async function sweepPaperInk(expired: (savedAtMillis: number) => boolean): Promise<number> {
  const config = getConfig();
  if (!config || !classAssignmentStorageConfigured()) return 0;
  const prefix = "paper-ink/";
  let token: string | undefined, removed = 0;
  do {
    const page = await getClient(config).send(new ListObjectsV2Command({ Bucket: objectConfig(config, prefix).bucket, Prefix: prefix, ContinuationToken: token }));
    const old = (page.Contents ?? []).flatMap((item) => (item.Key && item.LastModified && expired(item.LastModified.getTime()) ? [item.Key] : []));
    for (let index = 0; index < old.length; index += 20) await Promise.all(old.slice(index, index + 20).map(deleteFromR2));
    removed += old.length;
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return removed;
}
