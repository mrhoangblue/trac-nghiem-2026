// Sao chép ảnh/PDF bài làm tự luận (essay-submissions/) từ bucket công khai sang bucket riêng.
// Chỉ SAO CHÉP, không xoá bản gốc. Chạy lại an toàn: tệp đã có ở bucket riêng (cùng kích thước) được bỏ qua.
//
//   node --env-file=.env.local scripts/migrate-essay-files-private.mjs          # chỉ đếm, không ghi
//   node --env-file=.env.local scripts/migrate-essay-files-private.mjs --copy   # sao chép
//   node --env-file=.env.local scripts/migrate-essay-files-private.mjs --delete-public  # xoá bản công khai đã có bản sao khớp
import { S3Client, ListObjectsV2Command, CopyObjectCommand, HeadObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";

const clean = (value) => value?.trim().replace(/^["']|["']$/g, "").trim();
const PREFIX = "essay-submissions/";
const source = clean(process.env.R2_BUCKET_NAME);
const target = clean(process.env.R2_CLASS_ASSIGNMENTS_BUCKET_NAME);
if (!source || !target || source === target) throw new Error("Cần R2_BUCKET_NAME và R2_CLASS_ASSIGNMENTS_BUCKET_NAME khác nhau.");
const mode = process.argv.includes("--delete-public") ? "delete" : process.argv.includes("--copy") ? "copy" : "dry";

const client = new S3Client({
  region: "auto",
  endpoint: `https://${clean(process.env.R2_ACCOUNT_ID)}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: clean(process.env.R2_ACCESS_KEY_ID), secretAccessKey: clean(process.env.R2_SECRET_ACCESS_KEY) },
});

async function targetSize(key) {
  try { return Number((await client.send(new HeadObjectCommand({ Bucket: target, Key: key }))).ContentLength ?? -1); }
  catch (error) { if (error?.$metadata?.httpStatusCode === 404 || error?.name === "NotFound") return null; throw error; }
}

let token;
const stats = { total: 0, bytes: 0, copied: 0, alreadyThere: 0, deleted: 0, skippedDelete: 0 };
do {
  const page = await client.send(new ListObjectsV2Command({ Bucket: source, Prefix: PREFIX, ContinuationToken: token }));
  for (const object of page.Contents ?? []) {
    stats.total += 1;
    stats.bytes += Number(object.Size ?? 0);
    const existing = await targetSize(object.Key);
    const matches = existing === Number(object.Size ?? 0);
    if (mode === "copy") {
      if (matches) { stats.alreadyThere += 1; continue; }
      await client.send(new CopyObjectCommand({ Bucket: target, Key: object.Key, CopySource: `${source}/${encodeURIComponent(object.Key).replace(/%2F/g, "/")}` }));
      if ((await targetSize(object.Key)) !== Number(object.Size ?? 0)) throw new Error(`Sao chép lỗi: ${object.Key}`);
      stats.copied += 1;
    } else if (mode === "delete") {
      if (!matches) { stats.skippedDelete += 1; continue; }
      await client.send(new DeleteObjectCommand({ Bucket: source, Key: object.Key }));
      stats.deleted += 1;
    } else if (matches) {
      stats.alreadyThere += 1;
    }
  }
  token = page.IsTruncated ? page.NextContinuationToken : undefined;
} while (token);

console.log(JSON.stringify({ mode, source, target, ...stats, megabytes: Math.round(stats.bytes / 1024 / 1024 * 10) / 10 }));
