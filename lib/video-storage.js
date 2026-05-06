import { head, list, put } from "@vercel/blob";

export const VIDEO_PREFIX = "monarch-videos/";

function requireBlobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("Missing required environment variable: BLOB_READ_WRITE_TOKEN");
  return token;
}

function extensionForMimeType(mimeType) {
  const value = String(mimeType || "").toLowerCase();
  if (value.includes("mp4")) return "mp4";
  if (value.includes("webm")) return "webm";
  if (value.includes("quicktime") || value.includes("mov")) return "mov";
  return "mp4";
}

function slugifyPrompt(prompt) {
  const slug = String(prompt || "generated-video")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || "generated-video";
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

export function makeVideoPath({ prompt, mimeType, date = new Date() } = {}) {
  const parts = timestampParts(date);
  const ext = extensionForMimeType(mimeType);
  return `${VIDEO_PREFIX}${parts.year}/${parts.month}/${parts.day}/${parts.safeIso}--${slugifyPrompt(prompt)}.${ext}`;
}

export async function storeVideoFromBuffer({ buffer, mimeType = "video/mp4", prompt, pathname } = {}) {
  if (!buffer || !buffer.length) throw new Error("buffer is required");
  
  const targetPath = pathname || makeVideoPath({ prompt, mimeType });
  const blob = await put(targetPath, buffer, {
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
    size: blob.size || buffer.length
  };
}

export async function storeVideoFromUrl({ url, prompt, pathname, headers = {} } = {}) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`Failed to fetch video from URL (${response.status})`);
  
  const contentType = response.headers.get("content-type") || "video/mp4";
  const buffer = Buffer.from(await response.arrayBuffer());
  
  return storeVideoFromBuffer({ buffer, mimeType: contentType, prompt, pathname });
}
