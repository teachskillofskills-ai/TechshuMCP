import { head, list, put } from "@vercel/blob";

export const IMAGE_PREFIX = "monarch-images/";

function requireBlobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("Missing required environment variable: BLOB_READ_WRITE_TOKEN");
  return token;
}

function extensionForMimeType(mimeType) {
  const value = String(mimeType || "").toLowerCase();
  if (value.includes("jpeg") || value.includes("jpg")) return "jpg";
  if (value.includes("webp")) return "webp";
  return "png";
}

function slugifyPrompt(prompt) {
  const slug = String(prompt || "generated-image")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "generated-image";
}

function timestampParts(date = new Date()) {
  const iso = date.toISOString();
  return {
    iso,
    year: iso.slice(0, 4),
    month: iso.slice(5, 7),
    day: iso.slice(8, 10),
    safeIso: iso.replace(/[:.]/g, "-")
  };
}

export function makeImagePath({ prompt, mimeType, date = new Date() } = {}) {
  const parts = timestampParts(date);
  const ext = extensionForMimeType(mimeType);
  return `${IMAGE_PREFIX}${parts.year}/${parts.month}/${parts.day}/${parts.safeIso}--${slugifyPrompt(prompt)}.${ext}`;
}

export async function listImages({ prefix = IMAGE_PREFIX, cursor, limit = 100, mode = "expanded" } = {}) {
  const response = await list({
    prefix,
    cursor: cursor || undefined,
    limit: Math.max(1, Math.min(Number(limit || 100), 1000)),
    mode,
    token: requireBlobToken()
  });

  const items = (response.blobs || [])
    .map((blob) => ({
      pathname: blob.pathname,
      url: blob.url,
      download_url: blob.downloadUrl || blob.url,
      content_type: blob.contentType,
      size: blob.size,
      uploaded_at: blob.uploadedAt
    }))
    .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0));

  return {
    items,
    folders: response.folders || [],
    cursor: response.cursor || null,
    has_more: Boolean(response.hasMore)
  };
}

export async function storeImageFromBase64({ dataBase64, mimeType = "image/png", prompt, pathname } = {}) {
  if (!dataBase64) throw new Error("dataBase64 is required");
  const cleaned = String(dataBase64).replace(/^data:[^;]+;base64,/, "");
  const body = Buffer.from(cleaned, "base64");
  if (!body.length) throw new Error("image data is empty");

  const targetPath = pathname || makeImagePath({ prompt, mimeType });
  const blob = await put(targetPath, body, {
    access: "public",
    addRandomSuffix: true,
    contentType: mimeType,
    token: requireBlobToken()
  });

  return {
    pathname: blob.pathname,
    url: blob.url,
    download_url: blob.downloadUrl || blob.url,
    content_type: blob.contentType || mimeType,
    size: blob.size || body.length
  };
}

export async function getBlobUrl(urlOrPathname) {
  const value = String(urlOrPathname || "").trim();
  if (!value) throw new Error("url_or_pathname is required");
  if (/^https?:\/\//i.test(value)) return value;
  const metadata = await head(value, { token: requireBlobToken() });
  return metadata.url;
}

export async function readBlobBase64(urlOrPathname) {
  const url = await getBlobUrl(urlOrPathname);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Blob fetch failed (${response.status}): ${await response.text()}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  return {
    url,
    content_type: response.headers.get("content-type") || "application/octet-stream",
    size: buffer.length,
    data_base64: buffer.toString("base64")
  };
}
