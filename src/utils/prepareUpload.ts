const MAX_EDGE = 2000;

export interface PreparedFile {
  blob: Blob;
  contentType: string;
  width?: number;
  height?: number;
  name: string;
}

/**
 * Ảnh điện thoại 4–8 MB được xoay đúng chiều và thu về cạnh dài 2000px, JPEG
 * 0,82 ngay trên máy (còn khoảng 300–500 KB) trước khi tải thẳng lên R2.
 */
export async function prepareFile(file: File): Promise<PreparedFile> {
  if (file.type === "application/pdf") return { blob: file, contentType: file.type, name: file.name };
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("CANVAS_UNAVAILABLE");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("ENCODE_FAILED");
  return { blob, contentType: "image/jpeg", width, height, name: file.name };
}
